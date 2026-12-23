import {
  doc,
  getDoc,
  getDocFromServer,
  getDocFromCache,
  setDoc,
  deleteDoc,
  collection,
  getDocs,
  getDocsFromCache,
  writeBatch,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  disableNetwork,
  enableNetwork
} from 'firebase/firestore';
import { signInAnonymously } from 'firebase/auth';
import { db, auth } from './firebase';
import { AppDatabase } from './storage';
import {
  Student,
  Teacher,
  Classroom,
  Subject,
  AssessmentScore,
  Attendance,
  HomeroomNote,
  StudentExtracurricular,
  Extracurricular,
  Curriculum,
  LearningChapter,
  LearningObjective,
  SchoolProfile,
  User,
  AppNotification,
  TeachingAssignment,
  FormativeAssessment,
  SummativeAssessment,
  KKTPConfig,
  SubjectFinalScoreConfig,
  AcademicYearPeriod,
  StudentMutation,
  StudentAchievement,
  KokurikulerProject,
  KokurikulerDimensionMaster,
  KokurikulerThemeMaster,
  KokurikulerGroup,
  KokurikulerActivity,
  KokurikulerScore,
  KokurikulerDescription,
  AssessmentPolicyConfig,
  SummativeAssessmentPlan,
  DailyAssessmentRecord,
  GraduationSnapshot,
  SaveOperationResult
} from '../types/erapor';
import { sanitizeUserForPublicProfile, provisionStaffFirebaseAuthUid } from './authService';
import { detectScoreServerConflict } from '../utils/authorizationGuard';
import { SubjectDescriptionBank, mergeDescriptionBankWithDefaults } from '../utils/descriptionBank';
import { normalizeAssessmentPolicy } from '../utils/tpAnalysisAndDescription';
import { sortClassrooms } from '../utils/classroomSort';
import {
  getPacificQuotaDateKey,
  isQuotaFlagActiveForToday,
  classifyCloudConnectionError,
  isQuotaExceededError as checkQuotaExceededError,
  QuotaOperationKind,
  detectQuotaOperationKind,
  getMasterSyncDecision,
  getOperationalSyncDecision,
  getOperationalCursorDecision,
  classifyCollectionSyncGroup,
  shouldFetchCollectionByVersion,
  PendingSyncDocsMap,
  mergePendingSyncDocs,
  removePendingSyncDocs,
  countPendingSyncDocs,
  shouldFilterCollectionByActiveYear,
  getMasterCollectionsToPrune
} from '../utils/cloudSyncHelpers';

export type CloudSyncStatus = 'connected' | 'syncing' | 'synced' | 'offline' | 'error' | 'quota_exceeded';

export interface CloudSyncState {
  status: CloudSyncStatus;
  lastSyncTime: string | null;
  message: string;
  isOnline: boolean;
  quotaExceeded?: boolean;
  permissionDenied?: boolean;
}

// Global sync state listeners
type SyncStateListener = (state: CloudSyncState) => void;
const listeners: Set<SyncStateListener> = new Set();

// Track read vs write quota exhaustion separately so a daily Spark write cap
// never prevents reading existing scores from Cloud Firestore.
const QUOTA_WRITE_DATE_KEY = 'erapor_firestore_write_quota_date';
const QUOTA_READ_DATE_KEY = 'erapor_firestore_read_quota_date';

let isWriteQuotaExhausted = false;
let isReadQuotaExhausted = false;

try {
  const writeDate = localStorage.getItem(QUOTA_WRITE_DATE_KEY);
  if (isQuotaFlagActiveForToday('true', writeDate)) {
    isWriteQuotaExhausted = true;
  } else if (writeDate) {
    localStorage.removeItem(QUOTA_WRITE_DATE_KEY);
  }

  const readDate = localStorage.getItem(QUOTA_READ_DATE_KEY);
  if (isQuotaFlagActiveForToday('true', readDate)) {
    isReadQuotaExhausted = true;
    disableNetwork(db).catch(() => {});
  } else if (readDate) {
    localStorage.removeItem(QUOTA_READ_DATE_KEY);
  }

  // Migrate legacy combined quota flag into write-only flag so Cloud reads still run on boot
  const savedQuotaFlag = localStorage.getItem('erapor_firestore_quota_exhausted');
  if (savedQuotaFlag) {
    const quotaDate = localStorage.getItem('erapor_firestore_quota_date');
    if (isQuotaFlagActiveForToday(savedQuotaFlag, quotaDate)) {
      isWriteQuotaExhausted = true;
    } else {
      localStorage.removeItem('erapor_firestore_quota_exhausted');
      localStorage.removeItem('erapor_firestore_quota_date');
    }
  }
} catch {
  // Ignore localStorage access issues
}

const isAnyQuotaExhausted = () => isWriteQuotaExhausted || isReadQuotaExhausted;

let currentSyncState: CloudSyncState = {
  status: isAnyQuotaExhausted() ? 'quota_exceeded' : 'connected',
  lastSyncTime: null,
  message: isReadQuotaExhausted
    ? 'Mode Penyimpanan Lokal Aktif (Kuota baca Cloud harian tercapai - reset ~15.00 WIB, seluruh nilai aman di browser)'
    : isWriteQuotaExhausted
    ? 'Kuota Simpan Cloud Harian Tercapai (Nilai Cloud tetap dapat dimuat; simpanan baru aman di browser hingga ~15.00 WIB)'
    : 'Cloud Firebase Siap & Terhubung',
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  quotaExceeded: isAnyQuotaExhausted()
};

export function isQuotaExhaustedNow(): boolean {
  return isAnyQuotaExhausted();
}

export function isWriteQuotaExhaustedNow(): boolean {
  return isWriteQuotaExhausted;
}

export function isReadQuotaExhaustedNow(): boolean {
  return isReadQuotaExhausted;
}

export function hasQuotaDayRolledOver(): boolean {
  if (!isAnyQuotaExhausted()) return false;
  try {
    const writeDate = localStorage.getItem(QUOTA_WRITE_DATE_KEY);
    const readDate = localStorage.getItem(QUOTA_READ_DATE_KEY);
    const writeExpired = !isWriteQuotaExhausted || !isQuotaFlagActiveForToday('true', writeDate);
    const readExpired = !isReadQuotaExhausted || !isQuotaFlagActiveForToday('true', readDate);
    return writeExpired && readExpired;
  } catch {
    return false;
  }
}

export async function markQuotaExceeded(
  errMessage?: string,
  fallbackKind: QuotaOperationKind = 'write'
) {
  const opKind = detectQuotaOperationKind(errMessage, fallbackKind);
  const todayKey = getPacificQuotaDateKey();

  if (syncDebounceTimer) {
    clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }

  if (opKind === 'read') {
    isReadQuotaExhausted = true;
    try {
      localStorage.setItem(QUOTA_READ_DATE_KEY, todayKey);
      sessionStorage.setItem('erapor_firestore_quota_exhausted', 'true');
    } catch {}
    updateSyncState({
      status: 'quota_exceeded',
      quotaExceeded: true,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      message:
        'Mode Penyimpanan Lokal Aktif (Batas kuota baca Cloud harian tercapai, reset otomatis ~15.00 WIB - seluruh nilai aman di browser).'
    });
    try {
      await disableNetwork(db);
      console.info('[Firestore] Network disabled: free daily read limit reached. Local persistence active.');
    } catch {}
    return;
  }

  // Write quota exhausted: keep network enabled so Cloud scores can still be read into Leger/Rapor!
  isWriteQuotaExhausted = true;
  try {
    localStorage.setItem(QUOTA_WRITE_DATE_KEY, todayKey);
    localStorage.setItem('erapor_firestore_quota_exhausted', 'true');
    localStorage.setItem('erapor_firestore_quota_date', todayKey);
    sessionStorage.setItem('erapor_firestore_quota_exhausted', 'true');
  } catch {}
  updateSyncState({
    status: 'quota_exceeded',
    quotaExceeded: true,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    message:
      'Kuota simpan Cloud harian tercapai (reset ~15.00 WIB). Pembacaan nilai Cloud tetap aktif & perubahan baru tersimpan aman di browser.'
  });
}

export function isQuotaExceededError(err: any): boolean {
  return checkQuotaExceededError(err);
}

export async function reconnectToCloud(): Promise<void> {
  isWriteQuotaExhausted = false;
  isReadQuotaExhausted = false;
  if (syncDebounceTimer) {
    clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }
  try {
    localStorage.removeItem(QUOTA_WRITE_DATE_KEY);
    localStorage.removeItem(QUOTA_READ_DATE_KEY);
    localStorage.removeItem('erapor_firestore_quota_exhausted');
    localStorage.removeItem('erapor_firestore_quota_date');
    sessionStorage.removeItem('erapor_firestore_quota_exhausted');
    updateSyncState({
      status: 'syncing',
      quotaExceeded: false,
      permissionDenied: false,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      message: 'Mencoba menghubungkan kembali ke Cloud Firestore...'
    });
    await withTimeout(enableNetwork(db), 8000);
    console.info('[Firestore] Network re-enabled by user.');
  } catch (e) {
    console.error('[Firestore] Failed to re-enable network:', e);
    const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    updateSyncState({
      status: browserOnline ? 'error' : 'offline',
      isOnline: browserOnline,
      message: 'Gagal mengaktifkan kembali koneksi Cloud.'
    });
  }
}

export function sanitizeDocId(id: string): string {
  if (!id) return `doc_${Date.now()}`;
  return String(id).replace(/[\/\s#\[\]*?]/g, '_');
}

// Tombstone / Deleted IDs tracker to prevent resurrection of deleted entities across all devices
const DELETED_ENTITIES_KEY = 'erapor_deleted_entity_ids_v1';
let inMemoryTombstones: Record<string, string[]> = {};

export function getDeletedEntityIds(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(DELETED_ENTITIES_KEY);
    const local = raw ? JSON.parse(raw) : {};
    const merged: Record<string, string[]> = { ...local };
    Object.keys(inMemoryTombstones).forEach((k) => {
      merged[k] = Array.from(new Set([...(merged[k] || []), ...(inMemoryTombstones[k] || [])]));
    });
    return merged;
  } catch {
    return inMemoryTombstones;
  }
}

export function updateTombstonesFromCloud(cloudTombstones: Record<string, string[]>): void {
  if (!cloudTombstones || typeof cloudTombstones !== 'object') return;
  try {
    if (
      localStorage.getItem(TOMBSTONES_REPLACE_MODE_KEY) === 'true' ||
      localStorage.getItem(PENDING_TOMBSTONES_SYNC_KEY) === 'true'
    ) {
      return;
    }
  } catch {}
  const next: Record<string, string[]> = {};
  Object.keys(cloudTombstones).forEach((coll) => {
    const incomingIds = Array.isArray(cloudTombstones[coll]) ? cloudTombstones[coll] : [];
    const cleanIds = Array.from(new Set(incomingIds.map((id) => String(id)).filter(Boolean)));
    if (cleanIds.length > 0) {
      next[coll] = cleanIds;
    }
  });
  const prevSerialized = JSON.stringify(getDeletedEntityIds());
  const nextSerialized = JSON.stringify(next);
  inMemoryTombstones = next;
  if (prevSerialized !== nextSerialized) {
    try {
      if (Object.keys(next).length === 0) {
        localStorage.removeItem(DELETED_ENTITIES_KEY);
      } else {
        localStorage.setItem(DELETED_ENTITIES_KEY, nextSerialized);
      }
    } catch {}
  }
}

const PENDING_TOMBSTONES_SYNC_KEY = 'erapor_pending_tombstones_sync_v1';
const PENDING_DOC_DELETES_KEY = 'erapor_pending_doc_deletes_v1';
const TOMBSTONES_REPLACE_MODE_KEY = 'erapor_tombstones_replace_mode_v1';
const JSON_RESTORED_AT_KEY = 'erapor_json_restored_at_v1';

const markTombstonesSyncPending = (): void => {
  try {
    localStorage.setItem(PENDING_TOMBSTONES_SYNC_KEY, 'true');
  } catch {}
};

const clearTombstonesSyncPending = (): void => {
  try {
    localStorage.removeItem(PENDING_TOMBSTONES_SYNC_KEY);
    localStorage.removeItem(TOMBSTONES_REPLACE_MODE_KEY);
  } catch {}
};

export function getJsonRestoredAtMs(): number {
  try {
    const raw = localStorage.getItem(JSON_RESTORED_AT_KEY);
    if (!raw) return 0;
    const ms = Date.parse(raw);
    return Number.isNaN(ms) ? 0 : ms;
  } catch {
    return 0;
  }
}

export function resetTombstonesForJsonRestore(): void {
  inMemoryTombstones = {};
  try {
    localStorage.removeItem(DELETED_ENTITIES_KEY);
    localStorage.removeItem(PENDING_DOC_DELETES_KEY);
    localStorage.setItem(JSON_RESTORED_AT_KEY, new Date().toISOString());
    localStorage.setItem(PENDING_TOMBSTONES_SYNC_KEY, 'true');
    localStorage.setItem(TOMBSTONES_REPLACE_MODE_KEY, 'true');
  } catch {}

  if (!isWriteQuotaExhausted) {
    setDoc(doc(db, 'application_settings', 'tombstones'), {})
      .then(() => {
        clearTombstonesSyncPending();
      })
      .catch(() => {});
  }
}

const getPendingDocDeletesMap = (): Record<string, string[]> => {
  try {
    const raw = localStorage.getItem(PENDING_DOC_DELETES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const queuePendingDocDeletes = (collectionName: string, docIds: string[]): void => {
  if (!collectionName || docIds.length === 0) return;
  try {
    const map = getPendingDocDeletesMap();
    const existing = Array.isArray(map[collectionName]) ? map[collectionName] : [];
    const merged = Array.from(new Set([...existing, ...docIds.filter(Boolean).map(String)]));
    map[collectionName] = merged;
    localStorage.setItem(PENDING_DOC_DELETES_KEY, JSON.stringify(map));
  } catch {}
};

const clearPendingDocDeletes = (collectionName: string, docIds?: string[]): void => {
  if (!collectionName) return;
  try {
    const map = getPendingDocDeletesMap();
    if (!map[collectionName]) return;
    if (!docIds || docIds.length === 0) {
      delete map[collectionName];
    } else {
      const clearSet = new Set(docIds.map(String));
      const remaining = map[collectionName].filter((id) => !clearSet.has(id));
      if (remaining.length === 0) {
        delete map[collectionName];
      } else {
        map[collectionName] = remaining;
      }
    }
    if (Object.keys(map).length === 0) {
      localStorage.removeItem(PENDING_DOC_DELETES_KEY);
    } else {
      localStorage.setItem(PENDING_DOC_DELETES_KEY, JSON.stringify(map));
    }
  } catch {}
};

export function addDeletedEntityId(collectionName: string, id: string): void {
  if (!id) return;
  try {
    const map = getDeletedEntityIds();
    if (!map[collectionName]) {
      map[collectionName] = [];
    }
    const cleanId = String(id);
    if (!map[collectionName].includes(cleanId)) {
      map[collectionName].push(cleanId);
    }
    inMemoryTombstones = map;
    try {
      localStorage.setItem(DELETED_ENTITIES_KEY, JSON.stringify(map));
    } catch {}
    markTombstonesSyncPending();

    if (!isWriteQuotaExhausted) {
      setDoc(
        doc(db, 'application_settings', 'tombstones'),
        { [collectionName]: map[collectionName] },
        { merge: true }
      )
        .then(() => {
          clearTombstonesSyncPending();
        })
        .catch(() => {});
    }
  } catch {}
}

export function isEntityDeleted(collectionName: string, id: string): boolean {
  if (!id) return false;
  try {
    const map = getDeletedEntityIds();
    const list = map[collectionName];
    if (!list) return false;
    const cleanId = String(id);
    return list.includes(cleanId) || list.includes(sanitizeDocId(cleanId));
  } catch {
    return false;
  }
}

export function removeDeletedEntityId(collectionName: string, id: string): void {
  if (!id) return;
  try {
    const map = getDeletedEntityIds();
    if (map[collectionName]) {
      const cleanId = String(id);
      map[collectionName] = map[collectionName].filter(x => x !== cleanId && x !== sanitizeDocId(cleanId));
      inMemoryTombstones = map;
      try {
        localStorage.setItem(DELETED_ENTITIES_KEY, JSON.stringify(map));
      } catch {}
      markTombstonesSyncPending();
      if (!isWriteQuotaExhausted) {
        setDoc(
          doc(db, 'application_settings', 'tombstones'),
          { [collectionName]: map[collectionName] },
          { merge: true }
        )
          .then(() => {
            clearTombstonesSyncPending();
          })
          .catch(() => {});
      }
    }
  } catch {}
}

// Master & operational cache/version tracking to avoid re-reading hundreds/thousands of unchanged docs on boot
const MASTER_SYNCED_AT_KEY = 'erapor_master_synced_at_ms_v1';
const MASTER_VERSION_KEY = 'erapor_master_version_seen_v1';
const SCHOOL_VERSION_KEY = 'erapor_school_version_seen_v1';
const OPERATIONAL_SYNCED_AT_KEY = 'erapor_operational_synced_at_ms_v1';
const OPERATIONAL_VERSION_KEY = 'erapor_operational_version_seen_v1';
const OPERATIONAL_CURSOR_ISO_KEY = 'erapor_operational_cursor_iso_v1';
const SCORES_CLEARED_AT_SEEN_KEY = 'erapor_scores_cleared_at_seen_v1';
const COLLECTION_VERSIONS_SEEN_KEY = 'erapor_collection_versions_seen_v1';
const BOOT_CHECK_AT_KEY = 'erapor_last_boot_check_ms_v1';
const PENDING_MASTER_COLLECTIONS_KEY = 'erapor_pending_master_collections_v1';
const PENDING_SYNC_DOCS_KEY = 'erapor_pending_sync_docs_v1';

function readSeenCollectionVersions(): Record<string, string> {
  try {
    const raw = localStorage.getItem(COLLECTION_VERSIONS_SEEN_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSeenCollectionVersions(patch: Record<string, string>): void {
  try {
    const current = readSeenCollectionVersions();
    const merged = { ...current, ...patch };
    localStorage.setItem(COLLECTION_VERSIONS_SEEN_KEY, JSON.stringify(merged));
  } catch {}
}

export function getLastBootCheckMs(): number | null {
  try {
    const raw = localStorage.getItem(BOOT_CHECK_AT_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function markBootCheckDone(): void {
  try {
    localStorage.setItem(BOOT_CHECK_AT_KEY, String(Date.now()));
  } catch {}
}

let inMemoryPendingSyncDocs: PendingSyncDocsMap | null = null;

export function getPendingSyncDocsMap(): PendingSyncDocsMap {
  if (inMemoryPendingSyncDocs) {
    return inMemoryPendingSyncDocs;
  }
  try {
    const raw = localStorage.getItem(PENDING_SYNC_DOCS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const parsedMap: PendingSyncDocsMap = parsed && typeof parsed === 'object' ? parsed : {};
    inMemoryPendingSyncDocs = parsedMap;
    return parsedMap;
  } catch {
    return {};
  }
}

function savePendingSyncDocsMap(next: PendingSyncDocsMap): void {
  inMemoryPendingSyncDocs = next;
  try {
    if (Object.keys(next).length === 0) {
      localStorage.removeItem(PENDING_SYNC_DOCS_KEY);
    } else {
      localStorage.setItem(PENDING_SYNC_DOCS_KEY, JSON.stringify(next));
    }
  } catch {}
}

export function queuePendingSyncDocs(collectionName: string, docIds: string[]): void {
  const next = mergePendingSyncDocs(getPendingSyncDocsMap(), collectionName, docIds);
  savePendingSyncDocsMap(next);
}

export function clearPendingSyncDocs(collectionName: string, docIds?: string[]): void {
  const next = removePendingSyncDocs(getPendingSyncDocsMap(), collectionName, docIds);
  savePendingSyncDocsMap(next);
}

export function getPendingLocalSyncCount(): number {
  const docCount = countPendingSyncDocs(getPendingSyncDocsMap());
  const deleteMap = getPendingDocDeletesMap();
  const deleteCount = Object.values(deleteMap).reduce(
    (sum, ids) => sum + (Array.isArray(ids) ? ids.length : 0),
    0
  );
  let tombstonePending = 0;
  try {
    if (localStorage.getItem(PENDING_TOMBSTONES_SYNC_KEY) === 'true') tombstonePending = 1;
  } catch {}
  return docCount + deleteCount + tombstonePending;
}

export function hasPendingLocalSyncChanges(): boolean {
  return getPendingLocalSyncCount() > 0 || getPendingMasterCollections().length > 0;
}

export function clearAllPendingSyncQueues(): void {
  inMemoryPendingSyncDocs = {};
  try {
    localStorage.removeItem(PENDING_SYNC_DOCS_KEY);
    localStorage.removeItem(PENDING_DOC_DELETES_KEY);
    localStorage.removeItem(PENDING_TOMBSTONES_SYNC_KEY);
    localStorage.removeItem(TOMBSTONES_REPLACE_MODE_KEY);
    localStorage.removeItem(PENDING_MASTER_COLLECTIONS_KEY);
  } catch {}
}

export function getPendingMasterCollections(): string[] {
  try {
    const raw = localStorage.getItem(PENDING_MASTER_COLLECTIONS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function markPendingMasterCollection(collectionName: string): void {
  if (!collectionName) return;
  try {
    const list = getPendingMasterCollections();
    if (!list.includes(collectionName)) {
      list.push(collectionName);
      localStorage.setItem(PENDING_MASTER_COLLECTIONS_KEY, JSON.stringify(list));
    }
  } catch {}
}

export function clearPendingMasterCollection(collectionName: string): void {
  if (!collectionName) return;
  try {
    const list = getPendingMasterCollections();
    if (list.length === 0) return;
    const filtered = list.filter((c) => c !== collectionName);
    if (filtered.length === 0) {
      localStorage.removeItem(PENDING_MASTER_COLLECTIONS_KEY);
    } else {
      localStorage.setItem(PENDING_MASTER_COLLECTIONS_KEY, JSON.stringify(filtered));
    }
  } catch {}
}

export function hasPendingMasterCollection(collectionName: string): boolean {
  if (!collectionName) return false;
  return getPendingMasterCollections().includes(collectionName);
}

export function clearAllPendingMasterCollections(): void {
  try {
    localStorage.removeItem(PENDING_MASTER_COLLECTIONS_KEY);
  } catch {}
}

export function markRestoredMasterCollectionsPending(): void {
  const allMaster = [
    'schools',
    'teachers',
    'students',
    'classrooms',
    'subjects',
    'curricula',
    'teaching_assignments',
    'users',
    'extracurriculars',
    'description_bank',
    'assessment_policy',
    'academic_years',
    'student_mutations',
    'student_achievements',
    'kokurikuler_projects',
    'kokurikuler_dimensions',
    'kokurikuler_themes'
  ];
  allMaster.forEach((c) => markPendingMasterCollection(c));
}

export async function syncPendingTombstonesAndDeletesDirect(): Promise<number> {
  if (isWriteQuotaExhausted) return 0;
  let syncedOps = 0;

  try {
    await withTimeout(ensureFirebaseAuth(), 8000).catch(() => {});

    const hasPendingTombstones = (() => {
      try {
        return localStorage.getItem(PENDING_TOMBSTONES_SYNC_KEY) === 'true';
      } catch {
        return false;
      }
    })();

    if (hasPendingTombstones) {
      const tombstones = getDeletedEntityIds();
      const isReplaceMode = (() => {
        try {
          return localStorage.getItem(TOMBSTONES_REPLACE_MODE_KEY) === 'true';
        } catch {
          return false;
        }
      })();
      if (isReplaceMode) {
        await withTimeout(
          setDoc(doc(db, 'application_settings', 'tombstones'), cleanForFirestore(tombstones)),
          15000
        );
        syncedOps += 1;
      } else if (Object.keys(tombstones).length > 0) {
        await withTimeout(
          setDoc(doc(db, 'application_settings', 'tombstones'), cleanForFirestore(tombstones), { merge: true }),
          15000
        );
        syncedOps += 1;
      }
      clearTombstonesSyncPending();
    }

    const pendingDeletes = getPendingDocDeletesMap();
    const deleteCollections = Object.keys(pendingDeletes);
    for (const collName of deleteCollections) {
      const ids = Array.isArray(pendingDeletes[collName]) ? pendingDeletes[collName] : [];
      if (ids.length === 0) {
        clearPendingDocDeletes(collName);
        continue;
      }
      const BATCH_SIZE = 350;
      for (let i = 0; i < ids.length; i += BATCH_SIZE) {
        const chunk = ids.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((id) => {
          batch.delete(doc(db, collName, sanitizeDocId(id)));
        });
        await withTimeout(batch.commit(), 20000);
        syncedOps += chunk.length;
      }
      clearPendingDocDeletes(collName, ids);
    }
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message, 'write');
    } else {
      console.warn('syncPendingTombstonesAndDeletesDirect warning:', err?.message || err);
    }
  }

  return syncedOps;
}

let lastAppStateBumpMs = 0;

export function bumpCloudAppStateMeta(options?: {
  masterUpdated?: boolean;
  operationalUpdated?: boolean;
  schoolUpdated?: boolean;
  collections?: string[];
  updatedBy?: string;
}): void {
  const rawCollections = Array.isArray(options?.collections)
    ? options!.collections.map((c) => String(c || '').trim()).filter(Boolean)
    : [];

  let bumpMaster = Boolean(options?.masterUpdated);
  let bumpSchool = Boolean(options?.schoolUpdated);
  let bumpOperational = Boolean(options?.operationalUpdated);
  const trackedCollections: string[] = [];

  if (rawCollections.length > 0) {
    rawCollections.forEach((coll) => {
      const group = classifyCollectionSyncGroup(coll);
      if (group === 'ignored') return;
      trackedCollections.push(coll);
      if (group === 'master') bumpMaster = true;
      else if (group === 'school') bumpSchool = true;
      else if (group === 'operational') bumpOperational = true;
    });
    // If caller only touched ignored collections (e.g. user_profiles, notifications, audit_logs),
    // never bump app_state and never invalidate any device cache.
    if (trackedCollections.length === 0 && !bumpMaster && !bumpSchool && !bumpOperational) {
      return;
    }
  } else if (!bumpMaster && !bumpSchool && !bumpOperational) {
    // Default legacy call with no options bumps operational only (never master)
    bumpOperational = true;
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  try {
    if (bumpOperational) {
      localStorage.setItem(OPERATIONAL_VERSION_KEY, nowIso);
      localStorage.setItem(OPERATIONAL_SYNCED_AT_KEY, String(nowMs));
    }
    if (bumpMaster) {
      localStorage.setItem(MASTER_VERSION_KEY, nowIso);
      localStorage.setItem(MASTER_SYNCED_AT_KEY, String(nowMs));
    }
    if (bumpSchool) {
      localStorage.setItem(SCHOOL_VERSION_KEY, nowIso);
    }
    if (trackedCollections.length > 0) {
      const patch: Record<string, string> = {};
      trackedCollections.forEach((c) => {
        patch[c] = nowIso;
      });
      writeSeenCollectionVersions(patch);
    }
  } catch {}

  if (isWriteQuotaExhausted) return;
  const isPriorityBump = bumpMaster || bumpSchool;
  if (!isPriorityBump && nowMs - lastAppStateBumpMs < 2500) {
    return;
  }
  lastAppStateBumpMs = nowMs;

  const collectionVersionsPatch: Record<string, string> = {};
  trackedCollections.forEach((c) => {
    collectionVersionsPatch[c] = nowIso;
  });

  const payload: Record<string, any> = {
    ...(bumpOperational ? { lastUpdated: nowIso } : {}),
    ...(bumpMaster ? { masterUpdatedAt: nowIso } : {}),
    ...(bumpSchool ? { schoolUpdatedAt: nowIso } : {}),
    ...(trackedCollections.length > 0
      ? {
          collectionVersionsTracking: true,
          collectionVersions: collectionVersionsPatch
        }
      : {}),
    ...(options?.updatedBy ? { lastSyncUser: options.updatedBy } : {})
  };
  setDoc(doc(db, 'application_settings', 'app_state'), payload, { merge: true }).catch(() => {});
}

/**
 * Executes a promise with an enforced timeout so the app never hangs indefinitely
 */
export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number = 15000, fallbackValue?: T): Promise<T> {
  let timeoutId: any;
  const timeoutPromise = new Promise<T>((resolve, reject) => {
    timeoutId = setTimeout(() => {
      if (fallbackValue !== undefined) {
        resolve(fallbackValue);
      } else {
        reject(new Error(`Batas waktu koneksi Firestore terlampaui (${timeoutMs / 1000} detik)`));
      }
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timeoutId);
  }
}

let syncingWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
const SYNCING_WATCHDOG_MS = 45000;

function updateSyncState(patch: Partial<CloudSyncState>) {
  currentSyncState = { ...currentSyncState, ...patch };
  if (syncingWatchdogTimer) {
    clearTimeout(syncingWatchdogTimer);
    syncingWatchdogTimer = null;
  }
  if (currentSyncState.status === 'syncing') {
    syncingWatchdogTimer = setTimeout(() => {
      syncingWatchdogTimer = null;
      if (currentSyncState.status !== 'syncing') return;
      const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      const fallbackStatus: CloudSyncState['status'] =
        isWriteQuotaExhausted || isReadQuotaExhausted
          ? 'quota_exceeded'
          : !browserOnline
          ? 'offline'
          : 'connected';
      updateSyncState({
        status: fallbackStatus,
        quotaExceeded: isWriteQuotaExhausted || isReadQuotaExhausted,
        isOnline: browserOnline,
        message:
          fallbackStatus === 'quota_exceeded'
            ? 'Mode Penyimpanan Lokal Aktif (Batas kuota Cloud harian tercapai - seluruh data aman di browser).'
            : fallbackStatus === 'offline'
            ? 'Koneksi internet terputus. Data tersimpan aman di browser.'
            : 'Koneksi Cloud Firestore aktif.'
      });
    }, SYNCING_WATCHDOG_MS);
  }
  listeners.forEach((listener) => {
    try {
      listener(currentSyncState);
    } catch (e) {
      console.error('Sync listener error', e);
    }
  });
}

export function subscribeToSyncState(listener: SyncStateListener): () => void {
  listeners.add(listener);
  listener(currentSyncState);
  return () => {
    listeners.delete(listener);
  };
}

export let unauthorizedDomainDetected = false;

/**
 * Wait for Firebase Authentication persisted session restoration without overwriting
 * a signed-in Google / Email+Password user with an anonymous session on page refresh.
 */
export async function ensureFirebaseAuth(): Promise<void> {
  try {
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
  } catch (error: any) {
    console.warn('Firebase Auth state note:', error?.message || error);
  }
}

/**
 * Test live connection to Cloud Firestore
 */
export async function testFirestoreConnection(forceCheck: boolean = false): Promise<{
  success: boolean;
  message: string;
  latencyMs?: number;
  quotaExceeded?: boolean;
  readAvailable?: boolean;
  writeQuotaExceeded?: boolean;
  readQuotaExceeded?: boolean;
  permissionDenied?: boolean;
  appState?: Record<string, any>;
}> {
  if (isReadQuotaExhausted && !forceCheck) {
    updateSyncState({
      status: 'quota_exceeded',
      quotaExceeded: true,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      message:
        'Batas kuota baca harian Cloud Firebase tercapai (reset ~15.00 WIB). Mode penyimpanan lokal aktif & aman.'
    });
    return {
      success: false,
      quotaExceeded: true,
      readAvailable: false,
      readQuotaExceeded: true,
      writeQuotaExceeded: isWriteQuotaExhausted,
      message:
        'Batas kuota baca harian Cloud Firebase tercapai (reset ~15.00 WIB). Mode penyimpanan lokal aktif & aman.'
    };
  }

  const start = Date.now();
  try {
    if (forceCheck) {
      isWriteQuotaExhausted = false;
      isReadQuotaExhausted = false;
      await withTimeout(enableNetwork(db), 8000).catch(() => {});
    }
    await withTimeout(ensureFirebaseAuth(), 8000).catch(() => {});

    // Test server reachability with getDocFromServer under strict timeout
    const appStateSnap = await withTimeout(
      getDocFromServer(doc(db, 'application_settings', 'app_state')),
      10000
    );
    const appState = appStateSnap.exists() ? (appStateSnap.data() as Record<string, any>) : undefined;
    const latency = Date.now() - start;
    isReadQuotaExhausted = false;
    try {
      localStorage.removeItem(QUOTA_READ_DATE_KEY);
      if (forceCheck) {
        isWriteQuotaExhausted = false;
        localStorage.removeItem(QUOTA_WRITE_DATE_KEY);
        localStorage.removeItem('erapor_firestore_quota_exhausted');
        localStorage.removeItem('erapor_firestore_quota_date');
        sessionStorage.removeItem('erapor_firestore_quota_exhausted');
      }
    } catch {}

    if (isWriteQuotaExhausted) {
      const msg =
        'Cloud dapat dibaca, namun kuota simpan harian (20K tulis) tercapai hingga ~15.00 WIB. Nilai tetap aman di browser.';
      updateSyncState({
        status: 'quota_exceeded',
        message: msg,
        isOnline: true,
        quotaExceeded: true
      });
      return {
        success: true,
        readAvailable: true,
        writeQuotaExceeded: true,
        quotaExceeded: true,
        message: msg,
        latencyMs: latency,
        appState
      };
    }

    updateSyncState({
      status: 'connected',
      message: `Terhubung ke Cloud Firestore (${latency} ms)`,
      isOnline: true,
      quotaExceeded: false,
      permissionDenied: false
    });
    return {
      success: true,
      readAvailable: true,
      writeQuotaExceeded: false,
      permissionDenied: false,
      message: `Koneksi Cloud Firestore aktif dan stabil (Latensi: ${latency} ms).`,
      latencyMs: latency,
      appState
    };
  } catch (error: any) {
    const latency = Date.now() - start;
    const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const classified = classifyCloudConnectionError(error, browserOnline, isReadQuotaExhausted);

    if (classified.kind === 'quota_exceeded') {
      await markQuotaExceeded(error?.message, 'read');
      return {
        success: false,
        quotaExceeded: true,
        readAvailable: false,
        readQuotaExceeded: true,
        writeQuotaExceeded: isWriteQuotaExhausted,
        permissionDenied: false,
        message: classified.message,
        latencyMs: latency
      };
    }

    if (classified.kind === 'offline_browser' || classified.kind === 'offline_server') {
      updateSyncState({
        status: 'offline',
        quotaExceeded: false,
        permissionDenied: false,
        message: classified.message,
        isOnline: browserOnline
      });
      return {
        success: false,
        readAvailable: false,
        permissionDenied: false,
        message: classified.message,
        latencyMs: latency
      };
    }

    if (classified.kind === 'unauthorized_domain') {
      const currentHost = typeof window !== 'undefined' ? window.location.hostname : 'domain Anda';
      const domainMsg = `Domain '${currentHost}' belum diizinkan di Firebase Console. Tambahkan domain ini di Authentication > Authorized domains.`;
      updateSyncState({
        status: 'error',
        quotaExceeded: false,
        permissionDenied: false,
        message: domainMsg,
        isOnline: browserOnline
      });
      return {
        success: false,
        readAvailable: false,
        permissionDenied: false,
        message: domainMsg,
        latencyMs: latency
      };
    }

    if (classified.kind === 'permission_denied') {
      updateSyncState({
        status: 'error',
        quotaExceeded: false,
        permissionDenied: true,
        message: classified.message,
        isOnline: browserOnline
      });
      return {
        success: false,
        readAvailable: false,
        permissionDenied: true,
        message: classified.message,
        latencyMs: latency
      };
    }

    updateSyncState({
      status: 'error',
      quotaExceeded: false,
      permissionDenied: false,
      message: classified.message,
      isOnline: browserOnline
    });
    return {
      success: false,
      readAvailable: false,
      permissionDenied: false,
      message: classified.message,
      latencyMs: latency
    };
  }
}

function cleanForFirestore<T>(data: T): T {
  return JSON.parse(JSON.stringify(data));
}

/**
 * Sync entire AppDatabase to Cloud Firestore with progress callbacks
 */
export async function syncAllToFirestore(
  dbData: AppDatabase,
  user?: User,
  onProgress?: (msg: string) => void
): Promise<{ success: boolean; count: number; error?: string; quotaExceeded?: boolean }> {
  // If cloud write quota is exhausted, immediately return with local persistence confirmation without throwing
  if (isWriteQuotaExhausted) {
    updateSyncState({
      status: 'quota_exceeded',
      quotaExceeded: true,
      message: 'Penyimpanan Lokal Aktif (Batas kuota tulis Cloud Firebase tercapai - data aman 100% di browser).'
    });
    return {
      success: true,
      count: 0,
      quotaExceeded: true,
      error: 'Batas kuota harian Firestore tercapai. Data tersimpan aman di penyimpanan lokal browser.'
    };
  }

  try {
    await withTimeout(ensureFirebaseAuth(), 8000).catch(() => {});
    updateSyncState({ status: 'syncing', message: 'Menyimpan pembaruan ke Cloud Firebase...' });

    let totalCount = 0;

    // Helper to safely commit items in batches under Firestore's 500 limit with timeout protection
    const commitInBatches = async (
      items: { ref: any; data: any }[],
      taskName: string,
      merge = true
    ) => {
      const BATCH_SIZE = 350; // Well below 500 limit for speed and safety
      for (let i = 0; i < items.length; i += BATCH_SIZE) {
        const chunk = items.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        chunk.forEach(op => {
          if (merge) {
            batch.set(op.ref, cleanForFirestore(op.data), { merge: true });
          } else {
            batch.set(op.ref, cleanForFirestore(op.data));
          }
        });
        await withTimeout(batch.commit(), 20000);
        totalCount += chunk.length;
        onProgress?.(`${taskName} (${Math.min(i + chunk.length, items.length)}/${items.length})...`);
      }
    };

    // 0. Selective prune: ONLY read & prune master collections that actually have pending deletes.
    // Avoids 5 full collection getDocs() scans when no master documents were deleted.
    const collectionsToPrune = getMasterCollectionsToPrune(getPendingDocDeletesMap());
    if (collectionsToPrune.length > 0) {
      try {
        const localIdMap: Record<string, Set<string>> = {
          teachers: new Set(dbData.teachers.map((t) => sanitizeDocId(t.id))),
          students: new Set(dbData.students.map((s) => sanitizeDocId(s.id))),
          classrooms: new Set(dbData.classrooms.map((c) => sanitizeDocId(c.id))),
          subjects: new Set(dbData.subjects.map((s) => sanitizeDocId(s.id))),
          assessments: new Set(dbData.learningObjectives.map((tp) => sanitizeDocId(tp.id)))
        };

        const pruneSnaps = await Promise.all(
          collectionsToPrune.map(async (collName) => ({
            collName,
            snap: await getDocs(collection(db, collName))
          }))
        );

        const pruneBatch = writeBatch(db);
        let pruneCount = 0;

        pruneSnaps.forEach(({ collName, snap }) => {
          const localIds = localIdMap[collName];
          snap.docs.forEach((docSnap) => {
            const isDeleted =
              collName === 'assessments'
                ? isEntityDeleted('assessments', docSnap.id) ||
                  isEntityDeleted('learningObjectives', docSnap.id)
                : isEntityDeleted(collName, docSnap.id);
            if (!localIds.has(docSnap.id) || isDeleted) {
              pruneBatch.delete(docSnap.ref);
              pruneCount++;
            }
          });
        });

        if (pruneCount > 0) {
          onProgress?.(`Membersihkan ${pruneCount} data terhapus di Cloud...`);
          await withTimeout(pruneBatch.commit(), 15000);
        }
      } catch (pruneErr) {
        console.warn('Prune master docs note (non-fatal):', pruneErr);
      }
    }

    // 1. School profile (1 doc)
    onProgress?.('Menyimpan profil & identitas sekolah (1/5)...');
    await withTimeout(setDoc(doc(db, 'schools', 'smpn1rangsang'), cleanForFirestore(dbData.schoolProfile), { merge: true }), 15000);
    totalCount += 1;

    // 2. Master Structure (Students, Teachers, Classrooms, Subjects, Curricula, TPs, Assignments)
    onProgress?.('Menyiapkan data siswa, guru, rombel, dan mapel (2/5)...');
    const masterOps: { ref: any; data: any }[] = [];

    dbData.students.forEach((s) => {
      if (!isEntityDeleted('students', s.id)) {
        masterOps.push({ ref: doc(db, 'students', sanitizeDocId(s.id)), data: s });
      }
    });
    dbData.teachers.forEach((t) => {
      if (!isEntityDeleted('teachers', t.id)) {
        masterOps.push({ ref: doc(db, 'teachers', sanitizeDocId(t.id)), data: t });
      }
    });
    dbData.classrooms.forEach((c) => {
      if (!isEntityDeleted('classrooms', c.id)) {
        masterOps.push({ ref: doc(db, 'classrooms', sanitizeDocId(c.id)), data: c });
      }
    });
    dbData.subjects.forEach((sub) => {
      if (!isEntityDeleted('subjects', sub.id)) {
        masterOps.push({ ref: doc(db, 'subjects', sanitizeDocId(sub.id)), data: sub });
      }
    });
    dbData.curricula.forEach((cur) => {
      masterOps.push({ ref: doc(db, 'curricula', sanitizeDocId(cur.id)), data: cur });
    });
    dbData.learningObjectives.forEach((tp) => {
      if (!isEntityDeleted('assessments', tp.id) && !isEntityDeleted('learningObjectives', tp.id)) {
        masterOps.push({ ref: doc(db, 'assessments', sanitizeDocId(tp.id)), data: tp });
      }
    });
    if (dbData.teachingAssignments) {
      dbData.teachingAssignments.forEach((ta) => {
        if (!isEntityDeleted('teaching_assignments', ta.id)) {
          masterOps.push({ ref: doc(db, 'teaching_assignments', sanitizeDocId(ta.id)), data: ta });
        }
      });
    }

    await commitInBatches(masterOps, 'Mengunggah struktur master');

    // 3. Scores & Kurikulum Merdeka 2025 Assessments
    onProgress?.('Menyimpan data penilaian & capaian siswa (3/5)...');
    const scoreOps: { ref: any; data: any }[] = [];
    const assessmentOps: { ref: any; data: any }[] = [];

    dbData.scores.forEach((sc) => {
      scoreOps.push({ ref: doc(db, 'assessment_scores', sanitizeDocId(sc.id)), data: sc });
    });
    (dbData.learningChapters || []).forEach((ch) => {
      if (!isEntityDeleted('summative_chapters', ch.id) && !isEntityDeleted('learningChapters', ch.id)) {
        assessmentOps.push({ ref: doc(db, 'summative_chapters', sanitizeDocId(ch.id)), data: ch });
      }
    });
    (dbData.summativePlans || []).forEach((pl) => {
      if (!isEntityDeleted('summative_plans', pl.id) && !isEntityDeleted('summativePlans', pl.id)) {
        assessmentOps.push({ ref: doc(db, 'summative_plans', sanitizeDocId(pl.id)), data: pl });
      }
    });
    dbData.formativeAssessments.forEach((fa) => {
      if (!isEntityDeleted('formative_assessments', fa.id)) {
        assessmentOps.push({ ref: doc(db, 'formative_assessments', sanitizeDocId(fa.id)), data: fa });
      }
    });
    dbData.summativeAssessments.forEach((sa) => {
      if (!isEntityDeleted('summative_assessments', sa.id)) {
        assessmentOps.push({ ref: doc(db, 'summative_assessments', sanitizeDocId(sa.id)), data: sa });
      }
    });
    dbData.kktpConfigs.forEach((kc) => {
      assessmentOps.push({ ref: doc(db, 'kktp_configs', sanitizeDocId(kc.id)), data: kc });
    });
    dbData.finalScoreConfigs.forEach((fsc) => {
      assessmentOps.push({ ref: doc(db, 'final_score_configs', sanitizeDocId(`${fsc.subjectId}_${fsc.classId}`)), data: fsc });
    });

    await commitInBatches(scoreOps, 'Mengunggah nilai siswa', false);
    await commitInBatches(assessmentOps, 'Mengunggah data penilaian');

    // 4. Attendance, Homeroom Notes, Extracurriculars, Users
    onProgress?.('Menyimpan absensi, ekstrakurikuler, dan catatan rapor (4/5)...');
    const reportOps: { ref: any; data: any }[] = [];

    dbData.attendance.forEach((att) => {
      reportOps.push({ ref: doc(db, 'attendance', sanitizeDocId(att.id)), data: att });
    });
    dbData.homeroomNotes.forEach((hn) => {
      reportOps.push({ ref: doc(db, 'homeroom_notes', sanitizeDocId(hn.id)), data: hn });
    });
    dbData.extracurriculars.forEach((e) => {
      reportOps.push({ ref: doc(db, 'extracurriculars', sanitizeDocId(e.id)), data: e });
    });
    dbData.studentExtracurriculars.forEach((se) => {
      if (!isEntityDeleted('student_extracurriculars', se.id)) {
        reportOps.push({ ref: doc(db, 'student_extracurriculars', sanitizeDocId(se.id)), data: se });
      }
    });
    dbData.users.forEach((u) => {
      if (!isEntityDeleted('users', u.id)) {
        reportOps.push({ ref: doc(db, 'users', sanitizeDocId(u.id)), data: u });
        reportOps.push({
          ref: doc(db, 'user_profiles', sanitizeDocId(u.id)),
          data: sanitizeUserForPublicProfile(u)
        });
      }
    });
    if (dbData.academicYears) {
      dbData.academicYears.forEach((ay) => {
        reportOps.push({ ref: doc(db, 'academic_years', sanitizeDocId(ay.id)), data: ay });
      });
    }
    if (dbData.studentMutations) {
      dbData.studentMutations.forEach((sm) => {
        reportOps.push({ ref: doc(db, 'student_mutations', sanitizeDocId(sm.id)), data: sm });
      });
    }
    if (dbData.studentAchievements) {
      dbData.studentAchievements.forEach((sa) => {
        reportOps.push({ ref: doc(db, 'student_achievements', sanitizeDocId(sa.id)), data: sa });
      });
    }
    if (dbData.kokurikulerProjects) {
      dbData.kokurikulerProjects.forEach((kp) => {
        reportOps.push({ ref: doc(db, 'kokurikuler_projects', sanitizeDocId(kp.id)), data: kp });
      });
    }
    if (dbData.kokurikulerDimensions) {
      dbData.kokurikulerDimensions.forEach((kd) => {
        reportOps.push({ ref: doc(db, 'kokurikuler_dimensions', sanitizeDocId(kd.id)), data: kd });
      });
    }
    if (dbData.kokurikulerThemes) {
      dbData.kokurikulerThemes.forEach((kt) => {
        reportOps.push({ ref: doc(db, 'kokurikuler_themes', sanitizeDocId(kt.id)), data: kt });
      });
    }
    if (dbData.kokurikulerGroups) {
      dbData.kokurikulerGroups.forEach((kg) => {
        if (!isEntityDeleted('kokurikulerGroups', kg.id)) {
          reportOps.push({ ref: doc(db, 'kokurikuler_groups', sanitizeDocId(kg.id)), data: kg });
        }
      });
    }
    if (dbData.kokurikulerActivities) {
      dbData.kokurikulerActivities.forEach((ka) => {
        if (!isEntityDeleted('kokurikulerActivities', ka.id)) {
          reportOps.push({ ref: doc(db, 'kokurikuler_activities', sanitizeDocId(ka.id)), data: ka });
        }
      });
    }
    if (dbData.kokurikulerScores) {
      dbData.kokurikulerScores.forEach((ks) => {
        reportOps.push({ ref: doc(db, 'kokurikuler_scores', sanitizeDocId(ks.id)), data: ks });
      });
    }
    if (dbData.kokurikulerDescriptions) {
      dbData.kokurikulerDescriptions.forEach((kd) => {
        reportOps.push({ ref: doc(db, 'kokurikuler_descriptions', sanitizeDocId(kd.id)), data: kd });
      });
    }

    await commitInBatches(reportOps, 'Mengunggah data rapor & administrasi akademik');

    // 5. Master App State Metadata + Description Bank & Assessment Policy (5/5)
    onProgress?.('Menyelesaikan metadata status, bank deskripsi, & kebijakan nilai (5/5)...');
    const nowIso = new Date().toISOString();
    const nowTimeStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    await withTimeout(
      setDoc(
        doc(db, 'application_settings', 'app_state'),
        {
          lastUpdated: nowIso,
          masterUpdatedAt: nowIso,
          schoolUpdatedAt: nowIso,
          lastSyncDisplay: nowTimeStr,
          lastSyncUser: user?.name || 'Administrator',
          activeAcademicYear: dbData.schoolProfile.activeAcademicYear,
          activeSemester: dbData.schoolProfile.activeSemester,
          totalStudents: dbData.students.length,
          totalTeachers: dbData.teachers.length
        },
        { merge: true }
      ),
      15000
    );
    try {
      localStorage.setItem(MASTER_VERSION_KEY, nowIso);
      localStorage.setItem(MASTER_SYNCED_AT_KEY, String(Date.now()));
      localStorage.setItem(SCHOOL_VERSION_KEY, nowIso);
      localStorage.setItem(OPERATIONAL_VERSION_KEY, nowIso);
      localStorage.setItem(OPERATIONAL_SYNCED_AT_KEY, String(Date.now()));
      localStorage.setItem(OPERATIONAL_CURSOR_ISO_KEY, nowIso);
      markBootCheckDone();
      clearAllPendingSyncQueues();
    } catch {}
    if (Array.isArray(dbData.descriptionBank) && dbData.descriptionBank.length > 0) {
      await withTimeout(
        setDoc(
          doc(db, 'application_settings', 'description_bank'),
          cleanForFirestore({
            items: dbData.descriptionBank,
            updatedAt: new Date().toISOString(),
            updatedBy: user?.name || 'Administrator'
          }),
          { merge: true }
        ),
        15000
      );
    }
    if (dbData.assessmentPolicy) {
      await withTimeout(
        setDoc(
          doc(db, 'application_settings', 'assessment_policy'),
          cleanForFirestore(dbData.assessmentPolicy),
          { merge: true }
        ),
        15000
      );
    }
    if (Array.isArray(dbData.dailyAssessments) && dbData.dailyAssessments.length > 0) {
      const phOps = dbData.dailyAssessments
        .filter((rec) => rec && rec.id && !isEntityDeleted('daily_assessments', rec.id))
        .map((rec) => ({
          ref: doc(db, 'application_settings', sanitizeDocId(rec.id)),
          data: { ...rec, docType: 'penilaian_harian' as const }
        }));
      await commitInBatches(phOps, 'Mengunggah data Penilaian Harian', false);
    }
    if (Array.isArray(dbData.graduationSnapshots) && dbData.graduationSnapshots.length > 0) {
      const snapOps = dbData.graduationSnapshots
        .filter((rec) => rec && rec.id)
        .map((rec) => ({
          ref: doc(db, 'application_settings', sanitizeDocId(rec.id)),
          data: { ...rec, docType: 'graduation_snapshot' as const }
        }));
      await commitInBatches(snapOps, 'Mengunggah snapshot arsip kelulusan', false);
    }
    totalCount += 1;

    updateSyncState({
      status: 'synced',
      lastSyncTime: nowTimeStr,
      message: `Semua data tersinkronisasi di Cloud Firestore (${nowTimeStr})`
    });

    return { success: true, count: totalCount };
  } catch (err: any) {
    const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const classified = classifyCloudConnectionError(err, browserOnline, isWriteQuotaExhausted);
    if (classified.kind === 'quota_exceeded') {
      await markQuotaExceeded(err?.message, 'write');
      return {
        success: true,
        count: 0,
        quotaExceeded: true,
        error: classified.message
      };
    }
    console.warn('Notice in syncAllToFirestore:', err?.message || err);
    updateSyncState({
      status: classified.kind === 'offline_browser' || classified.kind === 'offline_server' ? 'offline' : 'error',
      quotaExceeded: false,
      isOnline: browserOnline,
      message: classified.message
    });
    return { success: false, count: 0, error: classified.message };
  }
}

/**
 * Specifically wipes master data collections from Cloud Firestore.
 * Used during a partial purge to ensure cloud data doesn't "restore" deleted local data.
 */
export async function wipeFirestoreMasterCollections(): Promise<void> {
  if (isWriteQuotaExhausted) return;
  try {
    await ensureFirebaseAuth();
    updateSyncState({ status: 'syncing', message: 'Membersihkan data master di Cloud Firestore...' });

    const collectionsToWipe = [
      'students',
      'teachers',
      'assessment_scores',
      'attendance',
      'homeroom_notes',
      'student_extracurriculars',
      'users' // we wipe users, the syncAllToFirestore will re-add admin/kepsek from current state
    ];

    for (const collName of collectionsToWipe) {
      const snap = await getDocs(collection(db, collName));
      if (snap.empty) continue;

      const BATCH_SIZE = 350;
      for (let i = 0; i < snap.docs.length; i += BATCH_SIZE) {
        const chunk = snap.docs.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((docSnap) => {
          batch.delete(docSnap.ref);
        });
        await withTimeout(batch.commit(), 20000);
      }
    }
    
    updateSyncState({ status: 'connected', message: 'Cloud master data dibersihkan.' });
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message);
      return;
    }
    const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    updateSyncState({
      status: browserOnline ? 'error' : 'offline',
      isOnline: browserOnline,
      message: err?.message || 'Gagal membersihkan data master di Cloud Firestore.'
    });
    console.error('Failed to wipe firestore collections:', err);
    throw err;
  }
}

export interface WipeScoresCloudOptions {
  clearIntracurricularScores?: boolean;
  clearChaptersAndPlans?: boolean;
  clearHomeroomAndAttendance?: boolean;
  clearKokurikulerScores?: boolean;
  updatedPolicy?: AssessmentPolicyConfig;
  clearedBy?: string;
}

export interface WipeScoresCloudResult {
  success: boolean;
  deletedCount: number;
  quotaExceeded?: boolean;
  warnings?: string[];
  error?: string;
}

/**
 * Wipes ONLY score, assessment, chapter/plan, attendance, homeroom note, extracurricular score,
 * and kokurikuler score/description collections in Cloud Firestore (in <= 350 doc chunks)
 * while strictly preserving all master data (students, teachers, classrooms, subjects, TP/CP,
 * teaching assignments, users, and school profile).
 */
export async function wipeFirestoreScoresCollections(
  options: WipeScoresCloudOptions = {},
  onProgress?: (msg: string) => void
): Promise<WipeScoresCloudResult> {
  if (isWriteQuotaExhausted) {
    return {
      success: false,
      deletedCount: 0,
      quotaExceeded: true,
      error:
        'Batas kuota harian Cloud Firebase tercapai. Nilai lokal sudah dikosongkan; ulangi pembersihan Cloud saat kuota pulih.'
    };
  }

  const {
    clearIntracurricularScores = true,
    clearChaptersAndPlans = true,
    clearHomeroomAndAttendance = true,
    clearKokurikulerScores = true,
    updatedPolicy,
    clearedBy = 'Administrator'
  } = options;

  let deletedCount = 0;
  const warnings: string[] = [];

  try {
    await ensureFirebaseAuth();
    updateSyncState({ status: 'syncing', message: 'Membersihkan seluruh nilai lama di Cloud Firestore...' });

    const collectionsToWipe: string[] = [
      ...(clearIntracurricularScores
        ? [
            'assessment_scores',
            'formative_assessments',
            'summative_assessments',
            'final_score_configs',
            'notifications'
          ]
        : []),
      ...(clearChaptersAndPlans ? ['summative_chapters', 'summative_plans'] : []),
      ...(clearHomeroomAndAttendance ? ['attendance', 'homeroom_notes', 'student_extracurriculars'] : []),
      ...(clearKokurikulerScores ? ['kokurikuler_scores', 'kokurikuler_descriptions'] : [])
    ];

    for (const collName of collectionsToWipe) {
      onProgress?.(`Membersihkan data ${collName} di Cloud Firestore...`);
      let snap;
      try {
        snap = await withTimeout(getDocs(collection(db, collName)), 20000);
      } catch (readErr: any) {
        if (isQuotaExceededError(readErr)) {
          await markQuotaExceeded(readErr?.message);
          return {
            success: false,
            deletedCount,
            quotaExceeded: true,
            warnings,
            error: 'Batas kuota harian Cloud Firebase tercapai saat membaca koleksi nilai.'
          };
        }
        const code = String(readErr?.code || '').toLowerCase();
        const msg = String(readErr?.message || '').toLowerCase();
        if (collName === 'summative_plans' && (code.includes('permission-denied') || msg.includes('permission'))) {
          continue;
        }
        warnings.push(`Koleksi ${collName} dilewati (${readErr?.message || 'gagal membaca'}).`);
        continue;
      }

      if (!snap || snap.empty) continue;

      const BATCH_SIZE = 350;
      for (let i = 0; i < snap.docs.length; i += BATCH_SIZE) {
        const chunk = snap.docs.slice(i, i + BATCH_SIZE);
        try {
          const batch = writeBatch(db);
          chunk.forEach((docSnap) => {
            batch.delete(docSnap.ref);
          });
          await withTimeout(batch.commit(), 20000);
          deletedCount += chunk.length;
        } catch (batchErr: any) {
          if (isQuotaExceededError(batchErr)) {
            await markQuotaExceeded(batchErr?.message);
            return {
              success: false,
              deletedCount,
              quotaExceeded: true,
              warnings,
              error: 'Batas kuota harian Cloud Firebase tercapai saat menghapus nilai.'
            };
          }
          let skippedLocked = 0;
          for (const docSnap of chunk) {
            try {
              await withTimeout(deleteDoc(docSnap.ref), 10000);
              deletedCount += 1;
            } catch (docErr: any) {
              if (isQuotaExceededError(docErr)) {
                await markQuotaExceeded(docErr?.message);
                return {
                  success: false,
                  deletedCount,
                  quotaExceeded: true,
                  warnings,
                  error: 'Batas kuota harian Cloud Firebase tercapai saat menghapus nilai.'
                };
              }
              skippedLocked += 1;
            }
          }
          if (skippedLocked > 0) {
            warnings.push(`${skippedLocked} dokumen pada ${collName} terkunci dan tidak dapat dihapus.`);
          }
        }
      }
    }

    if (clearIntracurricularScores) {
      try {
        const phSnap = await withTimeout(
          getDocs(query(collection(db, 'application_settings'), where('docType', '==', 'penilaian_harian'))),
          15000
        );
        if (!phSnap.empty) {
          const phBatch = writeBatch(db);
          phSnap.docs.forEach((docSnap) => phBatch.delete(docSnap.ref));
          await withTimeout(phBatch.commit(), 15000);
          deletedCount += phSnap.docs.length;
        }
      } catch {
        // Non-fatal if index or collection empty
      }
    }

    // Clear stale score/chapter tombstones so deleted IDs don't bloat tombstones doc
    const wipedTombstoneKeys = [
      ...(clearIntracurricularScores
        ? ['formative_assessments', 'summative_assessments', 'assessment_scores']
        : []),
      ...(clearChaptersAndPlans
        ? ['summative_chapters', 'learningChapters', 'summative_plans', 'summativePlans']
        : []),
      ...(clearHomeroomAndAttendance ? ['student_extracurriculars'] : [])
    ];
    if (wipedTombstoneKeys.length > 0) {
      const currentTombstones = getDeletedEntityIds();
      const patch: Record<string, string[]> = {};
      wipedTombstoneKeys.forEach((k) => {
        currentTombstones[k] = [];
        patch[k] = [];
      });
      inMemoryTombstones = currentTombstones;
      try {
        localStorage.setItem(DELETED_ENTITIES_KEY, JSON.stringify(currentTombstones));
      } catch {}
      await setDoc(doc(db, 'application_settings', 'tombstones'), patch, { merge: true }).catch(() => {});
    }

    const nowIso = new Date().toISOString();
    await withTimeout(
      setDoc(
        doc(db, 'application_settings', 'assessment_policy'),
        cleanForFirestore(
          updatedPolicy || {
            scoresClearedAt: nowIso,
            scoresClearedBy: clearedBy,
            updatedAt: nowIso,
            updatedBy: clearedBy
          }
        ),
        { merge: true }
      ),
      15000
    );

    await withTimeout(
      setDoc(
        doc(db, 'application_settings', 'app_state'),
        {
          lastUpdated: nowIso,
          scoresClearedAt: nowIso,
          scoresClearedBy: clearedBy
        },
        { merge: true }
      ),
      15000
    ).catch(() => {});

    try {
      localStorage.removeItem(OPERATIONAL_CURSOR_ISO_KEY);
      localStorage.setItem(SCORES_CLEARED_AT_SEEN_KEY, nowIso);
      const scoreCollectionsToClear = [
        ...(clearIntracurricularScores
          ? [
              'assessment_scores',
              'formative_assessments',
              'summative_assessments',
              'daily_assessments',
              'final_score_configs',
              'notifications'
            ]
          : []),
        ...(clearChaptersAndPlans ? ['summative_chapters', 'summative_plans'] : []),
        ...(clearHomeroomAndAttendance ? ['attendance', 'homeroom_notes', 'student_extracurriculars'] : []),
        ...(clearKokurikulerScores ? ['kokurikuler_scores', 'kokurikuler_descriptions'] : [])
      ];
      scoreCollectionsToClear.forEach((c) => clearPendingSyncDocs(c));
    } catch {}

    const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    updateSyncState({
      status: 'synced',
      lastSyncTime: nowStr,
      message: `Seluruh nilai lama berhasil dikosongkan (${deletedCount} dokumen cloud dihapus).`
    });

    return {
      success: true,
      deletedCount,
      warnings: warnings.length > 0 ? warnings : undefined
    };
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message);
      return {
        success: false,
        deletedCount,
        quotaExceeded: true,
        warnings,
        error: 'Batas kuota harian Cloud Firebase tercapai.'
      };
    }
    const errMsg = err?.message || String(err);
    updateSyncState({
      status: 'error',
      message: `Gagal membersihkan nilai lama di Cloud: ${errMsg}`
    });
    return {
      success: false,
      deletedCount,
      warnings: warnings.length > 0 ? warnings : undefined,
      error: errMsg
    };
  }
}

export interface FetchFromFirestoreResult {
  status: 'success' | 'empty' | 'quota_exceeded' | 'offline' | 'error';
  data: Partial<AppDatabase> | null;
  fromCache?: boolean;
  skippedUpToDate?: boolean;
  incrementalOperational?: boolean;
  incrementalSinceIso?: string;
  message?: string;
}

type SafeQueryRes<T> = { ok: true; value: T } | { ok: false; err: any };

async function safeQuery<T>(promise: Promise<T>): Promise<SafeQueryRes<T>> {
  try {
    const value = await promise;
    return { ok: true, value };
  } catch (err) {
    return { ok: false, err };
  }
}

/**
 * Fallback reader that retrieves the latest persisted Cloud snapshot from
 * Firestore's IndexedDB cache when the network is offline or read-quota limited.
 */
export async function fetchFromFirestoreCacheOnly(): Promise<Partial<AppDatabase> | null> {
  try {
    const [
      schoolDoc,
      studentsSnap,
      teachersSnap,
      classroomsSnap,
      subjectsSnap,
      curriculaSnap,
      usersSnap,
      teachingAssignmentsSnap,
      scoresSnap,
      attendanceSnap,
      notesSnap,
      ekskulSnap,
      studentEkskulSnap,
      tpsSnap,
      formativeSnap,
      summativeSnap,
      kktpSnap,
      finalConfigSnap,
      chaptersSnap,
      summativePlansSnap,
      assessmentPolicyDoc,
      descriptionBankDoc,
      dailyAssessmentsSnap,
      graduationSnapshotsSnap,
      kokurikulerGroupsSnap,
      kokurikulerActivitiesSnap,
      kokurikulerScoresSnap,
      kokurikulerDescriptionsSnap,
      academicYearsSnap,
      studentMutationsSnap,
      studentAchievementsSnap,
      kokurikulerProjectsSnap
    ] = await Promise.all([
      getDocFromCache(doc(db, 'schools', 'smpn1rangsang')).catch(() => null),
      getDocsFromCache(collection(db, 'students')).catch(() => null),
      getDocsFromCache(collection(db, 'teachers')).catch(() => null),
      getDocsFromCache(collection(db, 'classrooms')).catch(() => null),
      getDocsFromCache(collection(db, 'subjects')).catch(() => null),
      getDocsFromCache(collection(db, 'curricula')).catch(() => null),
      getDocsFromCache(collection(db, 'users')).catch(() => null),
      getDocsFromCache(collection(db, 'teaching_assignments')).catch(() => null),
      getDocsFromCache(collection(db, 'assessment_scores')).catch(() => null),
      getDocsFromCache(collection(db, 'attendance')).catch(() => null),
      getDocsFromCache(collection(db, 'homeroom_notes')).catch(() => null),
      getDocsFromCache(collection(db, 'extracurriculars')).catch(() => null),
      getDocsFromCache(collection(db, 'student_extracurriculars')).catch(() => null),
      getDocsFromCache(collection(db, 'assessments')).catch(() => null),
      getDocsFromCache(collection(db, 'formative_assessments')).catch(() => null),
      getDocsFromCache(collection(db, 'summative_assessments')).catch(() => null),
      getDocsFromCache(collection(db, 'kktp_configs')).catch(() => null),
      getDocsFromCache(collection(db, 'final_score_configs')).catch(() => null),
      getDocsFromCache(collection(db, 'summative_chapters')).catch(() => null),
      getDocsFromCache(collection(db, 'summative_plans')).catch(() => null),
      getDocFromCache(doc(db, 'application_settings', 'assessment_policy')).catch(() => null),
      getDocFromCache(doc(db, 'application_settings', 'description_bank')).catch(() => null),
      getDocsFromCache(query(collection(db, 'application_settings'), where('docType', '==', 'penilaian_harian'))).catch(() => null),
      getDocsFromCache(query(collection(db, 'application_settings'), where('docType', '==', 'graduation_snapshot'))).catch(() => null),
      getDocsFromCache(collection(db, 'kokurikuler_groups')).catch(() => null),
      getDocsFromCache(collection(db, 'kokurikuler_activities')).catch(() => null),
      getDocsFromCache(collection(db, 'kokurikuler_scores')).catch(() => null),
      getDocsFromCache(collection(db, 'kokurikuler_descriptions')).catch(() => null),
      getDocsFromCache(collection(db, 'academic_years')).catch(() => null),
      getDocsFromCache(collection(db, 'student_mutations')).catch(() => null),
      getDocsFromCache(collection(db, 'student_achievements')).catch(() => null),
      getDocsFromCache(collection(db, 'kokurikuler_projects')).catch(() => null)
    ]);

    const hasCachedScores =
      (scoresSnap && !scoresSnap.empty) ||
      (formativeSnap && !formativeSnap.empty) ||
      (summativeSnap && !summativeSnap.empty) ||
      (dailyAssessmentsSnap && !dailyAssessmentsSnap.empty) ||
      (kokurikulerScoresSnap && !kokurikulerScoresSnap.empty);

    const hasCachedCore =
      (schoolDoc && schoolDoc.exists()) ||
      (studentsSnap && !studentsSnap.empty) ||
      hasCachedScores;

    if (!hasCachedCore) return null;

    const descriptionBankData =
      descriptionBankDoc && descriptionBankDoc.exists()
        ? (descriptionBankDoc.data()?.items as SubjectDescriptionBank[] | undefined)
        : undefined;
    const assessmentPolicyData =
      assessmentPolicyDoc && assessmentPolicyDoc.exists()
        ? (assessmentPolicyDoc.data() as AssessmentPolicyConfig | undefined)
        : undefined;

    return {
      ...(schoolDoc && schoolDoc.exists() ? { schoolProfile: schoolDoc.data() as SchoolProfile } : {}),
      ...(studentsSnap && !studentsSnap.empty ? { students: studentsSnap.docs.map((d) => d.data() as Student) } : {}),
      ...(teachersSnap && !teachersSnap.empty ? { teachers: teachersSnap.docs.map((d) => d.data() as Teacher) } : {}),
      ...(classroomsSnap && !classroomsSnap.empty
        ? { classrooms: sortClassrooms(classroomsSnap.docs.map((d) => d.data() as Classroom)) }
        : {}),
      ...(subjectsSnap && !subjectsSnap.empty ? { subjects: subjectsSnap.docs.map((d) => d.data() as Subject) } : {}),
      ...(curriculaSnap && !curriculaSnap.empty ? { curricula: curriculaSnap.docs.map((d) => d.data() as Curriculum) } : {}),
      ...(usersSnap && !usersSnap.empty ? { users: usersSnap.docs.map((d) => d.data() as User) } : {}),
      ...(teachingAssignmentsSnap && !teachingAssignmentsSnap.empty
        ? { teachingAssignments: teachingAssignmentsSnap.docs.map((d) => d.data() as TeachingAssignment) }
        : {}),
      ...(scoresSnap && !scoresSnap.empty ? { scores: scoresSnap.docs.map((d) => d.data() as AssessmentScore) } : {}),
      ...(attendanceSnap && !attendanceSnap.empty
        ? { attendance: attendanceSnap.docs.map((d) => d.data() as Attendance) }
        : {}),
      ...(notesSnap && !notesSnap.empty ? { homeroomNotes: notesSnap.docs.map((d) => d.data() as HomeroomNote) } : {}),
      ...(ekskulSnap && !ekskulSnap.empty
        ? { extracurriculars: ekskulSnap.docs.map((d) => d.data() as Extracurricular) }
        : {}),
      ...(studentEkskulSnap && !studentEkskulSnap.empty
        ? { studentExtracurriculars: studentEkskulSnap.docs.map((d) => d.data() as StudentExtracurricular) }
        : {}),
      ...(tpsSnap && !tpsSnap.empty ? { learningObjectives: tpsSnap.docs.map((d) => d.data() as LearningObjective) } : {}),
      ...(chaptersSnap && !chaptersSnap.empty
        ? { learningChapters: chaptersSnap.docs.map((d) => d.data() as LearningChapter) }
        : {}),
      ...(summativePlansSnap && !summativePlansSnap.empty
        ? { summativePlans: summativePlansSnap.docs.map((d) => d.data() as SummativeAssessmentPlan) }
        : {}),
      ...(formativeSnap && !formativeSnap.empty
        ? { formativeAssessments: formativeSnap.docs.map((d) => d.data() as FormativeAssessment) }
        : {}),
      ...(summativeSnap && !summativeSnap.empty
        ? { summativeAssessments: summativeSnap.docs.map((d) => d.data() as SummativeAssessment) }
        : {}),
      ...(kktpSnap && !kktpSnap.empty ? { kktpConfigs: kktpSnap.docs.map((d) => d.data() as KKTPConfig) } : {}),
      ...(finalConfigSnap && !finalConfigSnap.empty
        ? { finalScoreConfigs: finalConfigSnap.docs.map((d) => d.data() as SubjectFinalScoreConfig) }
        : {}),
      ...(Array.isArray(descriptionBankData) && descriptionBankData.length > 0
        ? { descriptionBank: mergeDescriptionBankWithDefaults(descriptionBankData) }
        : {}),
      ...(assessmentPolicyData ? { assessmentPolicy: normalizeAssessmentPolicy(assessmentPolicyData) } : {}),
      ...(dailyAssessmentsSnap && !dailyAssessmentsSnap.empty
        ? {
            dailyAssessments: dailyAssessmentsSnap.docs
              .map((d) => d.data() as DailyAssessmentRecord)
              .filter((r) => Boolean(r && r.id))
          }
        : {}),
      ...(graduationSnapshotsSnap && !graduationSnapshotsSnap.empty
        ? {
            graduationSnapshots: graduationSnapshotsSnap.docs
              .map((d) => d.data() as GraduationSnapshot)
              .filter((r) => Boolean(r && r.id))
          }
        : {}),
      ...(kokurikulerGroupsSnap && !kokurikulerGroupsSnap.empty
        ? { kokurikulerGroups: kokurikulerGroupsSnap.docs.map((d) => d.data() as KokurikulerGroup) }
        : {}),
      ...(kokurikulerActivitiesSnap && !kokurikulerActivitiesSnap.empty
        ? { kokurikulerActivities: kokurikulerActivitiesSnap.docs.map((d) => d.data() as KokurikulerActivity) }
        : {}),
      ...(kokurikulerScoresSnap && !kokurikulerScoresSnap.empty
        ? { kokurikulerScores: kokurikulerScoresSnap.docs.map((d) => d.data() as KokurikulerScore) }
        : {}),
      ...(kokurikulerDescriptionsSnap && !kokurikulerDescriptionsSnap.empty
        ? { kokurikulerDescriptions: kokurikulerDescriptionsSnap.docs.map((d) => d.data() as KokurikulerDescription) }
        : {}),
      ...(academicYearsSnap && !academicYearsSnap.empty
        ? { academicYears: academicYearsSnap.docs.map((d) => d.data() as AcademicYearPeriod) }
        : {}),
      ...(studentMutationsSnap && !studentMutationsSnap.empty
        ? { studentMutations: studentMutationsSnap.docs.map((d) => d.data() as StudentMutation) }
        : {}),
      ...(studentAchievementsSnap && !studentAchievementsSnap.empty
        ? { studentAchievements: studentAchievementsSnap.docs.map((d) => d.data() as StudentAchievement) }
        : {}),
      ...(kokurikulerProjectsSnap && !kokurikulerProjectsSnap.empty
        ? { kokurikulerProjects: kokurikulerProjectsSnap.docs.map((d) => d.data() as KokurikulerProject) }
        : {})
    };
  } catch {
    return null;
  }
}

/**
 * Fetch latest database from Cloud Firestore with per-collection fault isolation
 * and IndexedDB cache recovery so partial errors never discard assessment scores.
 */
export async function fetchFromFirestoreDetailed(
  forceRead: boolean = false,
  options?: {
    appState?: Record<string, any>;
    hasLocalMasterData?: boolean;
    hasLocalOperationalData?: boolean;
    activeAcademicYear?: string;
    activeSemester?: 'Ganjil' | 'Genap';
  }
): Promise<FetchFromFirestoreResult> {
  const effectiveAcademicYear = options?.activeAcademicYear?.trim() || '';
  if (forceRead) {
    isReadQuotaExhausted = false;
    try {
      localStorage.removeItem(QUOTA_READ_DATE_KEY);
    } catch {}
    await withTimeout(enableNetwork(db), 8000).catch(() => {});
  }

  if (isReadQuotaExhausted && !forceRead) {
    const cached = await fetchFromFirestoreCacheOnly();
    if (cached) {
      return {
        status: 'success',
        data: cached,
        fromCache: true,
        message: 'Data nilai dipulihkan dari cache Cloud lokal.'
      };
    }
    return {
      status: 'quota_exceeded',
      data: null,
      message: 'Mode Penyimpanan Lokal Aktif (Kuota baca Cloud harian tercapai).'
    };
  }

  let seenMasterVersion: string | null = null;
  let lastMasterSyncedAtMs: number | null = null;
  let seenSchoolVersion: string | null = null;
  let seenOperationalVersion: string | null = null;
  let lastOperationalSyncedAtMs: number | null = null;
  let operationalCursorIso: string | null = null;
  let seenScoresClearedAt: string | null = null;
  try {
    seenMasterVersion = localStorage.getItem(MASTER_VERSION_KEY);
    seenSchoolVersion = localStorage.getItem(SCHOOL_VERSION_KEY);
    seenOperationalVersion = localStorage.getItem(OPERATIONAL_VERSION_KEY);
    operationalCursorIso = localStorage.getItem(OPERATIONAL_CURSOR_ISO_KEY);
    seenScoresClearedAt = localStorage.getItem(SCORES_CLEARED_AT_SEEN_KEY);
    const rawSyncTs = localStorage.getItem(MASTER_SYNCED_AT_KEY);
    if (rawSyncTs) {
      const parsed = Number(rawSyncTs);
      if (Number.isFinite(parsed)) lastMasterSyncedAtMs = parsed;
    }
    const rawOpSyncTs = localStorage.getItem(OPERATIONAL_SYNCED_AT_KEY);
    if (rawOpSyncTs) {
      const parsedOp = Number(rawOpSyncTs);
      if (Number.isFinite(parsedOp)) lastOperationalSyncedAtMs = parsedOp;
    }
  } catch {}

  const masterDecision = getMasterSyncDecision({
    forceRead,
    hasLocalMasterData: Boolean(options?.hasLocalMasterData),
    remoteMasterUpdatedAt: options?.appState?.masterUpdatedAt,
    seenMasterUpdatedAt: seenMasterVersion,
    lastMasterSyncedAtMs
  });
  const skipMasterFetch = masterDecision.skipMasterFetch;

  const remoteSchoolUpdatedAt = options?.appState?.schoolUpdatedAt
    ? String(options.appState.schoolUpdatedAt).trim()
    : '';
  const skipSchoolFetch =
    skipMasterFetch &&
    (!remoteSchoolUpdatedAt || (Boolean(seenSchoolVersion) && seenSchoolVersion === remoteSchoolUpdatedAt));

  const operationalDecision = getOperationalSyncDecision({
    forceRead,
    hasLocalOperationalData: Boolean(options?.hasLocalOperationalData),
    remoteLastUpdated: options?.appState?.lastUpdated,
    seenLastUpdated: seenOperationalVersion,
    lastOperationalSyncedAtMs
  });
  const skipOperationalFetch = operationalDecision.skipOperationalFetch;

  const cursorDecision = getOperationalCursorDecision({
    forceRead,
    skipOperationalFetch,
    hasLocalOperationalData: Boolean(options?.hasLocalOperationalData),
    operationalCursorIso,
    remoteScoresClearedAt: options?.appState?.scoresClearedAt,
    seenScoresClearedAt
  });
  const incrementalSinceIso = cursorDecision.useIncrementalFetch ? cursorDecision.sinceIso : undefined;

  const remoteCollectionVersions: Record<string, string> | null =
    options?.appState?.collectionVersions && typeof options.appState.collectionVersions === 'object'
      ? (options.appState.collectionVersions as Record<string, string>)
      : null;
  const remoteTrackingEnabled = Boolean(options?.appState?.collectionVersionsTracking);
  const seenCollectionVersions = readSeenCollectionVersions();
  const hasCompletedInitialMasterSync = Boolean(lastMasterSyncedAtMs || seenMasterVersion);
  const hasCompletedInitialOpSync = Boolean(lastOperationalSyncedAtMs || seenOperationalVersion);

  const shouldSkipMasterCol = (collKey: string) =>
    !shouldFetchCollectionByVersion({
      collectionKey: collKey,
      forceRead,
      groupSkip: skipMasterFetch,
      hasLocalData: Boolean(options?.hasLocalMasterData),
      remoteCollectionVersions,
      seenCollectionVersions,
      remoteTrackingEnabled,
      hasCompletedInitialGroupSync: hasCompletedInitialMasterSync
    });

  const shouldSkipOpCol = (collKey: string) =>
    !shouldFetchCollectionByVersion({
      collectionKey: collKey,
      forceRead,
      groupSkip: skipOperationalFetch,
      hasLocalData: Boolean(options?.hasLocalOperationalData),
      remoteCollectionVersions,
      seenCollectionVersions,
      remoteTrackingEnabled,
      hasCompletedInitialGroupSync: hasCompletedInitialOpSync
    });

  const skipColMap = {
    students: shouldSkipMasterCol('students'),
    teachers: shouldSkipMasterCol('teachers'),
    classrooms: shouldSkipMasterCol('classrooms'),
    subjects: shouldSkipMasterCol('subjects'),
    extracurriculars: shouldSkipMasterCol('extracurriculars'),
    curricula: shouldSkipMasterCol('curricula'),
    users: shouldSkipMasterCol('users'),
    teaching_assignments: shouldSkipMasterCol('teaching_assignments'),
    kokurikuler_dimensions: shouldSkipMasterCol('kokurikuler_dimensions'),
    kokurikuler_themes: shouldSkipMasterCol('kokurikuler_themes'),
    description_bank: shouldSkipMasterCol('description_bank'),
    graduation_snapshots: shouldSkipMasterCol('graduation_snapshots'),
    academic_years: shouldSkipMasterCol('academic_years'),
    student_mutations: shouldSkipMasterCol('student_mutations'),
    student_achievements: shouldSkipMasterCol('student_achievements'),
    kokurikuler_projects: shouldSkipMasterCol('kokurikuler_projects'),
    tombstones: shouldSkipOpCol('tombstones'),
    assessment_scores: shouldSkipOpCol('assessment_scores'),
    attendance: shouldSkipOpCol('attendance'),
    homeroom_notes: shouldSkipOpCol('homeroom_notes'),
    student_extracurriculars: shouldSkipOpCol('student_extracurriculars'),
    assessments: shouldSkipOpCol('assessments'),
    formative_assessments: shouldSkipOpCol('formative_assessments'),
    summative_assessments: shouldSkipOpCol('summative_assessments'),
    kktp_configs: shouldSkipOpCol('kktp_configs'),
    final_score_configs: shouldSkipOpCol('final_score_configs'),
    kokurikuler_groups: shouldSkipOpCol('kokurikuler_groups'),
    kokurikuler_activities: shouldSkipOpCol('kokurikuler_activities'),
    kokurikuler_scores: shouldSkipOpCol('kokurikuler_scores'),
    kokurikuler_descriptions: shouldSkipOpCol('kokurikuler_descriptions'),
    assessment_policy: shouldSkipOpCol('assessment_policy'),
    summative_chapters: shouldSkipOpCol('summative_chapters'),
    summative_plans: shouldSkipOpCol('summative_plans'),
    daily_assessments: shouldSkipOpCol('daily_assessments')
  };

  const allCollectionsSkipped =
    skipSchoolFetch && Object.values(skipColMap).every(Boolean);

  if (allCollectionsSkipped) {
    try {
      markBootCheckDone();
      const remoteOpVer = options?.appState?.lastUpdated
        ? String(options.appState.lastUpdated).trim()
        : '';
      if (!operationalCursorIso && remoteOpVer && seenOperationalVersion === remoteOpVer) {
        localStorage.setItem(OPERATIONAL_CURSOR_ISO_KEY, remoteOpVer);
      }
      if (options?.appState?.masterUpdatedAt) {
        localStorage.setItem(MASTER_VERSION_KEY, String(options.appState.masterUpdatedAt));
      }
      if (options?.appState?.lastUpdated) {
        localStorage.setItem(OPERATIONAL_VERSION_KEY, String(options.appState.lastUpdated));
      }
    } catch {}
    const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    updateSyncState({
      status: isWriteQuotaExhausted ? 'quota_exceeded' : 'synced',
      quotaExceeded: isWriteQuotaExhausted,
      isOnline: true,
      lastSyncTime: nowStr,
      message: isWriteQuotaExhausted
        ? `Data lokal sudah selaras (${nowStr}). Penyimpanan baru sementara lokal hingga kuota tulis reset (~15.00 WIB).`
        : `Data aplikasi sudah selaras dengan Cloud Firestore (${nowStr})`
    });
    return {
      status: 'success',
      data: {},
      skippedUpToDate: true,
      message: 'Data lokal sudah selaras dengan Cloud Firestore.'
    };
  }

  const skippedRes = (): Promise<SafeQueryRes<null>> => Promise.resolve({ ok: true, value: null });
  const opColQuery = (collName: string) => {
    if (incrementalSinceIso) {
      return query(collection(db, collName), where('updatedAt', '>=', incrementalSinceIso));
    }
    if (
      shouldFilterCollectionByActiveYear({
        collectionName: collName,
        forceRead,
        incrementalSinceIso,
        activeAcademicYear: effectiveAcademicYear
      })
    ) {
      return query(collection(db, collName), where('academicYear', '==', effectiveAcademicYear));
    }
    return collection(db, collName);
  };
  const fetchStartIso = new Date().toISOString();

  try {
    await withTimeout(ensureFirebaseAuth(), 8000).catch(() => {});
    updateSyncState({ status: 'syncing', message: 'Mengambil data terbaru dari Cloud Firestore...' });

    const [
      schoolRes,
      tombstonesRes,
      studentsRes,
      teachersRes,
      classroomsRes,
      subjectsRes,
      scoresRes,
      attendanceRes,
      notesRes,
      ekskulRes,
      studentEkskulRes,
      curriculaRes,
      tpsRes,
      usersRes,
      teachingAssignmentsRes,
      formativeRes,
      summativeRes,
      kktpRes,
      finalConfigRes,
      kokurikulerDimensionsRes,
      kokurikulerThemesRes,
      kokurikulerGroupsRes,
      kokurikulerActivitiesRes,
      kokurikulerScoresRes,
      kokurikulerDescriptionsRes,
      descriptionBankRes,
      assessmentPolicyRes,
      chaptersRes,
      summativePlansRes,
      dailyAssessmentsRes,
      graduationSnapshotsRes,
      academicYearsRes,
      studentMutationsRes,
      studentAchievementsRes,
      kokurikulerProjectsRes
    ] = await withTimeout(
      Promise.all([
        skipSchoolFetch ? skippedRes() : safeQuery(getDoc(doc(db, 'schools', 'smpn1rangsang'))),
        skipColMap.tombstones ? skippedRes() : safeQuery(getDoc(doc(db, 'application_settings', 'tombstones'))),
        skipColMap.students ? skippedRes() : safeQuery(getDocs(collection(db, 'students'))),
        skipColMap.teachers ? skippedRes() : safeQuery(getDocs(collection(db, 'teachers'))),
        skipColMap.classrooms ? skippedRes() : safeQuery(getDocs(collection(db, 'classrooms'))),
        skipColMap.subjects ? skippedRes() : safeQuery(getDocs(collection(db, 'subjects'))),
        skipColMap.assessment_scores ? skippedRes() : safeQuery(getDocs(opColQuery('assessment_scores'))),
        skipColMap.attendance ? skippedRes() : safeQuery(getDocs(opColQuery('attendance'))),
        skipColMap.homeroom_notes ? skippedRes() : safeQuery(getDocs(opColQuery('homeroom_notes'))),
        skipColMap.extracurriculars ? skippedRes() : safeQuery(getDocs(collection(db, 'extracurriculars'))),
        skipColMap.student_extracurriculars ? skippedRes() : safeQuery(getDocs(opColQuery('student_extracurriculars'))),
        skipColMap.curricula ? skippedRes() : safeQuery(getDocs(collection(db, 'curricula'))),
        skipColMap.assessments ? skippedRes() : safeQuery(getDocs(opColQuery('assessments'))),
        skipColMap.users ? skippedRes() : safeQuery(getDocs(collection(db, 'users'))),
        skipColMap.teaching_assignments ? skippedRes() : safeQuery(getDocs(collection(db, 'teaching_assignments'))),
        skipColMap.formative_assessments ? skippedRes() : safeQuery(getDocs(opColQuery('formative_assessments'))),
        skipColMap.summative_assessments ? skippedRes() : safeQuery(getDocs(opColQuery('summative_assessments'))),
        skipColMap.kktp_configs ? skippedRes() : safeQuery(getDocs(opColQuery('kktp_configs'))),
        skipColMap.final_score_configs ? skippedRes() : safeQuery(getDocs(opColQuery('final_score_configs'))),
        skipColMap.kokurikuler_dimensions ? skippedRes() : safeQuery(getDocs(collection(db, 'kokurikuler_dimensions'))),
        skipColMap.kokurikuler_themes ? skippedRes() : safeQuery(getDocs(collection(db, 'kokurikuler_themes'))),
        skipColMap.kokurikuler_groups ? skippedRes() : safeQuery(getDocs(opColQuery('kokurikuler_groups'))),
        skipColMap.kokurikuler_activities ? skippedRes() : safeQuery(getDocs(opColQuery('kokurikuler_activities'))),
        skipColMap.kokurikuler_scores ? skippedRes() : safeQuery(getDocs(opColQuery('kokurikuler_scores'))),
        skipColMap.kokurikuler_descriptions ? skippedRes() : safeQuery(getDocs(opColQuery('kokurikuler_descriptions'))),
        skipColMap.description_bank ? skippedRes() : safeQuery(getDoc(doc(db, 'application_settings', 'description_bank'))),
        skipColMap.assessment_policy ? skippedRes() : safeQuery(getDoc(doc(db, 'application_settings', 'assessment_policy'))),
        skipColMap.summative_chapters ? skippedRes() : safeQuery(getDocs(opColQuery('summative_chapters'))),
        skipColMap.summative_plans ? skippedRes() : safeQuery(getDocs(opColQuery('summative_plans'))),
        skipColMap.daily_assessments
          ? skippedRes()
          : safeQuery(getDocs(query(collection(db, 'application_settings'), where('docType', '==', 'penilaian_harian')))),
        skipColMap.graduation_snapshots
          ? skippedRes()
          : safeQuery(getDocs(query(collection(db, 'application_settings'), where('docType', '==', 'graduation_snapshot')))),
        skipColMap.academic_years ? skippedRes() : safeQuery(getDocs(collection(db, 'academic_years'))),
        skipColMap.student_mutations ? skippedRes() : safeQuery(getDocs(opColQuery('student_mutations'))),
        skipColMap.student_achievements ? skippedRes() : safeQuery(getDocs(collection(db, 'student_achievements'))),
        skipColMap.kokurikuler_projects ? skippedRes() : safeQuery(getDocs(opColQuery('kokurikuler_projects')))
      ]),
      25000
    );

    const allResults: SafeQueryRes<any>[] = [
      schoolRes,
      tombstonesRes,
      studentsRes,
      teachersRes,
      classroomsRes,
      subjectsRes,
      scoresRes,
      attendanceRes,
      notesRes,
      ekskulRes,
      studentEkskulRes,
      curriculaRes,
      tpsRes,
      usersRes,
      teachingAssignmentsRes,
      formativeRes,
      summativeRes,
      kktpRes,
      finalConfigRes,
      kokurikulerDimensionsRes,
      kokurikulerThemesRes,
      kokurikulerGroupsRes,
      kokurikulerActivitiesRes,
      kokurikulerScoresRes,
      kokurikulerDescriptionsRes,
      descriptionBankRes,
      assessmentPolicyRes,
      chaptersRes,
      summativePlansRes,
      dailyAssessmentsRes,
      graduationSnapshotsRes,
      academicYearsRes,
      studentMutationsRes,
      studentAchievementsRes,
      kokurikulerProjectsRes
    ];

    const executedResults = allResults.filter((r) => !(r.ok && r.value === null));
    const firstQuotaErr = executedResults.find((r) => !r.ok && isQuotaExceededError(r.err));
    const anySucceeded = executedResults.some((r) => r.ok);

    if (!anySucceeded) {
      const firstErr = executedResults.find((r) => !r.ok)?.err;
      if (firstQuotaErr) {
        await markQuotaExceeded((firstQuotaErr as any).err?.message, 'read');
        const cached = await fetchFromFirestoreCacheOnly();
        if (cached) {
          return {
            status: 'success',
            data: cached,
            fromCache: true,
            message: 'Kuota baca Cloud harian tercapai; nilai dipulihkan dari cache Cloud lokal.'
          };
        }
        return {
          status: 'quota_exceeded',
          data: null,
          message: 'Kuota baca Cloud harian tercapai.'
        };
      }
      const cached = await fetchFromFirestoreCacheOnly();
      if (cached) {
        const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
        updateSyncState({
          status: isWriteQuotaExhausted ? 'quota_exceeded' : browserOnline ? 'connected' : 'offline',
          quotaExceeded: isWriteQuotaExhausted,
          isOnline: browserOnline,
          message: 'Server Cloud belum merespons; data dimuat dari cache lokal.'
        });
        return {
          status: 'success',
          data: cached,
          fromCache: true,
          message: 'Server Cloud belum merespons; data dimuat dari cache lokal.'
        };
      }
      const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      const classified = classifyCloudConnectionError(firstErr, browserOnline, isReadQuotaExhausted);
      const isOffline = classified.kind === 'offline_browser' || classified.kind === 'offline_server';
      updateSyncState({
        status: isOffline ? 'offline' : 'error',
        quotaExceeded: false,
        isOnline: browserOnline,
        message: classified.message
      });
      return { status: isOffline ? 'offline' : 'error', data: null, message: classified.message };
    }

    if (tombstonesRes.ok && tombstonesRes.value?.exists()) {
      updateTombstonesFromCloud(tombstonesRes.value.data() as Record<string, string[]>);
    }

    const descriptionBankData =
      descriptionBankRes.ok && descriptionBankRes.value?.exists()
        ? (descriptionBankRes.value.data()?.items as SubjectDescriptionBank[] | undefined)
        : undefined;
    const assessmentPolicyData =
      assessmentPolicyRes.ok && assessmentPolicyRes.value?.exists()
        ? (assessmentPolicyRes.value.data() as AssessmentPolicyConfig | undefined)
        : undefined;

    const hasAnyCloudData =
      skipMasterFetch ||
      skipOperationalFetch ||
      cursorDecision.useIncrementalFetch ||
      (schoolRes.ok && Boolean(schoolRes.value?.exists())) ||
      (studentsRes.ok && Boolean(studentsRes.value && !studentsRes.value.empty)) ||
      (teachersRes.ok && Boolean(teachersRes.value && !teachersRes.value.empty)) ||
      (scoresRes.ok && Boolean(scoresRes.value && !scoresRes.value.empty)) ||
      (formativeRes.ok && Boolean(formativeRes.value && !formativeRes.value.empty)) ||
      (summativeRes.ok && Boolean(summativeRes.value && !summativeRes.value.empty)) ||
      (chaptersRes.ok && Boolean(chaptersRes.value && !chaptersRes.value.empty)) ||
      (summativePlansRes.ok && Boolean(summativePlansRes.value && !summativePlansRes.value.empty)) ||
      (dailyAssessmentsRes.ok && Boolean(dailyAssessmentsRes.value && !dailyAssessmentsRes.value.empty)) ||
      (kokurikulerGroupsRes.ok && Boolean(kokurikulerGroupsRes.value && !kokurikulerGroupsRes.value.empty));

    if (!hasAnyCloudData) {
      const coreReadsSucceeded =
        (skipMasterFetch || (schoolRes.ok && studentsRes.ok && teachersRes.ok)) &&
        (skipOperationalFetch || (scoresRes.ok && formativeRes.ok && summativeRes.ok));
      if (!coreReadsSucceeded) {
        const cached = await fetchFromFirestoreCacheOnly();
        if (cached) {
          const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
          updateSyncState({
            status: isWriteQuotaExhausted ? 'quota_exceeded' : browserOnline ? 'connected' : 'offline',
            quotaExceeded: isWriteQuotaExhausted,
            isOnline: browserOnline,
            message: 'Sebagian pembacaan Cloud tertunda; data nilai dimuat dari cache lokal.'
          });
          return {
            status: 'success',
            data: cached,
            fromCache: true,
            message: 'Sebagian pembacaan Cloud tertunda; data nilai dimuat dari cache lokal.'
          };
        }
        if (firstQuotaErr) {
          await markQuotaExceeded((firstQuotaErr as any).err?.message, 'read');
          return {
            status: 'quota_exceeded',
            data: null,
            message: 'Kuota baca Cloud harian tercapai.'
          };
        }
        return {
          status: 'error',
          data: null,
          message: 'Gagal membaca koleksi utama dari Cloud Firestore.'
        };
      }

      updateSyncState({
        status: isWriteQuotaExhausted ? 'quota_exceeded' : 'connected',
        quotaExceeded: isWriteQuotaExhausted,
        isOnline: true,
        message: 'Cloud Firebase aktif (database cloud kosong, siap sinkronisasi awal)'
      });
      return { status: 'empty', data: null };
    }

    markBootCheckDone();
    if (firstQuotaErr) {
      // Partial read quota hit: record without disabling reads that already succeeded
      await markQuotaExceeded((firstQuotaErr as any).err?.message, 'read');
    } else {
      try {
        const nowMsStr = String(Date.now());
        if (!skipMasterFetch) {
          localStorage.setItem(MASTER_SYNCED_AT_KEY, nowMsStr);
        }
        if (!skipOperationalFetch) {
          localStorage.setItem(OPERATIONAL_SYNCED_AT_KEY, nowMsStr);
          localStorage.setItem(OPERATIONAL_CURSOR_ISO_KEY, fetchStartIso);
        }
        if (remoteCollectionVersions) {
          writeSeenCollectionVersions(remoteCollectionVersions);
        }
        const effectiveClearedVersion =
          assessmentPolicyData?.scoresClearedAt || options?.appState?.scoresClearedAt;
        if (effectiveClearedVersion) {
          localStorage.setItem(SCORES_CLEARED_AT_SEEN_KEY, String(effectiveClearedVersion));
        }
        if (options?.appState?.masterUpdatedAt) {
          localStorage.setItem(MASTER_VERSION_KEY, String(options.appState.masterUpdatedAt));
        }
        if (options?.appState?.schoolUpdatedAt) {
          localStorage.setItem(SCHOOL_VERSION_KEY, String(options.appState.schoolUpdatedAt));
        }
        if (options?.appState?.lastUpdated) {
          localStorage.setItem(OPERATIONAL_VERSION_KEY, String(options.appState.lastUpdated));
        }
      } catch {}
    }

    const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    updateSyncState({
      status: isWriteQuotaExhausted ? 'quota_exceeded' : 'synced',
      quotaExceeded: isWriteQuotaExhausted,
      isOnline: true,
      lastSyncTime: nowStr,
      message: isWriteQuotaExhausted
        ? `Nilai dari Cloud berhasil dimuat (${nowStr}). Penyimpanan baru sementara lokal hingga kuota tulis reset (~15.00 WIB).`
        : `Data & nilai berhasil dimuat dari Cloud Firestore (${nowStr})`
    });

    const data: Partial<AppDatabase> = {
      ...(schoolRes.ok && schoolRes.value?.exists() ? { schoolProfile: schoolRes.value.data() as SchoolProfile } : {}),
      ...(studentsRes.ok && studentsRes.value ? { students: studentsRes.value.docs.map((d) => d.data() as Student) } : {}),
      ...(teachersRes.ok && teachersRes.value ? { teachers: teachersRes.value.docs.map((d) => d.data() as Teacher) } : {}),
      ...(classroomsRes.ok && classroomsRes.value
        ? { classrooms: sortClassrooms(classroomsRes.value.docs.map((d) => d.data() as Classroom)) }
        : {}),
      ...(subjectsRes.ok && subjectsRes.value ? { subjects: subjectsRes.value.docs.map((d) => d.data() as Subject) } : {}),
      ...(scoresRes.ok && scoresRes.value ? { scores: scoresRes.value.docs.map((d) => d.data() as AssessmentScore) } : {}),
      ...(attendanceRes.ok && attendanceRes.value ? { attendance: attendanceRes.value.docs.map((d) => d.data() as Attendance) } : {}),
      ...(notesRes.ok && notesRes.value ? { homeroomNotes: notesRes.value.docs.map((d) => d.data() as HomeroomNote) } : {}),
      ...(ekskulRes.ok && ekskulRes.value ? { extracurriculars: ekskulRes.value.docs.map((d) => d.data() as Extracurricular) } : {}),
      ...(studentEkskulRes.ok && studentEkskulRes.value
        ? { studentExtracurriculars: studentEkskulRes.value.docs.map((d) => d.data() as StudentExtracurricular) }
        : {}),
      ...(curriculaRes.ok && curriculaRes.value ? { curricula: curriculaRes.value.docs.map((d) => d.data() as Curriculum) } : {}),
      ...(tpsRes.ok && tpsRes.value ? { learningObjectives: tpsRes.value.docs.map((d) => d.data() as LearningObjective) } : {}),
      ...(usersRes.ok && usersRes.value ? { users: usersRes.value.docs.map((d) => d.data() as User) } : {}),
      ...(teachingAssignmentsRes.ok && teachingAssignmentsRes.value
        ? { teachingAssignments: teachingAssignmentsRes.value.docs.map((d) => d.data() as TeachingAssignment) }
        : {}),
      ...(chaptersRes.ok && chaptersRes.value ? { learningChapters: chaptersRes.value.docs.map((d) => d.data() as LearningChapter) } : {}),
      ...(summativePlansRes.ok && summativePlansRes.value
        ? { summativePlans: summativePlansRes.value.docs.map((d) => d.data() as SummativeAssessmentPlan) }
        : {}),
      ...(formativeRes.ok && formativeRes.value
        ? { formativeAssessments: formativeRes.value.docs.map((d) => d.data() as FormativeAssessment) }
        : {}),
      ...(summativeRes.ok && summativeRes.value
        ? { summativeAssessments: summativeRes.value.docs.map((d) => d.data() as SummativeAssessment) }
        : {}),
      ...(kktpRes.ok && kktpRes.value ? { kktpConfigs: kktpRes.value.docs.map((d) => d.data() as KKTPConfig) } : {}),
      ...(finalConfigRes.ok && finalConfigRes.value
        ? { finalScoreConfigs: finalConfigRes.value.docs.map((d) => d.data() as SubjectFinalScoreConfig) }
        : {}),
      ...(Array.isArray(descriptionBankData) && descriptionBankData.length > 0
        ? { descriptionBank: mergeDescriptionBankWithDefaults(descriptionBankData) }
        : {}),
      ...(assessmentPolicyData
        ? { assessmentPolicy: normalizeAssessmentPolicy(assessmentPolicyData) }
        : {}),
      ...(kokurikulerDimensionsRes.ok && kokurikulerDimensionsRes.value && !kokurikulerDimensionsRes.value.empty
        ? { kokurikulerDimensions: kokurikulerDimensionsRes.value.docs.map((d) => d.data() as KokurikulerDimensionMaster) }
        : {}),
      ...(kokurikulerThemesRes.ok && kokurikulerThemesRes.value && !kokurikulerThemesRes.value.empty
        ? { kokurikulerThemes: kokurikulerThemesRes.value.docs.map((d) => d.data() as KokurikulerThemeMaster) }
        : {}),
      ...(kokurikulerGroupsRes.ok && kokurikulerGroupsRes.value
        ? { kokurikulerGroups: kokurikulerGroupsRes.value.docs.map((d) => d.data() as KokurikulerGroup) }
        : {}),
      ...(kokurikulerActivitiesRes.ok && kokurikulerActivitiesRes.value
        ? { kokurikulerActivities: kokurikulerActivitiesRes.value.docs.map((d) => d.data() as KokurikulerActivity) }
        : {}),
      ...(kokurikulerScoresRes.ok && kokurikulerScoresRes.value
        ? { kokurikulerScores: kokurikulerScoresRes.value.docs.map((d) => d.data() as KokurikulerScore) }
        : {}),
      ...(kokurikulerDescriptionsRes.ok && kokurikulerDescriptionsRes.value
        ? { kokurikulerDescriptions: kokurikulerDescriptionsRes.value.docs.map((d) => d.data() as KokurikulerDescription) }
        : {}),
      ...(dailyAssessmentsRes.ok && dailyAssessmentsRes.value
        ? {
            dailyAssessments: dailyAssessmentsRes.value.docs
              .map((d) => d.data() as DailyAssessmentRecord)
              .filter((r) => Boolean(r && r.id))
          }
        : {}),
      ...(graduationSnapshotsRes.ok && graduationSnapshotsRes.value
        ? {
            graduationSnapshots: graduationSnapshotsRes.value.docs
              .map((d) => d.data() as GraduationSnapshot)
              .filter((r) => Boolean(r && r.id))
          }
        : {}),
      ...(academicYearsRes.ok && academicYearsRes.value
        ? { academicYears: academicYearsRes.value.docs.map((d) => d.data() as AcademicYearPeriod) }
        : {}),
      ...(studentMutationsRes.ok && studentMutationsRes.value
        ? { studentMutations: studentMutationsRes.value.docs.map((d) => d.data() as StudentMutation) }
        : {}),
      ...(studentAchievementsRes.ok && studentAchievementsRes.value
        ? { studentAchievements: studentAchievementsRes.value.docs.map((d) => d.data() as StudentAchievement) }
        : {}),
      ...(kokurikulerProjectsRes.ok && kokurikulerProjectsRes.value
        ? { kokurikulerProjects: kokurikulerProjectsRes.value.docs.map((d) => d.data() as KokurikulerProject) }
        : {})
    };
    return {
      status: 'success',
      data,
      incrementalOperational: cursorDecision.useIncrementalFetch,
      incrementalSinceIso: cursorDecision.previousCursorIso
    };
  } catch (err: any) {
    const cached = await fetchFromFirestoreCacheOnly();
    if (cached) {
      const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      updateSyncState({
        status: isWriteQuotaExhausted ? 'quota_exceeded' : browserOnline ? 'connected' : 'offline',
        quotaExceeded: isWriteQuotaExhausted,
        isOnline: browserOnline,
        message: 'Data nilai dipulihkan dari cache Cloud lokal.'
      });
      return {
        status: 'success',
        data: cached,
        fromCache: true,
        message: 'Data nilai dipulihkan dari cache Cloud lokal.'
      };
    }

    const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const classified = classifyCloudConnectionError(err, browserOnline, isReadQuotaExhausted);

    if (classified.kind === 'quota_exceeded') {
      await markQuotaExceeded(err?.message, 'read');
      return { status: 'quota_exceeded', data: null, message: classified.message };
    }

    console.warn('Notice in fetchFromFirestore:', err?.message || err);
    const isOffline = classified.kind === 'offline_browser' || classified.kind === 'offline_server';
    updateSyncState({
      status: isOffline ? 'offline' : 'error',
      quotaExceeded: false,
      isOnline: browserOnline,
      message: classified.message
    });
    return { status: isOffline ? 'offline' : 'error', data: null, message: classified.message };
  }
}

/**
 * Fetch latest database from Cloud Firestore
 */
export async function fetchFromFirestore(forceRead: boolean = false): Promise<Partial<AppDatabase> | null> {
  const res = await fetchFromFirestoreDetailed(forceRead);
  return res.data;
}

// Automatic debounced sync helper
let syncDebounceTimer: any = null;

/**
 * Automatically queues and executes a sync to Cloud Firestore in the background
 * whenever any data changes in the application.
 */
/**
 * Flushes ONLY locally queued changes (dirty doc IDs + pending deletes/tombstones)
 * without re-reading or re-writing untouched collections in Cloud Firestore.
 */
export async function flushPendingLocalChangesDirect(
  dbData: AppDatabase,
  user?: User
): Promise<{ success: boolean; count: number; quotaExceeded?: boolean; error?: string }> {
  if (isWriteQuotaExhausted) {
    return {
      success: false,
      count: 0,
      quotaExceeded: true,
      error: 'Kuota simpan Cloud harian tercapai. Perubahan lokal tetap aman & siap disinkronkan saat kuota pulih (~15.00 WIB).'
    };
  }

  let totalPushed = 0;
  let masterChanged = false;
  let schoolChanged = false;

  try {
    await withTimeout(ensureFirebaseAuth(), 8000).catch(() => {});

    // 1. Flush queued tombstones & deletions first
    const deletedCount = await syncPendingTombstonesAndDeletesDirect();
    totalPushed += deletedCount;
    if (isWriteQuotaExhausted) {
      return { success: false, count: totalPushed, quotaExceeded: true };
    }

    // 2. Flush exact pending document IDs queued while quota-limited or offline
    const pendingMap = { ...getPendingSyncDocsMap() };
    const collections = Object.keys(pendingMap);

    const resolveCollectionItems = <T extends Record<string, any>>(
      list: T[] | undefined,
      ids: string[],
      getId: (item: T) => string = (item) => String(item.id || '')
    ): { matched: T[]; missingIds: string[] } => {
      const lookup = new Map<string, T>();
      (list || []).forEach((item) => {
        if (!item) return;
        const rawId = getId(item);
        if (!rawId) return;
        lookup.set(rawId, item);
        lookup.set(sanitizeDocId(rawId), item);
      });
      const matched: T[] = [];
      const seenMatched = new Set<string>();
      const missingIds: string[] = [];
      ids.forEach((id) => {
        const found = lookup.get(id) || lookup.get(sanitizeDocId(id));
        if (found) {
          const fid = getId(found);
          if (!seenMatched.has(fid)) {
            seenMatched.add(fid);
            matched.push(found);
          }
        } else {
          missingIds.push(id);
        }
      });
      return { matched, missingIds };
    };

    const masterCollectionSet = new Set([
      'teachers',
      'students',
      'classrooms',
      'subjects',
      'curricula',
      'teaching_assignments',
      'users',
      'extracurriculars',
      'academic_years',
      'student_mutations',
      'student_achievements',
      'kokurikuler_projects',
      'kokurikuler_dimensions',
      'kokurikuler_themes'
    ]);

    for (const collName of collections) {
      if (isWriteQuotaExhausted) break;
      const ids = Array.isArray(pendingMap[collName]) ? pendingMap[collName] : [];
      if (ids.length === 0) {
        clearPendingSyncDocs(collName);
        continue;
      }

      if (collName === 'schools') {
        const res = await surgicalSync('schools', 'smpn1rangsang', dbData.schoolProfile);
        if (res.success) {
          totalPushed += 1;
          clearPendingSyncDocs('schools');
          clearPendingMasterCollection('schools');
          schoolChanged = true;
        }
        continue;
      }

      if (collName === 'application_settings') {
        for (const id of ids) {
          if (isWriteQuotaExhausted) break;
          if (id === 'assessment_policy' && dbData.assessmentPolicy) {
            const res = await saveAssessmentPolicyDirect(dbData.assessmentPolicy);
            if (res.success) {
              totalPushed += 1;
              clearPendingSyncDocs('application_settings', [id]);
              clearPendingMasterCollection('assessment_policy');
            }
          } else if (id === 'description_bank' && Array.isArray(dbData.descriptionBank)) {
            const res = await saveDescriptionBankDirect(dbData.descriptionBank, user?.name);
            if (res.success) {
              totalPushed += 1;
              clearPendingSyncDocs('application_settings', [id]);
              clearPendingMasterCollection('description_bank');
              masterChanged = true;
            }
          } else {
            const phMatch = (dbData.dailyAssessments || []).find(
              (rec) => rec && (rec.id === id || sanitizeDocId(rec.id) === id)
            );
            if (phMatch) {
              const res = await saveDailyAssessmentRecordDirect(phMatch);
              if (res.success) {
                totalPushed += 1;
                clearPendingSyncDocs('application_settings', [id]);
              }
            } else {
              clearPendingSyncDocs('application_settings', [id]);
            }
          }
        }
        continue;
      }

      if (collName === 'daily_assessments') {
        const { matched, missingIds } = resolveCollectionItems(dbData.dailyAssessments, ids);
        if (missingIds.length > 0) clearPendingSyncDocs('daily_assessments', missingIds);
        for (const rec of matched) {
          if (isWriteQuotaExhausted) break;
          const res = await saveDailyAssessmentRecordDirect(rec);
          if (res.success) totalPushed += 1;
        }
        continue;
      }

      if (collName === 'assessment_scores') {
        const { matched, missingIds } = resolveCollectionItems(dbData.scores, ids);
        if (missingIds.length > 0) clearPendingSyncDocs('assessment_scores', missingIds);
        if (matched.length > 0) {
          const res = await saveScoresToFirestoreDirect(matched);
          if (res.success) totalPushed += res.count || matched.length;
        }
        continue;
      }

      if (collName === 'kokurikuler_scores') {
        const { matched, missingIds } = resolveCollectionItems(dbData.kokurikulerScores, ids);
        if (missingIds.length > 0) clearPendingSyncDocs('kokurikuler_scores', missingIds);
        if (matched.length > 0) {
          const res = await saveKokurikulerScoresDirect(matched);
          if (res.success) totalPushed += res.count || matched.length;
        }
        continue;
      }

      if (collName === 'kokurikuler_descriptions') {
        const { matched, missingIds } = resolveCollectionItems(dbData.kokurikulerDescriptions, ids);
        if (missingIds.length > 0) clearPendingSyncDocs('kokurikuler_descriptions', missingIds);
        if (matched.length > 0) {
          const res = await saveKokurikulerDescriptionsDirect(matched);
          if (res.success) totalPushed += res.count || matched.length;
        }
        continue;
      }

      if (collName === 'final_score_configs') {
        const { matched, missingIds } = resolveCollectionItems(
          dbData.finalScoreConfigs,
          ids,
          (c) => `${c.subjectId}_${c.classId}`
        );
        if (missingIds.length > 0) clearPendingSyncDocs('final_score_configs', missingIds);
        for (const cfg of matched) {
          if (isWriteQuotaExhausted) break;
          const docId = `${cfg.subjectId}_${cfg.classId}`;
          const res = await surgicalSync('final_score_configs', docId, cfg);
          if (res.success) totalPushed += 1;
        }
        continue;
      }

      const collectionSourceMap: Record<string, any[] | undefined> = {
        students: dbData.students,
        teachers: dbData.teachers,
        classrooms: dbData.classrooms,
        subjects: dbData.subjects,
        curricula: dbData.curricula,
        teaching_assignments: dbData.teachingAssignments,
        users: dbData.users,
        extracurriculars: dbData.extracurriculars,
        academic_years: dbData.academicYears,
        student_mutations: dbData.studentMutations,
        student_achievements: dbData.studentAchievements,
        kokurikuler_projects: dbData.kokurikulerProjects,
        kokurikuler_dimensions: dbData.kokurikulerDimensions,
        kokurikuler_themes: dbData.kokurikulerThemes,
        assessments: dbData.learningObjectives,
        summative_chapters: dbData.learningChapters,
        summative_plans: dbData.summativePlans,
        formative_assessments: dbData.formativeAssessments,
        summative_assessments: dbData.summativeAssessments,
        kktp_configs: dbData.kktpConfigs,
        attendance: dbData.attendance,
        homeroom_notes: dbData.homeroomNotes,
        student_extracurriculars: dbData.studentExtracurriculars,
        kokurikuler_groups: dbData.kokurikulerGroups,
        kokurikuler_activities: dbData.kokurikulerActivities,
        notifications: dbData.notifications
      };

      const sourceList = collectionSourceMap[collName];
      if (!sourceList) {
        clearPendingSyncDocs(collName);
        continue;
      }

      const { matched, missingIds } = resolveCollectionItems(sourceList, ids);
      if (missingIds.length > 0) {
        clearPendingSyncDocs(collName, missingIds);
      }
      if (matched.length === 0) continue;

      const payloadItems =
        collName === 'kokurikuler_themes'
          ? matched.map((t: any) => ({
              id: t.id,
              name: t.name,
              ...(t.description ? { description: t.description } : {}),
              isActive: t.isActive
            }))
          : matched;

      const res = await saveBatchToFirestoreDirect(collName, payloadItems);
      if (res.success) {
        totalPushed += res.count || payloadItems.length;
        clearPendingSyncDocs(collName, ids);
        if (masterCollectionSet.has(collName)) {
          clearPendingMasterCollection(collName);
          masterChanged = true;
        }
        if (collName === 'users') {
          const publicProfiles = matched.map((u) => sanitizeUserForPublicProfile(u as User));
          await saveBatchToFirestoreDirect('user_profiles', publicProfiles).catch(() => {});
        }
      }
    }

    if (!isWriteQuotaExhausted && (masterChanged || schoolChanged)) {
      bumpCloudAppStateMeta({
        masterUpdated: masterChanged,
        schoolUpdated: schoolChanged,
        updatedBy: user?.name
      });
    }

    return {
      success: !isWriteQuotaExhausted,
      count: totalPushed,
      quotaExceeded: isWriteQuotaExhausted
    };
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message, 'write');
      return { success: false, count: totalPushed, quotaExceeded: true, error: err?.message };
    }
    return { success: false, count: totalPushed, error: err?.message || String(err) };
  }
}

/**
 * Automatically queues and executes ONLY pending local delta changes to Cloud Firestore
 * (never re-writes untouched database collections).
 */
export function queueAutoSyncToFirestore(dbData: AppDatabase, delayMs: number = 2000): void {
  if (isWriteQuotaExhausted) {
    updateSyncState({
      status: 'quota_exceeded',
      quotaExceeded: true,
      message: 'Mode Penyimpanan Lokal Aktif (Data disimpan aman di browser)'
    });
    return;
  }

  if (!hasPendingLocalSyncChanges()) {
    return;
  }

  updateSyncState({ status: 'syncing', message: 'Menyinkronkan perubahan lokal ke Cloud...' });

  if (syncDebounceTimer) {
    clearTimeout(syncDebounceTimer);
  }

  syncDebounceTimer = setTimeout(async () => {
    try {
      await flushPendingLocalChangesDirect(dbData);
    } catch (e: any) {
      if (isQuotaExceededError(e)) {
        markQuotaExceeded();
      } else {
        console.warn('Auto sync warning:', e);
        const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
        updateSyncState({
          status: browserOnline ? 'error' : 'offline',
          isOnline: browserOnline,
          message: e?.message || 'Sinkronisasi otomatis tertunda; data aman di browser.'
        });
      }
    }
  }, delayMs);
}

export interface FirestoreRealtimePayload {
  scores?: AssessmentScore[]; 
  notifications?: AppNotification[];
  learningChapters?: LearningChapter[];
  summativePlans?: SummativeAssessmentPlan[];
  formativeAssessments?: FormativeAssessment[];
  summativeAssessments?: SummativeAssessment[];
  kktpConfigs?: KKTPConfig[];
  finalScoreConfigs?: SubjectFinalScoreConfig[];
  students?: Student[];
  teachers?: Teacher[];
  classrooms?: Classroom[];
  subjects?: Subject[];
  teachingAssignments?: TeachingAssignment[];
  learningObjectives?: LearningObjective[];
  curricula?: Curriculum[];
  users?: User[];
  attendance?: Attendance[];
  homeroomNotes?: HomeroomNote[];
  schoolProfile?: SchoolProfile[];
  extracurriculars?: Extracurricular[];
  studentExtracurriculars?: StudentExtracurricular[];
  academicYears?: AcademicYearPeriod[];
  studentMutations?: StudentMutation[];
  studentAchievements?: StudentAchievement[];
  kokurikulerProjects?: KokurikulerProject[];
  kokurikulerDimensions?: KokurikulerDimensionMaster[];
  kokurikulerThemes?: KokurikulerThemeMaster[];
  kokurikulerGroups?: KokurikulerGroup[];
  kokurikulerActivities?: KokurikulerActivity[];
  kokurikulerScores?: KokurikulerScore[];
  kokurikulerDescriptions?: KokurikulerDescription[];
  descriptionBank?: SubjectDescriptionBank[];
  assessmentPolicy?: AssessmentPolicyConfig;
  dailyAssessments?: DailyAssessmentRecord[];
  graduationSnapshots?: GraduationSnapshot[];
  removedDocIds?: Record<string, string[]>;
}

/**
 * Real-time listener for Assessment Scores & Notifications from Cloud Firestore.
 * Updates state instantly across all connected devices when data is added, changed, or deleted.
 */
export function listenToFirestoreRealtime(
  onDataUpdate: (payload: FirestoreRealtimePayload) => void
): () => void {
  if (isReadQuotaExhausted) {
    return () => {};
  }

  // Only attach realtime Firestore listeners when a verified non-anonymous user is active
  if (!auth.currentUser || auth.currentUser.isAnonymous) {
    return () => {};
  }

  // Spark Free-Tier Quota Optimization:
  // Subscribe ONLY to lightweight control & alert streams (notifications, tombstones, assessment_policy)
  // rather than attaching onSnapshot to large operational collections (scores/assessments/TP/BAB/PH).
  // Avoiding 8 large collection listeners eliminates duplicate boot snapshot reads and N*M fanout
  // reads across open teacher tabs, saving ~70% of daily Read units while keeping policy locks live.
  const unsubscribers = [
    onSnapshot(
      query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(30)),
      (snapshot) => {
        const items: AppNotification[] = [];
        snapshot.forEach((docSnap) => {
          items.push(docSnap.data() as AppNotification);
        });
        const removedIds: string[] = [];
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'removed') {
            removedIds.push(change.doc.id);
            const rawId = (change.doc.data() as any)?.id;
            if (rawId && rawId !== change.doc.id) {
              removedIds.push(rawId);
            }
          }
        });
        onDataUpdate({
          notifications: items,
          removedDocIds: removedIds.length > 0 ? { notifications: removedIds } : undefined
        });
      },
      (err) => {
        if (isQuotaExceededError(err)) {
          markQuotaExceeded(err?.message, 'read');
        } else {
          console.warn('Real-time notifications listener note:', err?.message || err);
        }
      }
    ),
    onSnapshot(
      doc(db, 'application_settings', 'tombstones'),
      (snap) => {
        if (snap.exists()) {
          updateTombstonesFromCloud(snap.data() as Record<string, string[]>);
        }
      },
      (err) => {
        if (isQuotaExceededError(err)) markQuotaExceeded(err?.message, 'read');
      }
    ),
    onSnapshot(
      doc(db, 'application_settings', 'assessment_policy'),
      (snap) => {
        if (snap.exists()) {
          onDataUpdate({ assessmentPolicy: normalizeAssessmentPolicy(snap.data() as AssessmentPolicyConfig) });
        }
      },
      (err) => {
        if (isQuotaExceededError(err)) markQuotaExceeded(err?.message, 'read');
      }
    )
  ];

  return () => {
    unsubscribers.forEach(unsub => unsub());
  };
}

/**
 * Checks whether any pending score document was updated more recently on the server
 * by another editor since this client loaded it.
 */
export async function checkScoresConflictBeforeSave(
  scores: AssessmentScore[],
  baseUpdatedAtById: Record<string, string>,
  currentUserId?: string
): Promise<{ hasConflict: boolean; conflicts: { id: string; message: string; serverUpdatedAt?: string }[] }> {
  const conflicts: { id: string; message: string; serverUpdatedAt?: string }[] = [];
  if (isReadQuotaExhausted || scores.length === 0 || Object.keys(baseUpdatedAtById).length === 0) {
    return { hasConflict: false, conflicts };
  }

  // Only inspect scores where client recorded a base timestamp and batch is compact (<= 45 students/class)
  const checkTargets = scores.filter((sc) => Boolean(baseUpdatedAtById[sc.id])).slice(0, 45);
  await Promise.all(
    checkTargets.map(async (sc) => {
      try {
        const snap = await getDocFromServer(doc(db, 'assessment_scores', sanitizeDocId(sc.id)));
        if (!snap.exists()) return;
        const serverScore = snap.data() as AssessmentScore;
        const conflict = detectScoreServerConflict({
          localBaseUpdatedAt: baseUpdatedAtById[sc.id],
          serverScore,
          currentUserId
        });
        if (conflict.hasConflict && conflict.message) {
          conflicts.push({
            id: sc.id,
            message: conflict.message,
            serverUpdatedAt: conflict.serverUpdatedAt
          });
        }
      } catch {
        // Offline or transient read miss handled gracefully without false positive conflict
      }
    })
  );

  return { hasConflict: conflicts.length > 0, conflicts };
}

/**
 * Directly save updated scores and optional notification to Cloud Firestore.
 * Uses bounded writeBatch chunks (<= 350 ops), optional server conflict guard,
 * and honest server confirmation status (never reports server success when offline/quota-exceeded/failed).
 */
export async function saveScoresToFirestoreDirect(
  scores: AssessmentScore[],
  notification?: AppNotification,
  options?: {
    baseUpdatedAtById?: Record<string, string>;
    currentUserId?: string;
    checkConflicts?: boolean;
  }
): Promise<SaveOperationResult<AssessmentScore>> {
  if (isWriteQuotaExhausted) {
    queuePendingSyncDocs(
      'assessment_scores',
      scores.map((s) => s.id)
    );
    if (notification?.id) {
      queuePendingSyncDocs('notifications', [notification.id]);
    }
    updateSyncState({
      status: 'quota_exceeded',
      quotaExceeded: true,
      message: 'Batas kuota harian Cloud Firebase tercapai. Nilai hanya tersimpan lokal di browser.'
    });
    return {
      success: false,
      savedToServer: false,
      status: 'LOCAL_ONLY_QUOTA',
      count: 0,
      quotaExceeded: true,
      message: 'Kuota harian Cloud Firebase tercapai. Data nilai tersimpan aman di browser & akan otomatis dikirim ke Cloud saat kuota pulih (~15.00 WIB).'
    };
  }

  try {
    await withTimeout(ensureFirebaseAuth(), 8000).catch(() => {});

    if (options?.checkConflicts && options.baseUpdatedAtById) {
      const conflictRes = await checkScoresConflictBeforeSave(
        scores,
        options.baseUpdatedAtById,
        options.currentUserId
      );
      if (conflictRes.hasConflict) {
        const firstConflict = conflictRes.conflicts[0];
        updateSyncState({
          status: 'error',
          message: firstConflict.message
        });
        return {
          success: false,
          savedToServer: false,
          status: 'CONFLICT_DETECTED',
          conflictDetected: true,
          count: 0,
          message: `${conflictRes.conflicts.length} data nilai mengalami konflik pembaruan server: ${firstConflict.message}`,
          error: firstConflict.message
        };
      }
    }

    const BATCH_LIMIT = notification ? 349 : 350;
    let savedCount = 0;

    if (scores.length === 0 && notification) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'notifications', sanitizeDocId(notification.id)), cleanForFirestore(notification), { merge: true });
      await withTimeout(batch.commit(), 20000);
    } else {
      for (let i = 0; i < scores.length; i += BATCH_LIMIT) {
        const chunk = scores.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        chunk.forEach((sc) => {
          // Full document write (without merge:true) so deleted map keys (sumatifMateriScores, chapterScores, formatifScores)
          // and cleared optional fields (manualFinalScore, sasNonTes, sasTes, naSas) are genuinely removed from Firestore.
          batch.set(doc(db, 'assessment_scores', sanitizeDocId(sc.id)), cleanForFirestore(sc));
        });
        const isLastChunk = i + BATCH_LIMIT >= scores.length;
        if (notification && isLastChunk) {
          batch.set(doc(db, 'notifications', sanitizeDocId(notification.id)), cleanForFirestore(notification), { merge: true });
        }
        await withTimeout(batch.commit(), 20000);
        savedCount += chunk.length;
      }
    }

    clearPendingSyncDocs(
      'assessment_scores',
      scores.map((s) => s.id)
    );
    if (notification?.id) {
      clearPendingSyncDocs('notifications', [notification.id]);
    }
    bumpCloudAppStateMeta({ operationalUpdated: true, collections: ['assessment_scores'] });

    const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    updateSyncState({
      status: 'synced',
      lastSyncTime: nowStr,
      message: `${savedCount} data nilai berhasil tersimpan di server Firestore (${nowStr})`
    });
    return {
      success: true,
      savedToServer: true,
      status: 'SAVED_SERVER',
      count: savedCount,
      message: `${savedCount} data nilai berhasil tersimpan di server.`,
      timestamp: new Date().toISOString()
    };
  } catch (err: any) {
    queuePendingSyncDocs(
      'assessment_scores',
      scores.map((s) => s.id)
    );
    if (notification?.id) {
      queuePendingSyncDocs('notifications', [notification.id]);
    }
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message);
      return {
        success: false,
        savedToServer: false,
        status: 'LOCAL_ONLY_QUOTA',
        count: 0,
        quotaExceeded: true,
        message: 'Batas kuota harian Cloud Firebase tercapai. Data tersimpan aman di penyimpanan lokal browser & otomatis disinkronkan saat kuota pulih (~15.00 WIB).',
        error: err?.message || 'quota-exceeded'
      };
    }
    const errMsg = err?.message || String(err);
    updateSyncState({
      status: 'error',
      message: `Gagal menyimpan nilai ke server: ${errMsg}`
    });
    return {
      success: false,
      savedToServer: false,
      status: 'FAILED_SERVER',
      count: 0,
      message: `Gagal menyimpan data ke server Firestore: ${errMsg}`,
      error: errMsg
    };
  }
}

/**
 * Mark multiple notifications as read in Firestore in batched writes.
 */
export async function markNotificationsReadInFirestore(notifIds: string[]): Promise<boolean> {
  if (!notifIds || notifIds.length === 0) return true;
  if (isWriteQuotaExhausted) return false;
  try {
    await ensureFirebaseAuth();
    const BATCH_SIZE = 350;
    for (let i = 0; i < notifIds.length; i += BATCH_SIZE) {
      const chunk = notifIds.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((id) => {
        batch.set(doc(db, 'notifications', sanitizeDocId(id)), { isRead: true }, { merge: true });
      });
      await withTimeout(batch.commit(), 15000);
    }
    return true;
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message);
    }
    return false;
  }
}

/**
 * Surgical sync: Updates a single document in a specific collection.
 * This is the PREFERRED method to save data changes as it uses only 1 write unit.
 */
export async function surgicalSync(
  collectionName: string,
  docId: string,
  data: any
): Promise<{ success: boolean; savedToServer?: boolean; error?: string; quotaExceeded?: boolean }> {
  if (isWriteQuotaExhausted) {
    queuePendingSyncDocs(collectionName, [docId]);
    return {
      success: false,
      savedToServer: false,
      quotaExceeded: true,
      error: 'Kuota harian Cloud Firebase tercapai. Data tersimpan lokal di browser.'
    };
  }

  try {
    await withTimeout(ensureFirebaseAuth(), 8000).catch(() => {});
    const cleanData = JSON.parse(JSON.stringify(data));
    const docRef = doc(db, collectionName, sanitizeDocId(docId));
    if (collectionName === 'assessment_scores') {
      await setDoc(docRef, cleanData);
    } else {
      await setDoc(docRef, cleanData, { merge: true });
    }
    clearPendingSyncDocs(collectionName, [docId]);
    
    if (collectionName !== 'application_settings' || docId !== 'app_state') {
      const targetKey =
        collectionName === 'application_settings' && (docId === 'description_bank' || docId === 'assessment_policy' || docId === 'tombstones')
          ? docId
          : collectionName;
      bumpCloudAppStateMeta({ collections: [targetKey] });
    }

    updateSyncState({
      status: 'synced',
      lastSyncTime: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      message: `Pembaruan ${collectionName} berhasil disinkronkan.`
    });
    
    return { success: true, savedToServer: true };
  } catch (err: any) {
    if (collectionName !== 'application_settings' || docId !== 'app_state') {
      queuePendingSyncDocs(collectionName, [docId]);
    }
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message);
      return {
        success: false,
        savedToServer: false,
        quotaExceeded: true,
        error: 'Kuota harian Cloud Firebase tercapai. Data tersimpan aman di penyimpanan lokal browser.'
      };
    }
    console.warn(`Surgical sync failed for ${collectionName}/${docId}:`, err);
    return { success: false, savedToServer: false, error: err?.message || String(err) };
  }
}

/**
 * Quota-efficient batch write to Cloud Firestore (chunks up to 350 docs per commit).
 * Honestly reports server status via SaveOperationResult.
 */
export async function saveBatchToFirestoreDirect<T extends { id: string }>(
  collectionName: string,
  items: T[]
): Promise<SaveOperationResult<T>> {
  if (items.length === 0) {
    return {
      success: true,
      savedToServer: true,
      status: 'SAVED_SERVER',
      count: 0,
      message: 'Tidak ada data yang perlu disimpan ke server.'
    };
  }
  if (isWriteQuotaExhausted) {
    if (collectionName !== 'user_profiles') {
      queuePendingSyncDocs(
        collectionName,
        items.map((i) => i.id)
      );
    }
    return {
      success: false,
      savedToServer: false,
      status: 'LOCAL_ONLY_QUOTA',
      count: 0,
      quotaExceeded: true,
      message: 'Batas kuota harian Cloud Firebase tercapai. Data hanya tersimpan di browser.',
      error: 'quota-exceeded'
    };
  }

  try {
    await withTimeout(ensureFirebaseAuth(), 8000).catch(() => {});
    const BATCH_SIZE = 350;
    let totalSaved = 0;

    for (let i = 0; i < items.length; i += BATCH_SIZE) {
      const chunk = items.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((item) => {
        batch.set(doc(db, collectionName, sanitizeDocId(item.id)), cleanForFirestore(item), {
          merge: true
        });
      });
      await withTimeout(batch.commit(), 20000);
      totalSaved += chunk.length;
    }

    if (collectionName !== 'user_profiles') {
      clearPendingSyncDocs(
        collectionName,
        items.map((i) => i.id)
      );
    }
    bumpCloudAppStateMeta({ collections: [collectionName] });

    const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    updateSyncState({
      status: 'synced',
      lastSyncTime: nowStr,
      message: `${totalSaved} data ${collectionName} berhasil tersimpan di server (${nowStr}).`
    });

    return {
      success: true,
      savedToServer: true,
      status: 'SAVED_SERVER',
      count: totalSaved,
      message: `${totalSaved} data ${collectionName} berhasil tersimpan di server.`,
      timestamp: new Date().toISOString()
    };
  } catch (err: any) {
    if (collectionName !== 'user_profiles') {
      queuePendingSyncDocs(
        collectionName,
        items.map((i) => i.id)
      );
    }
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message);
      return {
        success: false,
        savedToServer: false,
        status: 'LOCAL_ONLY_QUOTA',
        count: 0,
        quotaExceeded: true,
        message: 'Batas kuota harian Cloud Firebase tercapai. Data tersimpan aman di browser & akan otomatis disinkronkan saat kuota pulih (~15.00 WIB).',
        error: err?.message || 'quota-exceeded'
      };
    }
    const errMsg = err?.message || String(err);
    updateSyncState({
      status: 'error',
      message: `Gagal menyimpan batch ${collectionName} ke server: ${errMsg}`
    });
    return {
      success: false,
      savedToServer: false,
      status: 'FAILED_SERVER',
      count: 0,
      message: `Gagal menyimpan ${collectionName} ke server: ${errMsg}`,
      error: errMsg
    };
  }
}

/**
 * Delete a document from Cloud Firestore directly so deleted records do not reappear on refresh.
 */
export async function deleteDocFromFirestore(collectionName: string, docId: string): Promise<boolean> {
  addDeletedEntityId(collectionName, docId);
  queuePendingDocDeletes(collectionName, [docId]);
  if (isWriteQuotaExhausted) return true;
  try {
    await withTimeout(ensureFirebaseAuth(), 8000).catch(() => {});
    await withTimeout(deleteDoc(doc(db, collectionName, sanitizeDocId(docId))), 10000);
    clearPendingDocDeletes(collectionName, [docId]);
    bumpCloudAppStateMeta({ collections: [collectionName] });
    return true;
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markQuotaExceeded(err?.message, 'write');
      return true;
    } else {
      console.warn(`Failed to delete ${collectionName}/${docId} from Firestore:`, err);
      return false;
    }
  }
}

export async function deleteBatchFromFirestoreDirect(
  collectionName: string,
  docIds: string[]
): Promise<boolean> {
  const uniqueIds = Array.from(new Set(docIds.filter(Boolean)));
  if (uniqueIds.length === 0) return true;
  uniqueIds.forEach((id) => addDeletedEntityId(collectionName, id));
  queuePendingDocDeletes(collectionName, uniqueIds);
  if (isWriteQuotaExhausted) return true;

  try {
    await withTimeout(ensureFirebaseAuth(), 8000).catch(() => {});
    const BATCH_SIZE = 350;
    for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
      const chunk = uniqueIds.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((id) => {
        batch.delete(doc(db, collectionName, sanitizeDocId(id)));
      });
      await withTimeout(batch.commit(), 20000);
    }
    clearPendingDocDeletes(collectionName, uniqueIds);
    bumpCloudAppStateMeta({ collections: [collectionName] });
    return true;
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markQuotaExceeded(err?.message, 'write');
      return true;
    }
    console.warn(`Failed to batch delete from ${collectionName}:`, err);
    return false;
  }
}

/**
 * Direct verified batch save for Kokurikuler Scores to Cloud Firestore.
 * Returns exact success/error status so callers never falsely report saved when Firebase fails.
 */
export async function saveKokurikulerScoresDirect(
  scores: KokurikulerScore[]
): Promise<{ success: boolean; count: number; error?: string; quotaExceeded?: boolean }> {
  if (isWriteQuotaExhausted) {
    queuePendingSyncDocs(
      'kokurikuler_scores',
      scores.map((s) => s.id)
    );
    return {
      success: false,
      count: 0,
      quotaExceeded: true,
      error: 'Kuota harian Cloud Firebase tercapai. Data hanya tersimpan di penyimpanan lokal peramban.'
    };
  }
  if (scores.length === 0) {
    return { success: true, count: 0 };
  }

  try {
    await ensureFirebaseAuth();
    const BATCH_SIZE = 350;
    let totalSaved = 0;

    for (let i = 0; i < scores.length; i += BATCH_SIZE) {
      const chunk = scores.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((sc) => {
        batch.set(
          doc(db, 'kokurikuler_scores', sanitizeDocId(sc.id)),
          cleanForFirestore(sc),
          { merge: true }
        );
      });
      await withTimeout(batch.commit(), 20000);
      totalSaved += chunk.length;
    }

    clearPendingSyncDocs(
      'kokurikuler_scores',
      scores.map((s) => s.id)
    );
    bumpCloudAppStateMeta({ operationalUpdated: true, collections: ['kokurikuler_scores'] });
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    updateSyncState({
      status: 'synced',
      lastSyncTime: nowTime,
      message: `${totalSaved} capaian kokurikuler berhasil disimpan ke Firebase (${nowTime})`
    });

    return { success: true, count: totalSaved };
  } catch (err: any) {
    queuePendingSyncDocs(
      'kokurikuler_scores',
      scores.map((s) => s.id)
    );
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message);
      return {
        success: false,
        count: 0,
        quotaExceeded: true,
        error: 'Kuota harian Firebase tercapai. Penyimpanan ke Cloud gagal.'
      };
    }
    const errMsg = err?.message || String(err);
    updateSyncState({
      status: 'error',
      message: `Gagal menyimpan capaian kokurikuler ke Firebase: ${errMsg}`
    });
    return { success: false, count: 0, error: errMsg };
  }
}

/**
 * Direct verified batch save for Kokurikuler Descriptions to Cloud Firestore.
 */
export async function saveKokurikulerDescriptionsDirect(
  descriptions: KokurikulerDescription[]
): Promise<{ success: boolean; count: number; error?: string; quotaExceeded?: boolean }> {
  if (isWriteQuotaExhausted) {
    queuePendingSyncDocs(
      'kokurikuler_descriptions',
      descriptions.map((d) => d.id)
    );
    return {
      success: false,
      count: 0,
      quotaExceeded: true,
      error: 'Kuota harian Cloud Firebase tercapai. Penyimpanan ke Cloud gagal.'
    };
  }
  if (descriptions.length === 0) {
    return { success: true, count: 0 };
  }

  try {
    await ensureFirebaseAuth();
    const BATCH_SIZE = 350;
    let totalSaved = 0;

    for (let i = 0; i < descriptions.length; i += BATCH_SIZE) {
      const chunk = descriptions.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((desc) => {
        batch.set(
          doc(db, 'kokurikuler_descriptions', sanitizeDocId(desc.id)),
          cleanForFirestore(desc),
          { merge: true }
        );
      });
      await withTimeout(batch.commit(), 20000);
      totalSaved += chunk.length;
    }

    clearPendingSyncDocs(
      'kokurikuler_descriptions',
      descriptions.map((d) => d.id)
    );
    bumpCloudAppStateMeta({ operationalUpdated: true, collections: ['kokurikuler_descriptions'] });
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    updateSyncState({
      status: 'synced',
      lastSyncTime: nowTime,
      message: `${totalSaved} deskripsi kokurikuler berhasil disimpan ke Firebase (${nowTime})`
    });

    return { success: true, count: totalSaved };
  } catch (err: any) {
    queuePendingSyncDocs(
      'kokurikuler_descriptions',
      descriptions.map((d) => d.id)
    );
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message);
      return {
        success: false,
        count: 0,
        quotaExceeded: true,
        error: 'Kuota harian Firebase tercapai. Penyimpanan ke Cloud gagal.'
      };
    }
    const errMsg = err?.message || String(err);
    return { success: false, count: 0, error: errMsg };
  }
}

/**
 * Direct verified save for AssessmentPolicyConfig to application_settings/assessment_policy.
 */
export async function saveAssessmentPolicyDirect(
  policy: AssessmentPolicyConfig
): Promise<{ success: boolean; error?: string; quotaExceeded?: boolean }> {
  return surgicalSync('application_settings', 'assessment_policy', policy);
}

/**
 * Direct verified save for DescriptionBank to application_settings/description_bank.
 */
export async function saveDescriptionBankDirect(
  bank: SubjectDescriptionBank[],
  updatedBy?: string
): Promise<{ success: boolean; error?: string; quotaExceeded?: boolean }> {
  return surgicalSync('application_settings', 'description_bank', {
    items: bank,
    updatedAt: new Date().toISOString(),
    updatedBy: updatedBy || 'Administrator'
  });
}

/**
 * Direct full-document save for a DailyAssessmentRecord (Penilaian Harian)
 * into application_settings/ph_ctx_* so removed columns, mappings, or cleared cells
 * are genuinely deleted in Cloud Firestore without requiring firestore.rules changes.
 */
export async function saveDailyAssessmentRecordDirect(
  record: DailyAssessmentRecord
): Promise<SaveOperationResult<DailyAssessmentRecord>> {
  if (isWriteQuotaExhausted) {
    queuePendingSyncDocs('daily_assessments', [record.id]);
    return {
      success: false,
      savedToServer: false,
      status: 'LOCAL_ONLY_QUOTA',
      count: 0,
      quotaExceeded: true,
      message: 'Kuota harian Cloud Firebase tercapai. Data Penilaian Harian tersimpan aman di browser.'
    };
  }
  try {
    await ensureFirebaseAuth();
    const docId = sanitizeDocId(record.id);
    const payload: DailyAssessmentRecord = {
      ...record,
      docType: 'penilaian_harian'
    };
    await withTimeout(setDoc(doc(db, 'application_settings', docId), cleanForFirestore(payload)), 15000);
    clearPendingSyncDocs('daily_assessments', [record.id]);
    bumpCloudAppStateMeta({ operationalUpdated: true, collections: ['daily_assessments'] });
    const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    updateSyncState({
      status: 'synced',
      lastSyncTime: nowStr,
      message: `Data Penilaian Harian berhasil disimpan ke Cloud Firestore (${nowStr})`
    });
    return {
      success: true,
      savedToServer: true,
      status: 'SAVED_SERVER',
      count: 1,
      message: `Data Penilaian Harian berhasil tersimpan ke server Firestore (${nowStr}).`,
      timestamp: new Date().toISOString()
    };
  } catch (err: any) {
    queuePendingSyncDocs('daily_assessments', [record.id]);
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message);
      return {
        success: false,
        savedToServer: false,
        status: 'LOCAL_ONLY_QUOTA',
        count: 0,
        quotaExceeded: true,
        message: 'Batas kuota harian Cloud Firebase tercapai. Data tersimpan aman di browser.',
        error: err?.message
      };
    }
    const errMsg = err?.message || String(err);
    return {
      success: false,
      savedToServer: false,
      status: 'FAILED_SERVER',
      count: 0,
      message: `Gagal menyimpan Penilaian Harian ke server Firestore: ${errMsg}`,
      error: errMsg
    };
  }
}

/**
 * Direct full-document save for a GraduationSnapshot (Snapshot Arsip Kelulusan)
 * stored under application_settings/grad_snapshot_<cohortKey>.
 */
export async function saveGraduationSnapshotDirect(
  snapshot: GraduationSnapshot
): Promise<SaveOperationResult<GraduationSnapshot>> {
  if (isWriteQuotaExhausted) {
    queuePendingSyncDocs('application_settings', [snapshot.id]);
    return {
      success: false,
      savedToServer: false,
      status: 'LOCAL_ONLY_QUOTA',
      count: 0,
      quotaExceeded: true,
      message:
        'Kuota simpan Cloud harian tercapai. Snapshot Kelulusan tersimpan aman di browser & akan ikut pada Backup .json.'
    };
  }
  try {
    await ensureFirebaseAuth();
    const docId = sanitizeDocId(snapshot.id);
    const payload: GraduationSnapshot = {
      ...snapshot,
      docType: 'graduation_snapshot'
    };
    await withTimeout(
      setDoc(doc(db, 'application_settings', docId), cleanForFirestore(payload)),
      15000
    );
    clearPendingSyncDocs('application_settings', [snapshot.id]);
    bumpCloudAppStateMeta({ masterUpdated: true, collections: ['graduation_snapshots'] });
    const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    updateSyncState({
      status: 'synced',
      lastSyncTime: nowStr,
      message: `Snapshot Arsip Kelulusan ${snapshot.label} berhasil disinkronkan (${nowStr})`
    });
    return {
      success: true,
      savedToServer: true,
      status: 'SAVED_SERVER',
      count: 1,
      message: `Snapshot Arsip Kelulusan ${snapshot.label} tersimpan di server Firestore (${nowStr}).`,
      timestamp: new Date().toISOString()
    };
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message);
      return {
        success: false,
        savedToServer: false,
        status: 'LOCAL_ONLY_QUOTA',
        count: 0,
        quotaExceeded: true,
        message: 'Kuota simpan Cloud harian tercapai. Snapshot tersimpan aman di browser.',
        error: err?.message
      };
    }
    const errMsg = err?.message || String(err);
    return {
      success: false,
      savedToServer: false,
      status: 'FAILED_SERVER',
      count: 0,
      message: `Gagal menyimpan Snapshot Kelulusan ke Cloud: ${errMsg}`,
      error: errMsg
    };
  }
}

export const AUTO_BOOT_SYNC_STORAGE_KEY = 'erapor_auto_boot_sync_enabled_v1';

/**
 * Returns whether automatic full Cloud reads on page load are enabled.
 * Defaults to FALSE (strict Local-First mode) so opening/refreshing/deploying the app
 * never burns ~15K–22K Firestore read units automatically.
 */
export function isAutoBootCloudSyncEnabled(): boolean {
  try {
    return localStorage.getItem(AUTO_BOOT_SYNC_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setAutoBootCloudSyncEnabled(enabled: boolean): void {
  try {
    if (enabled) {
      localStorage.setItem(AUTO_BOOT_SYNC_STORAGE_KEY, 'true');
    } else {
      localStorage.removeItem(AUTO_BOOT_SYNC_STORAGE_KEY);
    }
  } catch {}
}

/**
 * Ultra-lightweight bootstrap for brand-new browsers/devices with empty localStorage:
 * reads ONLY `schools/smpn1rangsang` + `users` (~25 tiny docs max) so users can log in
 * without triggering a 35-collection (~22K read unit) full database download.
 */
export async function fetchLoginBootstrapFromFirestore(): Promise<{
  schoolProfile?: SchoolProfile;
  users?: User[];
}> {
  if (isReadQuotaExhausted) return {};
  try {
    await withTimeout(ensureFirebaseAuth(), 8000).catch(() => {});
    const [schoolSnap, usersSnap] = await withTimeout(
      Promise.all([
        getDoc(doc(db, 'schools', 'smpn1rangsang')).catch(() => null),
        getDocs(collection(db, 'users')).catch(() => null)
      ]),
      12000
    );
    markBootCheckDone();
    return {
      ...(schoolSnap && schoolSnap.exists() ? { schoolProfile: schoolSnap.data() as SchoolProfile } : {}),
      ...(usersSnap && !usersSnap.empty ? { users: usersSnap.docs.map((d) => d.data() as User) } : {})
    };
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message, 'read');
    }
    return {};
  }
}

/**
 * Synchronizes server-enforced role/scope bindings into `/auth_uid_bindings/{uid}`
 * so strict Firestore Security Rules can verify Admin, Guru, Wali Kelas, and Kepsek
 * without relying on client-supplied role claims.
 */
export async function syncAuthUidBindingsDirect(
  users: User[],
  activeAdmin?: User | null,
  options?: {
    provisionMissingPasswords?: boolean;
    teachers?: Teacher[];
  }
): Promise<{
  syncedCount: number;
  newlyBoundCount: number;
  updatedUsers: User[];
}> {
  if (isWriteQuotaExhausted) {
    return { syncedCount: 0, newlyBoundCount: 0, updatedUsers: users };
  }
  const fbUser = auth.currentUser;
  if (!fbUser || fbUser.isAnonymous) {
    return { syncedCount: 0, newlyBoundCount: 0, updatedUsers: users };
  }
  if (!activeAdmin || activeAdmin.role !== 'admin') {
    return { syncedCount: 0, newlyBoundCount: 0, updatedUsers: users };
  }

  const nowIso = new Date().toISOString();
  const teachers = options?.teachers || [];
  const resolveTeacherIdForUser = (u: User): string => {
    if (u.teacherId) return u.teacherId;
    const cleanNip = (u.nip || '').replace(/\s+/g, '').trim();
    const normName = (u.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const matched = teachers.find((t) => {
      if (cleanNip && (t.nip || '').replace(/\s+/g, '').trim() === cleanNip) return true;
      const tNorm = (t.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      return Boolean(normName && tNorm && normName === tNorm);
    });
    return matched?.id || '';
  };

  let newlyBoundCount = 0;
  const updatedUsers: User[] = [];
  const newlyBoundUsers: User[] = [];
  const bindingPayloads: Array<{ uid: string; payload: Record<string, any> }> = [];
  const seenUids = new Set<string>();

  // 1. Always ensure active verified Admin UID binding is present
  seenUids.add(fbUser.uid);
  const adminTeacherId = resolveTeacherIdForUser(activeAdmin);
  bindingPayloads.push({
    uid: fbUser.uid,
    payload: {
      uid: fbUser.uid,
      userId: activeAdmin.id,
      username: activeAdmin.username,
      email: fbUser.email || activeAdmin.username,
      name: activeAdmin.name,
      role: 'admin',
      ...(adminTeacherId ? { teacherId: adminTeacherId } : {}),
      ...(activeAdmin.classId ? { classId: activeAdmin.classId } : {}),
      status: activeAdmin.status === 'inactive' ? 'inactive' : 'active',
      updatedAt: nowIso
    }
  });

  // 2. Bind every staff user (optionally provisioning missing Email/Password UIDs)
  for (const u of users) {
    if (!u || !u.id) {
      updatedUsers.push(u);
      continue;
    }
    let resolvedUid = u.firebaseUid;
    if (
      !resolvedUid &&
      options?.provisionMissingPasswords &&
      u.status !== 'inactive' &&
      u.password &&
      u.password.length >= 6
    ) {
      const provisionedUid = await provisionStaffFirebaseAuthUid(u.username, u.password);
      if (provisionedUid) {
        resolvedUid = provisionedUid;
        newlyBoundCount++;
      }
    }

    const teacherId = resolveTeacherIdForUser(u);
    const enriched: User =
      resolvedUid && resolvedUid !== u.firebaseUid
        ? {
            ...u,
            firebaseUid: resolvedUid,
            ...(teacherId && !u.teacherId ? { teacherId } : {}),
            updatedAt: nowIso
          }
        : u;

    updatedUsers.push(enriched);
    if (resolvedUid && resolvedUid !== u.firebaseUid) {
      newlyBoundUsers.push(enriched);
    }

    if (resolvedUid && !seenUids.has(resolvedUid)) {
      seenUids.add(resolvedUid);
      bindingPayloads.push({
        uid: resolvedUid,
        payload: {
          uid: resolvedUid,
          userId: enriched.id,
          username: enriched.username,
          name: enriched.name,
          role: enriched.role,
          ...(teacherId ? { teacherId } : {}),
          ...(enriched.classId ? { classId: enriched.classId } : {}),
          status: enriched.status === 'inactive' ? 'inactive' : 'active',
          updatedAt: nowIso
        }
      });
    }

    // If active Admin signed in via Google, also bind their username+password UID (if >= 6 chars)
    // so both Google Login and Username/Password Admin Login work seamlessly with Zero-Trust rules.
    if (
      u.id === activeAdmin.id &&
      u.status !== 'inactive' &&
      u.password &&
      u.password.length >= 6
    ) {
      const emailPassUid = await provisionStaffFirebaseAuthUid(u.username, u.password);
      if (emailPassUid && !seenUids.has(emailPassUid)) {
        seenUids.add(emailPassUid);
        bindingPayloads.push({
          uid: emailPassUid,
          payload: {
            uid: emailPassUid,
            userId: enriched.id,
            username: enriched.username,
            name: enriched.name,
            role: enriched.role,
            ...(teacherId ? { teacherId } : {}),
            ...(enriched.classId ? { classId: enriched.classId } : {}),
            status: 'active',
            updatedAt: nowIso
          }
        });
      }
    }
  }

  let syncedCount = 0;
  try {
    const BATCH_SIZE = 350;
    for (let i = 0; i < bindingPayloads.length; i += BATCH_SIZE) {
      const chunk = bindingPayloads.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((entry) => {
        batch.set(doc(db, 'auth_uid_bindings', entry.uid), cleanForFirestore(entry.payload), {
          merge: true
        });
      });
      await withTimeout(batch.commit(), 15000);
      syncedCount += chunk.length;
    }

    if (newlyBoundUsers.length > 0) {
      await saveBatchToFirestoreDirect('users', newlyBoundUsers).catch(() => {});
      const profiles = newlyBoundUsers.map((u) => sanitizeUserForPublicProfile(u));
      await saveBatchToFirestoreDirect('user_profiles', profiles).catch(() => {});
    }
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      await markQuotaExceeded(err?.message, 'write');
    } else {
      console.warn('syncAuthUidBindingsDirect note:', err?.message || err);
    }
  }

  return { syncedCount, newlyBoundCount, updatedUsers };
}

