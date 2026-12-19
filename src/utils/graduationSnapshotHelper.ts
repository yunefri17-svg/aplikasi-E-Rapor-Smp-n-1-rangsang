import {
  AssessmentScore,
  Classroom,
  GraduationSnapshot,
  GraduationSnapshotStudentEntry,
  SchoolProfile,
  Student,
  Subject
} from '../types/erapor';
import {
  computeStudentTranscript,
  formatCorrespondenceDocumentNumber,
  formatTranscriptDocumentNumber,
  resolveTranscriptFormulaConfig,
  StudentTranscriptComputation
} from './transcriptHelper';
import { resolveStudentEntryYear } from './studentAdmissionHelper';
import { sortStudentsAlphabetically } from './studentSort';
import { isStudentUnplotted, UNPLOTTED_CLASS_LABEL } from './studentPlacementHelper';

export interface GraduationCohortSummary {
  cohortKey: string;
  entryYear: string;
  graduationYear: string;
  label: string;
  students: Student[];
  graduatedCount: number;
  grade9Count: number;
}

export const buildCohortKey = (entryYear: string, graduationYear: string): string => {
  const e = String(entryYear || '').replace(/\D/g, '') || '0000';
  const g = String(graduationYear || '').replace(/\D/g, '') || '0000';
  return `${e}_${g}`;
};

export const extractGraduationYear = (dateStr?: string, fallbackYear = '2026'): string => {
  const m = String(dateStr || '').match(/\d{4}/);
  return m ? m[0] : fallbackYear;
};

/**
 * Discovers graduating / alumni cohorts available for snapshotting (e.g. Angkatan 2023 / Lulus 2026).
 */
export const listAvailableGraduationCohorts = (
  students: Student[],
  classrooms: Classroom[],
  school: SchoolProfile,
  existingSnapshots: GraduationSnapshot[] = []
): GraduationCohortSummary[] => {
  const classMap = new Map(classrooms.map((c) => [c.id, c]));
  const cohortMap = new Map<string, GraduationCohortSummary>();
  const defaultGradYear = extractGraduationYear(school.graduationDate, '2026');

  students.forEach((std) => {
    const cls = classMap.get(std.classId);
    const isGrade9 = cls?.gradeLevel === '9' || std.gradeLevel === '9' || std.gradeLevel === 'IX';
    const isGraduated = std.status === 'Lulus' || std.classId === 'cls-alumni';
    if (!isGrade9 && !isGraduated) return;

    const entryYear = resolveStudentEntryYear(std, cls) || String(Number(defaultGradYear) - 3);
    const gradYear = std.graduationDate
      ? extractGraduationYear(std.graduationDate, defaultGradYear)
      : defaultGradYear;
    const cohortKey = buildCohortKey(entryYear, gradYear);

    let bucket = cohortMap.get(cohortKey);
    if (!bucket) {
      bucket = {
        cohortKey,
        entryYear,
        graduationYear: gradYear,
        label: `Angkatan ${entryYear} / Lulus ${gradYear}`,
        students: [],
        graduatedCount: 0,
        grade9Count: 0
      };
      cohortMap.set(cohortKey, bucket);
    }
    bucket.students.push(std);
    if (isGraduated) bucket.graduatedCount += 1;
    if (isGrade9) bucket.grade9Count += 1;
  });

  // Also include cohorts that already have locked snapshots even if student records changed
  existingSnapshots.forEach((snap) => {
    if (!cohortMap.has(snap.cohortKey)) {
      cohortMap.set(snap.cohortKey, {
        cohortKey: snap.cohortKey,
        entryYear: snap.entryYear,
        graduationYear: snap.graduationYear,
        label: snap.label || `Angkatan ${snap.entryYear} / Lulus ${snap.graduationYear}`,
        students: [],
        graduatedCount: snap.studentCount,
        grade9Count: 0
      });
    }
  });

  return Array.from(cohortMap.values()).sort((a, b) =>
    b.graduationYear.localeCompare(a.graduationYear) || b.entryYear.localeCompare(a.entryYear)
  );
};

/**
 * Builds an immutable GraduationSnapshot containing final grades, averages, SK & letter numbers,
 * and diploma numbers for every student in the selected cohort.
 */
export const buildGraduationSnapshot = (params: {
  cohort: GraduationCohortSummary;
  school: SchoolProfile;
  classrooms: Classroom[];
  subjects: Subject[];
  scores: AssessmentScore[];
  lockedBy: string;
}): GraduationSnapshot => {
  const { cohort, school, classrooms, subjects, scores, lockedBy } = params;
  const formula = resolveTranscriptFormulaConfig(school);
  const classMap = new Map(classrooms.map((c) => [c.id, c]));
  const orderedStudents = sortStudentsAlphabetically(cohort.students);
  const nowIso = new Date().toISOString();

  const sklNumberFormat =
    school.sklNumberFormat || '400.3.5.1/SMPN1R/SKL/{TAHUN}/{URUT}';
  const transcriptNumberFormat =
    school.transcriptNumberFormat || '400.3.5.1/SMPN1R/TN/{TAHUN}/{URUT}';
  const averageReportNumberFormat =
    school.averageReportNumberFormat || '1.3/SK/SMPN1-R/VI/{TAHUN}/{URUT}';
  const sklDecisionNumber =
    school.sklDecisionNumber || '421.3/SK/SMPN1-R/VI/2026/088';
  const sklDecisionDate =
    school.sklDecisionDate || school.graduationDate || `2 Juni ${cohort.graduationYear}`;
  const graduationDate = school.graduationDate || `2 Juni ${cohort.graduationYear}`;
  const diplomaNumberDefault = school.diplomaNumberDefault || '(Belum Terbit)';

  const entries: GraduationSnapshotStudentEntry[] = orderedStudents.map((std, idx) => {
    const orderIndex = idx + 1;
    const cls = classMap.get(std.classId);
    const comp = computeStudentTranscript({
      student: std,
      school,
      subjects,
      scores,
      classrooms
    });

    const sklDocNumber = formatCorrespondenceDocumentNumber(
      sklNumberFormat,
      '400.3.5.1/SMPN1R/SKL/{TAHUN}/{URUT}',
      std,
      school,
      orderIndex
    );
    const transcriptDocNumber = formatTranscriptDocumentNumber(
      transcriptNumberFormat,
      std,
      school,
      orderIndex
    );
    const averageReportDocNumber = formatCorrespondenceDocumentNumber(
      averageReportNumberFormat,
      '1.3/SK/SMPN1-R/VI/{TAHUN}/{URUT}',
      std,
      school,
      orderIndex
    );

    return {
      studentId: std.id,
      nis: std.nis || '-',
      nisn: std.nisn || '-',
      name: std.name,
      gender: std.gender,
      pob: std.pob || '',
      dob: std.dob || '',
      fatherName: std.fatherName || '',
      motherName: std.motherName || '',
      guardianName: std.guardianName || '',
      classId: std.classId || '',
      className: isStudentUnplotted(std) ? UNPLOTTED_CLASS_LABEL : cls?.name || std.classId || '-',
      orderIndex,
      diplomaNumber: (std.diplomaNumber || '').trim() || diplomaNumberDefault,
      graduationDate: (std.graduationDate || '').trim() || graduationDate,
      sklDocNumber,
      transcriptDocNumber,
      averageReportDocNumber,
      rows: comp.rows.map((r) => ({
        no: r.no,
        subjectId: r.subjectId,
        label: r.label,
        isMuatanLokalParent: r.isMuatanLokalParent,
        semScores: [...r.semScores],
        s16Average: r.s16Average,
        usScore: r.usScore,
        finalValue: r.finalValue
      })),
      totalScore: comp.totalScore,
      averageScore: comp.averageScore,
      filledSubjectCount: comp.filledSubjectCount
    };
  });

  return {
    id: `grad_snapshot_${cohort.cohortKey}`,
    docType: 'graduation_snapshot',
    cohortKey: cohort.cohortKey,
    entryYear: cohort.entryYear,
    graduationYear: cohort.graduationYear,
    label: cohort.label,
    isLocked: true,
    lockedAt: nowIso,
    lockedBy,
    activeAcademicYear: school.activeAcademicYear || '2026/2027',
    sklDecisionNumber,
    sklDecisionDate,
    graduationDate,
    sklNumberFormat,
    transcriptNumberFormat,
    averageReportNumberFormat,
    diplomaNumberDefault,
    transcriptFormulaMode: formula.mode,
    transcriptS16WeightPercent: formula.s16Weight,
    transcriptUsWeightPercent: formula.usWeight,
    transcriptSignPlace: school.transcriptSignPlace || school.reportPlace || 'Tanjungsamak',
    transcriptHeadmasterName:
      school.transcriptHeadmasterName || school.headmasterName || 'KAMARUDDIN, S.Pd',
    transcriptHeadmasterNip:
      school.transcriptHeadmasterNip || school.headmasterNip || '197104241997081001',
    muatanLokal1Label: school.muatanLokal1Label || 'Budaya Melayu Kab. Kepulauan Meranti',
    muatanLokal2Label: school.muatanLokal2Label || '.....................',
    muatanLokal3Label: school.muatanLokal3Label || '.....................',
    studentCount: entries.length,
    students: entries,
    updatedAt: nowIso
  };
};

export interface LockedSnapshotMatch {
  snapshot: GraduationSnapshot;
  entry: GraduationSnapshotStudentEntry;
}

/**
 * Finds the locked graduation snapshot entry matching a student (by studentId first, then NISN).
 */
export const findLockedSnapshotForStudent = (
  student: Student | undefined,
  snapshots: GraduationSnapshot[] | undefined
): LockedSnapshotMatch | null => {
  if (!student || !Array.isArray(snapshots) || snapshots.length === 0) return null;
  const cleanNisn = String(student.nisn || '').trim();

  for (const snap of snapshots) {
    if (!snap || !snap.isLocked || !Array.isArray(snap.students)) continue;
    const byId = snap.students.find((e) => e.studentId === student.id);
    if (byId) return { snapshot: snap, entry: byId };
    if (cleanNisn && cleanNisn !== '-') {
      const byNisn = snap.students.find((e) => String(e.nisn || '').trim() === cleanNisn);
      if (byNisn) return { snapshot: snap, entry: byNisn };
    }
  }
  return null;
};

export interface EffectiveGraduationDocSource {
  isLocked: boolean;
  snapshot: GraduationSnapshot | null;
  snapshotEntry: GraduationSnapshotStudentEntry | null;
  effectiveSchool: SchoolProfile;
  effectiveStudent: Student | undefined;
  computation: StudentTranscriptComputation;
  sklDocNumber: string;
  transcriptDocNumber: string;
  averageReportDocNumber: string;
  sklDecisionNumber: string;
  sklDecisionDate: string;
  diplomaNumber: string;
  graduationDate: string;
}

/**
 * Resolves effective SKL / Transkrip data for a student.
 * If locked inside a GraduationSnapshot, returns the frozen read-only data so subsequent
 * formula, academic year, or letter-number edits never alter locked alumni documents.
 */
export const resolveEffectiveGraduationDocSource = (params: {
  student: Student | undefined;
  school: SchoolProfile;
  subjects: Subject[];
  scores: AssessmentScore[];
  classrooms: Classroom[];
  orderIndex?: number;
  snapshots?: GraduationSnapshot[];
}): EffectiveGraduationDocSource => {
  const { student, school, subjects, scores, classrooms, orderIndex = 1, snapshots } = params;
  const locked = findLockedSnapshotForStudent(student, snapshots);

  if (locked && student) {
    const { snapshot, entry } = locked;
    const effectiveSchool: SchoolProfile = {
      ...school,
      activeAcademicYear: snapshot.activeAcademicYear,
      sklDecisionNumber: snapshot.sklDecisionNumber,
      sklDecisionDate: snapshot.sklDecisionDate,
      graduationDate: snapshot.graduationDate,
      sklNumberFormat: snapshot.sklNumberFormat,
      transcriptNumberFormat: snapshot.transcriptNumberFormat,
      averageReportNumberFormat: snapshot.averageReportNumberFormat,
      diplomaNumberDefault: snapshot.diplomaNumberDefault,
      transcriptFormulaMode: snapshot.transcriptFormulaMode,
      transcriptS16WeightPercent: snapshot.transcriptS16WeightPercent,
      transcriptUsWeightPercent: snapshot.transcriptUsWeightPercent,
      transcriptSignPlace: snapshot.transcriptSignPlace,
      transcriptHeadmasterName: snapshot.transcriptHeadmasterName,
      transcriptHeadmasterNip: snapshot.transcriptHeadmasterNip,
      muatanLokal1Label: snapshot.muatanLokal1Label,
      muatanLokal2Label: snapshot.muatanLokal2Label,
      muatanLokal3Label: snapshot.muatanLokal3Label
    };

    const frozenUsScores: Record<string, number> = { ...(student.usScores || {}) };
    entry.rows.forEach((r) => {
      if (typeof r.usScore === 'number' && Number.isFinite(r.usScore)) {
        frozenUsScores[r.subjectId] = r.usScore;
      }
    });

    const effectiveStudent: Student = {
      ...student,
      diplomaNumber: entry.diplomaNumber,
      graduationDate: entry.graduationDate,
      usScores: frozenUsScores
    };

    const computation: StudentTranscriptComputation = {
      rows: entry.rows.map((r) => ({
        no: r.no,
        subjectId: r.subjectId,
        label: r.label,
        isMuatanLokalParent: r.isMuatanLokalParent,
        semScores: [...r.semScores],
        s16Average: r.s16Average,
        usScore: r.usScore,
        finalValue: r.finalValue
      })),
      totalScore: entry.totalScore,
      averageScore: entry.averageScore,
      formulaMode: snapshot.transcriptFormulaMode,
      s16WeightPercent: snapshot.transcriptS16WeightPercent,
      usWeightPercent: snapshot.transcriptUsWeightPercent,
      filledSubjectCount: entry.filledSubjectCount
    };

    return {
      isLocked: true,
      snapshot,
      snapshotEntry: entry,
      effectiveSchool,
      effectiveStudent,
      computation,
      sklDocNumber: entry.sklDocNumber,
      transcriptDocNumber: entry.transcriptDocNumber,
      averageReportDocNumber: entry.averageReportDocNumber || '',
      sklDecisionNumber: snapshot.sklDecisionNumber,
      sklDecisionDate: snapshot.sklDecisionDate,
      diplomaNumber: entry.diplomaNumber,
      graduationDate: entry.graduationDate
    };
  }

  const computation = computeStudentTranscript({
    student,
    school,
    subjects,
    scores,
    classrooms
  });

  return {
    isLocked: false,
    snapshot: null,
    snapshotEntry: null,
    effectiveSchool: school,
    effectiveStudent: student,
    computation,
    sklDocNumber: formatCorrespondenceDocumentNumber(
      school.sklNumberFormat,
      '400.3.5.1/SMPN1R/SKL/{TAHUN}/{URUT}',
      student,
      school,
      orderIndex
    ),
    transcriptDocNumber: formatTranscriptDocumentNumber(
      school.transcriptNumberFormat,
      student,
      school,
      orderIndex
    ),
    averageReportDocNumber: formatCorrespondenceDocumentNumber(
      school.averageReportNumberFormat,
      '1.3/SK/SMPN1-R/VI/{TAHUN}/{URUT}',
      student,
      school,
      orderIndex
    ),
    sklDecisionNumber: formatCorrespondenceDocumentNumber(
      school.sklDecisionNumber,
      '421.3/SK/SMPN1-R/VI/2026/088',
      student,
      school,
      orderIndex
    ),
    sklDecisionDate: school.sklDecisionDate || school.graduationDate || '2 Juni 2026',
    diplomaNumber:
      (student?.diplomaNumber || '').trim() ||
      (school.diplomaNumberDefault || '').trim() ||
      '(Belum Terbit)',
    graduationDate: student?.graduationDate || school.graduationDate || '2 Juni 2026'
  };
};
