import {
  KokurikulerAchievementLevel,
  KokurikulerActivity,
  KokurikulerDescription,
  KokurikulerDimensionMaster,
  KokurikulerGroup,
  KokurikulerScore,
  KokurikulerSubdimensionMaster,
  Student,
  User
} from '../types/erapor';
import { OFFICIAL_KOKURIKULER_DIMENSIONS } from '../data/kokurikulerMaster';
import {
  compactCompetenceParagraph,
  formatStudentNameTitleCase,
  prependStudentNameNaturally
} from './tpAnalysisAndDescription';

export const MAX_KOKURIKULER_RAPOR_CHARS = 255;

export const formatKokurikulerActivityName = (rawName?: string): string => {
  const cleaned = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const letters = cleaned.replace(/[^A-Za-zÀ-ÿ]/g, '');
  const isAllUpper = letters.length >= 4 && cleaned === cleaned.toUpperCase();
  if (!isAllUpper) return cleaned;

  return cleaned
    .split(' ')
    .map((word) => {
      // Keep short acronyms (e.g. P5, OSIS? >=4 title-cased, <=3 kept upper)
      const alpha = word.replace(/[^A-Za-zÀ-ÿ]/g, '');
      if (alpha.length > 0 && alpha.length <= 2) return word.toUpperCase();
      const lower = word.toLocaleLowerCase('id-ID');
      return lower.charAt(0).toLocaleUpperCase('id-ID') + lower.slice(1);
    })
    .join(' ');
};

const normalizeSubdimensionShortLabel = (subName: string): string => {
  let clean = String(subName || '').trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  clean = clean.replace(/^Bertanggung\s+Jawab$/i, 'Tanggung Jawab');
  return clean.toLocaleLowerCase('id-ID');
};

const joinIndonesian = (items: string[]): string => {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} dan ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, dan ${items[items.length - 1]}`;
};

export const formatGroupedDimensionAspects = (
  items: Array<{ dimName: string; subName: string }>
): string => {
  const grouped = new Map<string, string[]>();
  items.forEach((item) => {
    const dim = String(item.dimName || '').trim();
    const sub = normalizeSubdimensionShortLabel(item.subName);
    if (!dim || !sub) return;
    if (!grouped.has(dim)) grouped.set(dim, []);
    const list = grouped.get(dim)!;
    if (!list.includes(sub)) {
      list.push(sub);
    }
  });

  const parts = Array.from(grouped.entries()).map(
    ([dim, subs]) => `${dim} (${subs.join(', ')})`
  );
  return joinIndonesian(parts);
};

export const compactAspectListText = (rawAspectList: string): string => {
  const cleaned = String(rawAspectList || '').trim().replace(/[,.;:\s]+$/, '');
  if (!cleaned) return '';

  const regex = /([^,();:.]+?)\s*\(([^()]+?)\)/g;
  const parsed: Array<{ dimName: string; subName: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    let subRaw = match[1]
      .replace(/^\s*(?:dan|serta)\s+/i, '')
      .replace(/^.*?\b(?:pada|dalam)\s+(?:aspek|dimensi)\s+/i, '')
      .trim();
    const dimRaw = match[2].trim();
    const wordCount = subRaw.split(/\s+/).filter(Boolean).length;
    if (subRaw && dimRaw && wordCount <= 5) {
      parsed.push({ dimName: dimRaw, subName: subRaw });
    }
  }

  if (parsed.length === 0) return cleaned;
  return formatGroupedDimensionAspects(parsed);
};

const buildCompactKokurikulerNarrative = (params: {
  studentName?: string;
  activityName?: string;
  tiers: Array<{ level: KokurikulerAchievementLevel; groupedAspects: string }>;
  maxChars?: number;
}): string => {
  const { studentName, activityName, tiers, maxChars = MAX_KOKURIKULER_RAPOR_CHARS } = params;
  const displayStudent = formatStudentNameTitleCase(studentName);
  const displayActivity = formatKokurikulerActivityName(activityName);

  const validTiers = tiers.filter((t) => t.groupedAspects.trim().length > 0);
  if (validTiers.length === 0) return '';

  const activityClause = displayActivity ? ` pada kegiatan ${displayActivity}` : '';
  const lead = displayStudent || 'Peserta didik';

  let narrative = '';
  if (validTiers.length === 1) {
    const only = validTiers[0];
    if (only.level === 'Mahir') {
      narrative = `${lead} menunjukkan capaian Mahir${activityClause}, khususnya pada dimensi ${only.groupedAspects}.`;
    } else if (only.level === 'Cakap') {
      narrative = `${lead} mencapai kategori Cakap${activityClause}, khususnya pada dimensi ${only.groupedAspects}.`;
    } else {
      narrative = `${lead} berada pada tahap Berkembang${activityClause} dan perlu penguatan pada dimensi ${only.groupedAspects}.`;
    }
  } else {
    const clauses = validTiers.map((t, idx) => {
      if (t.level === 'Mahir') {
        return idx === 0
          ? `menunjukkan capaian Mahir pada ${t.groupedAspects}`
          : `capaian Mahir pada ${t.groupedAspects}`;
      }
      if (t.level === 'Cakap') {
        return idx === 0
          ? `mencapai kategori Cakap pada ${t.groupedAspects}`
          : `kategori Cakap pada ${t.groupedAspects}`;
      }
      return idx === 0
        ? `berada pada tahap Berkembang pada ${t.groupedAspects}`
        : `tahap Berkembang pada ${t.groupedAspects}`;
    });
    narrative = `${lead} ${clauses.join('; serta ')}${activityClause}.`;
  }

  // If narrative exceeds maxChars (e.g., 3+ dimensions with many sub-elements), trim gracefully at clause/dimension boundary
  if (narrative.length > maxChars) {
    return compactCompetenceParagraph(narrative, maxChars);
  }
  return narrative;
};

export interface FormatKokurikulerDisplayOptions {
  studentName?: string;
  activityName?: string;
  maxChars?: number;
}

/**
 * Read-only formatter applied during Rapor preview & PDF export.
 * Cleans legacy typos ("bertujuan untuk dalam proyek...", duplicate "Peserta didik menunjukkan..."),
 * converts student & ALL-CAPS activity names to Title Case, groups sub-elements by dimension,
 * keeps achievement level categories (Mahir/Cakap/Berkembang), and caps text to 2-3 lines on A4
 * without mutating Firestore or localStorage documents.
 */
export const formatKokurikulerDescriptionForRapor = (
  rawText: string,
  options?: FormatKokurikulerDisplayOptions
): string => {
  const original = String(rawText || '').trim().replace(/\s+/g, ' ');
  if (!original) return '';

  const maxChars = options?.maxChars ?? MAX_KOKURIKULER_RAPOR_CHARS;

  // Preserve system empty/unregistered notices untouched
  if (/^(capaian kegiatan kokurikuler untuk periode ini belum diinput|siswa belum terdaftar)/i.test(original)) {
    return original;
  }

  // Extract fallback activity name from legacy quoted text: Dalam kegiatan "KEWIRAUSAHAAN"
  const quotedActMatch = original.match(/Dalam\s+kegiatan\s+[""“”']([^""“”']+)[""“”']/i);
  const activityName = options?.activityName || quotedActMatch?.[1] || '';

  // Format fallback summary when final description is not yet finalized
  const fallbackMatch = original.match(
    /telah\s+mengikuti\s+kegiatan\s+(.+?)\s+dengan\s+capaian\s+kompetensi\s+pada\s+tingkatan\s+(.+?)\.\s*\(Deskripsi akhir belum difinalisasi\)\.?$/i
  );
  if (fallbackMatch) {
    const actDisplay = formatKokurikulerActivityName(options?.activityName || fallbackMatch[1]);
    const levelsDisplay = fallbackMatch[2].trim();
    const lead = formatStudentNameTitleCase(options?.studentName) || 'Peserta didik';
    return `${lead} telah mengikuti kegiatan ${actDisplay} dengan capaian pada kategori ${levelsDisplay}. (Deskripsi akhir belum difinalisasi).`;
  }

  // Parse legacy structured Kokurikuler description into clean grouped dimension summary
  const tiers: Array<{ level: KokurikulerAchievementLevel; groupedAspects: string }> = [];

  const mahirMatch = original.match(
    /(?:menunjukkan\s+)?capaian\s+(?:pada\s+)?(?:kategori\s+)?Mahir(?:\s*\([^)]*\))?\s+(?:pada|dalam)\s+(?:aspek|dimensi)\s+([^;.]+?)(?:,\s*ditandai\s+dengan\b|;|\.|$)/i
  );
  if (mahirMatch?.[1]) {
    const grouped = compactAspectListText(mahirMatch[1]);
    if (grouped) tiers.push({ level: 'Mahir', groupedAspects: grouped });
  }

  const cakapMatch = original.match(
    /(?:mencapai\s+|capaian\s+)?(?:kategori\s+)?Cakap(?:\s*\([^)]*\))?\s+(?:pada|dalam)\s+(?:aspek|dimensi)\s+([^;.]+?)(?:\s+dengan\b|,?\s*ditandai\s+dengan\b|;|\.|$)/i
  );
  if (cakapMatch?.[1]) {
    const grouped = compactAspectListText(cakapMatch[1]);
    if (grouped) tiers.push({ level: 'Cakap', groupedAspects: grouped });
  }

  const berkembangMatch = original.match(
    /(?:berada\s+pada\s+)?(?:tahap\s+|kategori\s+)?Berkembang(?:\s*\([^)]*\))?\s+(?:pada|dalam)\s+(?:aspek|dimensi)\s+([^;.]+?)(?:\s+sehingga\b|,?\s*ditandai\s+dengan\b|;|\.|$)/i
  );
  if (berkembangMatch?.[1]) {
    const grouped = compactAspectListText(berkembangMatch[1]);
    if (grouped) tiers.push({ level: 'Berkembang', groupedAspects: grouped });
  }

  if (tiers.length > 0) {
    // Also detect student name from text if option wasn't passed: ", NAJIHA menunjukkan"
    let resolvedStudentName = options?.studentName;
    if (!resolvedStudentName) {
      const nameInText = original.match(/,\s*([A-Z][A-Z\s'.-]{2,}?)\s+(?:menunjukkan|mencapai|berada)\b/);
      if (nameInText?.[1]) resolvedStudentName = nameInText[1].trim();
    }
    const rebuilt = buildCompactKokurikulerNarrative({
      studentName: resolvedStudentName,
      activityName,
      tiers,
      maxChars
    });
    if (rebuilt) return rebuilt;
  }

  // General cleanup path for custom teacher-edited descriptions
  let cleaned = original;
  // Remove redundant/typo intro clauses
  cleaned = cleaned.replace(/\byang\s+bertujuan\s+untuk\s+(?:dalam|di|pada|untuk)\s+/gi, 'dalam ');
  cleaned = cleaned.replace(/\s+([,.;:!?])/g, '$1');
  cleaned = cleaned.replace(/([.;:])([^\s\d"'”’])/g, '$1 $2');
  cleaned = cleaned.replace(
    /\bPeserta\s+didik\s+menunjukkan\s+[^.]*?(?:,\s*|\.\s+)(?=(?:[A-Z][A-Za-z\s'.-]*\s+)?(?:menunjukkan|mencapai|berada)\s+)/i,
    ''
  );
  // Compact inline "Sub (Dim), Sub (Dim)" sequences right after "aspek/dimensi " without swallowing preceding prose
  cleaned = cleaned.replace(
    /(\b(?:aspek|dimensi)\s+)((?:[A-Za-zÀ-ÿ\s-]{2,40}\([^()]+\)(?:,\s*(?:dan\s+|serta\s+)?|\s+dan\s+|\s+serta\s+))*[A-Za-zÀ-ÿ\s-]{2,40}\([^()]+\))/gi,
    (_m, prefix, seq) => `${prefix}${compactAspectListText(seq)}`
  );
  // Drop overly verbose trailing ", ditandai dengan kemampuan ..." when text is too long
  if (cleaned.length > maxChars) {
    cleaned = cleaned.replace(/,\s*ditandai\s+dengan\s+[^;.]+/gi, '');
  }
  // Normalize ALL-CAPS student name inside text to Title Case
  const formattedName = formatStudentNameTitleCase(options?.studentName);
  if (formattedName && options?.studentName) {
    const rawUpper = options.studentName.trim().replace(/\s+/g, ' ');
    if (rawUpper.length >= 2) {
      const escaped = rawUpper.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      cleaned = cleaned.replace(new RegExp(`\\b${escaped}\\b`, 'g'), formattedName);
    }
  }
  // If custom text contains "<StudentName> menunjukkan/mencapai/berada..." after a long intro, start cleanly from the student name
  if (formattedName) {
    const escapedFmt = formattedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pivotMatch = cleaned.match(
      new RegExp(`(?:^|[.,;]\\s*)(${escapedFmt}\\s+(?:menunjukkan|mencapai|berada|mampu|telah|aktif)\\b.*)$`, 'i')
    );
    if (pivotMatch?.[1] && cleaned.toLowerCase().indexOf(formattedName.toLowerCase()) > 0) {
      cleaned = pivotMatch[1].trim();
    }
  }
  // Normalize quoted ALL-CAPS activity name if present
  if (quotedActMatch?.[1]) {
    const rawAct = quotedActMatch[1];
    const fmtAct = formatKokurikulerActivityName(rawAct);
    if (fmtAct && fmtAct !== rawAct) {
      cleaned = cleaned.replace(rawAct, fmtAct);
    }
  }

  cleaned = compactCompetenceParagraph(cleaned, maxChars);
  if (formattedName) {
    cleaned = prependStudentNameNaturally(cleaned, formattedName);
  }
  return cleaned;
};

export const cleanAcademicYearKey = (year: string): string =>
  (year || '').replace(/[^a-zA-Z0-9]/g, '_');

/**
 * Deterministic ID for Kokurikuler Score so a student can join multiple groups/activities
 * without ever creating duplicate rows for the same (period + group + activity + student + subdimension).
 */
export const buildKokurikulerScoreId = (
  academicYear: string,
  semester: string,
  groupId: string,
  activityId: string,
  studentId: string,
  subdimensionId: string
): string => {
  return `kks_${cleanAcademicYearKey(academicYear)}_${semester}_${groupId}_${activityId}_${studentId}_${subdimensionId}`;
};

/**
 * Deterministic ID for Kokurikuler Description per (period + group + activity + student).
 */
export const buildKokurikulerDescriptionId = (
  academicYear: string,
  semester: string,
  groupId: string,
  activityId: string,
  studentId: string
): string => {
  return `kkd_${cleanAcademicYearKey(academicYear)}_${semester}_${groupId}_${activityId}_${studentId}`;
};

/**
 * Resolve current active dimensions lookup map
 */
export const getDimensionMap = (
  dimensions: KokurikulerDimensionMaster[] = OFFICIAL_KOKURIKULER_DIMENSIONS
): Map<string, KokurikulerDimensionMaster> => {
  const source = dimensions.length > 0 ? dimensions : OFFICIAL_KOKURIKULER_DIMENSIONS;
  return new Map(source.map((d) => [d.id, d]));
};

export const getSubdimensionMap = (
  dimensions: KokurikulerDimensionMaster[] = OFFICIAL_KOKURIKULER_DIMENSIONS
): Map<string, { sub: KokurikulerSubdimensionMaster; dim: KokurikulerDimensionMaster }> => {
  const source = dimensions.length > 0 ? dimensions : OFFICIAL_KOKURIKULER_DIMENSIONS;
  const map = new Map<string, { sub: KokurikulerSubdimensionMaster; dim: KokurikulerDimensionMaster }>();
  source.forEach((dim) => {
    dim.subdimensions.forEach((sub) => {
      map.set(sub.id, { sub, dim });
    });
  });
  return map;
};

/**
 * Determine effective Teacher ID associated with a logged-in User
 */
export const resolveUserTeacherId = (user: User | null | undefined): string => {
  if (!user) return '';
  return user.teacherId || user.id || '';
};

/**
 * RBAC: Check whether a user can edit scores/descriptions for a given KokurikulerGroup
 */
export const canUserAssessGroup = (user: User | null | undefined, group: KokurikulerGroup): boolean => {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'kepsek') return false;
  const tid = resolveUserTeacherId(user);
  if (!tid) return false;
  if (group.coordinatorTeacherId === tid) return true;
  if (Array.isArray(group.involvedTeacherIds) && group.involvedTeacherIds.includes(tid)) {
    return true;
  }
  return false;
};

/**
 * RBAC: Check which dimensions a user is permitted to assess inside a group
 */
export const getPermittedDimensionIdsForUser = (
  user: User | null | undefined,
  group: KokurikulerGroup,
  activityDimensionIds: string[]
): string[] => {
  if (!user) return [];
  if (user.role === 'admin') return activityDimensionIds;
  const tid = resolveUserTeacherId(user);
  if (group.coordinatorTeacherId === tid) return activityDimensionIds;
  if (Array.isArray(group.involvedTeacherIds) && group.involvedTeacherIds.includes(tid)) {
    const restricted = group.involvedTeacherDimensions?.[tid];
    if (restricted && restricted.length > 0) {
      return activityDimensionIds.filter((dId) => restricted.includes(dId));
    }
    return activityDimensionIds;
  }
  return [];
};

/**
 * RBAC: Check whether a user can view a group in reports / dashboards
 */
export const canUserViewGroup = (
  user: User | null | undefined,
  group: KokurikulerGroup,
  students: Student[]
): boolean => {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'kepsek') return true;
  if (canUserAssessGroup(user, group)) return true;
  if (user.role === 'walikelas' && user.classId) {
    if (group.classIds.includes(user.classId)) return true;
    const homeroomStudentIds = new Set(
      students.filter((s) => s.classId === user.classId).map((s) => s.id)
    );
    return group.studentIds.some((sid) => homeroomStudentIds.has(sid));
  }
  return false;
};

/**
 * Check whether an Excel numeric code maps strictly to Berkembang / Cakap / Mahir
 */
export const mapNumericCodeToLevel = (
  raw: unknown
): { valid: boolean; empty?: boolean; level?: KokurikulerAchievementLevel } => {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { valid: true, empty: true };
  }
  const str = String(raw).trim();
  if (str === '1') return { valid: true, level: 'Berkembang' };
  if (str === '2') return { valid: true, level: 'Cakap' };
  if (str === '3') return { valid: true, level: 'Mahir' };
  return { valid: false };
};

export const mapLevelToNumericCode = (level?: KokurikulerAchievementLevel): number | '' => {
  if (level === 'Berkembang') return 1;
  if (level === 'Cakap') return 2;
  if (level === 'Mahir') return 3;
  return '';
};

/**
 * Automatic Narrative Description Generator compliant with Section I rules:
 * - References activity.finalObjective (Tujuan Akhir Kegiatan)
 * - Evaluates actual stored KokurikulerScores per selected subdimension ONLY
 * - Never fabricates mastery for unassessed subdimensions
 * - Flags completenessWarning when subdimensions are still missing
 */
export interface GeneratedKokurikulerDescResult {
  description: string;
  assessedCount: number;
  totalTargetCount: number;
  isComplete: boolean;
  completenessWarning?: string;
}

export const generateKokurikulerDescription = (
  student: Student,
  activity: KokurikulerActivity,
  studentActivityScores: KokurikulerScore[],
  dimensions: KokurikulerDimensionMaster[] = OFFICIAL_KOKURIKULER_DIMENSIONS
): GeneratedKokurikulerDescResult => {
  const targetSubIds = activity.subdimensionIds || [];
  const subMap = getSubdimensionMap(dimensions);

  const scoreBySubId = new Map<string, KokurikulerScore>();
  studentActivityScores.forEach((sc) => {
    if (
      sc.studentId === student.id &&
      sc.activityId === activity.id &&
      sc.groupId === activity.groupId &&
      sc.academicYear === activity.academicYear &&
      sc.semester === activity.semester
    ) {
      scoreBySubId.set(sc.subdimensionId, sc);
    }
  });

  const assessedItems: {
    dimName: string;
    subName: string;
    level: KokurikulerAchievementLevel;
    indicatorText: string;
  }[] = [];

  targetSubIds.forEach((subId) => {
    const score = scoreBySubId.get(subId);
    const meta = subMap.get(subId);
    if (score && meta) {
      assessedItems.push({
        dimName: meta.dim.name,
        subName: meta.sub.name,
        level: score.level,
        indicatorText: meta.sub.levelDescriptions[score.level]
      });
    }
  });

  if (assessedItems.length === 0) {
    return {
      description: '',
      assessedCount: 0,
      totalTargetCount: targetSubIds.length,
      isComplete: false,
      completenessWarning: `Belum ada capaian subdimensi yang diinput untuk ${student.name} pada kegiatan ini (0 dari ${targetSubIds.length} target subdimensi).`
    };
  }

  const isComplete = assessedItems.length >= targetSubIds.length;
  const missingCount = Math.max(0, targetSubIds.length - assessedItems.length);
  const completenessWarning = isComplete
    ? undefined
    : `Penilaian belum lengkap (${assessedItems.length} dari ${targetSubIds.length} subdimensi telah dinilai, ${missingCount} subdimensi belum diisi). Deskripsi hanya disusun berdasarkan subdimensi yang sudah dinilai.`;

  // Group assessed items by level with concise Dimension (sub1, sub2) formatting
  const mahirItems = assessedItems.filter((i) => i.level === 'Mahir');
  const cakapItems = assessedItems.filter((i) => i.level === 'Cakap');
  const berkembangItems = assessedItems.filter((i) => i.level === 'Berkembang');

  const tiers: Array<{ level: KokurikulerAchievementLevel; groupedAspects: string }> = [];
  if (mahirItems.length > 0) {
    tiers.push({ level: 'Mahir', groupedAspects: formatGroupedDimensionAspects(mahirItems) });
  }
  if (cakapItems.length > 0) {
    tiers.push({ level: 'Cakap', groupedAspects: formatGroupedDimensionAspects(cakapItems) });
  }
  if (berkembangItems.length > 0) {
    tiers.push({
      level: 'Berkembang',
      groupedAspects: formatGroupedDimensionAspects(berkembangItems)
    });
  }

  const narrative = buildCompactKokurikulerNarrative({
    studentName: student.name,
    activityName: activity.name,
    tiers,
    maxChars: MAX_KOKURIKULER_RAPOR_CHARS
  });

  return {
    description: narrative,
    assessedCount: assessedItems.length,
    totalTargetCount: targetSubIds.length,
    isComplete,
    completenessWarning
  };
};
