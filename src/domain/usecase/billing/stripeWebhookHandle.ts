import {
  BadRequestError,
  ConflictError,
  UnavailableError,
} from "../../entity/DomainError.js";
import type { TenantSubscription } from "../../entity/TenantSubscription.js";
import type {
  StripeSubscriptionSnapshot,
  StripeWebhookEnvelope,
} from "../adapter-interface/paidSaasPorts.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { auditLogRecordOnce } from "../audit/auditLogRecord.js";
import { errorNotificationNotify } from "../errorNotification/errorNotificationNotify.js";
import { tenantSubscriptionStatusFromStripe } from "./tenantSubscriptionStatusFromStripe.js";

const HANDLED_EVENT_TYPES: readonly string[] = [
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "checkout.session.completed",
  "invoice.paid",
  "invoice.payment_failed",
];

const CLAIM_LEASE_MILLISECONDS = 5 * 60 * 1000;

class UnknownStripeCustomerError extends Error {
  constructor(stripeCustomerId: string) {
    super(`No tenant subscription for Stripe customer ${stripeCustomerId}`);
    this.name = "UnknownStripeCustomerError";
  }
}

export type StripeWebhookOutcome = "processed" | "duplicate" | "ignored";

export const stripeWebhookHandle = async (
  dependencies: AppDependencies,
  input: { rawBody: string; signature: string },
): Promise<StripeWebhookOutcome> => {
  const payment = dependencies.payment;
  if (payment === null) throw new UnavailableError();
  let envelope: StripeWebhookEnvelope;
  try {
    envelope = await payment.verifyWebhook(input.rawBody, input.signature);
  } catch {
    throw new BadRequestError();
  }
  if (
    envelope.stripeSubscriptionId === null ||
    !HANDLED_EVENT_TYPES.includes(envelope.type)
  )
    return "ignored";

  const repository = dependencies.stripeWebhookEventRepository;
  const now = dependencies.clock.now();
  const claimed = await repository.claimStripeWebhookEvent({
    eventId: envelope.eventId,
    claimedAt: now,
    staleBefore: new Date(now.getTime() - CLAIM_LEASE_MILLISECONDS),
  });
  if (!claimed) {
    const event = await repository.findStripeWebhookEvent(envelope.eventId);
    if (event?.processedAt) return "duplicate";
    throw new ConflictError();
  }
  let applied: boolean;
  try {
    applied = await applySubscriptionState(
      dependencies,
      envelope.eventId,
      envelope.stripeSubscriptionId,
    );
  } catch (error) {
    await repository.releaseStripeWebhookEvent(envelope.eventId);
    throw error;
  }
  await repository.markStripeWebhookEventProcessed(
    envelope.eventId,
    dependencies.clock.now(),
  );
  return applied ? "processed" : "ignored";
};

const applySubscriptionState = async (
  dependencies: AppDependencies,
  eventId: string,
  stripeSubscriptionId: string,
): Promise<boolean> => {
  const payment = dependencies.payment;
  if (payment === null) throw new UnavailableError();
  const observedAt = dependencies.clock.now();
  const snapshot = await payment.getSubscription(stripeSubscriptionId);
  return saveSubscriptionSnapshot(
    dependencies,
    `stripe-event:${eventId}`,
    snapshot,
    observedAt,
  );
};

export const saveSubscriptionSnapshot = async (
  dependencies: AppDependencies,
  auditKey: string,
  snapshot: StripeSubscriptionSnapshot,
  observedAt: Date,
): Promise<boolean> => {
  const repository = dependencies.tenantSubscriptionRepository;
  const existing =
    (await repository.findTenantSubscriptionByStripeSubscriptionId(
      snapshot.stripeSubscriptionId,
    )) ??
    (await repository.findTenantSubscriptionByStripeCustomerId(
      snapshot.stripeCustomerId,
    ));
  if (existing === null) {
    await errorNotificationNotify(dependencies, {
      error: new UnknownStripeCustomerError(snapshot.stripeCustomerId),
      routePattern: "stripeWebhookHandle",
    });
    return false;
  }
  const now = dependencies.clock.now();
  const status = tenantSubscriptionStatusFromStripe(snapshot.status);
  const next: TenantSubscription = {
    ...existing,
    status,
    stripeCustomerId: existing.stripeCustomerId ?? snapshot.stripeCustomerId,
    stripeSubscriptionId: snapshot.stripeSubscriptionId,
    currentPeriodStart: snapshot.currentPeriodStart,
    currentPeriodEnd: snapshot.currentPeriodEnd,
    cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd,
    startedAt:
      existing.startedAt ??
      (status === "active" ? snapshot.currentPeriodStart : null),
    endedAt: status === "ended" ? (existing.endedAt ?? now) : null,
    stripeStateObservedAt: observedAt,
  };
  if (contractStateDiffers(existing, next)) {
    await auditLogRecordOnce(dependencies, `${auditKey}:contractStateChanged`, {
      tenantId: existing.tenantId,
      actorUserId: null,
      actorEmail: null,
      action: "contractStateChanged",
      targetType: "tenantSubscription",
      targetId: existing.tenantId,
      ipAddress: null,
    });
  }
  await repository.saveTenantSubscription(next);
  return true;
};

const sameInstant = (left: Date | null, right: Date | null): boolean =>
  left === null || right === null
    ? left === right
    : left.getTime() === right.getTime();

const contractStateDiffers = (
  before: TenantSubscription,
  after: TenantSubscription,
): boolean =>
  before.status !== after.status ||
  before.planCode !== after.planCode ||
  before.cancelAtPeriodEnd !== after.cancelAtPeriodEnd ||
  !sameInstant(before.currentPeriodStart, after.currentPeriodStart) ||
  !sameInstant(before.currentPeriodEnd, after.currentPeriodEnd);
