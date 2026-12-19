import {
  SchoolProfile,
  Teacher,
  Student,
  Classroom,
  Subject,
  Curriculum,
  LearningChapter,
  LearningObjective,
  AssessmentScore,
  Attendance,
  Extracurricular,
  StudentExtracurricular,
  HomeroomNote,
  User,
  AuditLog,
  AppNotification,
  TeachingAssignment,
  FormativeAssessment,
  SummativeAssessment,
  SummativeAssessmentPlan,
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
  DailyAssessmentRecord,
  GraduationSnapshot
} from '../types/erapor';
import {
  initialSchoolProfile,
  initialCurricula,
  initialSubjects,
  initialTeachers,
  initialClassrooms,
  initialStudents,
  initialLearningObjectives,
  initialExtracurriculars,
  initialUsers,
  initialAuditLogs,
  initialTeachingAssignments,
  initialKKTPConfigs,
  initialAcademicYears,
  initialStudentMutations,
  initialStudentAchievements,
  initialKokurikulerProjects
} from '../data/initialData';
import { syncProfileAcademicYear } from '../utils/academicYear';
import { sortClassrooms } from '../utils/classroomSort';
import {
  SubjectDescriptionBank,
  defaultDescriptionBank,
  mergeDescriptionBankWithDefaults
} from '../utils/descriptionBank';
import {
  DEFAULT_ASSESSMENT_POLICY,
  normalizeAssessmentPolicy
} from '../utils/tpAnalysisAndDescription';
import {
  OFFICIAL_KOKURIKULER_DIMENSIONS,
  OFFICIAL_KOKURIKULER_THEMES
} from '../data/kokurikulerMaster';
import { ensureElectiveCodingSubject } from '../utils/electiveSubjectHelper';

const STORAGE_KEY = 'erapor_smpn1rangsang_db_v3';
const SCORES_CLEARED_FLAG_KEY = 'erapor_scores_cleared_v1';
const SCORES_EMERGENCY_BACKUP_KEY = 'erapor_scores_emergency_v1';

export const isScoresClearedLocally = (): boolean => {
  try {
    return localStorage.getItem(SCORES_CLEARED_FLAG_KEY) === 'true';
  } catch {
    return false;
  }
};

export const setScoresClearedLocally = (cleared: boolean): void => {
  try {
    if (cleared) {
      localStorage.setItem(SCORES_CLEARED_FLAG_KEY, 'true');
    } else {
      localStorage.removeItem(SCORES_CLEARED_FLAG_KEY);
    }
  } catch {}
};

export interface AppDatabase {
  schoolProfile: SchoolProfile;
  curricula: Curriculum[];
  subjects: Subject[];
  teachers: Teacher[];
  classrooms: Classroom[];
  students: Student[];
  learningObjectives: LearningObjective[];
  scores: AssessmentScore[];
  attendance: Attendance[];
  extracurriculars: Extracurricular[];
  studentExtracurriculars: StudentExtracurricular[];
  homeroomNotes: HomeroomNote[];
  users: User[];
  auditLogs: AuditLog[];
  notifications: AppNotification[];
  descriptionBank: SubjectDescriptionBank[];
  teachingAssignments: TeachingAssignment[];
  // Kurikulum Merdeka 2025
  learningChapters: LearningChapter[];
  summativePlans: SummativeAssessmentPlan[];
  formativeAssessments: FormativeAssessment[];
  summativeAssessments: SummativeAssessment[];
  kktpConfigs: KKTPConfig[];
  finalScoreConfigs: SubjectFinalScoreConfig[];
  // Continuous Academic Administration
  academicYears: AcademicYearPeriod[];
  studentMutations: StudentMutation[];
  studentAchievements: StudentAchievement[];
  kokurikulerProjects: KokurikulerProject[];
  // Modul Penilaian Kokurikuler (e-Rapor SMP 2025.2 / BSKAP 058/H/KR/2025)
  kokurikulerDimensions: KokurikulerDimensionMaster[];
  kokurikulerThemes: KokurikulerThemeMaster[];
  kokurikulerGroups: KokurikulerGroup[];
  kokurikulerActivities: KokurikulerActivity[];
  kokurikulerScores: KokurikulerScore[];
  kokurikulerDescriptions: KokurikulerDescription[];
  dailyAssessments?: DailyAssessmentRecord[];
  graduationSnapshots?: GraduationSnapshot[];
  assessmentPolicy?: AssessmentPolicyConfig;
}


const DELETED_ENTITIES_KEY = 'erapor_deleted_entity_ids_v1';

const filterDeletedObjectives = (list: LearningObjective[]): LearningObjective[] => {
  try {
    const rawTombstones = localStorage.getItem(DELETED_ENTITIES_KEY);
    if (!rawTombstones) return list;
    const parsedTombstones = JSON.parse(rawTombstones) as Record<string, string[]>;
    const deletedSet = new Set<string>([
      ...(Array.isArray(parsedTombstones.assessments) ? parsedTombstones.assessments : []),
      ...(Array.isArray(parsedTombstones.learningObjectives) ? parsedTombstones.learningObjectives : [])
    ]);
    if (deletedSet.size === 0) return list;
    return list.filter((tp) => {
      if (!tp || !tp.id) return false;
      const sanitized = String(tp.id).replace(/[\/\s#\[\]*?]/g, '_');
      return !deletedSet.has(tp.id) && !deletedSet.has(sanitized);
    });
  } catch {
    return list;
  }
};

const filterDeletedChapters = (list: LearningChapter[]): LearningChapter[] => {
  try {
    const rawTombstones = localStorage.getItem(DELETED_ENTITIES_KEY);
    if (!rawTombstones) return list;
    const parsedTombstones = JSON.parse(rawTombstones) as Record<string, string[]>;
    const deletedSet = new Set<string>([
      ...(Array.isArray(parsedTombstones.summative_chapters) ? parsedTombstones.summative_chapters : []),
      ...(Array.isArray(parsedTombstones.learningChapters) ? parsedTombstones.learningChapters : [])
    ]);
    if (deletedSet.size === 0) return list;
    return list.filter((ch) => {
      if (!ch || !ch.id) return false;
      const sanitized = String(ch.id).replace(/[\/\s#\[\]*?]/g, '_');
      return !deletedSet.has(ch.id) && !deletedSet.has(sanitized);
    });
  } catch {
    return list;
  }
};

export const ARIF_ADMIN_USER_ID = 'usr-admin-arif';
export const ARIF_ADMIN_USER: User = {
  id: ARIF_ADMIN_USER_ID,
  username: 'arifputrariau@gmail.com',
  name: 'Arif Putra Riau',
  role: 'admin',
  status: 'active'
};

const isUserTombstonedLocally = (userId: string): boolean => {
  try {
    const rawTombstones = localStorage.getItem(DELETED_ENTITIES_KEY);
    if (!rawTombstones) return false;
    const parsed = JSON.parse(rawTombstones) as Record<string, string[]>;
    const deleted = new Set<string>([
      ...(Array.isArray(parsed.users) ? parsed.users : [])
    ]);
    const sanitized = String(userId).replace(/[\/\s#\[\]*?]/g, '_');
    return deleted.has(userId) || deleted.has(sanitized);
  } catch {
    return false;
  }
};

export const ensureConfiguredAdminUsers = (
  users: User[],
  isDeleted?: (id: string) => boolean
): User[] => {
  const list = Array.isArray(users) ? [...users] : [];
  const exists = list.some(
    (u) =>
      u &&
      (u.id === ARIF_ADMIN_USER_ID ||
        (u.username || '').trim().toLowerCase() === ARIF_ADMIN_USER.username)
  );
  const tombstoned = isDeleted
    ? isDeleted(ARIF_ADMIN_USER_ID)
    : isUserTombstonedLocally(ARIF_ADMIN_USER_ID);
  if (!exists && !tombstoned) {
    list.push({ ...ARIF_ADMIN_USER });
  }
  return list;
};

const filterDeletedSummativePlans = (list: SummativeAssessmentPlan[]): SummativeAssessmentPlan[] => {
  try {
    const rawTombstones = localStorage.getItem(DELETED_ENTITIES_KEY);
    if (!rawTombstones) return list;
    const parsedTombstones = JSON.parse(rawTombstones) as Record<string, string[]>;
    const deletedSet = new Set<string>([
      ...(Array.isArray(parsedTombstones.summative_plans) ? parsedTombstones.summative_plans : []),
      ...(Array.isArray(parsedTombstones.summativePlans) ? parsedTombstones.summativePlans : [])
    ]);
    if (deletedSet.size === 0) return list;
    return list.filter((pl) => {
      if (!pl || !pl.id) return false;
      const sanitized = String(pl.id).replace(/[\/\s#\[\]*?]/g, '_');
      return !deletedSet.has(pl.id) && !deletedSet.has(sanitized);
    });
  } catch {
    return list;
  }
};

export const loadDatabase = (): AppDatabase => {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      // Check legacy v2 data to migrate smoothly
      const legacyRaw = localStorage.getItem('erapor_smpn1rangsang_db_v2');
      if (legacyRaw) {
        try {
          const parsedLegacy = JSON.parse(legacyRaw);
          // Force update academic year to 2026/2027
          parsedLegacy.schoolProfile = syncProfileAcademicYear({
            ...(parsedLegacy.schoolProfile || initialSchoolProfile),
            activeAcademicYear: '2026/2027',
            activeSemester: 'Ganjil',
            reportDate: '19 Desember 2026'
          });
          // Ensure student parents are populated
          const initialMap = new Map(initialStudents.map((s) => [s.id, s]));
          parsedLegacy.students = (parsedLegacy.students || initialStudents).map((s: Student) => {
            const init = initialMap.get(s.id);
            return {
              ...s,
              fatherName: s.fatherName || init?.fatherName || 'Orang Tua Siswa',
              motherName: s.motherName || init?.motherName || 'Ibu Siswa',
              fatherJob: s.fatherJob || init?.fatherJob || 'Wiraswasta',
              motherJob: s.motherJob || init?.motherJob || 'Ibu Rumah Tangga',
              parentPhone: s.parentPhone || init?.parentPhone || '0812-7000-1111'
            };
          });
          if (!Array.isArray(parsedLegacy.summativePlans)) {
            parsedLegacy.summativePlans = [];
          }
          saveDatabase(parsedLegacy);
          return parsedLegacy;
        } catch (e) {
          console.warn('Migration legacy note:', e);
        }
      }

      let emergencyScores: any = null;
      if (!isScoresClearedLocally()) {
        try {
          const rawBackup = localStorage.getItem(SCORES_EMERGENCY_BACKUP_KEY);
          if (rawBackup) emergencyScores = JSON.parse(rawBackup);
        } catch {}
      }

      const initialDb: AppDatabase = {
        schoolProfile: syncProfileAcademicYear(initialSchoolProfile),
        curricula: initialCurricula,
        subjects: initialSubjects,
        teachers: initialTeachers,
        classrooms: initialClassrooms,
        students: initialStudents,
        learningObjectives: filterDeletedObjectives(initialLearningObjectives),
        scores: Array.isArray(emergencyScores?.scores) ? emergencyScores.scores : [],
        attendance: Array.isArray(emergencyScores?.attendance) ? emergencyScores.attendance : [],
        extracurriculars: initialExtracurriculars,
        studentExtracurriculars: Array.isArray(emergencyScores?.studentExtracurriculars)
          ? emergencyScores.studentExtracurriculars
          : [],
        homeroomNotes: Array.isArray(emergencyScores?.homeroomNotes) ? emergencyScores.homeroomNotes : [],
        users: initialUsers,
        auditLogs: initialAuditLogs,
        notifications: [],
        descriptionBank: defaultDescriptionBank,
        teachingAssignments: initialTeachingAssignments,
        learningChapters: Array.isArray(emergencyScores?.learningChapters)
          ? filterDeletedChapters(emergencyScores.learningChapters)
          : [],
        summativePlans: Array.isArray(emergencyScores?.summativePlans)
          ? filterDeletedSummativePlans(emergencyScores.summativePlans)
          : [],
        formativeAssessments: Array.isArray(emergencyScores?.formativeAssessments)
          ? emergencyScores.formativeAssessments
          : [],
        summativeAssessments: Array.isArray(emergencyScores?.summativeAssessments)
          ? emergencyScores.summativeAssessments
          : [],
        kktpConfigs: initialKKTPConfigs,
        finalScoreConfigs: [],
        academicYears: initialAcademicYears,
        studentMutations: initialStudentMutations,
        studentAchievements: initialStudentAchievements,
        kokurikulerProjects: initialKokurikulerProjects,
          kokurikulerDimensions: OFFICIAL_KOKURIKULER_DIMENSIONS,
        kokurikulerThemes: OFFICIAL_KOKURIKULER_THEMES,
        kokurikulerGroups: Array.isArray(emergencyScores?.kokurikulerGroups)
          ? emergencyScores.kokurikulerGroups
          : [],
        kokurikulerActivities: Array.isArray(emergencyScores?.kokurikulerActivities)
          ? emergencyScores.kokurikulerActivities
          : [],
        kokurikulerScores: Array.isArray(emergencyScores?.kokurikulerScores)
          ? emergencyScores.kokurikulerScores
          : [],
        kokurikulerDescriptions: Array.isArray(emergencyScores?.kokurikulerDescriptions)
          ? emergencyScores.kokurikulerDescriptions
          : [],
        dailyAssessments: Array.isArray(emergencyScores?.dailyAssessments)
          ? emergencyScores.dailyAssessments
          : [],
        graduationSnapshots: [],
        assessmentPolicy: DEFAULT_ASSESSMENT_POLICY
      };
      saveDatabase(initialDb);
      return initialDb;
    }

    // Clean up obsolete duplicate snapshots so the ~5 MB localStorage quota isn't exhausted
    try {
      localStorage.removeItem('erapor_backup_pre_kokurikuler_v1');
      localStorage.removeItem('erapor_smpn1rangsang_db_v2');
    } catch {}

    const parsed = JSON.parse(raw);
    const hasParsedScoreData =
      (Array.isArray(parsed.scores) && parsed.scores.length > 0) ||
      (Array.isArray(parsed.formativeAssessments) && parsed.formativeAssessments.length > 0) ||
      (Array.isArray(parsed.summativeAssessments) && parsed.summativeAssessments.length > 0) ||
      (Array.isArray(parsed.dailyAssessments) && parsed.dailyAssessments.length > 0) ||
      (Array.isArray(parsed.kokurikulerScores) && parsed.kokurikulerScores.length > 0) ||
      (Array.isArray(parsed.kokurikulerDescriptions) && parsed.kokurikulerDescriptions.length > 0) ||
      (Array.isArray(parsed.attendance) && parsed.attendance.length > 0) ||
      (Array.isArray(parsed.studentExtracurriculars) && parsed.studentExtracurriculars.length > 0) ||
      (Array.isArray(parsed.homeroomNotes) && parsed.homeroomNotes.length > 0);
    if (hasParsedScoreData) {
      setScoresClearedLocally(false);
    } else if (isScoresClearedLocally() || Boolean(parsed?.assessmentPolicy?.scoresClearedAt)) {
      setScoresClearedLocally(true);
    }

    // Preserve locally chosen academic year & semester (only auto-advance if autoAcademicYear is enabled)
    const activeProfile = syncProfileAcademicYear({
      ...(parsed.schoolProfile || initialSchoolProfile)
    });

    // Ensure all students have valid parent names populated from initialData if missing
    const initialMap = new Map(initialStudents.map((s) => [s.id, s]));
    const students = (parsed.students || initialStudents).map((s: Student) => {
      const init = initialMap.get(s.id);
      return {
        ...s,
        fatherName: s.fatherName || init?.fatherName || 'Syamsul Bahri',
        motherName: s.motherName || init?.motherName || 'Faridah',
        fatherJob: s.fatherJob || init?.fatherJob || 'Wiraswasta',
        motherJob: s.motherJob || init?.motherJob || 'Ibu Rumah Tangga',
        parentPhone: s.parentPhone || init?.parentPhone || '0813-7002-2202'
      };
    });

    let scores: AssessmentScore[] = Array.isArray(parsed.scores) ? parsed.scores : [];
    let attendance: Attendance[] = Array.isArray(parsed.attendance) ? parsed.attendance : [];
    let homeroomNotes: HomeroomNote[] = Array.isArray(parsed.homeroomNotes) ? parsed.homeroomNotes : [];
    let studentExtracurriculars: StudentExtracurricular[] = Array.isArray(parsed.studentExtracurriculars)
      ? parsed.studentExtracurriculars
      : [];

    // Recover from emergency backup if main cache lost operational data without explicit purge
    let emergencyFallback: any = null;
    if (!hasParsedScoreData && !isScoresClearedLocally()) {
      try {
        const rawBackup = localStorage.getItem(SCORES_EMERGENCY_BACKUP_KEY);
        if (rawBackup) {
          emergencyFallback = JSON.parse(rawBackup);
          if (scores.length === 0 && Array.isArray(emergencyFallback?.scores) && emergencyFallback.scores.length > 0) {
            scores = emergencyFallback.scores;
          }
          if (attendance.length === 0 && Array.isArray(emergencyFallback?.attendance)) {
            attendance = emergencyFallback.attendance;
          }
          if (homeroomNotes.length === 0 && Array.isArray(emergencyFallback?.homeroomNotes)) {
            homeroomNotes = emergencyFallback.homeroomNotes;
          }
          if (
            studentExtracurriculars.length === 0 &&
            Array.isArray(emergencyFallback?.studentExtracurriculars)
          ) {
            studentExtracurriculars = emergencyFallback.studentExtracurriculars;
          }
        }
      } catch {}
    }

    let loadedTeachers: Teacher[] = parsed.teachers || initialTeachers;

    let loadedTeachingAssignments: TeachingAssignment[] = Array.isArray(parsed.teachingAssignments)
      ? parsed.teachingAssignments
      : initialTeachingAssignments;

    const syncedDb = sanitizeTeachingAssignments(
      syncUsersWithTeachers({
        schoolProfile: activeProfile,
        curricula: parsed.curricula || initialCurricula,
        subjects: ensureElectiveCodingSubject(parsed.subjects || initialSubjects),
        teachers: loadedTeachers,
        classrooms: sortClassrooms(parsed.classrooms || initialClassrooms),
        students,
        learningObjectives: filterDeletedObjectives(
          Array.isArray(parsed.learningObjectives) ? parsed.learningObjectives : initialLearningObjectives
        ),
        scores,
        attendance,
        extracurriculars: parsed.extracurriculars || initialExtracurriculars,
        studentExtracurriculars,
        homeroomNotes,
        users: ensureConfiguredAdminUsers(parsed.users || initialUsers),
        auditLogs: parsed.auditLogs || initialAuditLogs,
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        descriptionBank: mergeDescriptionBankWithDefaults(parsed.descriptionBank),
        teachingAssignments: loadedTeachingAssignments,
        learningChapters: filterDeletedChapters(
          Array.isArray(parsed.learningChapters) && parsed.learningChapters.length > 0
            ? parsed.learningChapters
            : Array.isArray(emergencyFallback?.learningChapters)
            ? emergencyFallback.learningChapters
            : []
        ),
        summativePlans: filterDeletedSummativePlans(
          Array.isArray(parsed.summativePlans) && parsed.summativePlans.length > 0
            ? parsed.summativePlans
            : Array.isArray(emergencyFallback?.summativePlans)
            ? emergencyFallback.summativePlans
            : []
        ),
        formativeAssessments:
          Array.isArray(parsed.formativeAssessments) && parsed.formativeAssessments.length > 0
            ? parsed.formativeAssessments
            : Array.isArray(emergencyFallback?.formativeAssessments)
            ? emergencyFallback.formativeAssessments
            : [],
        summativeAssessments:
          Array.isArray(parsed.summativeAssessments) && parsed.summativeAssessments.length > 0
            ? parsed.summativeAssessments
            : Array.isArray(emergencyFallback?.summativeAssessments)
            ? emergencyFallback.summativeAssessments
            : [],
        kktpConfigs: Array.isArray(parsed.kktpConfigs) ? parsed.kktpConfigs : initialKKTPConfigs,
        finalScoreConfigs: Array.isArray(parsed.finalScoreConfigs) ? parsed.finalScoreConfigs : [],
        academicYears: parsed.academicYears?.length ? parsed.academicYears : initialAcademicYears,
        studentMutations: parsed.studentMutations?.length ? parsed.studentMutations : initialStudentMutations,
        studentAchievements: parsed.studentAchievements?.length ? parsed.studentAchievements : initialStudentAchievements,
        kokurikulerProjects: parsed.kokurikulerProjects?.length ? parsed.kokurikulerProjects : initialKokurikulerProjects,
        kokurikulerDimensions: parsed.kokurikulerDimensions?.length
          ? parsed.kokurikulerDimensions
          : OFFICIAL_KOKURIKULER_DIMENSIONS,
        kokurikulerThemes: parsed.kokurikulerThemes?.length
          ? parsed.kokurikulerThemes
          : OFFICIAL_KOKURIKULER_THEMES,
        kokurikulerGroups:
          Array.isArray(parsed.kokurikulerGroups) && parsed.kokurikulerGroups.length > 0
            ? parsed.kokurikulerGroups
            : Array.isArray(emergencyFallback?.kokurikulerGroups)
            ? emergencyFallback.kokurikulerGroups
            : [],
        kokurikulerActivities:
          Array.isArray(parsed.kokurikulerActivities) && parsed.kokurikulerActivities.length > 0
            ? parsed.kokurikulerActivities
            : Array.isArray(emergencyFallback?.kokurikulerActivities)
            ? emergencyFallback.kokurikulerActivities
            : [],
        kokurikulerScores:
          Array.isArray(parsed.kokurikulerScores) && parsed.kokurikulerScores.length > 0
            ? parsed.kokurikulerScores
            : Array.isArray(emergencyFallback?.kokurikulerScores)
            ? emergencyFallback.kokurikulerScores
            : [],
        kokurikulerDescriptions:
          Array.isArray(parsed.kokurikulerDescriptions) && parsed.kokurikulerDescriptions.length > 0
            ? parsed.kokurikulerDescriptions
            : Array.isArray(emergencyFallback?.kokurikulerDescriptions)
            ? emergencyFallback.kokurikulerDescriptions
            : [],
        dailyAssessments:
          Array.isArray(parsed.dailyAssessments) && parsed.dailyAssessments.length > 0
            ? parsed.dailyAssessments
            : Array.isArray(emergencyFallback?.dailyAssessments)
            ? emergencyFallback.dailyAssessments
            : [],
        graduationSnapshots: Array.isArray(parsed.graduationSnapshots)
          ? parsed.graduationSnapshots
          : [],
        assessmentPolicy: normalizeAssessmentPolicy(parsed.assessmentPolicy)
      })
    );

    if ((parsed as any).__localStorageCompacted) {
      (syncedDb as any).__localStorageCompacted = true;
    }

    saveDatabase(syncedDb, { skipMirror: true });
    return syncedDb;
  } catch (err) {
    console.error('Failed to load database from localStorage, resetting to initial', err);
    return {
      schoolProfile: initialSchoolProfile,
      curricula: initialCurricula,
      subjects: initialSubjects,
      teachers: initialTeachers,
      classrooms: initialClassrooms,
      students: initialStudents,
      learningObjectives: filterDeletedObjectives(initialLearningObjectives),
      scores: [],
      attendance: [],
      extracurriculars: initialExtracurriculars,
      studentExtracurriculars: [],
      homeroomNotes: [],
      users: initialUsers,
      auditLogs: initialAuditLogs,
      notifications: [],
      descriptionBank: defaultDescriptionBank,
      teachingAssignments: initialTeachingAssignments,
      learningChapters: [],
      summativePlans: [],
      formativeAssessments: [],
      summativeAssessments: [],
      kktpConfigs: initialKKTPConfigs,
      finalScoreConfigs: [],
      academicYears: initialAcademicYears,
      studentMutations: initialStudentMutations,
      studentAchievements: initialStudentAchievements,
      kokurikulerProjects: initialKokurikulerProjects,
      kokurikulerDimensions: OFFICIAL_KOKURIKULER_DIMENSIONS,
      kokurikulerThemes: OFFICIAL_KOKURIKULER_THEMES,
      kokurikulerGroups: [],
      kokurikulerActivities: [],
      kokurikulerScores: [],
      kokurikulerDescriptions: [],
      dailyAssessments: [],
      graduationSnapshots: [],
      assessmentPolicy: DEFAULT_ASSESSMENT_POLICY
    };
  }
};

const stripHugeDataUri = (val?: string): string | undefined => {
  if (!val || typeof val !== 'string') return val;
  if (val.startsWith('data:image/') && val.length > 4096) return undefined;
  return val;
};

const buildCompactStoragePayload = (db: AppDatabase, stripImages: boolean): AppDatabase => {
  const compactScores = (Array.isArray(db.scores) ? db.scores : []).map((sc) => {
    const {
      achievedObjectives: _a,
      objectivesForImprovement: _o,
      tpAnalysis: _t,
      ...rest
    } = sc;
    return rest;
  });

  const compactStudents = stripImages
    ? (Array.isArray(db.students) ? db.students : []).map((s) => ({
        ...s,
        photoUrl: stripHugeDataUri(s.photoUrl)
      }))
    : db.students;

  const compactSchoolProfile = stripImages
    ? {
        ...db.schoolProfile,
        schoolLogo: stripHugeDataUri(db.schoolProfile?.schoolLogo),
        tutwuriLogo: stripHugeDataUri(db.schoolProfile?.tutwuriLogo)
      }
    : db.schoolProfile;

  return {
    ...db,
    schoolProfile: compactSchoolProfile,
    students: compactStudents,
    scores: compactScores,
    auditLogs: Array.isArray(db.auditLogs) ? db.auditLogs.slice(0, 30) : [],
    notifications: Array.isArray(db.notifications) ? db.notifications.slice(0, 30) : [],
    descriptionBank: stripImages ? [] : db.descriptionBank,
    kokurikulerDimensions: stripImages ? [] : db.kokurikulerDimensions,
    kokurikulerThemes: stripImages ? [] : db.kokurikulerThemes,
    __localStorageCompacted: true
  } as AppDatabase;
};

const saveEmergencyScoresBackup = (db: AppDatabase): void => {
  try {
    const hasScoreData =
      (db.scores?.length || 0) > 0 ||
      (db.formativeAssessments?.length || 0) > 0 ||
      (db.summativeAssessments?.length || 0) > 0 ||
      (db.dailyAssessments?.length || 0) > 0 ||
      (db.kokurikulerScores?.length || 0) > 0 ||
      (db.kokurikulerDescriptions?.length || 0) > 0 ||
      (db.attendance?.length || 0) > 0 ||
      (db.studentExtracurriculars?.length || 0) > 0 ||
      (db.homeroomNotes?.length || 0) > 0;
    if (!hasScoreData) return;

    setScoresClearedLocally(false);
    const compactScores = (Array.isArray(db.scores) ? db.scores : []).map((sc) => {
      const {
        achievedObjectives: _a,
        objectivesForImprovement: _o,
        tpAnalysis: _t,
        ...rest
      } = sc;
      return rest;
    });
    localStorage.setItem(
      SCORES_EMERGENCY_BACKUP_KEY,
      JSON.stringify({
        scores: compactScores,
        formativeAssessments: db.formativeAssessments || [],
        summativeAssessments: db.summativeAssessments || [],
        learningChapters: db.learningChapters || [],
        summativePlans: db.summativePlans || [],
        dailyAssessments: db.dailyAssessments || [],
        attendance: db.attendance || [],
        homeroomNotes: db.homeroomNotes || [],
        studentExtracurriculars: db.studentExtracurriculars || [],
        kokurikulerGroups: db.kokurikulerGroups || [],
        kokurikulerActivities: db.kokurikulerActivities || [],
        kokurikulerScores: db.kokurikulerScores || [],
        kokurikulerDescriptions: db.kokurikulerDescriptions || [],
        savedAt: new Date().toISOString()
      })
    );
  } catch {
    // Ignore if even the score-only emergency cache cannot fit
  }
};

const IDB_MIRROR_DB_NAME = 'erapor_local_mirror_v1';
const IDB_MIRROR_STORE_NAME = 'app_db';
const IDB_MIRROR_KEY = 'primary';

const openMirrorIdb = (): Promise<IDBDatabase | null> => {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_MIRROR_DB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          const dbInst = req.result;
          if (!dbInst.objectStoreNames.contains(IDB_MIRROR_STORE_NAME)) {
            dbInst.createObjectStore(IDB_MIRROR_STORE_NAME);
          }
        } catch {}
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
};

export const saveDatabaseToIndexedDbMirror = async (db: AppDatabase): Promise<void> => {
  try {
    const idb = await openMirrorIdb();
    if (!idb) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = idb.transaction(IDB_MIRROR_STORE_NAME, 'readwrite');
        const store = tx.objectStore(IDB_MIRROR_STORE_NAME);
        store.put({ ...db, __mirroredAt: new Date().toISOString() }, IDB_MIRROR_KEY);
        tx.oncomplete = () => {
          idb.close();
          resolve();
        };
        tx.onerror = () => {
          idb.close();
          resolve();
        };
      } catch {
        try {
          idb.close();
        } catch {}
        resolve();
      }
    });
  } catch {
    // Ignore IndexedDB mirror errors
  }
};

export const loadDatabaseFromIndexedDbMirror = async (): Promise<AppDatabase | null> => {
  try {
    const idb = await openMirrorIdb();
    if (!idb) return null;
    return await new Promise<AppDatabase | null>((resolve) => {
      try {
        const tx = idb.transaction(IDB_MIRROR_STORE_NAME, 'readonly');
        const store = tx.objectStore(IDB_MIRROR_STORE_NAME);
        const req = store.get(IDB_MIRROR_KEY);
        req.onsuccess = () => {
          const res = req.result;
          idb.close();
          if (res && typeof res === 'object') {
            const { __mirroredAt: _ignored, ...cleanDb } = res as any;
            resolve(cleanDb as AppDatabase);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => {
          idb.close();
          resolve(null);
        };
      } catch {
        try {
          idb.close();
        } catch {}
        resolve(null);
      }
    });
  } catch {
    return null;
  }
};

const cleanupLegacyFirestoreStorageKeys = (): void => {
  try {
    localStorage.removeItem('erapor_backup_pre_kokurikuler_v1');
    localStorage.removeItem('erapor_smpn1rangsang_db_v2');
    localStorage.removeItem('erapor_smpn1rangsang_db_v1');
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (
        key &&
        !key.startsWith('erapor_') &&
        (key.startsWith('firestore_targets_') ||
          key.startsWith('firestore_clients_') ||
          key.startsWith('firestore_mutations_') ||
          key.startsWith('firestore_online_state_') ||
          key.startsWith('firestore_sequence_number_'))
      ) {
        localStorage.removeItem(key);
      }
    }
  } catch {}
};

const buildUltraCompactLocalPayload = (
  db: AppDatabase
): AppDatabase & { __localStorageCompacted: true } => {
  const base = buildCompactStoragePayload(db, true);
  return {
    ...base,
    formativeAssessments: [],
    summativeAssessments: [],
    dailyAssessments: [],
    learningChapters: [],
    summativePlans: [],
    auditLogs: [],
    notifications: [],
    __localStorageCompacted: true
  };
};

export const normalizeRestoredDatabase = (parsed: any): AppDatabase => {
  const restoreIso = new Date().toISOString();
  const stampMissingUpdatedAt = <T,>(list: any): T[] =>
    Array.isArray(list)
      ? list.map((item) =>
          item && typeof item === 'object'
            ? { ...item, updatedAt: item.updatedAt || restoreIso }
            : item
        )
      : [];

  const activeProfile = syncProfileAcademicYear({
    ...(parsed?.schoolProfile || initialSchoolProfile),
    updatedAt: parsed?.schoolProfile?.updatedAt || restoreIso
  });

  const normalizedPolicy = normalizeAssessmentPolicy(parsed?.assessmentPolicy);
  if (!normalizedPolicy.updatedAt) {
    normalizedPolicy.updatedAt = restoreIso;
  }

  const normalized = sanitizeTeachingAssignments(
    syncUsersWithTeachers({
      schoolProfile: activeProfile,
      curricula: stampMissingUpdatedAt(
        Array.isArray(parsed?.curricula) && parsed.curricula.length > 0 ? parsed.curricula : initialCurricula
      ),
      subjects: stampMissingUpdatedAt(
        ensureElectiveCodingSubject(
          Array.isArray(parsed?.subjects) && parsed.subjects.length > 0 ? parsed.subjects : initialSubjects
        )
      ),
      teachers: stampMissingUpdatedAt(Array.isArray(parsed?.teachers) ? parsed.teachers : initialTeachers),
      classrooms: stampMissingUpdatedAt(
        sortClassrooms(Array.isArray(parsed?.classrooms) ? parsed.classrooms : initialClassrooms)
      ),
      students: stampMissingUpdatedAt(Array.isArray(parsed?.students) ? parsed.students : initialStudents),
      learningObjectives: stampMissingUpdatedAt(
        Array.isArray(parsed?.learningObjectives)
          ? parsed.learningObjectives
          : initialLearningObjectives
      ),
      scores: stampMissingUpdatedAt(Array.isArray(parsed?.scores) ? parsed.scores : []),
      attendance: stampMissingUpdatedAt(Array.isArray(parsed?.attendance) ? parsed.attendance : []),
      extracurriculars: stampMissingUpdatedAt(
        Array.isArray(parsed?.extracurriculars)
          ? parsed.extracurriculars
          : initialExtracurriculars
      ),
      studentExtracurriculars: stampMissingUpdatedAt(
        Array.isArray(parsed?.studentExtracurriculars)
          ? parsed.studentExtracurriculars
          : []
      ),
      homeroomNotes: stampMissingUpdatedAt(Array.isArray(parsed?.homeroomNotes) ? parsed.homeroomNotes : []),
      users: stampMissingUpdatedAt(
        ensureConfiguredAdminUsers(Array.isArray(parsed?.users) ? parsed.users : initialUsers)
      ),
      auditLogs: Array.isArray(parsed?.auditLogs) ? parsed.auditLogs : initialAuditLogs,
      notifications: Array.isArray(parsed?.notifications) ? parsed.notifications : [],
      descriptionBank: mergeDescriptionBankWithDefaults(parsed?.descriptionBank),
      teachingAssignments: stampMissingUpdatedAt(
        Array.isArray(parsed?.teachingAssignments)
          ? parsed.teachingAssignments
          : initialTeachingAssignments
      ),
      learningChapters: stampMissingUpdatedAt(Array.isArray(parsed?.learningChapters) ? parsed.learningChapters : []),
      summativePlans: stampMissingUpdatedAt(Array.isArray(parsed?.summativePlans) ? parsed.summativePlans : []),
      formativeAssessments: stampMissingUpdatedAt(
        Array.isArray(parsed?.formativeAssessments) ? parsed.formativeAssessments : []
      ),
      summativeAssessments: stampMissingUpdatedAt(
        Array.isArray(parsed?.summativeAssessments) ? parsed.summativeAssessments : []
      ),
      kktpConfigs: stampMissingUpdatedAt(Array.isArray(parsed?.kktpConfigs) ? parsed.kktpConfigs : initialKKTPConfigs),
      finalScoreConfigs: stampMissingUpdatedAt(
        Array.isArray(parsed?.finalScoreConfigs) ? parsed.finalScoreConfigs : []
      ),
      academicYears: stampMissingUpdatedAt(
        Array.isArray(parsed?.academicYears) && parsed.academicYears.length > 0
          ? parsed.academicYears
          : initialAcademicYears
      ),
      studentMutations: stampMissingUpdatedAt(
        Array.isArray(parsed?.studentMutations)
          ? parsed.studentMutations
          : initialStudentMutations
      ),
      studentAchievements: stampMissingUpdatedAt(
        Array.isArray(parsed?.studentAchievements)
          ? parsed.studentAchievements
          : initialStudentAchievements
      ),
      kokurikulerProjects: stampMissingUpdatedAt(
        Array.isArray(parsed?.kokurikulerProjects)
          ? parsed.kokurikulerProjects
          : initialKokurikulerProjects
      ),
      kokurikulerDimensions: stampMissingUpdatedAt(
        Array.isArray(parsed?.kokurikulerDimensions) && parsed.kokurikulerDimensions.length > 0
          ? parsed.kokurikulerDimensions
          : OFFICIAL_KOKURIKULER_DIMENSIONS
      ),
      kokurikulerThemes: stampMissingUpdatedAt(
        Array.isArray(parsed?.kokurikulerThemes) && parsed.kokurikulerThemes.length > 0
          ? parsed.kokurikulerThemes
          : OFFICIAL_KOKURIKULER_THEMES
      ),
      kokurikulerGroups: stampMissingUpdatedAt(Array.isArray(parsed?.kokurikulerGroups) ? parsed.kokurikulerGroups : []),
      kokurikulerActivities: stampMissingUpdatedAt(
        Array.isArray(parsed?.kokurikulerActivities) ? parsed.kokurikulerActivities : []
      ),
      kokurikulerScores: stampMissingUpdatedAt(Array.isArray(parsed?.kokurikulerScores) ? parsed.kokurikulerScores : []),
      kokurikulerDescriptions: stampMissingUpdatedAt(
        Array.isArray(parsed?.kokurikulerDescriptions)
          ? parsed.kokurikulerDescriptions
          : []
      ),
      dailyAssessments: stampMissingUpdatedAt(Array.isArray(parsed?.dailyAssessments) ? parsed.dailyAssessments : []),
      graduationSnapshots: stampMissingUpdatedAt(
        Array.isArray(parsed?.graduationSnapshots) ? parsed.graduationSnapshots : []
      ),
      assessmentPolicy: normalizedPolicy
    })
  );

  const hasScores =
    normalized.scores.length > 0 ||
    normalized.formativeAssessments.length > 0 ||
    normalized.summativeAssessments.length > 0 ||
    (normalized.dailyAssessments?.length || 0) > 0 ||
    normalized.attendance.length > 0 ||
    normalized.homeroomNotes.length > 0 ||
    normalized.studentExtracurriculars.length > 0 ||
    normalized.kokurikulerScores.length > 0 ||
    normalized.kokurikulerDescriptions.length > 0;
  if (hasScores) {
    setScoresClearedLocally(false);
  }
  return normalized;
};

export const saveDatabase = (
  db: AppDatabase,
  options?: { skipMirror?: boolean }
): void => {
  const isCompactedPayload = Boolean((db as any).__localStorageCompacted);
  // Mirror full uncompressed database to IndexedDB unless explicitly skipped or payload was compacted
  if (!options?.skipMirror && !isCompactedPayload) {
    const cleanDb = { ...db };
    delete (cleanDb as any).__localStorageCompacted;
    void saveDatabaseToIndexedDbMirror(cleanDb);
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    saveEmergencyScoresBackup(db);
    return;
  } catch {
    // Stage 1: Evict obsolete legacy backups & stale SDK keys and retry full payload
    try {
      cleanupLegacyFirestoreStorageKeys();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
      saveEmergencyScoresBackup(db);
      return;
    } catch {
      // Stage 2: Retry with compacted cache (preserving all scores, students, and assessments)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(buildCompactStoragePayload(db, false)));
        saveEmergencyScoresBackup(db);
        return;
      } catch {
        // Stage 3: Retry omitting large embedded base64 photos/logos from localStorage cache only
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(buildCompactStoragePayload(db, true)));
          saveEmergencyScoresBackup(db);
          return;
        } catch {
          // Stage 4: Evict duplicate emergency backup so main STORAGE_KEY (with all scores & students) fits
          try {
            localStorage.removeItem(SCORES_EMERGENCY_BACKUP_KEY);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(buildCompactStoragePayload(db, true)));
            return;
          } catch {
            // Stage 5: Ultra-compact localStorage core payload (preserves all students, scores, attendance, ekskul, kokurikuler;
            // heavy granular formative/summative arrays remain safe in IndexedDB mirror)
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(buildUltraCompactLocalPayload(db)));
              return;
            } catch (finalErr) {
              saveEmergencyScoresBackup(db);
              console.warn(
                'localStorage main cache skipped (storage limit reached); IndexedDB mirror & emergency backup remain active.',
                finalErr
              );
            }
          }
        }
      }
    }
  }
};

export const logActivity = (
  user: User | null,
  action: string,
  details: string
): void => {
  const db = loadDatabase();
  const newLog: AuditLog = {
    id: `log-${Date.now()}`,
    timestamp: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
    userId: user?.id || 'sys',
    userName: user?.name || 'Sistem',
    role: user?.role || 'sys',
    action,
    details
  };
  db.auditLogs.unshift(newLog);
  // Keep last 100 logs
  if (db.auditLogs.length > 100) {
    db.auditLogs = db.auditLogs.slice(0, 100);
  }
  saveDatabase(db, { skipMirror: true });
};

// Predicate calculator based on standard Kemendikbud interval
export const calculatePredicate = (score: number, kkm: number = 75): 'A' | 'B' | 'C' | 'D' => {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= kkm) return 'C';
  return 'D';
};

// Automatic competence description generator
export const generateCompetenceDescriptions = (
  tps: LearningObjective[],
  formatifScores: Record<string, number>,
  sumatifMateriScores: Record<string, number>
): { highest: string; lowest: string } => {
  if (tps.length === 0) {
    return {
      highest: 'Menunjukkan penguasaan materi pembelajaran yang memadai sesuai kriteria ketercapaian.',
      lowest: 'Perlu bimbingan dan peningkatan ketekunan belajar pada materi pembelajaran.'
    };
  }

  // Calculate average per TP
  const tpAvgs = tps.map((tp) => {
    const f = formatifScores[tp.id] ?? 75;
    const s = sumatifMateriScores[tp.id] ?? f;
    const avg = Math.round((f + s) / 2);
    return { tp, avg };
  });

  tpAvgs.sort((a, b) => b.avg - a.avg);
  const highest = tpAvgs[0];
  const lowest = tpAvgs[tpAvgs.length - 1];

  let highestDesc = '';
  if (highest.avg >= 90) {
    highestDesc = `Menunjukkan penguasaan yang sangat istimewa dalam ${highest.tp.description.toLowerCase()}.`;
  } else if (highest.avg >= 80) {
    highestDesc = `Menunjukkan pemahaman yang sangat baik dalam ${highest.tp.description.toLowerCase()}.`;
  } else {
    highestDesc = `Mampu memahami dan mempraktikkan materi ${highest.tp.description.toLowerCase()} dengan cukup baik.`;
  }

  let lowestDesc = '';
  if (lowest.avg < 75) {
    lowestDesc = `Perlu bimbingan dan pendampingan intensif dalam ${lowest.tp.description.toLowerCase()}.`;
  } else if (lowest.avg < 82) {
    lowestDesc = `Perlu peningkatan ketelitian dan latihan berkelanjutan dalam ${lowest.tp.description.toLowerCase()}.`;
  } else {
    lowestDesc = `Mencapai ketuntasan materi dengan baik, disarankan memperdalam wawasan materi pengayaan.`;
  }

  return { highest: highestDesc, lowest: lowestDesc };
};

// ==========================================
// ROLE-BASED ACCESS CONTROL (RBAC) FOR WALI KELAS
// ==========================================

export interface SecurityValidationResult {
  allowed: boolean;
  message: string;
  authorizedClassId?: string;
  attemptedClassId?: string;
}

/**
 * Validates whether the logged-in user has permission to access the given classId.
 * Admin and Kepsek have access to all classes.
 * Wali Kelas strictly has access only to user.classId.
 */
export const validateClassAccess = (
  user: User | null,
  targetClassId?: string
): SecurityValidationResult => {
  if (!user) {
    return {
      allowed: false,
      message: 'Sesi login tidak valid. Silakan masuk kembali.'
    };
  }

  // Admin and Kepsek have full access to all rombel
  if (user.role === 'admin' || user.role === 'kepsek') {
    return {
      allowed: true,
      message: 'Akses penuh diberikan (Administrator/Kepala Sekolah).'
    };
  }

  // Wali Kelas must strictly match their assigned classId
  if (user.role === 'walikelas') {
    if (!user.classId) {
      return {
        allowed: false,
        message: 'AKSES DITOLAK. Akun Wali Kelas belum dihubungkan ke rombongan belajar mana pun.'
      };
    }

    if (targetClassId && targetClassId !== user.classId) {
      return {
        allowed: false,
        message: 'AKSES DITOLAK. Anda tidak memiliki kewenangan untuk mengakses data kelas ini.',
        authorizedClassId: user.classId,
        attemptedClassId: targetClassId
      };
    }

    return {
      allowed: true,
      message: 'Akses valid untuk kelas binaan.',
      authorizedClassId: user.classId
    };
  }

  // Guru mata pelajaran
  return {
    allowed: true,
    message: 'Akses guru mapel.'
  };
};

/**
 * Returns classrooms visible to the user.
 * Wali kelas ONLY sees their assigned classroom.
 */
export const getAccessibleClassrooms = (
  user: User | null,
  allClassrooms: Classroom[]
): Classroom[] => {
  if (!user) return [];
  if (user.role === 'admin' || user.role === 'kepsek' || user.role === 'guru') {
    return allClassrooms;
  }
  if (user.role === 'walikelas') {
    return allClassrooms.filter((c) => c.id === user.classId);
  }
  return allClassrooms;
};

import { sortStudentsAlphabetically } from '../utils/studentSort';

/**
 * Filters students by user access level and sorts them alphabetically by name.
 * Wali kelas can never see students from another class.
 */
export const getAccessibleStudents = (
  user: User | null,
  allStudents: Student[],
  selectedClassId?: string
): Student[] => {
  if (!user) return [];
  let res: Student[] = [];
  if (user.role === 'walikelas') {
    // If selectedClassId is specified and differs from user's class, return empty
    if (selectedClassId && selectedClassId !== user.classId) {
      return [];
    }
    res = allStudents.filter((s) => s.classId === user.classId);
  } else if (selectedClassId && selectedClassId !== 'all') {
    res = allStudents.filter((s) => s.classId === selectedClassId);
  } else {
    res = allStudents;
  }

  // Sort only if viewing a specific class
  return selectedClassId && selectedClassId !== 'all' ? sortStudentsAlphabetically(res) : res;
};

/**
 * Synchronizes homeroom assignment across classrooms, teachers, and users tables.
 */
export const syncHomeroomAssignment = (
  db: AppDatabase,
  teacherId: string,
  newClassId: string,
  userId?: string
): AppDatabase => {
  const updatedDb = { ...db };
  const classrooms = Array.isArray(db.classrooms) ? db.classrooms : [];
  const teachers = Array.isArray(db.teachers) ? db.teachers : [];
  const users = Array.isArray(db.users) ? db.users : [];

  // 1. Clear old classroom assignments for this teacher
  updatedDb.classrooms = classrooms.map((cls) => {
    if (cls.homeroomTeacherId === teacherId && cls.id !== newClassId) {
      return { ...cls, homeroomTeacherId: '' };
    }
    if (cls.id === newClassId) {
      return { ...cls, homeroomTeacherId: teacherId };
    }
    return cls;
  });

  // 2. Update teacher record
  updatedDb.teachers = teachers.map((t) => {
    if (t.id === teacherId) {
      return { ...t, homeroomClassId: newClassId };
    }
    return t;
  });

  // 3. Update user record if provided
  if (userId) {
    updatedDb.users = users.map((u) => {
      if (u.id === userId) {
        return { ...u, teacherId, classId: newClassId };
      }
      return u;
    });
  } else {
    // Also update any user with this teacherId
    updatedDb.users = users.map((u) => {
      if (u.teacherId === teacherId && u.role === 'walikelas') {
        return { ...u, classId: newClassId };
      }
      return u;
    });
  }

  return updatedDb;
};

export interface PurgeScoresOptions {
  clearIntracurricularScores?: boolean;
  clearChaptersAndPlans?: boolean;
  clearHomeroomAndAttendance?: boolean;
  clearKokurikulerScores?: boolean;
  clearedBy?: string;
}

/**
 * Purges ONLY old scores, assessments, descriptions, attendance, homeroom notes, and extracurricular scores
 * while strictly preserving master data (students, teachers, classrooms, subjects, teaching assignments,
 * learning objectives/TP, users, school profile, and academic year configuration).
 */
export const purgeAllScoresAndAssessments = (
  db: AppDatabase,
  options: PurgeScoresOptions = {}
): AppDatabase => {
  const {
    clearIntracurricularScores = true,
    clearChaptersAndPlans = true,
    clearHomeroomAndAttendance = true,
    clearKokurikulerScores = true,
    clearedBy = 'Administrator'
  } = options;

  const nowIso = new Date().toISOString();
  setScoresClearedLocally(true);
  try {
    localStorage.removeItem(SCORES_EMERGENCY_BACKUP_KEY);
  } catch {}

  const updatedPolicy = normalizeAssessmentPolicy({
    ...(db.assessmentPolicy || DEFAULT_ASSESSMENT_POLICY),
    scoresClearedAt: nowIso,
    scoresClearedBy: clearedBy,
    updatedAt: nowIso,
    updatedBy: clearedBy
  });

  return {
    ...db,
    ...(clearIntracurricularScores
      ? {
          scores: [],
          formativeAssessments: [],
          summativeAssessments: [],
          finalScoreConfigs: [],
          dailyAssessments: [],
          notifications: []
        }
      : {}),
    ...(clearChaptersAndPlans
      ? {
          learningChapters: [],
          summativePlans: []
        }
      : {}),
    ...(clearHomeroomAndAttendance
      ? {
          attendance: [],
          homeroomNotes: [],
          studentExtracurriculars: []
        }
      : {}),
    ...(clearKokurikulerScores
      ? {
          kokurikulerScores: [],
          kokurikulerDescriptions: []
        }
      : {}),
    assessmentPolicy: updatedPolicy
  };
};

/**
 * Specifically purges students, teachers, and non-admin simulated user accounts.
 * This is used for a "fresh start" of school data.
 */
export const partialPurgeMasterData = (db: AppDatabase): AppDatabase => {
  const updatedDb = { ...db };
  
  // 1. Clear students and all dependent data
  updatedDb.students = [];
  updatedDb.scores = [];
  updatedDb.attendance = [];
  updatedDb.homeroomNotes = [];
  updatedDb.studentExtracurriculars = [];
  updatedDb.formativeAssessments = [];
  updatedDb.summativeAssessments = [];
  updatedDb.learningChapters = [];
  updatedDb.summativePlans = [];
  updatedDb.kktpConfigs = [];
  updatedDb.finalScoreConfigs = [];
  updatedDb.dailyAssessments = [];
  
  // 2. Clear teachers
  updatedDb.teachers = [];
  
  // 3. Reset classroom teacher assignments
  updatedDb.classrooms = (Array.isArray(db.classrooms) ? db.classrooms : []).map(c => ({
    ...c,
    homeroomTeacherId: ''
  }));
  
  // 4. Clear simulated staff users (keep admin and kepsek)
  updatedDb.users = (Array.isArray(db.users) ? db.users : []).filter(u => 
    u.role === 'admin' || u.role === 'kepsek' || !u.teacherId
  );
  
  return updatedDb;
};

/**
 * Ensures that the users table (used for simulated login) is synchronized with the actual teachers list.
 * This prevents "ghost" teachers in the login switcher after data modification.
 */
export const syncUsersWithTeachers = (db: AppDatabase): AppDatabase => {
  const updatedDb = { ...db };
  const teachers = Array.isArray(db.teachers) ? db.teachers : [];
  const classrooms = Array.isArray(db.classrooms) ? db.classrooms : [];
  const users = Array.isArray(db.users) ? db.users : [];

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const teacherNipMap = new Map(teachers.filter((t) => t.nip && t.nip.trim()).map((t) => [t.nip.trim(), t]));
  const teacherNameMap = new Map(teachers.map((t) => [t.name.toLowerCase().replace(/[^a-z0-9]/g, ''), t]));

  const resolveMatchedTeacher = (u: User): Teacher | undefined => {
    if (u.teacherId && teacherMap.has(u.teacherId)) return teacherMap.get(u.teacherId);
    if (u.nip && u.nip.trim() && teacherNipMap.has(u.nip.trim())) return teacherNipMap.get(u.nip.trim());
    if (u.name) {
      const normName = u.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (normName && teacherNameMap.has(normName)) return teacherNameMap.get(normName);
    }
    return undefined;
  };

  // 1. Remove orphaned users (guru/walikelas) whose linked teacher no longer exists in teachers table,
  // while preserving manually created accounts (with updatedAt and no broken teacherId) unless teachers was purged.
  updatedDb.users = users.filter((u) => {
    if (!u) return false;
    if (u.role === 'admin' || u.role === 'kepsek') return true;
    const matched = resolveMatchedTeacher(u);
    if (matched) return true;
    if (teachers.length === 0) return false;
    if (u.teacherId) return false;
    return Boolean(u.updatedAt);
  });

  // 2. Also ensure classrooms do not reference deleted homeroom teachers & are strictly sorted
  updatedDb.classrooms = sortClassrooms(
    classrooms.map((c) => {
      if (c.homeroomTeacherId && !teacherMap.has(c.homeroomTeacherId)) {
        return { ...c, homeroomTeacherId: '' };
      }
      return c;
    })
  );

  // Track teachers that already have at least one matching user (by teacherId, NIP, or name)
  const existingUserTeacherIds = new Set<string>();
  const teachersWithDedicatedWaliAccount = new Set<string>();
  updatedDb.users.forEach((u) => {
    if (!u) return;
    const matched = resolveMatchedTeacher(u);
    if (matched) {
      existingUserTeacherIds.add(matched.id);
      if (u.role === 'walikelas') {
        teachersWithDedicatedWaliAccount.add(matched.id);
      }
    } else if (u.teacherId) {
      existingUserTeacherIds.add(u.teacherId);
    }
  });

  // 3. Add users for active teachers if missing
  teachers.forEach((t) => {
    if (!t) return;
    if (!existingUserTeacherIds.has(t.id)) {
      updatedDb.users.push({
        id: `usr-${t.id}`,
        username: t.name.toLowerCase().split(' ')[0].replace(/[^a-z0-9]/g, '') || `guru${t.id}`,
        name: t.name,
        role: t.isHomeroom ? 'walikelas' : 'guru',
        status: 'active',
        teacherId: t.id,
        classId: t.homeroomClassId,
        nip: t.nip
      });
    }
  });

  // 4. Update existing user details (names, roles, classIds, NIPs) while strictly preserving account status
  updatedDb.users = updatedDb.users.map((u) => {
    if (!u) return u;
    const preservedStatus: 'active' | 'inactive' = u.status === 'inactive' ? 'inactive' : 'active';
    if (u.role === 'admin' || u.role === 'kepsek') {
      return { ...u, status: preservedStatus };
    }
    const t = resolveMatchedTeacher(u);
    if (!t) {
      return { ...u, status: preservedStatus };
    }

    const keepDualGuruRole =
      u.role === 'guru' && t.isHomeroom && teachersWithDedicatedWaliAccount.has(t.id);

    return {
      ...u,
      name: t.name,
      nip: t.nip,
      teacherId: t.id,
      classId: keepDualGuruRole ? u.classId : t.homeroomClassId,
      role: keepDualGuruRole ? 'guru' : t.isHomeroom ? 'walikelas' : 'guru',
      status: preservedStatus
    };
  });

  updatedDb.users = ensureConfiguredAdminUsers(updatedDb.users);

  return updatedDb;
};

/**
 * Strictly purges teaching assignments referencing non-existent or fictional teachers
 * and synchronizes names with active teachers, subjects, and classrooms.
 */
export const sanitizeTeachingAssignments = (db: AppDatabase): AppDatabase => {
  const teachers = Array.isArray(db.teachers) ? db.teachers : [];
  const subjects = Array.isArray(db.subjects) ? db.subjects : [];
  const classrooms = Array.isArray(db.classrooms) ? db.classrooms : [];
  const assignments = Array.isArray(db.teachingAssignments) ? db.teachingAssignments : [];

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const teacherByNormName = new Map(
    teachers
      .filter((t) => t && t.name)
      .map((t) => [t.name.toLowerCase().replace(/[^a-z0-9]/g, ''), t])
  );
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const classMap = new Map(classrooms.map((c) => [c.id, c]));

  const resolveTeacher = (ta: TeachingAssignment) => {
    if (teacherMap.has(ta.teacherId)) return teacherMap.get(ta.teacherId);
    if (ta.teacherName) {
      const norm = ta.teacherName.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (norm && teacherByNormName.has(norm)) return teacherByNormName.get(norm);
    }
    return undefined;
  };

  const validAssignments = assignments
    .filter((ta) => Boolean(ta && resolveTeacher(ta)))
    .map((ta) => {
      const t = resolveTeacher(ta);
      const s = subjectMap.get(ta.subjectId);
      const c = classMap.get(ta.classId);
      return {
        ...ta,
        teacherId: t ? t.id : ta.teacherId,
        teacherName: t ? t.name : ta.teacherName,
        subjectName: s ? s.name : ta.subjectName,
        className: c ? c.name : ta.className
      };
    });

  return {
    ...db,
    teachingAssignments: validAssignments
  };
};

/**
 * Teaching Assignment Helpers
 */
export const getTeacherAssignedSubjects = (
  teacherId: string,
  assignments: TeachingAssignment[] = [],
  fallbackSubjects: string[] = []
): string[] => {
  const assigned = assignments
    .filter((a) => a.teacherId === teacherId && a.status !== 'inactive')
    .map((a) => a.subjectId);
  const combined = assigned.length > 0 ? assigned : fallbackSubjects;
  return Array.from(new Set(combined));
};

export const getTeacherAssignedClasses = (
  teacherId: string,
  subjectId: string,
  assignments: TeachingAssignment[] = []
): string[] => {
  const classes = assignments
    .filter(
      (a) =>
        a.teacherId === teacherId &&
        a.subjectId === subjectId &&
        a.status !== 'inactive'
    )
    .map((a) => a.classId);
  return Array.from(new Set(classes));
};

export const isTeacherAssignedToClass = (
  teacherId: string,
  subjectId: string,
  classId: string,
  assignments: TeachingAssignment[] = []
): boolean => {
  return assignments.some(
    (a) =>
      a.teacherId === teacherId &&
      a.subjectId === subjectId &&
      a.classId === classId &&
      a.status !== 'inactive'
  );
};
