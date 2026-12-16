import {
  AssessmentScore,
  Classroom,
  SchoolProfile,
  Student,
  Subject
} from '../types/erapor';
import {
  hasEnteredNumericScore,
  isElectiveSubject,
  normalizeAcademicYearValue,
  normalizeSemesterValue
} from './electiveSubjectHelper';

export type TranscriptFormulaMode = 's1_to_s6_only' | 's1_to_s6_plus_us';

export interface OfficialTranscriptSubjectDef {
  no: number;
  subjectId: string;
  label: string;
  isMuatanLokalParent?: boolean;
  matchKeywords: string[];
}

/**
 * Exact 11 subject rows matching the official SMP Negeri 1 Rangsang Transkrip Nilai format.
 */
export const OFFICIAL_TRANSCRIPT_SUBJECT_DEFS: OfficialTranscriptSubjectDef[] = [
  {
    no: 1,
    subjectId: 'sub-pai',
    label: 'Pendidikan Agama dan Budi Pekerti',
    matchKeywords: ['agama', 'pai', 'budi pekerti']
  },
  {
    no: 2,
    subjectId: 'sub-ppkn',
    label: 'Pendidikan Pancasila dan Kewarganegaraan',
    matchKeywords: ['pancasila', 'ppkn', 'kewarganegaraan']
  },
  {
    no: 3,
    subjectId: 'sub-bindo',
    label: 'Bahasa Indonesia',
    matchKeywords: ['bahasa indonesia', 'bindo']
  },
  {
    no: 4,
    subjectId: 'sub-mat',
    label: 'Matematika',
    matchKeywords: ['matematika', 'mtk']
  },
  {
    no: 5,
    subjectId: 'sub-ipa',
    label: 'Ilmu Pengetahuan Alam',
    matchKeywords: ['ilmu pengetahuan alam', 'ipa']
  },
  {
    no: 6,
    subjectId: 'sub-ips',
    label: 'Ilmu Pengetahuan Sosial',
    matchKeywords: ['ilmu pengetahuan sosial', 'ips']
  },
  {
    no: 7,
    subjectId: 'sub-bing',
    label: 'Bahasa Inggris',
    matchKeywords: ['bahasa inggris', 'bing']
  },
  {
    no: 8,
    subjectId: 'sub-pjok',
    label: 'Pend Jasmani Olah Raga dan Kesehatan',
    matchKeywords: ['jasmani', 'pjok', 'olahraga', 'olah raga']
  },
  {
    no: 9,
    subjectId: 'sub-inf',
    label: 'Informatika',
    matchKeywords: ['informatika']
  },
  {
    no: 10,
    subjectId: 'sub-seni',
    label: 'Seni, Budaya dan Prakarya',
    matchKeywords: ['seni', 'prakarya']
  },
  {
    no: 11,
    subjectId: 'sub-bmr',
    label: 'Muatan Lokal',
    isMuatanLokalParent: true,
    matchKeywords: ['budaya melayu', 'bmr', 'muatan lokal']
  }
];

export interface TranscriptSubjectRowResult {
  no: number;
  subjectId: string;
  label: string;
  isMuatanLokalParent: boolean;
  semScores: (number | null)[];
  s16Average: number | null;
  usScore: number | null;
  finalValue: number | null;
}

export interface StudentTranscriptComputation {
  rows: TranscriptSubjectRowResult[];
  totalScore: number | null;
  averageScore: number | null;
  formulaMode: TranscriptFormulaMode;
  s16WeightPercent: number;
  usWeightPercent: number;
  filledSubjectCount: number;
}

export const roundToTwoDecimals = (val: number): number => {
  return Math.round((val + Number.EPSILON) * 100) / 100;
};

export const formatTranscriptDecimal = (val: number | null | undefined): string => {
  if (val === null || val === undefined || !Number.isFinite(val)) return '-';
  return roundToTwoDecimals(val).toFixed(2);
};

const INDONESIAN_MONTHS_UPPER = [
  'JANUARI',
  'FEBRUARI',
  'MARET',
  'APRIL',
  'MEI',
  'JUNI',
  'JULI',
  'AGUSTUS',
  'SEPTEMBER',
  'OKTOBER',
  'NOVEMBER',
  'DESEMBER'
];

const INDONESIAN_MONTHS_TITLE = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember'
];

/**
 * Formats Place & Date of Birth matching TN.png: "GEMALASARI, 27 DESEMBER 2011"
 */
export const formatTranscriptBirthPlaceDate = (pob?: string, dob?: string): string => {
  const cleanPob = String(pob || '-').trim().toUpperCase();
  const rawDob = String(dob || '').trim();
  if (!rawDob) return cleanPob;

  const isoMatch = rawDob.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const year = isoMatch[1];
    const monthIdx = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    const monthName = INDONESIAN_MONTHS_UPPER[monthIdx] || isoMatch[2];
    return `${cleanPob}, ${day} ${monthName} ${year}`;
  }

  const dmyMatch = rawDob.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const monthIdx = parseInt(dmyMatch[2], 10) - 1;
    const year = dmyMatch[3];
    const monthName = INDONESIAN_MONTHS_UPPER[monthIdx] || dmyMatch[2];
    return `${cleanPob}, ${day} ${monthName} ${year}`;
  }

  return `${cleanPob}, ${rawDob.toUpperCase()}`;
};

/**
 * Formats ISO or human date to Indonesian Title Case date (e.g. "2 Juni 2026")
 */
export const formatIndonesianTitleDate = (rawDate?: string, fallback = '2 Juni 2026'): string => {
  const val = String(rawDate || '').trim();
  if (!val) return fallback;
  const isoMatch = val.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const year = isoMatch[1];
    const monthIdx = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    const monthName = INDONESIAN_MONTHS_TITLE[monthIdx] || isoMatch[2];
    return `${day} ${monthName} ${year}`;
  }
  return val;
};

/**
 * Formats document number for Transkrip Nilai / SKL from template placeholders
 */
export const formatTranscriptDocumentNumber = (
  template: string | undefined,
  student: Student | undefined,
  school: SchoolProfile,
  orderIndex: number = 1
): string => {
  const rawTemplate =
    (template || '').trim() || '400.3.5.1/SMPN1R/TN/{TAHUN}/{URUT}';
  const yearMatch = String(school.graduationDate || school.activeAcademicYear || '2026').match(/\d{4}/);
  const yearStr = yearMatch ? yearMatch[0] : '2026';
  const paddedOrder = String(Math.max(1, orderIndex)).padStart(3, '0');

  return rawTemplate
    .replace(/\{URUT\}/gi, paddedOrder)
    .replace(/\{NO\}/gi, paddedOrder)
    .replace(/\{NIS\}/gi, student?.nis || '-')
    .replace(/\{NISN\}/gi, student?.nisn || '-')
    .replace(/\{TAHUN\}/gi, yearStr)
    .replace(/\{NPSN\}/gi, school.npsn || '10400880');
};

/**
 * Resolves the canonical Subject record in app DB matching one of the 11 official transcript defs.
 */
export const resolveSubjectForTranscriptDef = (
  def: OfficialTranscriptSubjectDef,
  subjects: Subject[]
): Subject | undefined => {
  const nonElective = subjects.filter((s) => !isElectiveSubject(s));
  const byId = nonElective.find((s) => s.id === def.subjectId);
  if (byId) return byId;
  return nonElective.find((s) => {
    const nameLower = `${s.name} ${s.code}`.toLowerCase();
    return def.matchKeywords.some((kw) => nameLower.includes(kw));
  });
};

/**
 * Resolves semester index (0 = Sm 1 .. 5 = Sm 6) for an AssessmentScore record.
 */
export const getSemesterIndexForAssessmentScore = (
  sc: AssessmentScore,
  classrooms: Classroom[],
  studentClass?: Classroom,
  activeAcademicYear?: string
): number | null => {
  const scoreClass = classrooms.find((c) => c.id === sc.classId);
  let grade = scoreClass?.gradeLevel;

  if (!grade) {
    const cidLower = String(sc.classId || '').toLowerCase();
    if (cidLower.includes('viii') || cidLower.includes('8')) grade = '8';
    else if (cidLower.includes('ix') || cidLower.includes('9')) grade = '9';
    else if (cidLower.includes('vii') || cidLower.includes('7')) grade = '7';
  }

  // Fallback: match academic year offset relative to student's current grade
  if (!grade && studentClass && activeAcademicYear && sc.academicYear) {
    const activeStart = parseInt(normalizeAcademicYearValue(activeAcademicYear).split('/')[0], 10);
    const scoreStart = parseInt(normalizeAcademicYearValue(sc.academicYear).split('/')[0], 10);
    const curGrade = parseInt(studentClass.gradeLevel || '7', 10);
    if (Number.isFinite(activeStart) && Number.isFinite(scoreStart) && Number.isFinite(curGrade)) {
      const inferred = curGrade - (activeStart - scoreStart);
      if (inferred >= 7 && inferred <= 9) {
        grade = String(inferred) as '7' | '8' | '9';
      }
    }
  }

  if (!grade) grade = studentClass?.gradeLevel || '7';

  const semNorm = normalizeSemesterValue(sc.semester);
  if (grade === '7') return semNorm === 'ganjil' ? 0 : 1;
  if (grade === '8') return semNorm === 'ganjil' ? 2 : 3;
  if (grade === '9') return semNorm === 'ganjil' ? 4 : 5;
  return null;
};

/**
 * Resolves normalized transcript formula config from SchoolProfile.
 */
export const resolveTranscriptFormulaConfig = (school?: SchoolProfile): {
  mode: TranscriptFormulaMode;
  s16Weight: number;
  usWeight: number;
} => {
  const mode: TranscriptFormulaMode =
    school?.transcriptFormulaMode === 's1_to_s6_plus_us' ? 's1_to_s6_plus_us' : 's1_to_s6_only';
  const rawS16 = Number(school?.transcriptS16WeightPercent);
  const s16Weight =
    Number.isFinite(rawS16) && rawS16 >= 0 && rawS16 <= 100 ? Math.round(rawS16) : 60;
  const usWeight = 100 - s16Weight;
  return { mode, s16Weight, usWeight };
};

/**
 * Computes official 11-subject transcript scores, total (JUMLAH NILAI),
 * and overall average (RATA-RATA NILAI = JUMLAH / 11) with 2 decimal places.
 */
export const computeStudentTranscript = (params: {
  student: Student | undefined;
  school: SchoolProfile;
  subjects: Subject[];
  scores: AssessmentScore[];
  classrooms: Classroom[];
  manualScoresOverride?: Record<string, (number | null)[]>;
}): StudentTranscriptComputation => {
  const { student, school, subjects, scores, classrooms, manualScoresOverride } = params;
  const formula = resolveTranscriptFormulaConfig(school);

  if (!student) {
    return {
      rows: OFFICIAL_TRANSCRIPT_SUBJECT_DEFS.map((def) => ({
        no: def.no,
        subjectId: def.subjectId,
        label: def.label,
        isMuatanLokalParent: Boolean(def.isMuatanLokalParent),
        semScores: [null, null, null, null, null, null],
        s16Average: null,
        usScore: null,
        finalValue: null
      })),
      totalScore: null,
      averageScore: null,
      formulaMode: formula.mode,
      s16WeightPercent: formula.s16Weight,
      usWeightPercent: formula.usWeight,
      filledSubjectCount: 0
    };
  }

  const studentClass = classrooms.find((c) => c.id === student.classId);
  const studentScores = scores.filter((sc) => sc.studentId === student.id);

  const rows: TranscriptSubjectRowResult[] = OFFICIAL_TRANSCRIPT_SUBJECT_DEFS.map((def) => {
    const matchedSub = resolveSubjectForTranscriptDef(def, subjects);
    const actualSubjectId = matchedSub?.id || def.subjectId;

    let semScores: (number | null)[] = [null, null, null, null, null, null];
    if (manualScoresOverride?.[actualSubjectId]) {
      semScores = manualScoresOverride[actualSubjectId].slice(0, 6);
      while (semScores.length < 6) semScores.push(null);
    } else if (manualScoresOverride?.[def.subjectId]) {
      semScores = manualScoresOverride[def.subjectId].slice(0, 6);
      while (semScores.length < 6) semScores.push(null);
    } else {
      studentScores
        .filter(
          (sc) =>
            (sc.subjectId === actualSubjectId || sc.subjectId === def.subjectId) &&
            hasEnteredNumericScore(sc)
        )
        .forEach((sc) => {
          const idx = getSemesterIndexForAssessmentScore(
            sc,
            classrooms,
            studentClass,
            school.activeAcademicYear
          );
          const val = sc.manualFinalScore ?? sc.finalScore;
          if (idx !== null && idx >= 0 && idx < 6 && typeof val === 'number' && Number.isFinite(val)) {
            semScores[idx] = val;
          }
        });
    }

    const validSems = semScores.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
    const s16Average =
      validSems.length > 0
        ? roundToTwoDecimals(validSems.reduce((sum, n) => sum + n, 0) / validSems.length)
        : null;

    const rawUs =
      student.usScores?.[actualSubjectId] ??
      student.usScores?.[def.subjectId];
    const usScore =
      typeof rawUs === 'number' && Number.isFinite(rawUs) && rawUs > 0
        ? roundToTwoDecimals(rawUs)
        : null;

    let finalValue: number | null = null;
    if (formula.mode === 's1_to_s6_only') {
      finalValue = s16Average;
    } else {
      if (s16Average !== null && usScore !== null) {
        finalValue = roundToTwoDecimals(
          (s16Average * formula.s16Weight + usScore * formula.usWeight) / 100
        );
      } else if (s16Average !== null) {
        finalValue = s16Average;
      } else if (usScore !== null) {
        finalValue = usScore;
      }
    }

    return {
      no: def.no,
      subjectId: actualSubjectId,
      label: def.label,
      isMuatanLokalParent: Boolean(def.isMuatanLokalParent),
      semScores,
      s16Average,
      usScore,
      finalValue
    };
  });

  const filledValues = rows
    .map((r) => r.finalValue)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const totalScore =
    filledValues.length > 0
      ? roundToTwoDecimals(filledValues.reduce((sum, v) => sum + v, 0))
      : null;

  // RATA-RATA NILAI = JUMLAH NILAI / 11 (exact requirement matching TN.png)
  const averageScore =
    totalScore !== null ? roundToTwoDecimals(totalScore / 11) : null;

  return {
    rows,
    totalScore,
    averageScore,
    formulaMode: formula.mode,
    s16WeightPercent: formula.s16Weight,
    usWeightPercent: formula.usWeight,
    filledSubjectCount: filledValues.length
  };
};

/**
 * Exact subject display labels for Surat Keterangan Lulus (SKL).
 */
export const SKL_SUBJECT_LABEL_OVERRIDES: Record<number, string> = {
  2: 'Pendidikan Pancasila',
  8: 'Pendidikan Jasmani, Olahraga dan Kesehatan'
};

export const getSklSubjectLabel = (no: number, defaultLabel: string): string => {
  return SKL_SUBJECT_LABEL_OVERRIDES[no] || defaultLabel;
};

/**
 * Strips any accidental leading "Nomor:" / "Nomor " / "No." prefix so templates render cleanly
 * as "Nomor: ..." without duplicate "Nomor: Nomor:".
 */
export const stripLeadingNomorPrefix = (raw: string): string => {
  return String(raw || '')
    .trim()
    .replace(/^(?:nomor|no\.?)\s*:?\s*/i, '')
    .trim();
};

export const formatCorrespondenceDocumentNumber = (
  template: string | undefined,
  fallbackTemplate: string,
  student: Student | undefined,
  school: SchoolProfile,
  orderIndex: number = 1
): string => {
  const effectiveTemplate = stripLeadingNomorPrefix(template || '') || fallbackTemplate;
  return stripLeadingNomorPrefix(
    formatTranscriptDocumentNumber(effectiveTemplate, student, school, orderIndex)
  );
};

export const formatStudentClassForSurat = (className?: string): string => {
  const raw = String(className || '').trim();
  if (!raw) return '-';
  return raw.replace(/^kelas\s+/i, '').replace(/\./g, '-').trim() || '-';
};

export const extractSnpdbYear = (school: SchoolProfile, student?: Student): string => {
  const explicitYear = String(school.averageReportSnpdbYear || '').trim();
  if (explicitYear) {
    const match = explicitYear.match(/\d{4}/);
    return match ? match[0] : explicitYear;
  }
  const avgDateMatch = String(school.averageReportDate || '').match(/\d{4}/);
  if (avgDateMatch) return avgDateMatch[0];
  const ayYears = String(school.activeAcademicYear || '').match(/\d{4}/g);
  if (ayYears && ayYears.length >= 2) {
    return ayYears[1];
  }
  const gradMatch = String(student?.graduationDate || school.graduationDate || '').match(/\d{4}/);
  if (gradMatch) return gradMatch[0];
  return ayYears?.[0] || String(new Date().getFullYear());
};

/**
 * Computes average report card scores for Semesters I through V (indices 0..4)
 * from stored student grades across official subjects, rounded to 2 decimal places.
 */
export const computeStudentFiveSemesterAverages = (params: {
  student: Student | undefined;
  school: SchoolProfile;
  subjects: Subject[];
  scores: AssessmentScore[];
  classrooms: Classroom[];
}): (number | null)[] => {
  const comp = computeStudentTranscript(params);
  return [0, 1, 2, 3, 4].map((semIdx) => {
    const vals = comp.rows
      .map((r) => r.semScores[semIdx])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
    if (vals.length === 0) return null;
    const sum = vals.reduce((acc, n) => acc + n, 0);
    return roundToTwoDecimals(sum / vals.length);
  });
};

