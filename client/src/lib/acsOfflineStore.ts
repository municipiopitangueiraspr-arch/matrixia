import type { AcsSyncRecordInput } from "./acsService";
export type LocalSyncRecord = AcsSyncRecordInput & { local_status: "pending" | "sent" | "applied" | "conflict" | "rejected"; error?: string; created_at: string };
const KEY = "matrixia:acs:offline-records";
export function listOfflineRecords(): LocalSyncRecord[] { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as LocalSyncRecord[]; } catch { return []; } }
export function saveOfflineRecord(input: Omit<LocalSyncRecord, "created_at" | "local_status">): LocalSyncRecord { const record: LocalSyncRecord = { ...input, local_status: "pending", created_at: new Date().toISOString() }; localStorage.setItem(KEY, JSON.stringify([...listOfflineRecords(), record])); return record; }
export function updateOfflineRecord(clientUuid: string, patch: Partial<LocalSyncRecord>): void { localStorage.setItem(KEY, JSON.stringify(listOfflineRecords().map(item => item.client_uuid === clientUuid ? { ...item, ...patch } : item))); }
export function clearAppliedOfflineRecords(): void { localStorage.setItem(KEY, JSON.stringify(listOfflineRecords().filter(item => item.local_status !== "applied"))); }
