import { getSyncBootstrap, getSyncChanges, getSyncConflicts, pushSyncRecord, registerSyncDevice } from "../api";
import { uploadImageFromUri } from "../api";
import { cacheBootstrap, getSyncCursor, listOutbox, setSyncCursor, updateOutbox, updateOutboxPayload } from "./db";

async function synchronizeOfflineDataOnce() {
  console.info("[NKA-BG-SYNC] device-register-start");
  let deviceId = await withSyncRequestTimeout(
    (signal) => registerSyncDevice(false, signal),
    12_000,
    "device-register",
  );
  console.info("[NKA-BG-SYNC] device-register-complete");

  let sent = 0;
  let failed = 0;
  const outbox = listOutbox();
  console.info(`[NKA-BG-SYNC] outbox-read count=${outbox.length}`);
  for (const item of outbox) {
    if (item.status !== "pending" && item.status !== "failed") continue;
    try {
      console.info(`[NKA-BG-SYNC] item-start type=${item.entity_type}`);
      const payload = JSON.parse(item.payload) as Record<string, unknown>;
      const photoUri = typeof payload.photoUri === "string"
        ? payload.photoUri
        : item.entity_type === "photo" && typeof payload.uri === "string"
          ? payload.uri
          : "";
      if (photoUri && (item.entity_type === "photo" || item.entity_type === "customer" || item.entity_type === "sale" || item.entity_type === "biop")) {
        const photoMime = typeof payload.photoMime === "string" ? payload.photoMime : "image/jpeg";
        const photoName = typeof payload.photoName === "string" ? payload.photoName : undefined;
        if (item.entity_type !== "customer" || typeof payload.photoFileId !== "string") {
          const { id: photoFileId } = await withSyncRequestTimeout(
            (signal) => uploadImageFromUri(photoUri, photoMime, photoName, signal),
            20_000,
            "photo-upload",
          );
          if (item.entity_type === "photo" || item.entity_type === "customer" || item.entity_type === "biop") {
            payload.photoFileId = photoFileId;
          } else {
            const payments = Array.isArray(payload.payments) ? payload.payments as Array<Record<string, unknown>> : [];
            payload.payments = payments.map((payment, index) => index === 0 ? { ...payment, attachmentFileId: photoFileId } : payment);
          }
        }
        delete payload.photoUri;
        delete payload.uri;
        delete payload.photoMime;
        delete payload.photoName;
        updateOutboxPayload(item.id, payload);
      }
      let result: { status: string };
      try {
        result = await withSyncRequestTimeout((signal) => pushSyncRecord({
          deviceId,
          entityType: item.entity_type,
          payload,
          idempotencyKey: item.idempotency_key,
        }, signal), 20_000, "push");
      } catch (error) {
        if (!(error instanceof Error) || !error.message.toLowerCase().includes("device tidak terdaftar")) throw error;
        deviceId = await withSyncRequestTimeout(
          (signal) => registerSyncDevice(true, signal),
          12_000,
          "device-reregister",
        );
        result = await withSyncRequestTimeout((signal) => pushSyncRecord({
          deviceId,
          entityType: item.entity_type,
          payload,
          idempotencyKey: item.idempotency_key,
        }, signal), 20_000, "push");
      }
      const localStatus = result.status === "applied" ? "synced" : result.status === "late_after_closing" ? "late_after_closing" : result.status === "already_queued" ? item.status : "queued";
      // Keep the just-received canonical result in the local queue. The changes
      // feed is cursor-based and may not echo this write when a device clock or
      // a restored DEV snapshot is ahead of the new outbox timestamp.
      updateOutbox(item.id, localStatus, result.status, null);
      console.info(`[NKA-BG-SYNC] item-complete type=${item.entity_type} server=${result.status}`);
      sent += 1;
    } catch (error) {
      updateOutbox(item.id, "failed", null, error instanceof Error ? error.message : "sync failed");
      console.info(`[NKA-BG-SYNC] item-failed type=${item.entity_type} error=${error instanceof Error ? error.name : "unknown-error"}`);
      failed += 1;
    }
  }

  // Flush durable writes before optional catalog refresh. A stalled bootstrap
  // must never hold already-queued sales, visits, or photos behind it.
  let productsCached = 0;
  let customersCached = 0;
  console.info("[NKA-BG-SYNC] bootstrap-start");
  try {
    const bootstrap = await withSyncRequestTimeout(
      (signal) => getSyncBootstrap(signal),
      12_000,
      "bootstrap",
    );
    cacheBootstrap(bootstrap);
    productsCached = bootstrap.products.length;
    customersCached = bootstrap.customers.length;
    console.info("[NKA-BG-SYNC] bootstrap-complete");
  } catch (error) {
    console.info(`[NKA-BG-SYNC] bootstrap-unavailable error=${error instanceof Error ? error.name : "unknown-error"}`);
  }

  console.info("[NKA-BG-SYNC] changes-start");
  const changesResult = await withSyncRequestTimeout(
    (signal) => getSyncChanges(getSyncCursor(), signal),
    12_000,
    "changes",
  );
  console.info(`[NKA-BG-SYNC] changes-complete count=${changesResult.changes.length}`);
  const byKey = new Map(changesResult.changes.map((item) => [item.idempotencyKey, item]));
  const conflicts = await withSyncRequestTimeout((signal) => getSyncConflicts(signal), 10_000, "conflicts").catch(() => []);
  console.info(`[NKA-BG-SYNC] conflicts-complete count=${conflicts.length}`);
  const keyByOutboxId = new Map(changesResult.changes.map((item) => [item.id, item.idempotencyKey]));
  const conflictKeys = new Set(conflicts
    .map((item) => item.outboxId ? keyByOutboxId.get(item.outboxId) : undefined)
    .filter((key): key is string => Boolean(key)));
  for (const item of listOutbox()) {
    const remote = byKey.get(item.idempotency_key);
    if (remote) {
      const serverStatus = remote.status === "conflict_resolved" ? "conflict_resolved" : remote.status;
      // The changes feed is device scoped and is available to field roles. The
      // conflict details endpoint is intentionally restricted to administrators,
      // so the feed's canonical status must also mark the owner's local row.
      const localStatus = conflictKeys.has(item.idempotency_key) || remote.status === "conflict"
        ? "conflict"
        : remote.status === "late_after_closing"
          ? "late_after_closing"
          : remote.status === "applied"
            ? "synced"
          : remote.status === "conflict_resolved"
            ? "conflict_resolved"
            : "queued";
      updateOutbox(item.id, localStatus, serverStatus, null, false);
    } else if (item.server_status && (item.status === "synced" || item.status === "late_after_closing" || item.status === "conflict_resolved")) {
      // A missing cursor result is not evidence that the known server result
      // reverted. Preserve the canonical response already saved from push.
      continue;
    }
  }
  setSyncCursor(changesResult.serverTime);
  const locallyOpenConflicts = listOutbox().filter((item) => item.status === "conflict").length;
  return {
    sent,
    failed,
    productsCached,
    customersCached,
    conflicts: Math.max(conflicts.length, locallyOpenConflicts),
  };
}

async function withSyncRequestTimeout<T>(
  request: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  stage: string,
): Promise<T> {
  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timeoutResult = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => {
      controller.abort();
      reject(new Error(`Sync ${stage} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });
  try {
    // React Native's fetch can fail to settle after AbortController.abort()
    // when a socket is dropped during an OS background task. Race the request
    // against a rejecting timer so WorkManager can complete and reschedule.
    return await Promise.race([request(controller.signal), timeoutResult]);
  } catch (error) {
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

type SyncResult = Awaited<ReturnType<typeof synchronizeOfflineDataOnce>>;
let syncInFlight: Promise<SyncResult> | null = null;

/** Concurrent lifecycle/manual triggers share one canonical sync run. */
export function synchronizeOfflineData(): Promise<SyncResult> {
  if (syncInFlight) return syncInFlight;
  const current = synchronizeOfflineDataOnce();
  syncInFlight = current;
  void current.finally(() => {
    if (syncInFlight === current) syncInFlight = null;
  }).catch(() => undefined);
  return current;
}
