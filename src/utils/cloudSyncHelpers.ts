export function isQuotaExceededError(err: any): boolean {
  if (!err) return false;
  const msg = (err?.message || String(err || '')).toLowerCase();
  const code = (err?.code || '').toLowerCase();
  return (
    code === 'resource-exhausted' ||
    msg.includes('resource-exhausted') ||
    msg.includes('quota limit exceeded') ||
    msg.includes('quota exceeded') ||
    msg.includes('free daily write units') ||
    msg.includes('free daily read units') ||
    msg.includes('free daily delete') ||
    msg.includes('free tier database')
  );
}

export type QuotaOperationKind = 'read' | 'write';

export function detectQuotaOperationKind(
  err: any,
  fallbackKind: QuotaOperationKind = 'write'
): QuotaOperationKind {
  const msg = (err?.message || String(err || '')).toLowerCase();
  if (msg.includes('free daily read units')) return 'read';
  if (msg.includes('free daily write units') || msg.includes('free daily delete')) return 'write';
  return fallbackKind;
}

/**
 * Returns the current date string (YYYY-MM-DD) in Google Cloud Pacific Time
 * (America/Los_Angeles), which is when Firebase Spark daily quotas reset (~15:00 WIB).
 */
export function getPacificQuotaDateKey(date: Date = new Date()): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    const parts = formatter.formatToParts(date);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback below
  }
  // Approximate PST (UTC-8) fallback if Intl timezone is unavailable
  const pstMs = date.getTime() - 8 * 60 * 60 * 1000;
  return new Date(pstMs).toISOString().slice(0, 10);
}

export function isQuotaFlagActiveForToday(
  savedFlag: string | null | undefined,
  savedDate: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (savedFlag !== 'true' || !savedDate) return false;
  return savedDate === getPacificQuotaDateKey(now);
}

export type CloudErrorClassification =
  | { kind: 'quota_exceeded'; message: string }
  | { kind: 'offline_browser'; message: string }
  | { kind: 'offline_server'; message: string }
  | { kind: 'unauthorized_domain'; message: string }
  | { kind: 'permission_denied'; message: string }
  | { kind: 'error'; message: string };

export function classifyCloudConnectionError(
  error: any,
  isBrowserOnline: boolean,
  isQuotaAlreadyExhausted: boolean
): CloudErrorClassification {
  if (isQuotaExceededError(error) || isQuotaAlreadyExhausted) {
    return {
      kind: 'quota_exceeded',
      message:
        'Batas kuota harian Cloud Firebase tercapai (reset otomatis sekitar pukul 15.00 WIB). Seluruh nilai tetap tersimpan aman di browser.'
    };
  }

  const code = String(error?.code || '').toLowerCase();
  const rawMsg = String(error?.message || error || '');
  const msg = rawMsg.toLowerCase();

  if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
    return {
      kind: 'unauthorized_domain',
      message: rawMsg || 'Domain belum diizinkan di Firebase Authentication > Authorized Domains.'
    };
  }

  if (
    code === 'permission-denied' ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('insufficient permissions')
  ) {
    return {
      kind: 'permission_denied',
      message:
        'Sesi Cloud belum terverifikasi untuk aturan keamanan Zero-Trust. Klik "Verifikasi Google Admin" (untuk Admin) atau Keluar lalu Masuk ulang agar akses Cloud aktif.'
    };
  }

  if (
    msg.includes('the client is offline') ||
    code === 'unavailable' ||
    msg.includes('unavailable') ||
    msg.includes('batas waktu koneksi') ||
    msg.includes('network-request-failed') ||
    msg.includes('failed to fetch')
  ) {
    if (!isBrowserOnline) {
      return {
        kind: 'offline_browser',
        message: 'Koneksi internet perangkat terputus (Offline). Nilai tetap tersimpan aman di browser.'
      };
    }
    return {
      kind: 'offline_server',
      message:
        'Internet Anda aktif, namun server Cloud Firestore tidak merespons saat ini. Nilai tetap tersimpan aman di browser.'
    };
  }

  if (msg.includes('internal assertion failed') || msg.includes('unexpected state')) {
    return {
      kind: 'error',
      message:
        'Terjadi ketidaksinkronan cache sesi Cloud di browser. Silakan tekan Ctrl+F5 sekali untuk menyegarkan sesi Cloud.'
    };
  }

  return {
    kind: 'error',
    message: rawMsg || 'Terjadi gangguan saat menghubungi server Cloud Firestore.'
  };
}

export interface MergePreservingOptions<T> {
  keyFn?: (item: T) => string;
  isDeleted?: (id: string) => boolean;
  removedIds?: string[];
  scoresClearedAt?: string;
  sanitizeId?: (id: string) => string;
  preserveLocalOnlyIf?: (item: T) => boolean;
  skipUnchangedContent?: boolean;
}

const defaultSanitizeId = (id: string): string =>
  String(id).replace(/[\/\s#\[\]*?]/g, '_');

function parseTimeMs(iso?: string): number {
  if (!iso) return NaN;
  const raw = String(iso).trim();
  if (!raw) return NaN;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw)
    ? raw.replace(' ', 'T')
    : raw;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? NaN : ms;
}

/**
 * Merges remote Firestore records with local records WITHOUT deleting or overwriting
 * unsynced or newer local scores/assessments, while still honoring tombstones,
 * live `onSnapshot` removals (`removedIds`), and explicit newer admin `scoresClearedAt`.
 */
export function mergePreservingLocalRecords<T extends Record<string, any>>(
  localList: T[],
  remoteList: T[] | undefined,
  options: MergePreservingOptions<T> = {}
): T[] {
  const {
    keyFn,
    isDeleted,
    removedIds = [],
    scoresClearedAt,
    sanitizeId = defaultSanitizeId,
    preserveLocalOnlyIf
  } = options;

  if (remoteList === undefined) {
    return (localList || []).filter((item) => {
      if (!item) return false;
      if (item.id && isDeleted?.(String(item.id))) return false;
      return true;
    });
  }

  const removedSet = new Set<string>();
  removedIds.forEach((rid) => {
    if (!rid) return;
    removedSet.add(String(rid));
    removedSet.add(sanitizeId(String(rid)));
  });

  const getKey = (item: T): string => {
    if (keyFn) return keyFn(item);
    return item?.id ? String(item.id) : '';
  };

  const mergedMap = new Map<string, T>();
  (remoteList || []).forEach((item) => {
    if (!item) return;
    if (item.id && isDeleted?.(String(item.id))) return;
    const k = getKey(item);
    if (!k) return;
    mergedMap.set(k, item);
  });

  const clearedMs = parseTimeMs(scoresClearedAt);

  (localList || []).forEach((localItem) => {
    if (!localItem) return;
    const localId = localItem.id ? String(localItem.id) : '';
    if (localId) {
      if (isDeleted?.(localId)) return;
      if (removedSet.has(localId) || removedSet.has(sanitizeId(localId))) return;
    }

    const localMs = parseTimeMs(localItem.updatedAt);
    // Only discard a local record under scoresClearedAt when it has a valid finite timestamp
    // strictly older than or equal to clearedMs; never delete records missing updatedAt.
    if (!Number.isNaN(clearedMs) && !Number.isNaN(localMs) && localMs <= clearedMs) {
      return;
    }

    const k = getKey(localItem);
    if (!k) return;

    const remoteItem = mergedMap.get(k);
    if (!remoteItem) {
      if (preserveLocalOnlyIf && !preserveLocalOnlyIf(localItem)) {
        return;
      }
      mergedMap.set(k, localItem);
      return;
    }

    const remoteMs = parseTimeMs(remoteItem.updatedAt);
    if (!Number.isNaN(localMs) && (Number.isNaN(remoteMs) || localMs > remoteMs)) {
      mergedMap.set(k, localItem);
    }
  });

  return Array.from(mergedMap.values());
}

/**
 * Returns local records that are missing on remote or strictly newer locally,
 * so reconnect can push ONLY the delta instead of rewriting the whole database.
 */
export function getUnsyncedLocalRecords<T extends Record<string, any>>(
  localList: T[],
  remoteList: T[] | undefined,
  options: MergePreservingOptions<T> = {}
): T[] {
  const { keyFn, isDeleted, scoresClearedAt, preserveLocalOnlyIf, skipUnchangedContent } = options;
  const getKey = (item: T): string => {
    if (keyFn) return keyFn(item);
    return item?.id ? String(item.id) : '';
  };

  const remoteMap = new Map<string, T>();
  (remoteList || []).forEach((item) => {
    if (!item) return;
    const k = getKey(item);
    if (k) remoteMap.set(k, item);
  });

  const clearedMs = parseTimeMs(scoresClearedAt);
  const unsynced: T[] = [];

  (localList || []).forEach((localItem) => {
    if (!localItem) return;
    if (localItem.id && isDeleted?.(String(localItem.id))) return;

    const localMs = parseTimeMs(localItem.updatedAt);
    if (!Number.isNaN(clearedMs) && !Number.isNaN(localMs) && localMs <= clearedMs) {
      return;
    }

    const k = getKey(localItem);
    if (!k) return;

    const remoteItem = remoteMap.get(k);
    if (!remoteItem) {
      if (preserveLocalOnlyIf && !preserveLocalOnlyIf(localItem)) {
        return;
      }
      unsynced.push(localItem);
      return;
    }

    if (skipUnchangedContent && !hasRecordContentChanged(remoteItem, localItem)) {
      return;
    }

    const remoteMs = parseTimeMs(remoteItem.updatedAt);
    if (!Number.isNaN(localMs) && (Number.isNaN(remoteMs) || localMs > remoteMs)) {
      unsynced.push(localItem);
    }
  });

  return unsynced;
}

const DEFAULT_IGNORED_DIFF_KEYS = new Set([
  'updatedAt',
  'updatedBy',
  'updatedById',
  'createdAt'
]);

function canonicalizeForDiff(
  value: any,
  isRoot: boolean = false,
  ignoredKeys: Set<string> = DEFAULT_IGNORED_DIFF_KEYS
): any {
  if (value === null || value === undefined) return undefined;
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeForDiff(item, false, ignoredKeys));
  }
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    Object.keys(value)
      .sort()
      .forEach((k) => {
        if (isRoot && ignoredKeys.has(k)) return;
        const normalized = canonicalizeForDiff(value[k], false, ignoredKeys);
        if (normalized !== undefined) {
          out[k] = normalized;
        }
      });
    return out;
  }
  return value;
}

/**
 * Compares two records by meaningful payload (ignoring volatile audit timestamps)
 * so unchanged student records are skipped during Firestore reads/writes.
 */
export function hasRecordContentChanged<T extends Record<string, any>>(
  existing: T | undefined | null,
  incoming: T,
  ignoredKeys: string[] = ['updatedAt', 'updatedBy', 'updatedById', 'createdAt']
): boolean {
  if (!existing) return true;
  const ignoreSet = new Set(ignoredKeys);
  const canonExisting = canonicalizeForDiff(existing, true, ignoreSet);
  const canonIncoming = canonicalizeForDiff(incoming, true, ignoreSet);
  return JSON.stringify(canonExisting) !== JSON.stringify(canonIncoming);
}

/**
 * Filters a batch of incoming records down to ONLY items that are new or genuinely modified
 * compared to the current state map.
 */
export function filterChangedRecords<T extends Record<string, any>>(
  incomingList: T[],
  existingList: T[] | undefined,
  keyFn: (item: T) => string = (item) => String(item?.id || ''),
  ignoredKeys: string[] = ['updatedAt', 'updatedBy', 'updatedById', 'createdAt']
): T[] {
  const existingMap = new Map<string, T>();
  (existingList || []).forEach((item) => {
    if (!item) return;
    const k = keyFn(item);
    if (k) existingMap.set(k, item);
  });

  return (incomingList || []).filter((incoming) => {
    if (!incoming) return false;
    const k = keyFn(incoming);
    if (!k) return true;
    const existing = existingMap.get(k);
    return hasRecordContentChanged(existing, incoming, ignoredKeys);
  });
}

export const DEFAULT_MASTER_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface MasterSyncDecisionInput {
  forceRead: boolean;
  hasLocalMasterData: boolean;
  remoteMasterUpdatedAt?: string | null;
  seenMasterUpdatedAt?: string | null;
  lastMasterSyncedAtMs?: number | null;
  nowMs?: number;
  cacheTtlMs?: number;
}

export interface MasterSyncDecisionResult {
  skipMasterFetch: boolean;
  reason:
    | 'force_read'
    | 'missing_local_master'
    | 'master_unchanged'
    | 'master_changed_remotely'
    | 'recent_local_master_cache'
    | 'cache_expired';
}

/**
 * Decides whether static/master Firestore collections (students, teachers, classrooms,
 * subjects, curricula, users, teaching_assignments, extracurriculars, kokurikuler master,
 * description_bank) can safely be reused from localStorage on boot, saving ~550+ reads
 * per teacher session while still refreshing immediately whenever an admin edits master data.
 */
export function getMasterSyncDecision(input: MasterSyncDecisionInput): MasterSyncDecisionResult {
  const {
    forceRead,
    hasLocalMasterData,
    remoteMasterUpdatedAt,
    seenMasterUpdatedAt,
    lastMasterSyncedAtMs,
    nowMs = Date.now(),
    cacheTtlMs = DEFAULT_MASTER_CACHE_TTL_MS
  } = input;

  if (forceRead) {
    return { skipMasterFetch: false, reason: 'force_read' };
  }
  if (!hasLocalMasterData) {
    return { skipMasterFetch: false, reason: 'missing_local_master' };
  }

  const remoteVer = remoteMasterUpdatedAt ? String(remoteMasterUpdatedAt).trim() : '';
  const seenVer = seenMasterUpdatedAt ? String(seenMasterUpdatedAt).trim() : '';
  if (remoteVer) {
    if (seenVer && seenVer === remoteVer) {
      return { skipMasterFetch: true, reason: 'master_unchanged' };
    }
    return { skipMasterFetch: false, reason: 'master_changed_remotely' };
  }

  if (
    typeof lastMasterSyncedAtMs === 'number' &&
    Number.isFinite(lastMasterSyncedAtMs) &&
    lastMasterSyncedAtMs > 0 &&
    nowMs - lastMasterSyncedAtMs < cacheTtlMs
  ) {
    return { skipMasterFetch: true, reason: 'recent_local_master_cache' };
  }

  return { skipMasterFetch: false, reason: 'cache_expired' };
}

export const DEFAULT_OPERATIONAL_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours when app_state.lastUpdated matches
export const SHORT_OPERATIONAL_RELOAD_TTL_MS = 15 * 60 * 1000; // 15 minutes fallback when app_state.lastUpdated is absent

export interface OperationalSyncDecisionInput {
  forceRead: boolean;
  hasLocalOperationalData: boolean;
  remoteLastUpdated?: string | null;
  seenLastUpdated?: string | null;
  lastOperationalSyncedAtMs?: number | null;
  nowMs?: number;
  cacheTtlMs?: number;
}

export interface OperationalSyncDecisionResult {
  skipOperationalFetch: boolean;
  reason:
    | 'force_read'
    | 'missing_local_operational'
    | 'operational_unchanged'
    | 'operational_changed_remotely'
    | 'recent_local_operational_cache'
    | 'cache_expired';
}

/**
 * Decides whether operational Firestore collections (scores, formative/summative,
 * daily assessments, attendance, homeroom notes, kokurikuler, TP/BAB) can safely
 * reuse local storage + IndexedDB cache on rapid reloads/preview refreshes while
 * still refreshing whenever another device bumps `app_state.lastUpdated` or TTL expires.
 */
export function getOperationalSyncDecision(
  input: OperationalSyncDecisionInput
): OperationalSyncDecisionResult {
  const {
    forceRead,
    hasLocalOperationalData,
    remoteLastUpdated,
    seenLastUpdated,
    lastOperationalSyncedAtMs,
    nowMs = Date.now(),
    cacheTtlMs = DEFAULT_OPERATIONAL_CACHE_TTL_MS
  } = input;

  if (forceRead) {
    return { skipOperationalFetch: false, reason: 'force_read' };
  }
  if (!hasLocalOperationalData) {
    return { skipOperationalFetch: false, reason: 'missing_local_operational' };
  }

  const hasFreshWindow =
    typeof lastOperationalSyncedAtMs === 'number' &&
    Number.isFinite(lastOperationalSyncedAtMs) &&
    lastOperationalSyncedAtMs > 0 &&
    nowMs - lastOperationalSyncedAtMs < cacheTtlMs;

  const remoteVer = remoteLastUpdated ? String(remoteLastUpdated).trim() : '';
  const seenVer = seenLastUpdated ? String(seenLastUpdated).trim() : '';

  if (remoteVer) {
    if (seenVer && seenVer === remoteVer && hasFreshWindow) {
      return { skipOperationalFetch: true, reason: 'operational_unchanged' };
    }
    if (!seenVer || seenVer !== remoteVer) {
      return { skipOperationalFetch: false, reason: 'operational_changed_remotely' };
    }
    return { skipOperationalFetch: false, reason: 'cache_expired' };
  }

  if (
    typeof lastOperationalSyncedAtMs === 'number' &&
    Number.isFinite(lastOperationalSyncedAtMs) &&
    lastOperationalSyncedAtMs > 0 &&
    nowMs - lastOperationalSyncedAtMs < SHORT_OPERATIONAL_RELOAD_TTL_MS
  ) {
    return { skipOperationalFetch: true, reason: 'recent_local_operational_cache' };
  }

  return { skipOperationalFetch: false, reason: 'cache_expired' };
}

export const OPERATIONAL_CURSOR_OVERLAP_MS = 5 * 60 * 1000; // 5-minute clock-skew overlap buffer

export interface OperationalCursorDecisionInput {
  forceRead: boolean;
  skipOperationalFetch: boolean;
  hasLocalOperationalData: boolean;
  operationalCursorIso?: string | null;
  remoteScoresClearedAt?: string | null;
  seenScoresClearedAt?: string | null;
}

export interface OperationalCursorDecisionResult {
  useIncrementalFetch: boolean;
  sinceIso?: string;
  previousCursorIso?: string;
  reason:
    | 'skip_all'
    | 'force_read'
    | 'missing_local_operational'
    | 'missing_cursor'
    | 'scores_cleared_changed'
    | 'incremental_since_cursor';
}

/**
 * Decides whether operational collections can be queried incrementally using
 * `where('updatedAt', '>=', sinceIso)` instead of downloading all ~5k-15k score docs
 * whenever another teacher saves grades.
 */
export function getOperationalCursorDecision(
  input: OperationalCursorDecisionInput
): OperationalCursorDecisionResult {
  const {
    forceRead,
    skipOperationalFetch,
    hasLocalOperationalData,
    operationalCursorIso,
    remoteScoresClearedAt,
    seenScoresClearedAt
  } = input;

  if (skipOperationalFetch) {
    return { useIncrementalFetch: false, reason: 'skip_all' };
  }
  if (forceRead) {
    return { useIncrementalFetch: false, reason: 'force_read' };
  }
  if (!hasLocalOperationalData) {
    return { useIncrementalFetch: false, reason: 'missing_local_operational' };
  }

  const trimmedCursor = operationalCursorIso ? String(operationalCursorIso).trim() : '';
  const cursorMs = parseTimeMs(trimmedCursor);
  if (!trimmedCursor || Number.isNaN(cursorMs)) {
    return { useIncrementalFetch: false, reason: 'missing_cursor' };
  }

  const remoteCleared = remoteScoresClearedAt ? String(remoteScoresClearedAt).trim() : '';
  const seenCleared = seenScoresClearedAt ? String(seenScoresClearedAt).trim() : '';
  if (remoteCleared && remoteCleared !== seenCleared) {
    return { useIncrementalFetch: false, reason: 'scores_cleared_changed' };
  }

  const safeMs = Math.max(0, cursorMs - OPERATIONAL_CURSOR_OVERLAP_MS);
  return {
    useIncrementalFetch: true,
    sinceIso: new Date(safeMs).toISOString(),
    previousCursorIso: trimmedCursor,
    reason: 'incremental_since_cursor'
  };
}

/**
 * Returns true when a local record was updated on/after `sinceIso` (or lacks a valid timestamp
 * only when no baseline cursor exists), so incremental delta sync never re-pushes old untouched docs.
 */
export function isRecordModifiedSince<T extends Record<string, any>>(
  item: T | null | undefined,
  sinceIso?: string | null
): boolean {
  if (!item) return false;
  if (!sinceIso) return true;
  const sinceMs = parseTimeMs(sinceIso);
  if (Number.isNaN(sinceMs)) return true;
  const itemMs = parseTimeMs(item.updatedAt);
  if (Number.isNaN(itemMs)) return false;
  return itemMs >= sinceMs;
}

export type PendingSyncDocsMap = Record<string, string[]>;

/**
 * Adds exact locally modified document IDs into the pending sync queue map
 * without duplicating already-queued IDs.
 */
export function mergePendingSyncDocs(
  current: PendingSyncDocsMap,
  collectionName: string,
  docIds: string[]
): PendingSyncDocsMap {
  if (!collectionName || !Array.isArray(docIds) || docIds.length === 0) {
    return current;
  }
  const cleanIds = docIds.map((id) => String(id || '').trim()).filter(Boolean);
  if (cleanIds.length === 0) return current;

  const existing = Array.isArray(current[collectionName]) ? current[collectionName] : [];
  const mergedSet = new Set([...existing.map(String), ...cleanIds]);
  return {
    ...current,
    [collectionName]: Array.from(mergedSet)
  };
}

/**
 * Removes successfully synced document IDs from the pending sync queue map.
 */
export function removePendingSyncDocs(
  current: PendingSyncDocsMap,
  collectionName: string,
  docIds?: string[]
): PendingSyncDocsMap {
  if (!collectionName || !current[collectionName]) {
    return current;
  }
  const next: PendingSyncDocsMap = { ...current };
  if (!docIds || docIds.length === 0) {
    delete next[collectionName];
    return next;
  }
  const clearSet = new Set(docIds.map((id) => String(id || '').trim()).filter(Boolean));
  const remaining = current[collectionName].filter((id) => !clearSet.has(String(id)));
  if (remaining.length === 0) {
    delete next[collectionName];
  } else {
    next[collectionName] = remaining;
  }
  return next;
}

export function countPendingSyncDocs(current: PendingSyncDocsMap): number {
  return Object.values(current || {}).reduce(
    (sum, ids) => sum + (Array.isArray(ids) ? ids.length : 0),
    0
  );
}

export type CollectionSyncGroup = 'master' | 'operational' | 'school' | 'ignored';

export const MASTER_SYNC_COLLECTIONS = new Set<string>([
  'students',
  'teachers',
  'classrooms',
  'subjects',
  'curricula',
  'users',
  'teaching_assignments',
  'extracurriculars',
  'academic_years',
  'student_mutations',
  'student_achievements',
  'kokurikuler_projects',
  'kokurikuler_dimensions',
  'kokurikuler_themes',
  'description_bank',
  'graduation_snapshots'
]);

export const OPERATIONAL_SYNC_COLLECTIONS = new Set<string>([
  'assessment_scores',
  'attendance',
  'homeroom_notes',
  'student_extracurriculars',
  'assessments',
  'formative_assessments',
  'summative_assessments',
  'kktp_configs',
  'final_score_configs',
  'kokurikuler_groups',
  'kokurikuler_activities',
  'kokurikuler_scores',
  'kokurikuler_descriptions',
  'summative_chapters',
  'summative_plans',
  'daily_assessments',
  'assessment_policy',
  'tombstones'
]);

export const IGNORED_SYNC_COLLECTIONS = new Set<string>([
  'user_profiles',
  'notifications',
  'audit_logs',
  'app_state'
]);

/**
 * Classifies a Firestore collection name into its minimal invalidation group so
 * saving one student/NIK never forces operational score scans and saving user_profiles
 * or notifications never invalidates any device cache.
 */
export function classifyCollectionSyncGroup(collectionName: string): CollectionSyncGroup {
  const clean = String(collectionName || '').trim();
  if (!clean || IGNORED_SYNC_COLLECTIONS.has(clean)) return 'ignored';
  if (clean === 'schools') return 'school';
  if (MASTER_SYNC_COLLECTIONS.has(clean)) return 'master';
  if (OPERATIONAL_SYNC_COLLECTIONS.has(clean)) return 'operational';
  return 'operational';
}

export const DEFAULT_BOOT_CHECK_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes

/**
 * Prevents repeated browser reloads or preview refreshes from hitting Firestore
 * when the device already has warm local master & operational data and synced recently.
 */
export function shouldSkipBootCloudCheck(input: {
  hasLocalMasterData: boolean;
  hasLocalOperationalData: boolean;
  lastBootCheckAtMs?: number | null;
  nowMs?: number;
  cooldownMs?: number;
}): boolean {
  const {
    hasLocalMasterData,
    hasLocalOperationalData,
    lastBootCheckAtMs,
    nowMs = Date.now(),
    cooldownMs = DEFAULT_BOOT_CHECK_COOLDOWN_MS
  } = input;

  if (!hasLocalMasterData || !hasLocalOperationalData) return false;
  if (typeof lastBootCheckAtMs !== 'number' || !Number.isFinite(lastBootCheckAtMs) || lastBootCheckAtMs <= 0) {
    return false;
  }
  return nowMs - lastBootCheckAtMs < cooldownMs;
}

/**
 * Per-collection read gate: skips fetching an individual collection whenever
 * `app_state.collectionVersions[collectionKey]` already matches the locally seen version.
 * Falls back cleanly to `groupSkip` when per-collection version tracking is unavailable.
 */
export function shouldFetchCollectionByVersion(input: {
  collectionKey: string;
  forceRead: boolean;
  groupSkip: boolean;
  hasLocalData: boolean;
  remoteCollectionVersions?: Record<string, string> | null;
  seenCollectionVersions?: Record<string, string> | null;
  remoteTrackingEnabled?: boolean;
  hasCompletedInitialGroupSync?: boolean;
}): boolean {
  const {
    collectionKey,
    forceRead,
    groupSkip,
    hasLocalData,
    remoteCollectionVersions,
    seenCollectionVersions,
    remoteTrackingEnabled = false,
    hasCompletedInitialGroupSync = false
  } = input;

  if (forceRead) return true;
  if (groupSkip) return false;
  if (!hasLocalData) return true;

  const remoteVer = remoteCollectionVersions?.[collectionKey]
    ? String(remoteCollectionVersions[collectionKey]).trim()
    : '';
  const seenVer = seenCollectionVersions?.[collectionKey]
    ? String(seenCollectionVersions[collectionKey]).trim()
    : '';

  if (remoteVer) {
    if (seenVer && seenVer === remoteVer) {
      return false;
    }
    return true;
  }

  // If per-collection version tracking is active on app_state and at least one sibling collection
  // is explicitly tracked, skip untouched collections once this client has already synced this group.
  if (
    remoteTrackingEnabled &&
    hasCompletedInitialGroupSync &&
    remoteCollectionVersions &&
    Object.keys(remoteCollectionVersions).length > 0
  ) {
    return false;
  }

  return true;
}

export const PERIOD_SCOPED_COLLECTIONS = new Set<string>([
  'assessment_scores',
  'attendance',
  'homeroom_notes',
  'student_extracurriculars',
  'formative_assessments',
  'summative_assessments',
  'summative_chapters',
  'summative_plans',
  'kokurikuler_groups',
  'kokurikuler_activities',
  'kokurikuler_scores',
  'kokurikuler_descriptions',
  'student_mutations',
  'kokurikuler_projects'
]);

/**
 * Returns true when daily Cloud sync should filter a period-scoped collection to the
 * active academic year (single-field index only — avoids composite index errors while
 * cutting multi-year S1–S6 archive reads on fresh/daily pulls).
 */
export function shouldFilterCollectionByActiveYear(input: {
  collectionName: string;
  forceRead: boolean;
  incrementalSinceIso?: string | null;
  activeAcademicYear?: string | null;
}): boolean {
  const { collectionName, forceRead, incrementalSinceIso, activeAcademicYear } = input;
  if (forceRead) return false;
  if (incrementalSinceIso) return false;
  if (!activeAcademicYear || !String(activeAcademicYear).trim()) return false;
  return PERIOD_SCOPED_COLLECTIONS.has(String(collectionName || '').trim());
}

export const PRUNABLE_MASTER_COLLECTIONS = [
  'teachers',
  'students',
  'classrooms',
  'subjects',
  'assessments'
] as const;

export type PrunableMasterCollection = (typeof PRUNABLE_MASTER_COLLECTIONS)[number];

/**
 * Returns ONLY master collections that have explicit pending deletes so syncAllToFirestore
 * avoids 5 unnecessary full-collection getDocs() scans when nothing was deleted.
 */
export function getMasterCollectionsToPrune(
  pendingDeleteMap?: Record<string, string[] | undefined> | null
): PrunableMasterCollection[] {
  if (!pendingDeleteMap || typeof pendingDeleteMap !== 'object') return [];
  return PRUNABLE_MASTER_COLLECTIONS.filter((coll) => {
    const ids = pendingDeleteMap[coll];
    if (Array.isArray(ids) && ids.length > 0) return true;
    if (coll === 'assessments') {
      const legacyIds = pendingDeleteMap.learningObjectives;
      if (Array.isArray(legacyIds) && legacyIds.length > 0) return true;
    }
    return false;
  });
}


