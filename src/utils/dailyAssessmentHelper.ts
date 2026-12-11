import {
  AcademicYearPeriod,
  AssessmentPolicyConfig,
  AssessmentScore,
  Classroom,
  DailyAssessmentColumn,
  DailyAssessmentRecord,
  DailyChapterMapping,
  DailySyncedChapterMeta,
  DailySyncHistoryEntry,
  LearningChapter,
  Student,
  Subject,
  SummativeAssessment,
  User
} from '../types/erapor';
import {
  buildDeterministicScoreId,
  clampScore0To100,
  computeStudentReportScore,
  getEffectiveSasScore,
  ResolvedSchoolWeights
} from './assessmentCalculation';
import { checkLegacyScoreProtection } from './authorizationGuard';
import { normalizeAcademicYearValue, normalizeSemesterValue } from './electiveSubjectHelper';

const sanitizeSegment = (val: string): string =>
  String(val || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');

export const buildDailyAssessmentContextId = (
  academicYear: string,
  semester: 'Ganjil' | 'Genap',
  subjectId: string,
  classId: string
): string => {
  return `ph_ctx_${sanitizeSegment(academicYear)}_${normalizeSemesterValue(semester)}_${sanitizeSegment(
    subjectId
  )}_${sanitizeSegment(classId)}`;
};

export const buildDeterministicPhSummativeId = (chapterId: string, studentId: string): string =>
  `sa-ph-${sanitizeSegment(chapterId)}-${sanitizeSegment(studentId)}`;

export const createDefaultDailyColumns = (nowIso = new Date().toISOString()): DailyAssessmentColumn[] => [
  { id: 'ph-1', code: 'PH 1', name: 'PH 1', orderIndex: 1, createdAt: nowIso, updatedAt: nowIso },
  { id: 'ph-2', code: 'PH 2', name: 'PH 2', orderIndex: 2, createdAt: nowIso, updatedAt: nowIso },
  { id: 'ph-3', code: 'PH 3', name: 'PH 3', orderIndex: 3, createdAt: nowIso, updatedAt: nowIso },
  { id: 'ph-4', code: 'PH 4', name: 'PH 4', orderIndex: 4, createdAt: nowIso, updatedAt: nowIso }
];

export const createEmptyDailyAssessmentRecord = (params: {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  subjectId: string;
  classId: string;
  teacherId?: string;
  teacherName?: string;
  updatedBy?: string;
  updatedById?: string;
}): DailyAssessmentRecord => {
  const nowIso = new Date().toISOString();
  return {
    id: buildDailyAssessmentContextId(
      params.academicYear,
      params.semester,
      params.subjectId,
      params.classId
    ),
    docType: 'penilaian_harian',
    academicYear: params.academicYear,
    semester: params.semester,
    subjectId: params.subjectId,
    classId: params.classId,
    teacherId: params.teacherId,
    teacherName: params.teacherName,
    columns: createDefaultDailyColumns(nowIso),
    scoresByStudent: {},
    mappingsByChapter: {},
    syncedChapters: {},
    syncHistory: [],
    updatedAt: nowIso,
    updatedBy: params.updatedBy,
    updatedById: params.updatedById
  };
};

export const addDailyColumn = (
  record: DailyAssessmentRecord,
  customName?: string
): { record: DailyAssessmentRecord; addedColumn: DailyAssessmentColumn } => {
  const nowIso = new Date().toISOString();
  const existingCols = [...(record.columns || [])].sort((a, b) => a.orderIndex - b.orderIndex);
  const existingNums = existingCols
    .map((c) => {
      const m = `${c.code} ${c.id}`.match(/ph[\s-]*(\d+)/i);
      return m ? parseInt(m[1], 10) : 0;
    })
    .filter((n) => Number.isFinite(n) && n > 0);
  const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : existingCols.length + 1;
  const code = `PH ${nextNum}`;
  let candidateId = `ph-${nextNum}`;
  const usedIds = new Set(existingCols.map((c) => c.id));
  if (usedIds.has(candidateId)) {
    candidateId = `ph-${nextNum}-${Date.now().toString(36)}`;
  }

  const addedColumn: DailyAssessmentColumn = {
    id: candidateId,
    code,
    name: customName && customName.trim() ? customName.trim() : code,
    orderIndex: existingCols.length > 0 ? existingCols[existingCols.length - 1].orderIndex + 1 : 1,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  return {
    addedColumn,
    record: {
      ...record,
      columns: [...existingCols, addedColumn],
      updatedAt: nowIso
    }
  };
};

export const renameDailyColumn = (
  record: DailyAssessmentRecord,
  colId: string,
  newName: string
): DailyAssessmentRecord => {
  const nowIso = new Date().toISOString();
  const trimmed = newName.trim();
  return {
    ...record,
    columns: (record.columns || []).map((col) =>
      col.id === colId
        ? { ...col, name: trimmed || col.code, updatedAt: nowIso }
        : col
    ),
    updatedAt: nowIso
  };
};

export const deleteDailyColumn = (
  record: DailyAssessmentRecord,
  colId: string
): DailyAssessmentRecord => {
  const nowIso = new Date().toISOString();
  const remainingCols = (record.columns || [])
    .filter((c) => c.id !== colId)
    .map((c, idx) => ({ ...c, orderIndex: idx + 1 }));

  const nextScoresByStudent: Record<string, Record<string, number>> = {};
  Object.entries(record.scoresByStudent || {}).forEach(([studentId, colMap]) => {
    if (!colMap) return;
    const filtered: Record<string, number> = {};
    Object.entries(colMap).forEach(([cId, val]) => {
      if (cId !== colId && typeof val === 'number' && Number.isFinite(val)) {
        filtered[cId] = val;
      }
    });
    if (Object.keys(filtered).length > 0) {
      nextScoresByStudent[studentId] = filtered;
    }
  });

  const nextMappings: Record<string, DailyChapterMapping> = {};
  Object.entries(record.mappingsByChapter || {}).forEach(([chId, mapping]) => {
    if (!mapping) return;
    const nextIds = (mapping.phColumnIds || []).filter((id) => id !== colId);
    nextMappings[chId] = {
      ...mapping,
      phColumnIds: nextIds,
      updatedAt: mapping.phColumnIds.includes(colId) ? nowIso : mapping.updatedAt
    };
  });

  return {
    ...record,
    columns: remainingCols,
    scoresByStudent: nextScoresByStudent,
    mappingsByChapter: nextMappings,
    updatedAt: nowIso
  };
};

export interface ParsedDailyScoreInput {
  isEmpty: boolean;
  value?: number;
  error?: string;
}

/**
 * Parses a PH score input:
 * - Empty string or '-' -> isEmpty: true, value: undefined (NEVER treated as 0!)
 * - Explicit '0' -> isEmpty: false, value: 0 (valid!)
 * - Supports Indonesian comma decimal ('85,5' -> 85.5)
 * - Enforces scale 0..100
 */
export const parseDailyScoreInput = (raw: string | number | null | undefined): ParsedDailyScoreInput => {
  if (raw === null || raw === undefined) {
    return { isEmpty: true };
  }
  const str = String(raw).trim();
  if (str === '' || str === '-') {
    return { isEmpty: true };
  }
  const normalized = str.replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return { isEmpty: false, error: `"${str}" bukan angka yang valid` };
  }
  const num = Number(normalized);
  if (!Number.isFinite(num)) {
    return { isEmpty: false, error: `"${str}" bukan angka yang valid` };
  }
  if (num < 0 || num > 100) {
    return { isEmpty: false, error: `Nilai ${num} di luar skala 0–100` };
  }
  return { isEmpty: false, value: Math.round(num * 100) / 100 };
};

export const setStudentDailyScore = (
  record: DailyAssessmentRecord,
  studentId: string,
  colId: string,
  value: number | undefined
): DailyAssessmentRecord => {
  const nowIso = new Date().toISOString();
  const nextScores = { ...(record.scoresByStudent || {}) };
  const studentMap = { ...(nextScores[studentId] || {}) };

  if (value === undefined || !Number.isFinite(value)) {
    delete studentMap[colId];
  } else {
    studentMap[colId] = Math.round(clampScore0To100(value) * 100) / 100;
  }

  if (Object.keys(studentMap).length === 0) {
    delete nextScores[studentId];
  } else {
    nextScores[studentId] = studentMap;
  }

  return {
    ...record,
    scoresByStudent: nextScores,
    updatedAt: nowIso
  };
};

export interface PhMappingConflictInfo {
  chapterId: string;
  chapterCode: string;
  chapterTitle: string;
}

export const findPhMappingConflicts = (
  mappingsByChapter: Record<string, DailyChapterMapping>,
  phColumnId: string,
  targetChapterId: string,
  validChapterIds?: Set<string>
): PhMappingConflictInfo[] => {
  const conflicts: PhMappingConflictInfo[] = [];
  Object.values(mappingsByChapter || {}).forEach((mapping) => {
    if (!mapping || mapping.chapterId === targetChapterId) return;
    if (validChapterIds && !validChapterIds.has(mapping.chapterId)) return;
    if ((mapping.phColumnIds || []).includes(phColumnId)) {
      conflicts.push({
        chapterId: mapping.chapterId,
        chapterCode: mapping.chapterCode || 'BAB',
        chapterTitle: mapping.chapterTitle || ''
      });
    }
  });
  return conflicts;
};

export interface TogglePhMappingResult {
  status: 'updated' | 'conflict' | 'locked';
  conflicts: PhMappingConflictInfo[];
  record: DailyAssessmentRecord;
  reason?: string;
}

export const togglePhMappingForChapter = (params: {
  record: DailyAssessmentRecord;
  chapter: LearningChapter;
  allContextChapters?: LearningChapter[];
  phColumnId: string;
  allowDuplicate?: boolean;
  moveFromOtherChapters?: boolean;
  actorName?: string;
}): TogglePhMappingResult => {
  const {
    record,
    chapter,
    allContextChapters,
    phColumnId,
    allowDuplicate = false,
    moveFromOtherChapters = false,
    actorName
  } = params;

  if (chapter.isLocked) {
    return {
      status: 'locked',
      conflicts: [],
      record,
      reason: `${chapter.code} (${chapter.title}) sedang terkunci sehingga pemetaannya tidak dapat diubah.`
    };
  }

  const nowIso = new Date().toISOString();
  const validIds = allContextChapters ? new Set(allContextChapters.map((c) => c.id)) : undefined;
  const currentMapping: DailyChapterMapping = record.mappingsByChapter?.[chapter.id] || {
    chapterId: chapter.id,
    chapterCode: chapter.code,
    chapterTitle: chapter.title,
    phColumnIds: [],
    updatedAt: nowIso,
    updatedBy: actorName
  };

  const isCurrentlyChecked = currentMapping.phColumnIds.includes(phColumnId);
  if (isCurrentlyChecked) {
    const nextMappings: Record<string, DailyChapterMapping> = {
      ...(record.mappingsByChapter || {}),
      [chapter.id]: {
        ...currentMapping,
        chapterCode: chapter.code,
        chapterTitle: chapter.title,
        phColumnIds: currentMapping.phColumnIds.filter((id) => id !== phColumnId),
        updatedAt: nowIso,
        updatedBy: actorName
      }
    };
    return {
      status: 'updated',
      conflicts: [],
      record: { ...record, mappingsByChapter: nextMappings, updatedAt: nowIso }
    };
  }

  const conflicts = findPhMappingConflicts(
    record.mappingsByChapter || {},
    phColumnId,
    chapter.id,
    validIds
  );

  if (conflicts.length > 0 && !allowDuplicate && !moveFromOtherChapters) {
    return {
      status: 'conflict',
      conflicts,
      record,
      reason: `Penilaian harian ini sudah dipetakan ke ${conflicts
        .map((c) => `${c.chapterCode}${c.chapterTitle ? ` (${c.chapterTitle})` : ''}`)
        .join(', ')}.`
    };
  }

  const nextMappings: Record<string, DailyChapterMapping> = { ...(record.mappingsByChapter || {}) };
  if (moveFromOtherChapters && conflicts.length > 0) {
    conflicts.forEach((c) => {
      const other = nextMappings[c.chapterId];
      if (other) {
        nextMappings[c.chapterId] = {
          ...other,
          phColumnIds: other.phColumnIds.filter((id) => id !== phColumnId),
          updatedAt: nowIso,
          updatedBy: actorName
        };
      }
    });
  }

  const validColOrder = new Map((record.columns || []).map((c, idx) => [c.id, idx]));
  const nextPhIds = Array.from(new Set([...currentMapping.phColumnIds, phColumnId])).sort(
    (a, b) => (validColOrder.get(a) ?? 999) - (validColOrder.get(b) ?? 999)
  );

  nextMappings[chapter.id] = {
    ...currentMapping,
    chapterCode: chapter.code,
    chapterTitle: chapter.title,
    phColumnIds: nextPhIds,
    updatedAt: nowIso,
    updatedBy: actorName
  };

  return {
    status: 'updated',
    conflicts,
    record: { ...record, mappingsByChapter: nextMappings, updatedAt: nowIso }
  };
};

export interface PhMappingSummary {
  mappedPhs: { column: DailyAssessmentColumn; chapters: { id: string; code: string; title: string }[] }[];
  unmappedPhs: DailyAssessmentColumn[];
  duplicatePhs: { column: DailyAssessmentColumn; chapters: { id: string; code: string; title: string }[] }[];
}

export const getPhMappingSummary = (
  record: DailyAssessmentRecord,
  contextChapters: LearningChapter[]
): PhMappingSummary => {
  const chapterById = new Map(contextChapters.map((c) => [c.id, c]));
  const mappedPhs: PhMappingSummary['mappedPhs'] = [];
  const unmappedPhs: DailyAssessmentColumn[] = [];
  const duplicatePhs: PhMappingSummary['duplicatePhs'] = [];

  (record.columns || []).forEach((col) => {
    const chList: { id: string; code: string; title: string }[] = [];
    Object.values(record.mappingsByChapter || {}).forEach((m) => {
      const ch = m ? chapterById.get(m.chapterId) : undefined;
      if (ch && (m.phColumnIds || []).includes(col.id)) {
        chList.push({ id: ch.id, code: ch.code, title: ch.title });
      }
    });
    if (chList.length === 0) {
      unmappedPhs.push(col);
    } else {
      mappedPhs.push({ column: col, chapters: chList });
      if (chList.length > 1) {
        duplicatePhs.push({ column: col, chapters: chList });
      }
    }
  });

  return { mappedPhs, unmappedPhs, duplicatePhs };
};

export interface ComputedStudentChapterAverage {
  average?: number;
  filledCount: number;
  totalMappedCount: number;
  breakdown: Record<string, number>;
}

/**
 * Computes average of mapped PH columns for a single student & BAB.
 * Empty cells are NOT treated as 0; explicit 0 IS counted.
 */
export const computeStudentChapterAverageFromDaily = (
  studentScores: Record<string, number> | undefined,
  phColumnIds: string[]
): ComputedStudentChapterAverage => {
  const breakdown: Record<string, number> = {};
  const values: number[] = [];

  phColumnIds.forEach((colId) => {
    const val = studentScores?.[colId];
    if (typeof val === 'number' && Number.isFinite(val)) {
      const clamped = clampScore0To100(val);
      breakdown[colId] = clamped;
      values.push(clamped);
    }
  });

  if (values.length === 0) {
    return {
      average: undefined,
      filledCount: 0,
      totalMappedCount: phColumnIds.length,
      breakdown
    };
  }

  const rawAvg = values.reduce((acc, v) => acc + v, 0) / values.length;
  return {
    average: Math.round(clampScore0To100(rawAvg) * 100) / 100,
    filledCount: values.length,
    totalMappedCount: phColumnIds.length,
    breakdown
  };
};

export interface ChapterStudentSyncInspection {
  studentId: string;
  studentName: string;
  computedAverage?: number;
  breakdown: Record<string, number>;
  existingBabScore?: number;
  lastSyncedScore?: number;
  isLocked: boolean;
  lockReason?: string;
  isManualOverride: boolean;
  manualOverrideReason?: string;
  needsSync: boolean;
}

export interface ChapterSyncStatusSummary {
  chapter: LearningChapter;
  mappedColumnIds: string[];
  mappedColumnLabels: string[];
  hasSyncedBefore: boolean;
  lastSyncedAt?: string;
  lastSyncedBy?: string;
  isStale: boolean;
  staleCount: number;
  manualOverrideCount: number;
  lockedCount: number;
  readyCount: number;
  studentInspections: ChapterStudentSyncInspection[];
}

const toMs = (iso?: string): number => {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const inspectChapterSyncStatus = (params: {
  record: DailyAssessmentRecord;
  chapter: LearningChapter;
  students: Student[];
  existingScores: AssessmentScore[];
  summativeAssessments: SummativeAssessment[];
  academicYears?: AcademicYearPeriod[];
  assessmentPolicy?: Partial<AssessmentPolicyConfig> | null;
  currentUser?: User | null;
}): ChapterSyncStatusSummary => {
  const {
    record,
    chapter,
    students,
    existingScores,
    summativeAssessments,
    academicYears = [],
    assessmentPolicy,
    currentUser
  } = params;

  const colMap = new Map((record.columns || []).map((c) => [c.id, c]));
  const mapping = record.mappingsByChapter?.[chapter.id];
  const mappedColumnIds = (mapping?.phColumnIds || []).filter((id) => colMap.has(id));
  const mappedColumnLabels = mappedColumnIds.map((id) => {
    const col = colMap.get(id)!;
    return col.name && col.name !== col.code ? `${col.code} (${col.name})` : col.code;
  });

  const syncedMeta = record.syncedChapters?.[chapter.id];
  const hasSyncedBefore = Boolean(syncedMeta && syncedMeta.lastSyncedAt);
  const targetNormYear = normalizeAcademicYearValue(record.academicYear);
  const targetNormSem = normalizeSemesterValue(record.semester);

  const scoreByStudentId = new Map<string, AssessmentScore>();
  existingScores.forEach((sc) => {
    if (
      sc.subjectId === record.subjectId &&
      normalizeAcademicYearValue(sc.academicYear) === targetNormYear &&
      normalizeSemesterValue(sc.semester) === targetNormSem
    ) {
      scoreByStudentId.set(sc.studentId, sc);
    }
  });

  let staleCount = 0;
  let manualOverrideCount = 0;
  let lockedCount = 0;
  let readyCount = 0;

  const mappingChanged =
    hasSyncedBefore &&
    JSON.stringify([...(syncedMeta?.sourcePhColumnIds || [])].sort()) !==
      JSON.stringify([...mappedColumnIds].sort());

  const studentInspections: ChapterStudentSyncInspection[] = students.map((std) => {
    const computed = computeStudentChapterAverageFromDaily(
      record.scoresByStudent?.[std.id],
      mappedColumnIds
    );
    const existingScore = scoreByStudentId.get(std.id);
    const currentChapterScore =
      existingScore?.chapterScores?.[chapter.id] ?? existingScore?.sumatifMateriScores?.[chapter.id];
    const lastSyncedScore = syncedMeta?.syncedScoresByStudent?.[std.id];

    const legacyCheck = checkLegacyScoreProtection({
      score:
        existingScore ||
        ({
          academicYear: record.academicYear,
          semester: record.semester
        } as AssessmentScore),
      academicYears,
      assessmentPolicy: assessmentPolicy as AssessmentPolicyConfig | undefined,
      user: currentUser
    });

    const isLocked = Boolean(chapter.isLocked || legacyCheck.isProtected);
    const lockReason = chapter.isLocked
      ? `${chapter.code} terkunci di Asesmen Sumatif.`
      : legacyCheck.isProtected
      ? legacyCheck.reason
      : undefined;

    // Detect external manual summatives for this chapter
    const studentSummativesForChapter = (summativeAssessments || []).filter(
      (sa) =>
        sa.studentId === std.id &&
        sa.subjectId === record.subjectId &&
        sa.chapterId === chapter.id &&
        normalizeAcademicYearValue(sa.academicYear) === targetNormYear &&
        normalizeSemesterValue(sa.semester) === targetNormSem
    );
    const nonPhSummatives = studentSummativesForChapter.filter(
      (sa) => sa.source !== 'penilaian_harian' && !sa.id.startsWith('sa-ph-')
    );

    let isManualOverride = false;
    let manualOverrideReason: string | undefined;

    if (syncedMeta) {
      if (lastSyncedScore !== undefined) {
        if (
          typeof currentChapterScore === 'number' &&
          Math.abs(currentChapterScore - lastSyncedScore) > 0.01
        ) {
          isManualOverride = true;
          manualOverrideReason = `Nilai BAB diubah manual (${lastSyncedScore} → ${currentChapterScore}).`;
        } else if (
          currentChapterScore === undefined &&
          toMs(existingScore?.updatedAt) > toMs(syncedMeta.lastSyncedAt)
        ) {
          isManualOverride = true;
          manualOverrideReason = 'Nilai BAB dihapus/diedit manual di pengolahan nilai.';
        } else if (
          nonPhSummatives.some((sa) => toMs(sa.updatedAt) > toMs(syncedMeta.lastSyncedAt))
        ) {
          isManualOverride = true;
          manualOverrideReason = 'Terdapat input manual Asesmen Sumatif yang lebih baru.';
        }
      } else if (
        typeof currentChapterScore === 'number' ||
        nonPhSummatives.length > 0
      ) {
        isManualOverride = true;
        manualOverrideReason = 'Sudah memiliki nilai BAB manual sebelum sinkronisasi PH.';
      }
    } else if (typeof currentChapterScore === 'number' || nonPhSummatives.length > 0) {
      isManualOverride = true;
      manualOverrideReason = 'Sudah memiliki nilai BAB manual di Asesmen Sumatif.';
    }

    const scoreDiffersFromLastSync =
      computed.average !== undefined
        ? lastSyncedScore === undefined || Math.abs(computed.average - lastSyncedScore) > 0.01
        : lastSyncedScore !== undefined;

    const needsSync =
      mappedColumnIds.length > 0 &&
      (scoreDiffersFromLastSync ||
        (hasSyncedBefore && mappingChanged && computed.average !== undefined) ||
        (!hasSyncedBefore && computed.average !== undefined));

    if (isLocked) lockedCount++;
    if (isManualOverride) manualOverrideCount++;
    if (hasSyncedBefore && (scoreDiffersFromLastSync || mappingChanged)) staleCount++;
    if (!isLocked && !isManualOverride && computed.average !== undefined) readyCount++;

    return {
      studentId: std.id,
      studentName: std.name,
      computedAverage: computed.average,
      breakdown: computed.breakdown,
      existingBabScore: currentChapterScore,
      lastSyncedScore,
      isLocked,
      lockReason,
      isManualOverride,
      manualOverrideReason,
      needsSync
    };
  });

  const isStale = hasSyncedBefore && (mappingChanged || staleCount > 0);

  return {
    chapter,
    mappedColumnIds,
    mappedColumnLabels,
    hasSyncedBefore,
    lastSyncedAt: syncedMeta?.lastSyncedAt,
    lastSyncedBy: syncedMeta?.lastSyncedBy,
    isStale,
    staleCount,
    manualOverrideCount,
    lockedCount,
    readyCount,
    studentInspections
  };
};

export interface BuildDailySyncResult {
  updatedRecord: DailyAssessmentRecord;
  scoresToSave: AssessmentScore[];
  summativesToSave: SummativeAssessment[];
  summativeIdsToDelete: string[];
  affectedCount: number;
  skippedLockedCount: number;
  skippedManualOverrideCount: number;
  historyEntries: DailySyncHistoryEntry[];
}

/**
 * Synchronizes mapped PH averages to Asesmen Sumatif (SummativeAssessment + AssessmentScore.chapterScores)
 * strictly preserving Formatif TP/KKTP, SAS, descriptions, locked periods/BABs, and manual edits.
 */
export const buildDailyToSummativeSyncPayloads = (params: {
  record: DailyAssessmentRecord;
  targetChapterIds: string[];
  students: Student[];
  contextChapters: LearningChapter[];
  existingScores: AssessmentScore[];
  existingSummatives: SummativeAssessment[];
  subject: Subject;
  classroom: Classroom;
  weights: ResolvedSchoolWeights;
  academicYears?: AcademicYearPeriod[];
  assessmentPolicy?: Partial<AssessmentPolicyConfig> | null;
  currentUser: User;
  resolvedTeacherId?: string;
  actionType?: 'sync' | 'update';
  overwriteManualOverrides?: boolean;
  allowAdminOverrideLocked?: boolean;
}): BuildDailySyncResult => {
  const {
    record,
    targetChapterIds,
    students,
    contextChapters,
    existingScores,
    existingSummatives,
    subject,
    classroom,
    weights,
    academicYears = [],
    assessmentPolicy,
    currentUser,
    resolvedTeacherId,
    actionType = 'sync',
    overwriteManualOverrides = false,
    allowAdminOverrideLocked = false
  } = params;

  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);
  const actorName = currentUser.name || 'Guru';
  const teacherId = resolvedTeacherId || currentUser.teacherId || currentUser.id || 'guru';
  const targetNormYear = normalizeAcademicYearValue(record.academicYear);
  const targetNormSem = normalizeSemesterValue(record.semester);

  const chapterMap = new Map(contextChapters.map((c) => [c.id, c]));
  const workingScoresByStudent = new Map<string, AssessmentScore>();
  existingScores.forEach((sc) => {
    if (
      sc.subjectId === subject.id &&
      normalizeAcademicYearValue(sc.academicYear) === targetNormYear &&
      normalizeSemesterValue(sc.semester) === targetNormSem
    ) {
      workingScoresByStudent.set(sc.studentId, sc);
    }
  });

  const dirtyStudentIds = new Set<string>();
  const summativesToSave: SummativeAssessment[] = [];
  const summativeIdsToDeleteSet = new Set<string>();
  const nextSyncedChapters: Record<string, DailySyncedChapterMeta> = {
    ...(record.syncedChapters || {})
  };
  const historyEntries: DailySyncHistoryEntry[] = [];

  let totalAffected = 0;
  let totalSkippedLocked = 0;
  let totalSkippedManual = 0;

  targetChapterIds.forEach((chId) => {
    const chapter = chapterMap.get(chId);
    if (!chapter) return;

    const inspection = inspectChapterSyncStatus({
      record,
      chapter,
      students,
      existingScores: Array.from(workingScoresByStudent.values()),
      summativeAssessments: existingSummatives,
      academicYears,
      assessmentPolicy,
      currentUser
    });

    if (chapter.isLocked) {
      totalSkippedLocked += students.length;
      return;
    }

    if (inspection.mappedColumnIds.length === 0) {
      return;
    }

    const syncedScoresByStudent: Record<string, number> = {
      ...(nextSyncedChapters[chId]?.syncedScoresByStudent || {})
    };
    const phBreakdownByStudent: Record<string, Record<string, number>> = {
      ...(nextSyncedChapters[chId]?.phBreakdownByStudent || {})
    };

    let chAffected = 0;
    let chSkippedLocked = 0;
    let chSkippedManual = 0;

    inspection.studentInspections.forEach((row) => {
      const existing = workingScoresByStudent.get(row.studentId);
      const adminCanOverrideLock = currentUser.role === 'admin' && allowAdminOverrideLocked;
      const legacyCheck = checkLegacyScoreProtection({
        score:
          existing ||
          ({
            academicYear: record.academicYear,
            semester: record.semester
          } as AssessmentScore),
        academicYears,
        assessmentPolicy: assessmentPolicy as AssessmentPolicyConfig | undefined,
        user: currentUser
      });

      if (legacyCheck.isProtected && !adminCanOverrideLock) {
        chSkippedLocked++;
        return;
      }

      if (row.isManualOverride && !overwriteManualOverrides) {
        chSkippedManual++;
        return;
      }

      const phSaId = buildDeterministicPhSummativeId(chapter.id, row.studentId);
      const effectiveTpIds = chapter.linkedTpIds?.length ? chapter.linkedTpIds : ['tp-general'];

      // If computedAverage is undefined (teacher cleared all mapped PH cells), remove PH summative & clear chapter score
      if (row.computedAverage === undefined) {
        const hadExistingPhSa = existingSummatives.some((sa) => sa.id === phSaId);
        if (hadExistingPhSa) {
          summativeIdsToDeleteSet.add(phSaId);
        }
        delete syncedScoresByStudent[row.studentId];
        delete phBreakdownByStudent[row.studentId];

        if (existing && (existing.chapterScores?.[chId] !== undefined || existing.dailyAssessmentSources?.[chId])) {
          const nextChapterScores = { ...(existing.chapterScores || {}) };
          delete nextChapterScores[chId];
          const nextMateriScores = { ...(existing.sumatifMateriScores || {}) };
          delete nextMateriScores[chId];
          const nextSources = { ...(existing.dailyAssessmentSources || {}) };
          delete nextSources[chId];

          const calc = computeStudentReportScore({
            chapters: contextChapters,
            chapterScores: nextChapterScores,
            sasScore: weights.sasConducted ? getEffectiveSasScore(existing) : undefined,
            formatifScore: existing.formatifAverage,
            formatifScores: existing.formatifScores,
            manualFinalScore: existing.manualFinalScore,
            lingkupMateriWeightPercent: weights.lingkupMateriWeightPercent,
            babWeightPercent: weights.babWeightPercent,
            sasWeightPercent: weights.sasWeightPercent,
            sasConducted: weights.sasConducted,
            sasNotConductedPolicy: weights.sasNotConductedPolicy,
            assessmentPolicy,
            passingCriteria: subject.kkm || weights.passingCriteria
          });

          const resolvedFinal =
            calc.finalScore !== undefined && Number.isFinite(calc.finalScore) ? calc.finalScore : 0;
          const updatedScore: AssessmentScore = {
            ...existing,
            chapterScores: nextChapterScores,
            sumatifMateriScores: nextMateriScores,
            dailyAssessmentSources: nextSources,
            babAverage: calc.babAverage,
            babWeightPercent: calc.effectiveBabWeightPercent,
            sasWeightPercent: calc.effectiveSasWeightPercent,
            sumatifAverage: calc.sumatifAverage,
            rawFinalScore: calc.rawFinalScore,
            finalScore: resolvedFinal,
            predicate: calc.predicate || 'D',
            finalScoreBreakdown: calc.breakdownText,
            hasMissingComponents: calc.hasMissingComponents,
            missingComponentNote: calc.missingComponentNote,
            completenessStatus: calc.completenessStatus,
            finalScoreStatus:
              calc.finalScore === undefined
                ? 'BELUM_DIHITUNG'
                : typeof existing.manualFinalScore === 'number'
                ? 'MANUAL_OVERRIDE'
                : calc.isComplete
                ? 'FINAL_VALID'
                : 'DRAFT_INCOMPLETE',
            status: calc.finalScore === undefined ? 'BELUM' : existing.status || 'SELESAI',
            updatedAt: nowIso,
            updatedBy: actorName,
            updatedById: currentUser.id
          };
          workingScoresByStudent.set(row.studentId, updatedScore);
          dirtyStudentIds.add(row.studentId);
          chAffected++;
        }
        return;
      }

      // If teacher explicitly approved overwriting an old direct manual summative doc, mark non-PH ones for deletion
      if (row.isManualOverride && overwriteManualOverrides) {
        existingSummatives.forEach((sa) => {
          if (
            sa.studentId === row.studentId &&
            sa.subjectId === subject.id &&
            sa.chapterId === chId &&
            !sa.planId &&
            sa.id !== phSaId &&
            normalizeAcademicYearValue(sa.academicYear) === targetNormYear &&
            normalizeSemesterValue(sa.semester) === targetNormSem
          ) {
            summativeIdsToDeleteSet.add(sa.id);
          }
        });
      }

      const avg = row.computedAverage;
      summativesToSave.push({
        id: phSaId,
        studentId: row.studentId,
        teacherId,
        subjectId: subject.id,
        classId: classroom.id,
        chapterId: chId,
        chapterCode: chapter.code,
        chapterTitle: chapter.title,
        tpId: effectiveTpIds[0],
        tpIds: effectiveTpIds,
        assessmentTitle: `Penilaian Harian (${inspection.mappedColumnLabels.join(', ')})`.slice(0, 200),
        date: todayStr,
        technique: 'tes tertulis',
        score: avg,
        source: 'penilaian_harian',
        sourcePhColumnIds: inspection.mappedColumnIds,
        sourcePhLabels: inspection.mappedColumnLabels,
        academicYear: record.academicYear,
        semester: record.semester,
        updatedAt: nowIso
      });

      const nextChapterScores: Record<string, number> = {
        ...(existing?.chapterScores || {}),
        [chId]: avg
      };
      const nextMateriScores: Record<string, number> = {
        ...(existing?.sumatifMateriScores || {}),
        [chId]: avg
      };
      const nextSources = {
        ...(existing?.dailyAssessmentSources || {}),
        [chId]: {
          syncedAt: nowIso,
          syncedBy: actorName,
          sourcePhIds: inspection.mappedColumnIds,
          sourcePhLabels: inspection.mappedColumnLabels,
          averagedScore: avg,
          phValues: row.breakdown
        }
      };

      const calc = computeStudentReportScore({
        chapters: contextChapters,
        chapterScores: nextChapterScores,
        sasScore: weights.sasConducted ? getEffectiveSasScore(existing) : undefined,
        formatifScore: existing?.formatifAverage,
        formatifScores: existing?.formatifScores,
        manualFinalScore: existing?.manualFinalScore,
        lingkupMateriWeightPercent: weights.lingkupMateriWeightPercent,
        babWeightPercent: weights.babWeightPercent,
        sasWeightPercent: weights.sasWeightPercent,
        sasConducted: weights.sasConducted,
        sasNotConductedPolicy: weights.sasNotConductedPolicy,
        assessmentPolicy,
        passingCriteria: subject.kkm || weights.passingCriteria
      });

      const studentObj = students.find((s) => s.id === row.studentId);
      const stableId =
        existing?.id ||
        buildDeterministicScoreId(row.studentId, subject.id, record.academicYear, record.semester);

      const finalNumeric =
        calc.finalScore !== undefined && Number.isFinite(calc.finalScore) ? calc.finalScore : Math.round(avg);

      const updatedScore: AssessmentScore = {
        id: stableId,
        studentId: row.studentId,
        studentName: studentObj?.name || existing?.studentName || row.studentName,
        subjectId: subject.id,
        subjectName: subject.name,
        classId: classroom.id,
        className: classroom.name,
        teacherId,
        teacherName: existing?.teacherName || record.teacherName || actorName,
        academicYear: record.academicYear,
        semester: record.semester,
        formatifScores: existing?.formatifScores || {},
        ...(existing?.formatifAverage !== undefined ? { formatifAverage: existing.formatifAverage } : {}),
        ...(existing?.formatifKktpScores ? { formatifKktpScores: existing.formatifKktpScores } : {}),
        ...(existing?.formatifShowScores ? { formatifShowScores: existing.formatifShowScores } : {}),
        sumatifMateriScores: nextMateriScores,
        chapterScores: nextChapterScores,
        dailyAssessmentSources: nextSources,
        sumatifAkhirSemester: existing?.sumatifAkhirSemester ?? 0,
        ...(existing?.sasNonTes !== undefined ? { sasNonTes: existing.sasNonTes } : {}),
        ...(existing?.sasTes !== undefined ? { sasTes: existing.sasTes } : {}),
        ...(existing?.naSas !== undefined ? { naSas: existing.naSas } : {}),
        hasSasScore: existing?.hasSasScore ?? false,
        babAverage: calc.babAverage,
        babWeightPercent: calc.effectiveBabWeightPercent,
        sasWeightPercent: calc.effectiveSasWeightPercent,
        sumatifAverage: calc.sumatifAverage,
        rawFinalScore: calc.rawFinalScore,
        finalScore: finalNumeric,
        predicate: calc.predicate || 'D',
        finalScoreBreakdown: calc.breakdownText,
        hasMissingComponents: calc.hasMissingComponents,
        missingComponentNote: calc.missingComponentNote,
        completenessStatus: calc.completenessStatus,
        finalScoreStatus:
          typeof existing?.manualFinalScore === 'number'
            ? 'MANUAL_OVERRIDE'
            : calc.isComplete
            ? 'FINAL_VALID'
            : 'DRAFT_INCOMPLETE',
        highestCompetenceDesc: existing?.highestCompetenceDesc || '',
        lowestCompetenceDesc: existing?.lowestCompetenceDesc || '',
        ...(existing?.generatedDescription ? { generatedDescription: existing.generatedDescription } : {}),
        ...(existing?.finalDescription ? { finalDescription: existing.finalDescription } : {}),
        ...(existing?.descriptionStatus ? { descriptionStatus: existing.descriptionStatus } : {}),
        ...(existing?.selectedOptimalTpIds ? { selectedOptimalTpIds: existing.selectedOptimalTpIds } : {}),
        ...(existing?.selectedImprovementTpIds
          ? { selectedImprovementTpIds: existing.selectedImprovementTpIds }
          : {}),
        ...(existing?.manualFinalScore !== undefined ? { manualFinalScore: existing.manualFinalScore } : {}),
        ...(existing?.learningObjectiveIds ? { learningObjectiveIds: existing.learningObjectiveIds } : {}),
        ...(existing?.notes ? { notes: existing.notes } : {}),
        status: existing?.status === 'TERKUNCI' ? 'TERKUNCI' : calc.isComplete ? 'SELESAI' : 'PROSES',
        updatedAt: nowIso,
        updatedBy: actorName,
        updatedById: currentUser.id
      };

      workingScoresByStudent.set(row.studentId, updatedScore);
      dirtyStudentIds.add(row.studentId);
      syncedScoresByStudent[row.studentId] = avg;
      phBreakdownByStudent[row.studentId] = row.breakdown;
      chAffected++;
    });

    nextSyncedChapters[chId] = {
      chapterId: chId,
      chapterCode: chapter.code,
      chapterTitle: chapter.title,
      lastSyncedAt: nowIso,
      lastSyncedBy: actorName,
      sourcePhColumnIds: inspection.mappedColumnIds,
      sourcePhLabels: inspection.mappedColumnLabels,
      syncedScoresByStudent,
      phBreakdownByStudent
    };

    const entry: DailySyncHistoryEntry = {
      id: `sync-${sanitizeSegment(chId)}-${Date.now().toString(36)}`,
      timestamp: nowIso,
      action: actionType,
      chapterId: chId,
      chapterCode: chapter.code,
      chapterTitle: chapter.title,
      affectedCount: chAffected,
      skippedLockedCount: chSkippedLocked,
      skippedManualOverrideCount: chSkippedManual,
      sourcePhNames: inspection.mappedColumnLabels,
      actorId: currentUser.id,
      actorName,
      note:
        chSkippedManual > 0
          ? `${chSkippedManual} nilai editan manual dipertahankan.`
          : undefined
    };
    historyEntries.push(entry);

    totalAffected += chAffected;
    totalSkippedLocked += chSkippedLocked;
    totalSkippedManual += chSkippedManual;
  });

  const scoresToSave = Array.from(dirtyStudentIds)
    .map((sid) => workingScoresByStudent.get(sid)!)
    .filter(Boolean);

  const updatedRecord: DailyAssessmentRecord = {
    ...record,
    syncedChapters: nextSyncedChapters,
    syncHistory: [...historyEntries, ...(record.syncHistory || [])].slice(0, 50),
    updatedAt: nowIso,
    updatedBy: actorName,
    updatedById: currentUser.id
  };

  return {
    updatedRecord,
    scoresToSave,
    summativesToSave,
    summativeIdsToDelete: Array.from(summativeIdsToDeleteSet),
    affectedCount: totalAffected,
    skippedLockedCount: totalSkippedLocked,
    skippedManualOverrideCount: totalSkippedManual,
    historyEntries
  };
};

/**
 * Unsyncs (Batalkan Sinkronisasi) a BAB chapter synced from Penilaian Harian.
 * Preserves locked/protected scores and skips manually edited BAB scores.
 */
export const buildDailyUnsyncPayloads = (params: {
  record: DailyAssessmentRecord;
  chapter: LearningChapter;
  students: Student[];
  contextChapters: LearningChapter[];
  existingScores: AssessmentScore[];
  existingSummatives: SummativeAssessment[];
  subject: Subject;
  weights: ResolvedSchoolWeights;
  academicYears?: AcademicYearPeriod[];
  assessmentPolicy?: Partial<AssessmentPolicyConfig> | null;
  currentUser: User;
  allowAdminOverrideLocked?: boolean;
}): BuildDailySyncResult => {
  const {
    record,
    chapter,
    students,
    contextChapters,
    existingScores,
    existingSummatives,
    subject,
    weights,
    academicYears = [],
    assessmentPolicy,
    currentUser,
    allowAdminOverrideLocked = false
  } = params;

  const nowIso = new Date().toISOString();
  const actorName = currentUser.name || 'Guru';
  const targetNormYear = normalizeAcademicYearValue(record.academicYear);
  const targetNormSem = normalizeSemesterValue(record.semester);

  const syncedMeta = record.syncedChapters?.[chapter.id];
  const scoreMap = new Map<string, AssessmentScore>();
  existingScores.forEach((sc) => {
    if (
      sc.subjectId === subject.id &&
      normalizeAcademicYearValue(sc.academicYear) === targetNormYear &&
      normalizeSemesterValue(sc.semester) === targetNormSem
    ) {
      scoreMap.set(sc.studentId, sc);
    }
  });

  const scoresToSave: AssessmentScore[] = [];
  const summativeIdsToDelete: string[] = [];
  let affectedCount = 0;
  let skippedLockedCount = 0;
  let skippedManualOverrideCount = 0;

  if (chapter.isLocked) {
    return {
      updatedRecord: record,
      scoresToSave: [],
      summativesToSave: [],
      summativeIdsToDelete: [],
      affectedCount: 0,
      skippedLockedCount: students.length,
      skippedManualOverrideCount: 0,
      historyEntries: []
    };
  }

  students.forEach((std) => {
    const existing = scoreMap.get(std.id);
    const legacyCheck = checkLegacyScoreProtection({
      score:
        existing ||
        ({
          academicYear: record.academicYear,
          semester: record.semester
        } as AssessmentScore),
      academicYears,
      assessmentPolicy: assessmentPolicy as AssessmentPolicyConfig | undefined,
      user: currentUser
    });
    if (legacyCheck.isProtected && !(currentUser.role === 'admin' && allowAdminOverrideLocked)) {
      skippedLockedCount++;
      return;
    }

    const lastSyncedVal = syncedMeta?.syncedScoresByStudent?.[std.id];
    const curBabVal = existing?.chapterScores?.[chapter.id];

    // If teacher manually changed the BAB value after sync, DO NOT wipe their manual edit
    if (
      lastSyncedVal !== undefined &&
      typeof curBabVal === 'number' &&
      Math.abs(curBabVal - lastSyncedVal) > 0.01
    ) {
      skippedManualOverrideCount++;
      return;
    }

    const phSaId = buildDeterministicPhSummativeId(chapter.id, std.id);
    const matchingPhSa = existingSummatives.find(
      (sa) =>
        sa.id === phSaId ||
        (sa.studentId === std.id &&
          sa.subjectId === subject.id &&
          sa.chapterId === chapter.id &&
          sa.source === 'penilaian_harian' &&
          normalizeAcademicYearValue(sa.academicYear) === targetNormYear &&
          normalizeSemesterValue(sa.semester) === targetNormSem)
    );
    if (matchingPhSa) {
      summativeIdsToDelete.push(matchingPhSa.id);
    }

    if (
      existing &&
      (existing.chapterScores?.[chapter.id] !== undefined ||
        existing.sumatifMateriScores?.[chapter.id] !== undefined ||
        existing.dailyAssessmentSources?.[chapter.id] !== undefined)
    ) {
      const nextChapterScores = { ...(existing.chapterScores || {}) };
      delete nextChapterScores[chapter.id];
      const nextMateriScores = { ...(existing.sumatifMateriScores || {}) };
      delete nextMateriScores[chapter.id];
      const nextSources = { ...(existing.dailyAssessmentSources || {}) };
      delete nextSources[chapter.id];

      const calc = computeStudentReportScore({
        chapters: contextChapters,
        chapterScores: nextChapterScores,
        sasScore: weights.sasConducted ? getEffectiveSasScore(existing) : undefined,
        formatifScore: existing.formatifAverage,
        formatifScores: existing.formatifScores,
        manualFinalScore: existing.manualFinalScore,
        lingkupMateriWeightPercent: weights.lingkupMateriWeightPercent,
        babWeightPercent: weights.babWeightPercent,
        sasWeightPercent: weights.sasWeightPercent,
        sasConducted: weights.sasConducted,
        sasNotConductedPolicy: weights.sasNotConductedPolicy,
        assessmentPolicy,
        passingCriteria: subject.kkm || weights.passingCriteria
      });

      const resolvedFinal =
        calc.finalScore !== undefined && Number.isFinite(calc.finalScore) ? calc.finalScore : 0;

      scoresToSave.push({
        ...existing,
        chapterScores: nextChapterScores,
        sumatifMateriScores: nextMateriScores,
        dailyAssessmentSources: nextSources,
        babAverage: calc.babAverage,
        babWeightPercent: calc.effectiveBabWeightPercent,
        sasWeightPercent: calc.effectiveSasWeightPercent,
        sumatifAverage: calc.sumatifAverage,
        rawFinalScore: calc.rawFinalScore,
        finalScore: resolvedFinal,
        predicate: calc.predicate || 'D',
        finalScoreBreakdown: calc.breakdownText,
        hasMissingComponents: calc.hasMissingComponents,
        missingComponentNote: calc.missingComponentNote,
        completenessStatus: calc.completenessStatus,
        finalScoreStatus:
          calc.finalScore === undefined
            ? 'BELUM_DIHITUNG'
            : typeof existing.manualFinalScore === 'number'
            ? 'MANUAL_OVERRIDE'
            : calc.isComplete
            ? 'FINAL_VALID'
            : 'DRAFT_INCOMPLETE',
        status: calc.finalScore === undefined ? 'BELUM' : existing.status || 'SELESAI',
        updatedAt: nowIso,
        updatedBy: actorName,
        updatedById: currentUser.id
      });
      affectedCount++;
    } else if (matchingPhSa) {
      affectedCount++;
    }
  });

  const nextSyncedChapters = { ...(record.syncedChapters || {}) };
  delete nextSyncedChapters[chapter.id];

  const entry: DailySyncHistoryEntry = {
    id: `unsync-${sanitizeSegment(chapter.id)}-${Date.now().toString(36)}`,
    timestamp: nowIso,
    action: 'unsync',
    chapterId: chapter.id,
    chapterCode: chapter.code,
    chapterTitle: chapter.title,
    affectedCount,
    skippedLockedCount,
    skippedManualOverrideCount,
    sourcePhNames: syncedMeta?.sourcePhLabels || [],
    actorId: currentUser.id,
    actorName,
    note:
      skippedManualOverrideCount > 0
        ? `Sinkronisasi dibatalkan; ${skippedManualOverrideCount} nilai editan manual tetap dipertahankan.`
        : 'Sinkronisasi nilai BAB dari Penilaian Harian dibatalkan.'
  };

  const updatedRecord: DailyAssessmentRecord = {
    ...record,
    syncedChapters: nextSyncedChapters,
    syncHistory: [entry, ...(record.syncHistory || [])].slice(0, 50),
    updatedAt: nowIso,
    updatedBy: actorName,
    updatedById: currentUser.id
  };

  return {
    updatedRecord,
    scoresToSave,
    summativesToSave: [],
    summativeIdsToDelete,
    affectedCount,
    skippedLockedCount,
    skippedManualOverrideCount,
    historyEntries: [entry]
  };
};
