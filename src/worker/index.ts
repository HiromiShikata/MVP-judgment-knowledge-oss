import { createApp } from "../adapter/endpoint/rest/createApp.js";
import type { WorkerEnv } from "../adapter/repository/createD1Dependencies.js";
import { createD1Dependencies } from "../adapter/repository/createD1Dependencies.js";
import { errorNotificationNotify } from "../domain/usecase/errorNotification/errorNotificationNotify.js";
import { runTenantLifecycle } from "../domain/usecase/lifecycle/runTenantLifecycle.js";

let appPromise: Promise<ReturnType<typeof createApp>> | null = null;
type WorkerExecutionContext = {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
};
const getApp = (env: WorkerEnv) => {
  appPromise ??= Promise.resolve(createApp(createD1Dependencies(env)));
  return appPromise;
};

export default {
  fetch(request: Request, env: WorkerEnv, _context: WorkerExecutionContext) {
    return getApp(env).then((app) => app.fetch(request, env));
  },
  async scheduled(
    _controller: { cron: string; scheduledTime: number },
    env: WorkerEnv,
    _context: WorkerExecutionContext,
  ) {
    const dependencies = createD1Dependencies(env);
    try {
      await runTenantLifecycle(dependencies);
    } catch (error) {
      await errorNotificationNotify(dependencies, {
        error,
        routePattern: "scheduled/tenantLifecycle",
      });
      throw error;
    }
  },
};
export type { WorkerEnv };
