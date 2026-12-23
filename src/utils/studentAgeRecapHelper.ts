import { Classroom, SchoolProfile, Student } from '../types/erapor';
import { formatDisplayDate, normalizeDateToIso } from './dateFormat';
import { parseClassroomRank } from './classroomSort';
import { resolveStudentGradeNumber } from './studentAdmissionHelper';

export type AgeCalculationMode = 'dapodik_july_1' | 'calendar_year';

export type AgeBucketKey =
  | 'le_11'
  | '12'
  | '13'
  | '14'
  | '15'
  | '16'
  | 'ge_17'
  | 'invalid';

export interface AgeBucketColumn {
  key: AgeBucketKey;
  label: string;
  shortLabel: string;
}

export const STANDARD_AGE_BUCKET_COLUMNS: AgeBucketColumn[] = [
  { key: 'le_11', label: '≤ 11 Tahun', shortLabel: '≤ 11 Th' },
  { key: '12', label: '12 Tahun', shortLabel: '12 Th' },
  { key: '13', label: '13 Tahun', shortLabel: '13 Th' },
  { key: '14', label: '14 Tahun', shortLabel: '14 Th' },
  { key: '15', label: '15 Tahun', shortLabel: '15 Th' },
  { key: '16', label: '16 Tahun', shortLabel: '16 Th' },
  { key: 'ge_17', label: '≥ 17 Tahun', shortLabel: '≥ 17 Th' }
];

export const INVALID_AGE_BUCKET_COLUMN: AgeBucketColumn = {
  key: 'invalid',
  label: 'Belum Diisi / Invalid',
  shortLabel: 'Belum Diisi / Invalid'
};

export interface StudentAgeEntry {
  student: Student;
  gradeKey: '7' | '8' | '9' | 'other';
  classroomName: string;
  dobIso: string;
  dobDisplay: string;
  ageYears: number | null;
  ageMonths: number | null;
  exactAgeLabel: string;
  bucketKey: AgeBucketKey;
}

export interface AgeGenderCellBucket {
  all: StudentAgeEntry[];
  L: StudentAgeEntry[];
  P: StudentAgeEntry[];
}

export interface GradeAgeRecapRow {
  key: '7' | '8' | '9' | 'other' | 'total';
  label: string;
  cells: Record<AgeBucketKey, AgeGenderCellBucket>;
  totals: AgeGenderCellBucket;
}

export interface StudentAgeRecapMatrix {
  referenceYear: number;
  mode: AgeCalculationMode;
  visibleColumns: AgeBucketColumn[];
  rows: GradeAgeRecapRow[];
  totalRow: GradeAgeRecapRow;
  totalStudents: number;
  maleCount: number;
  femaleCount: number;
  invalidDobCount: number;
  averageAgeYears: number | null;
  dominantBucket: { key: AgeBucketKey; label: string; count: number } | null;
}

export function resolveDefaultReferenceYear(school?: Partial<SchoolProfile> | null): number {
  const yearMatch = String(school?.activeAcademicYear || '').match(/\d{4}/);
  if (yearMatch) {
    const parsed = Number(yearMatch[0]);
    if (Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100) {
      return parsed;
    }
  }
  return new Date().getFullYear();
}

export function computeStudentAgeDetails(
  dobRaw: string | number | Date | null | undefined,
  referenceYear: number,
  mode: AgeCalculationMode
): {
  dobIso: string;
  dobDisplay: string;
  ageYears: number | null;
  ageMonths: number | null;
  exactAgeLabel: string;
  bucketKey: AgeBucketKey;
} {
  const dobIso = normalizeDateToIso(dobRaw);
  if (!dobIso) {
    return {
      dobIso: '',
      dobDisplay: dobRaw && String(dobRaw).trim() ? `${String(dobRaw).trim()} (Format tidak valid)` : 'Belum diisi',
      ageYears: null,
      ageMonths: null,
      exactAgeLabel: 'Tanggal lahir kosong / tidak valid',
      bucketKey: 'invalid'
    };
  }

  const [bYear, bMonth, bDay] = dobIso.split('-').map((n) => Number(n));
  const dobDisplay = formatDisplayDate(dobIso);

  if (mode === 'calendar_year') {
    const diffYears = referenceYear - bYear;
    if (!Number.isFinite(diffYears) || diffYears < 0 || diffYears > 100) {
      return {
        dobIso,
        dobDisplay,
        ageYears: null,
        ageMonths: null,
        exactAgeLabel: `Di luar rentang tahun acuan (${referenceYear})`,
        bucketKey: 'invalid'
      };
    }
    return {
      dobIso,
      dobDisplay,
      ageYears: diffYears,
      ageMonths: 0,
      exactAgeLabel: `${diffYears} Th (${referenceYear} - ${bYear})`,
      bucketKey: mapAgeToBucket(diffYears)
    };
  }

  // Dapodik / PPDB standard cut-off: 1 Juli [referenceYear]
  const cutOffYear = referenceYear;
  const cutOffMonth = 7;
  const cutOffDay = 1;

  let years = cutOffYear - bYear;
  let months = cutOffMonth - bMonth;
  if (cutOffDay < bDay) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (!Number.isFinite(years) || years < 0 || years > 100) {
    return {
      dobIso,
      dobDisplay,
      ageYears: null,
      ageMonths: null,
      exactAgeLabel: `Belum lahir pada 1 Jul ${referenceYear}`,
      bucketKey: 'invalid'
    };
  }

  const exactAgeLabel = months > 0 ? `${years} Th ${months} Bln` : `${years} Th 0 Bln`;
  return {
    dobIso,
    dobDisplay,
    ageYears: years,
    ageMonths: months,
    exactAgeLabel,
    bucketKey: mapAgeToBucket(years)
  };
}

export function mapAgeToBucket(ageYears: number): AgeBucketKey {
  if (ageYears <= 11) return 'le_11';
  if (ageYears === 12) return '12';
  if (ageYears === 13) return '13';
  if (ageYears === 14) return '14';
  if (ageYears === 15) return '15';
  if (ageYears === 16) return '16';
  return 'ge_17';
}

const createEmptyBucket = (): AgeGenderCellBucket => ({
  all: [],
  L: [],
  P: []
});

const createEmptyCells = (): Record<AgeBucketKey, AgeGenderCellBucket> => ({
  le_11: createEmptyBucket(),
  '12': createEmptyBucket(),
  '13': createEmptyBucket(),
  '14': createEmptyBucket(),
  '15': createEmptyBucket(),
  '16': createEmptyBucket(),
  ge_17: createEmptyBucket(),
  invalid: createEmptyBucket()
});

function pushToBucket(bucket: AgeGenderCellBucket, entry: StudentAgeEntry): void {
  bucket.all.push(entry);
  if (entry.student.gender === 'P') {
    bucket.P.push(entry);
  } else {
    bucket.L.push(entry);
  }
}

export function buildStudentAgeRecapMatrix(input: {
  students: Student[];
  classrooms: Classroom[];
  referenceYear: number;
  mode: AgeCalculationMode;
  includeInactive?: boolean;
}): StudentAgeRecapMatrix {
  const { students, classrooms, referenceYear, mode, includeInactive = false } = input;
  const classroomMap = new Map((classrooms || []).map((c) => [c.id, c]));

  const scopedStudents = (students || []).filter((s) =>
    includeInactive ? true : s.status === 'Aktif'
  );

  // Sort entries stably by classroom rank then alphabetically by student name
  const sortedStudents = [...scopedStudents].sort((a, b) => {
    const clsA = classroomMap.get(a.classId);
    const clsB = classroomMap.get(b.classId);
    const rankA = parseClassroomRank(clsA);
    const rankB = parseClassroomRank(clsB);
    if (rankA.grade !== rankB.grade) return rankA.grade - rankB.grade;
    if (rankA.section !== rankB.section) return rankA.section - rankB.section;
    return (a.name || '').trim().localeCompare((b.name || '').trim(), 'id', {
      sensitivity: 'base',
      numeric: true
    });
  });

  const rowMap: Record<'7' | '8' | '9' | 'other', GradeAgeRecapRow> = {
    '7': { key: '7', label: 'Kelas VII', cells: createEmptyCells(), totals: createEmptyBucket() },
    '8': { key: '8', label: 'Kelas VIII', cells: createEmptyCells(), totals: createEmptyBucket() },
    '9': { key: '9', label: 'Kelas IX', cells: createEmptyCells(), totals: createEmptyBucket() },
    other: { key: 'other', label: 'Belum Masuk Rombel', cells: createEmptyCells(), totals: createEmptyBucket() }
  };

  const totalRow: GradeAgeRecapRow = {
    key: 'total',
    label: 'Total Keseluruhan',
    cells: createEmptyCells(),
    totals: createEmptyBucket()
  };

  let ageSumYears = 0;
  let validAgeCount = 0;

  for (const student of sortedStudents) {
    const classroom = classroomMap.get(student.classId);
    const gradeNum = resolveStudentGradeNumber(student, classroom);
    const gradeKey: '7' | '8' | '9' | 'other' =
      gradeNum === 7 ? '7' : gradeNum === 8 ? '8' : gradeNum === 9 ? '9' : 'other';

    const ageInfo = computeStudentAgeDetails(student.dob, referenceYear, mode);
    const entry: StudentAgeEntry = {
      student,
      gradeKey,
      classroomName: classroom?.name || 'Belum Masuk Rombel',
      dobIso: ageInfo.dobIso,
      dobDisplay: ageInfo.dobDisplay,
      ageYears: ageInfo.ageYears,
      ageMonths: ageInfo.ageMonths,
      exactAgeLabel: ageInfo.exactAgeLabel,
      bucketKey: ageInfo.bucketKey
    };

    if (entry.ageYears !== null) {
      ageSumYears += entry.ageYears + ((entry.ageMonths || 0) / 12);
      validAgeCount += 1;
    }

    const row = rowMap[gradeKey];
    pushToBucket(row.cells[entry.bucketKey], entry);
    pushToBucket(row.totals, entry);
    pushToBucket(totalRow.cells[entry.bucketKey], entry);
    pushToBucket(totalRow.totals, entry);
  }

  const rows: GradeAgeRecapRow[] = [rowMap['7'], rowMap['8'], rowMap['9']];
  if (rowMap.other.totals.all.length > 0) {
    rows.push(rowMap.other);
  }

  const invalidDobCount = totalRow.cells.invalid.all.length;
  const visibleColumns: AgeBucketColumn[] =
    invalidDobCount > 0
      ? [...STANDARD_AGE_BUCKET_COLUMNS, INVALID_AGE_BUCKET_COLUMN]
      : [...STANDARD_AGE_BUCKET_COLUMNS];

  let dominantBucket: { key: AgeBucketKey; label: string; count: number } | null = null;
  for (const col of STANDARD_AGE_BUCKET_COLUMNS) {
    const count = totalRow.cells[col.key].all.length;
    if (count > 0 && (!dominantBucket || count > dominantBucket.count)) {
      dominantBucket = { key: col.key, label: col.shortLabel, count };
    }
  }

  return {
    referenceYear,
    mode,
    visibleColumns,
    rows,
    totalRow,
    totalStudents: totalRow.totals.all.length,
    maleCount: totalRow.totals.L.length,
    femaleCount: totalRow.totals.P.length,
    invalidDobCount,
    averageAgeYears: validAgeCount > 0 ? Number((ageSumYears / validAgeCount).toFixed(1)) : null,
    dominantBucket
  };
}
