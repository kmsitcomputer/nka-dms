import * as BackgroundTask from "expo-background-task";
import * as SecureStore from "expo-secure-store";
import * as TaskManager from "expo-task-manager";
import { synchronizeOfflineData } from "./sync";

export const OFFLINE_SYNC_TASK = "nka-offline-sync";

// Expo requires task definitions at module scope so the native headless runtime
// can load them before the React tree is mounted.
if (!TaskManager.isTaskDefined(OFFLINE_SYNC_TASK)) {
  TaskManager.defineTask(OFFLINE_SYNC_TASK, async () => {
    console.info("[NKA-BG-SYNC] task-start");
    try {
      console.info("[NKA-BG-SYNC] session-read-start");
      const token = await SecureStore.getItemAsync("nka_token");
      if (!token) {
        console.info("[NKA-BG-SYNC] skipped-no-session");
        return BackgroundTask.BackgroundTaskResult.Success;
      }
      console.info("[NKA-BG-SYNC] session-read-complete");
      console.info("[NKA-BG-SYNC] sync-start");
      const result = await synchronizeOfflineData();
      console.info(`[NKA-BG-SYNC] finished sent=${result.sent} failed=${result.failed} conflicts=${result.conflicts}`);
      // Expo's Android adapter maps Failed to WorkManager Result.failure(),
      // which permanently terminates this periodic worker. Keep the native
      // periodic task alive and let the next scheduled run retry durable rows.
      // The outbox retains per-item failure state for the UI and diagnostics.
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch (error) {
      // Keep diagnostics useful for a headless run without ever logging auth
      // tokens, queued payloads, customer data, or file paths.
      console.info(`[NKA-BG-SYNC] failed ${error instanceof Error ? error.name : "unknown-error"}`);
      // A transient network/session failure must not cancel Android's periodic
      // WorkManager request. Durable outbox data remains available to retry.
      return BackgroundTask.BackgroundTaskResult.Success;
    }
  });
}

export async function registerOfflineSyncTask(): Promise<void> {
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
  const existing = (await TaskManager.getRegisteredTasksAsync()).find((task) => task.taskName === OFFLINE_SYNC_TASK);
  if (existing?.taskType === "backgroundFetch") {
    // Migrate a persisted Expo BackgroundFetch task to the current native scheduler.
    await TaskManager.unregisterTaskAsync(OFFLINE_SYNC_TASK);
  } else if (existing) {
    return;
  }
  await BackgroundTask.registerTaskAsync(OFFLINE_SYNC_TASK, { minimumInterval: 15 });
}
