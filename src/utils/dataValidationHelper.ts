import {
  AssessmentScore,
  Classroom,
  SchoolProfile,
  Student,
  Subject
} from '../types/erapor';
import {
  computeStudentTranscript,
  OFFICIAL_TRANSCRIPT_SUBJECT_DEFS,
  resolveSubjectForTranscriptDef,
  resolveTranscriptFormulaConfig,
  roundToTwoDecimals
} from './transcriptHelper';
import { isStudentUnplotted, UNPLOTTED_CLASS_LABEL } from './studentPlacementHelper';
import { formatDisplayDate } from './dateFormat';

export type ScoreCompletenessStatus = 'complete' | 'missing' | 'missing_us';

export interface StudentScoreCompletenessResult {
  status: ScoreCompletenessStatus;
  badgeLabel: 'Lengkap S1–S6' | 'Ada Nilai Kosong' | 'Belum Ada US';
  filledCells: number;
  totalCells: number; // 11 mapel x 6 semester = 66
  missingSemesters: number[]; // 1..6
  missingSubjectSummary: string; // concise breakdown e.g. "Sm 3 (2 mapel), Sm 6 (11 mapel)"
  usRequired: boolean;
  usFilledCount: number;
  usTotalCount: number;
  missingUsLabels: string[];
  hasAnyIssue: boolean;
}

const SHORT_SUBJECT_LABELS: Record<number, string> = {
  1: 'PAI',
  2: 'PPKn',
  3: 'B.Ind',
  4: 'MTK',
  5: 'IPA',
  6: 'IPS',
  7: 'B.Ing',
  8: 'PJOK',
  9: 'INF',
  10: 'Seni',
  11: 'Mulok'
};

/**
 * Evaluates completeness of all 11 official transcript subjects across Semesters 1–6
 * and optionally Ujian Sekolah (US) when the active graduation formula uses US.
 */
export const evaluateStudentScoreCompleteness = (params: {
  student: Student;
  school: SchoolProfile;
  subjects: Subject[];
  scores: AssessmentScore[];
  classrooms: Classroom[];
  computationOverride?: ReturnType<typeof computeStudentTranscript>;
}): StudentScoreCompletenessResult => {
  const { student, school, subjects, scores, classrooms, computationOverride } = params;
  const formula = resolveTranscriptFormulaConfig(school);
  const comp =
    computationOverride ||
    computeStudentTranscript({ student, school, subjects, scores, classrooms });

  const totalCells = OFFICIAL_TRANSCRIPT_SUBJECT_DEFS.length * 6;
  let filledCells = 0;
  const missingBySem: Record<number, string[]> = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
  const missingUsLabels: string[] = [];
  let usFilledCount = 0;

  comp.rows.forEach((row) => {
    const shortName = SHORT_SUBJECT_LABELS[row.no] || `Mapel ${row.no}`;
    for (let sIdx = 0; sIdx < 6; sIdx++) {
      const val = row.semScores[sIdx];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        filledCells += 1;
      } else {
        missingBySem[sIdx + 1].push(shortName);
      }
    }

    if (typeof row.usScore === 'number' && Number.isFinite(row.usScore) && row.usScore > 0) {
      usFilledCount += 1;
    } else {
      missingUsLabels.push(shortName);
    }
  });

  const missingSemesters = [1, 2, 3, 4, 5, 6].filter((sem) => missingBySem[sem].length > 0);
  const summaryParts = missingSemesters.map((sem) => {
    const list = missingBySem[sem];
    if (list.length === OFFICIAL_TRANSCRIPT_SUBJECT_DEFS.length) {
      return `Sm ${sem} (semua 11 mapel)`;
    }
    if (list.length <= 3) {
      return `Sm ${sem} (${list.join(', ')})`;
    }
    return `Sm ${sem} (${list.length} mapel)`;
  });

  const usRequired = formula.mode === 's1_to_s6_plus_us';
  const usTotalCount = OFFICIAL_TRANSCRIPT_SUBJECT_DEFS.length;
  const hasMissingS16 = filledCells < totalCells;
  const hasMissingUs = usRequired && usFilledCount < usTotalCount;

  if (hasMissingS16) {
    return {
      status: 'missing',
      badgeLabel: 'Ada Nilai Kosong',
      filledCells,
      totalCells,
      missingSemesters,
      missingSubjectSummary:
        summaryParts.join(' • ') +
        (hasMissingUs ? ` • US belum lengkap (${usFilledCount}/${usTotalCount})` : ''),
      usRequired,
      usFilledCount,
      usTotalCount,
      missingUsLabels,
      hasAnyIssue: true
    };
  }

  if (hasMissingUs) {
    const usDesc =
      missingUsLabels.length === usTotalCount
        ? 'Nilai US belum diinput (0/11 mapel)'
        : missingUsLabels.length <= 3
        ? `Nilai US belum ada: ${missingUsLabels.join(', ')}`
        : `Nilai US belum lengkap (${usFilledCount}/${usTotalCount} mapel)`;
    return {
      status: 'missing_us',
      badgeLabel: 'Belum Ada US',
      filledCells,
      totalCells,
      missingSemesters: [],
      missingSubjectSummary: usDesc,
      usRequired,
      usFilledCount,
      usTotalCount,
      missingUsLabels,
      hasAnyIssue: true
    };
  }

  return {
    status: 'complete',
    badgeLabel: 'Lengkap S1–S6',
    filledCells,
    totalCells,
    missingSemesters: [],
    missingSubjectSummary: usRequired
      ? `Seluruh 11 mapel S1–S6 & US lengkap`
      : `Seluruh 11 mapel S1–S6 lengkap`,
    usRequired,
    usFilledCount,
    usTotalCount,
    missingUsLabels: [],
    hasAnyIssue: false
  };
};

export interface NumericRangeValidationResult {
  valid: boolean;
  empty: boolean;
  value: number | null;
  error?: string;
}

/**
 * Strictly validates a manual or imported score input against numeric format and range 0–100.
 */
export const validateNumericScoreInput = (raw: unknown): NumericRangeValidationResult => {
  if (raw === null || raw === undefined) {
    return { valid: true, empty: true, value: null };
  }
  const str = String(raw).trim();
  if (!str || str === '-') {
    return { valid: true, empty: true, value: null };
  }
  const normalized = str.replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return {
      valid: false,
      empty: false,
      value: null,
      error: `Nilai "${str}" bukan angka yang valid.`
    };
  }
  const num = Number(normalized);
  if (!Number.isFinite(num)) {
    return {
      valid: false,
      empty: false,
      value: null,
      error: `Nilai "${str}" bukan angka yang valid.`
    };
  }
  if (num < 0 || num > 100) {
    return {
      valid: false,
      empty: false,
      value: null,
      error: `Nilai "${str}" di luar rentang 0–100.`
    };
  }
  return { valid: true, empty: false, value: roundToTwoDecimals(num) };
};

export interface DuplicateNisnMatch {
  student: Student;
  classLabel: string;
}

/**
 * Finds an existing master student wearing the same NISN (ignoring whitespace).
 * Excludes `excludeStudentId` when editing an existing student record.
 */
export const findDuplicateNisnStudent = (
  nisn: string | undefined,
  students: Student[],
  classrooms: Classroom[],
  excludeStudentId?: string
): DuplicateNisnMatch | null => {
  const clean = String(nisn || '').replace(/\s+/g, '').trim();
  if (!clean) return null;
  const hit = students.find((s) => {
    if (excludeStudentId && s.id === excludeStudentId) return false;
    return String(s.nisn || '').replace(/\s+/g, '').trim() === clean;
  });
  if (!hit) return null;
  const cls = classrooms.find((c) => c.id === hit.classId);
  return {
    student: hit,
    classLabel: isStudentUnplotted(hit) ? UNPLOTTED_CLASS_LABEL : cls?.name || hit.classId || '-'
  };
};

export interface IdentityConsistencyCheck {
  nisnInvalidLength: boolean;
  nisnWarning?: string;
  dobInvalidFormat: boolean;
  dobWarning?: string;
  missingParentOrGuardian: boolean;
  parentWarning?: string;
  hasWarnings: boolean;
  warningMessages: string[];
}

const isRealCalendarDate = (year: number, month: number, day: number): boolean => {
  if (year < 1990 || year > 2035) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const dt = new Date(year, month - 1, day);
  return (
    dt.getFullYear() === year &&
    dt.getMonth() === month - 1 &&
    dt.getDate() === day
  );
};

/**
 * Checks whether a DOB string represents a valid date in `DD-MM-YYYY` (tgl-bln-thn) or canonical ISO `YYYY-MM-DD`.
 * Flags ambiguous or swapped values like `1999-20-05` or `2012-05-10` when stored raw as non-display text.
 */
export const isValidBirthDateString = (rawDob?: string): boolean => {
  const val = String(rawDob || '').trim();
  if (!val || val === '-') return false;

  // ISO YYYY-MM-DD (native HTML date input storage format)
  const iso = val.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    return isRealCalendarDate(parseInt(iso[1], 10), parseInt(iso[2], 10), parseInt(iso[3], 10));
  }

  // Indonesian DD-MM-YYYY or DD/MM/YYYY (tgl-bln-thn)
  const dmy = val.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    return isRealCalendarDate(parseInt(dmy[3], 10), parseInt(dmy[2], 10), parseInt(dmy[1], 10));
  }

  return false;
};

/**
 * Checks identity fields critical for Buku Induk and Surat Keterangan Nilai Rata-Rata Rapor.
 */
export const checkStudentIdentityConsistency = (
  student: Partial<Student>,
  rawDobOverride?: string
): IdentityConsistencyCheck => {
  const warningMessages: string[] = [];

  const cleanNisn = String(student.nisn || '').replace(/\s+/g, '').trim();
  const nisnInvalidLength = !/^\d{10}$/.test(cleanNisn);
  let nisnWarning: string | undefined;
  if (!cleanNisn) {
    nisnWarning = 'NISN masih kosong (wajib 10 digit angka).';
    warningMessages.push(nisnWarning);
  } else if (nisnInvalidLength) {
    nisnWarning = `NISN "${cleanNisn}" bukan 10 digit angka.`;
    warningMessages.push(nisnWarning);
  }

  const dobToCheck = rawDobOverride !== undefined ? rawDobOverride : student.dob;
  const dobTrim = String(dobToCheck || '').trim();
  const dobInvalidFormat = !isValidBirthDateString(dobTrim);
  let dobWarning: string | undefined;
  if (dobInvalidFormat) {
    dobWarning = dobTrim
      ? `Format tanggal lahir "${dobTrim}" tidak sesuai urutan tgl-bln-thn.`
      : 'Tanggal lahir belum diisi (format tgl-bln-thn).';
    warningMessages.push(dobWarning);
  } else {
    // Also detect Excel strings that look like MM-DD-YYYY (already caught above if >12)
    const displayDob = formatDisplayDate(dobTrim);
    if (!displayDob || displayDob === '-') {
      dobWarning = 'Tanggal lahir belum valid.';
      warningMessages.push(dobWarning);
    }
  }

  const hasMeaningfulName = (val?: string): boolean => {
    const t = String(val || '').trim();
    return t.length > 0 && t !== '-' && t.toLowerCase() !== 'null' && t !== '.....................';
  };

  const missingParentOrGuardian =
    !hasMeaningfulName(student.fatherName) &&
    !hasMeaningfulName(student.motherName) &&
    !hasMeaningfulName(student.guardianName);

  let parentWarning: string | undefined;
  if (missingParentOrGuardian) {
    parentWarning = 'Nama Orang Tua / Wali masih kosong (diperlukan untuk Buku Induk & Surat Rata-Rata).';
    warningMessages.push(parentWarning);
  }

  return {
    nisnInvalidLength,
    nisnWarning,
    dobInvalidFormat,
    dobWarning,
    missingParentOrGuardian,
    parentWarning,
    hasWarnings: warningMessages.length > 0,
    warningMessages
  };
};

/**
 * Helper to resolve canonical subject short label for validation error messages.
 */
export const getCanonicalSubjectLabelById = (subjectId: string, subjects: Subject[]): string => {
  const match = OFFICIAL_TRANSCRIPT_SUBJECT_DEFS.find((def) => {
    const sub = resolveSubjectForTranscriptDef(def, subjects);
    return sub?.id === subjectId || def.subjectId === subjectId;
  });
  return match?.label || subjects.find((s) => s.id === subjectId)?.name || subjectId;
};

export type StudentImportUpdateScope = 'nik_only' | 'filled_fields';

export interface NormalizeNikResult {
  value: string;
  warning?: string;
  isScientific?: boolean;
}

/**
 * Normalizes a raw NIK cell value from Excel or form input.
 * Rejects scientific notation (Excel float truncation) and non-numeric strings.
 */
export const normalizeNikInput = (raw: unknown): NormalizeNikResult => {
  if (raw === null || raw === undefined) return { value: '' };
  const rawStr = String(raw).trim();
  if (!rawStr || rawStr === '-') return { value: '' };

  if (/[eE][+-]?\d+/.test(rawStr)) {
    return {
      value: '',
      isScientific: true,
      warning: `NIK "${rawStr}" terbaca sebagai notasi ilmiah Excel. Ubah format kolom NIK ke Text agar 16 digit tidak rusak.`
    };
  }

  // Strip leading Excel text apostrophe, whitespace, dashes, dots
  const stripped = rawStr.replace(/^'+/, '').replace(/[\s.\-]/g, '');
  if (!stripped) return { value: '' };

  if (!/^\d+$/.test(stripped)) {
    return {
      value: '',
      warning: `NIK "${rawStr}" mengandung karakter selain angka dan dilewati.`
    };
  }

  if (stripped.length !== 16) {
    return {
      value: stripped,
      warning: `NIK "${stripped}" memiliki ${stripped.length} digit (standar Dukcapil 16 digit).`
    };
  }

  return { value: stripped };
};

export interface StudentFieldChange {
  field: keyof Student;
  label: string;
  oldValue: string;
  newValue: string;
}

export interface MergeStudentUpdateResult {
  updated: Student;
  changes: StudentFieldChange[];
  warnings: string[];
}

const isPlaceholderText = (val: unknown): boolean => {
  if (val === null || val === undefined) return true;
  const s = String(val).trim();
  return !s || s === '-' || s.toLowerCase() === 'null';
};

const UPDATEABLE_STUDENT_FIELDS: { field: keyof Student; label: string }[] = [
  { field: 'nis', label: 'NIS' },
  { field: 'name', label: 'Nama Lengkap' },
  { field: 'gender', label: 'JK' },
  { field: 'pob', label: 'Tempat Lahir' },
  { field: 'dob', label: 'Tanggal Lahir' },
  { field: 'religion', label: 'Agama' },
  { field: 'address', label: 'Alamat' },
  { field: 'homePhone', label: 'Telp Rumah' },
  { field: 'familyStatus', label: 'Status Keluarga' },
  { field: 'childOrder', label: 'Anak Ke-' },
  { field: 'bodyWeight', label: 'BB (kg)' },
  { field: 'bodyHeight', label: 'TB (cm)' },
  { field: 'fatherName', label: 'Nama Ayah' },
  { field: 'fatherJob', label: 'Pekerjaan Ayah' },
  { field: 'motherName', label: 'Nama Ibu' },
  { field: 'motherJob', label: 'Pekerjaan Ibu' },
  { field: 'parentAddress', label: 'Alamat Orang Tua' },
  { field: 'parentPhone', label: 'No HP Orang Tua' },
  { field: 'guardianName', label: 'Nama Wali' },
  { field: 'guardianJob', label: 'Pekerjaan Wali' },
  { field: 'guardianPhone', label: 'No HP Wali' },
  { field: 'guardianAddress', label: 'Alamat Wali' },
  { field: 'previousSchool', label: 'Asal Sekolah' },
  { field: 'acceptedClass', label: 'Kelas Awal' },
  { field: 'acceptedDate', label: 'Tanggal Diterima' },
  { field: 'entryYear', label: 'Angkatan' },
  { field: 'gradeLevel', label: 'Tingkat' },
  { field: 'admissionScore', label: 'Nilai Masuk' },
  { field: 'exitDate', label: 'Tanggal Keluar' },
  { field: 'diplomaNumber', label: 'Nomor Ijazah' },
  { field: 'graduationDate', label: 'Tanggal Kelulusan' },
  { field: 'notes', label: 'Keterangan' },
  { field: 'classId', label: 'Rombel' },
  { field: 'status', label: 'Status' }
];

/**
 * Safely merges incoming Excel data into an existing Student record without duplicating
 * or wiping existing populated fields when Excel cells are empty/placeholder.
 * Preserves immutable/linked fields: id, nisn, photoUrl, usScores, usUpdatedAt.
 */
export const mergeStudentUpdateFromImport = (
  existing: Student,
  incoming: Partial<Student>,
  scope: StudentImportUpdateScope = 'nik_only'
): MergeStudentUpdateResult => {
  const updated: Student = { ...existing };
  const changes: StudentFieldChange[] = [];
  const warnings: string[] = [];

  // Always check NIK safely in both scopes
  if (incoming.nik !== undefined && !isPlaceholderText(incoming.nik)) {
    const nikRes = normalizeNikInput(incoming.nik);
    if (nikRes.warning) warnings.push(nikRes.warning);

    const existingNik = String(existing.nik || '').trim();
    const existingIsValid16 = /^\d{16}$/.test(existingNik);

    if (nikRes.value) {
      if (existingIsValid16 && nikRes.value.length !== 16) {
        warnings.push(
          `NIK lama (${existingNik}) dipertahankan karena nilai baru "${nikRes.value}" tidak 16 digit.`
        );
      } else if (existingNik !== nikRes.value) {
        updated.nik = nikRes.value;
        changes.push({
          field: 'nik',
          label: 'NIK',
          oldValue: existingNik || '(kosong)',
          newValue: nikRes.value
        });
      }
    }
  }

  if (scope === 'filled_fields') {
    UPDATEABLE_STUDENT_FIELDS.forEach(({ field, label }) => {
      const rawNext = incoming[field];
      if (rawNext === undefined || rawNext === null) return;

      // Never wipe populated fields with empty string or "-"
      if (typeof rawNext === 'string' && isPlaceholderText(rawNext)) return;
      if (typeof rawNext === 'number' && !Number.isFinite(rawNext)) return;

      // Never overwrite a real diploma number with the default placeholder
      if (
        field === 'diplomaNumber' &&
        String(rawNext).trim() === '(Belum Terbit)' &&
        !isPlaceholderText(existing.diplomaNumber) &&
        String(existing.diplomaNumber).trim() !== '(Belum Terbit)'
      ) {
        return;
      }

      const nextVal = typeof rawNext === 'string' ? rawNext.trim() : rawNext;
      const curRaw = existing[field];
      const curStr = curRaw === undefined || curRaw === null ? '' : String(curRaw).trim();
      const nextStr = String(nextVal).trim();

      if (curStr !== nextStr) {
        (updated as unknown as Record<string, unknown>)[field] = nextVal;
        changes.push({
          field,
          label,
          oldValue: field === 'dob' ? (curStr ? formatDisplayDate(curStr) : '(kosong)') : curStr || '(kosong)',
          newValue: field === 'dob' ? formatDisplayDate(nextStr) : nextStr
        });
      }
    });
  }

  return { updated, changes, warnings };
};

