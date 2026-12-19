import { Classroom, SchoolProfile, Student, StudentMutation } from '../types/erapor';
import { parseClassroomRank } from './classroomSort';
import { formatDisplayDate, normalizeDateToIso } from './dateFormat';

export const DEFAULT_GRADE_7_ADMISSION_DATE = '16 Juni 2026';
export const DEFAULT_GRADE_9_ENTRY_YEAR = '2023';
export const DEFAULT_DIPLOMA_NUMBER = '(Belum Terbit)';

/**
 * Checks if a student or classroom belongs to Grade 7 (Kelas VII).
 * Handles Roman numerals carefully (VIII contains VII, IX contains I).
 */
export const isGrade7StudentOrClass = (
  student?: Partial<Student> | null,
  classroom?: Partial<Classroom> | null
): boolean => {
  if (classroom) {
    const rank = parseClassroomRank(classroom as Classroom);
    if (rank.grade === 7) return true;
    if (rank.grade === 8 || rank.grade === 9) return false;
    if (classroom.gradeLevel === '7') return true;
    if (classroom.gradeLevel === '8' || classroom.gradeLevel === '9') return false;
    const nameUpper = String(classroom.name || '').toUpperCase();
    if (nameUpper.includes('VIII') || nameUpper.includes('IX')) return false;
    if (nameUpper.includes('VII') || nameUpper.includes(' 7') || nameUpper.startsWith('7')) return true;
  }

  if (student) {
    const classId = String(student.classId || '').toLowerCase();
    if (
      classId.includes('viii') ||
      classId.includes('ix') ||
      classId.includes('grade-8') ||
      classId.includes('grade-9') ||
      classId.includes('kelas-8') ||
      classId.includes('kelas-9')
    ) {
      return false;
    }
    if (
      classId.includes('cls-vii') ||
      classId.includes('kelas-7') ||
      classId.includes('grade-7') ||
      classId.includes('vii')
    ) {
      return true;
    }
    const acceptedClass = String(student.acceptedClass || '').toUpperCase();
    if (acceptedClass.includes('VIII') || acceptedClass.includes('IX')) return false;
    if (
      acceptedClass === 'VII' ||
      acceptedClass === '7' ||
      acceptedClass.includes('VII')
    ) {
      return true;
    }
  }

  return false;
};

/**
 * Resolves the numeric grade level (7, 8, or 9) for a student/classroom pair.
 */
export const resolveStudentGradeNumber = (
  student?: Partial<Student> | null,
  classroom?: Partial<Classroom> | null
): 7 | 8 | 9 | null => {
  if (classroom) {
    const rank = parseClassroomRank(classroom as Classroom);
    if (rank.grade === 7 || rank.grade === 8 || rank.grade === 9) return rank.grade;
    if (classroom.gradeLevel === '7') return 7;
    if (classroom.gradeLevel === '8') return 8;
    if (classroom.gradeLevel === '9') return 9;
    const nameUpper = String(classroom.name || '').toUpperCase();
    if (nameUpper.includes('IX') || /\b9\b/.test(nameUpper)) return 9;
    if (nameUpper.includes('VIII') || /\b8\b/.test(nameUpper)) return 8;
    if (nameUpper.includes('VII') || /\b7\b/.test(nameUpper)) return 7;
  }

  if (student) {
    const classId = String(student.classId || '').toLowerCase();
    if (classId.includes('ix') || classId.includes('grade-9') || classId.includes('kelas-9')) return 9;
    if (classId.includes('viii') || classId.includes('grade-8') || classId.includes('kelas-8')) return 8;
    if (classId.includes('vii') || classId.includes('grade-7') || classId.includes('kelas-7')) return 7;
  }

  return null;
};

/**
 * Calculates age in completed years from student's DOB.
 */
export const calculateStudentAge = (
  dob?: string | number | null,
  referenceDate: Date = new Date()
): number | null => {
  const iso = normalizeDateToIso(dob);
  if (!iso) return null;
  const parts = iso.split('-').map((p) => parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [birthYear, birthMonth, birthDay] = parts;
  let age = referenceDate.getFullYear() - birthYear;
  const monthDiff = referenceDate.getMonth() + 1 - birthMonth;
  if (monthDiff < 0 || (monthDiff === 0 && referenceDate.getDate() < birthDay)) {
    age -= 1;
  }
  if (age < 0 || age > 100) return null;
  return age;
};

export const formatStudentAge = (
  dob?: string | number | null,
  referenceDate: Date = new Date()
): string => {
  const age = calculateStudentAge(dob, referenceDate);
  return age !== null ? `${age} tahun` : '-';
};

/**
 * Resolves student's cohort/admission year (Angkatan).
 * Grade IX defaults explicitly to "2023" as configured for SMP Negeri 1 Rangsang.
 */
export const resolveStudentEntryYear = (
  student?: Partial<Student> | null,
  classroom?: Partial<Classroom> | null,
  school?: Partial<SchoolProfile> | null
): string => {
  const explicitEntry = String(student?.entryYear || '').trim();
  if (explicitEntry && explicitEntry !== '-') {
    const yearMatch = explicitEntry.match(/\d{4}/);
    return yearMatch ? yearMatch[0] : explicitEntry;
  }

  const grade = resolveStudentGradeNumber(student, classroom);
  if (grade === 9) {
    // Explicit school convention: Grade IX cohort is 2023 unless overridden
    if (student?.acceptedDate && /\d{4}/.test(student.acceptedDate) && student.acceptedDate.trim() !== '15 Juli 2024') {
      const m = student.acceptedDate.match(/\d{4}/);
      if (m) return m[0];
    }
    return DEFAULT_GRADE_9_ENTRY_YEAR;
  }

  if (student?.acceptedDate && student.acceptedDate.trim() && student.acceptedDate.trim() !== '15 Juli 2024') {
    const m = student.acceptedDate.match(/\d{4}/);
    if (m) return m[0];
  }

  const activeStartMatch = String(school?.activeAcademicYear || '').match(/\d{4}/);
  const activeStart = activeStartMatch ? parseInt(activeStartMatch[0], 10) : 2026;
  if (grade === 8) return String(activeStart - 1);
  if (grade === 7) return String(activeStart);
  return String(activeStart);
};

/**
 * Resolves the display / print admission date (Tanggal Diterima) for a student.
 * If the student is in Grade 7 (Kelas VII) and has not specified an explicit non-placeholder date,
 * it returns the school's configured Grade 7 admission date (default "16 Juni 2026").
 */
export const resolveStudentAcceptedDate = (
  student?: Partial<Student> | null,
  classroom?: Partial<Classroom> | null,
  school?: Partial<SchoolProfile> | null
): string => {
  const isGrade7 = isGrade7StudentOrClass(student, classroom);
  const configuredGrade7Date =
    school?.acceptedDateGrade7 && school.acceptedDateGrade7.trim()
      ? school.acceptedDateGrade7.trim()
      : DEFAULT_GRADE_7_ADMISSION_DATE;

  if (isGrade7) {
    // If student has explicit acceptedDate and it is NOT empty and NOT the old generic 2024 placeholder
    if (
      student?.acceptedDate &&
      student.acceptedDate.trim() &&
      student.acceptedDate.trim() !== '15 Juli 2024'
    ) {
      return student.acceptedDate.trim();
    }
    return configuredGrade7Date;
  }

  const explicit = student?.acceptedDate?.trim();
  if (explicit && explicit !== '-') return explicit;

  const grade = resolveStudentGradeNumber(student, classroom);
  if (grade === 9) return `17 Juli ${DEFAULT_GRADE_9_ENTRY_YEAR}`;
  return '-';
};

/**
 * Resolves the admission class (Diterima di Kelas, e.g. "VII") for student biodata.
 */
export const resolveStudentAcceptedClass = (
  student?: Partial<Student> | null,
  classroom?: Partial<Classroom> | null
): string => {
  if (student?.acceptedClass && student.acceptedClass.trim()) {
    return student.acceptedClass.trim();
  }
  const grade = resolveStudentGradeNumber(student, classroom);
  if (grade === 7 || grade === 8 || grade === 9) return 'VII';
  return 'VII';
};

/**
 * Resolves diploma number (Nomor Ijazah) with default "(Belum Terbit)".
 */
export const resolveStudentDiplomaNumber = (
  student?: Partial<Student> | null,
  school?: Partial<SchoolProfile> | null
): string => {
  const stdVal = String(student?.diplomaNumber || '').trim();
  if (stdVal && stdVal !== '-') return stdVal;
  const schoolDefault = String(school?.diplomaNumberDefault || '').trim();
  if (schoolDefault && schoolDefault !== '-') return schoolDefault;
  return DEFAULT_DIPLOMA_NUMBER;
};

/**
 * Resolves graduation date display string.
 */
export const resolveStudentGraduationDate = (
  student?: Partial<Student> | null,
  school?: Partial<SchoolProfile> | null
): string => {
  const stdGrad = String(student?.graduationDate || '').trim();
  if (stdGrad && stdGrad !== '-') return formatDisplayDate(stdGrad);
  const schoolGrad = String(school?.graduationDate || '').trim();
  if (schoolGrad && schoolGrad !== '-') return schoolGrad;
  return '-';
};

/**
 * Resolves student exit / mutation / graduation date.
 */
export const resolveStudentExitDate = (
  student?: Partial<Student> | null,
  mutation?: Partial<StudentMutation> | null,
  school?: Partial<SchoolProfile> | null
): string => {
  const explicitExit = String(student?.exitDate || '').trim();
  if (explicitExit && explicitExit !== '-') return formatDisplayDate(explicitExit);

  if (mutation?.type === 'keluar' && mutation.date) {
    return formatDisplayDate(mutation.date);
  }

  if (student?.status === 'Lulus') {
    const grad = resolveStudentGraduationDate(student, school);
    if (grad !== '-') return grad;
  }

  return '-';
};

/**
 * Formats physical measurements (BB in kg, TB in cm).
 */
export const formatPhysicalMeasure = (
  val?: number | string | null,
  unit: 'kg' | 'cm' = 'kg'
): string => {
  if (val === null || val === undefined) return '-';
  const raw = String(val).trim();
  if (!raw || raw === '-' || raw === '0') return '-';
  if (raw.toLowerCase().includes(unit)) return raw;
  return `${raw} ${unit}`;
};

