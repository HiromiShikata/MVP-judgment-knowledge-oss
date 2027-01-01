import type { Clock } from "../../domain/usecase/adapter-interface/paidSaasPorts.js";

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}
