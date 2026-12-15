import { Classroom, SchoolProfile, Student } from '../types/erapor';
import { parseClassroomRank } from './classroomSort';

export const DEFAULT_GRADE_7_ADMISSION_DATE = '16 Juni 2026';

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

  return student?.acceptedDate?.trim() || '15 Juli 2024';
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
  const isGrade7 = isGrade7StudentOrClass(student, classroom);
  if (isGrade7) return 'VII';
  return classroom?.gradeLevel || 'VII';
};
