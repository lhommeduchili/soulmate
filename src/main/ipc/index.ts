import {
  IngestionControllerDeps,
  registerIngestionHandlers,
} from "./ingestionHandlers";
import { QueueControllerDeps, registerQueueHandlers } from "./queueHandlers";
import { registerSystemHandlers, SystemControllerDeps } from "./systemHandlers";

export type IPCControllerDeps = IngestionControllerDeps &
  QueueControllerDeps &
  SystemControllerDeps;

export function registerIPCHandlers(deps: IPCControllerDeps): void {
  registerIngestionHandlers(deps);
  registerQueueHandlers(deps);
  registerSystemHandlers(deps);
}
