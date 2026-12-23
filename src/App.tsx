import React, { useState, useEffect, useRef } from 'react';
import {
  loadDatabase,
  saveDatabase,
  logActivity,
  syncHomeroomAssignment,
  syncUsersWithTeachers,
  sanitizeTeachingAssignments,
  partialPurgeMasterData,
  purgeAllScoresAndAssessments,
  PurgeScoresOptions,
  setScoresClearedLocally,
  isScoresClearedLocally,
  loadDatabaseFromIndexedDbMirror,
  normalizeRestoredDatabase,
  AppDatabase,
  calculatePredicate,
  ARIF_ADMIN_USER,
  ARIF_ADMIN_USER_ID,
  ensureConfiguredAdminUsers
} from './services/storage';
import {
  SchoolProfile,
  Teacher,
  Student,
  Classroom,
  Subject,
  Curriculum,
  LearningObjective,
  AssessmentScore,
  Attendance,
  Extracurricular,
  StudentExtracurricular,
  HomeroomNote,
  User,
  AuditLog,
  AppNotification,
  DutyMode,
  TeachingAssignment,
  FormativeAssessment,
  SummativeAssessment,
  KKTPConfig,
  SubjectFinalScoreConfig,
  AcademicYearPeriod,
  StudentMutation,
  StudentAchievement,
  KokurikulerDimensionMaster,
  KokurikulerThemeMaster,
  KokurikulerGroup,
  KokurikulerActivity,
  KokurikulerScore,
  KokurikulerDescription,
  AssessmentPolicyConfig,
  LearningChapter,
  SummativeAssessmentPlan,
  DailyAssessmentRecord,
  GraduationSnapshot,
  AuthSessionContext,
  SaveOperationResult
} from './types/erapor';
import { Calendar, AlertTriangle, CheckCircle2, X, HardDrive, RefreshCw } from 'lucide-react';
import {
  getAvailableAcademicYears,
  getCurrentSystemAcademicYear,
  getDefaultReportDate
} from './utils/academicYear';
import { sortClassrooms } from './utils/classroomSort';
import {
  SubjectDescriptionBank,
  mergeDescriptionBankWithDefaults
} from './utils/descriptionBank';
import {
  DEFAULT_ASSESSMENT_POLICY,
  getSummativeTpIds,
  isPeriodInputLocked,
  normalizeAssessmentPolicy
} from './utils/tpAnalysisAndDescription';
import {
  CODING_SUBJECT_ID,
  ensureElectiveCodingSubject,
  isCodingSubject
} from './utils/electiveSubjectHelper';
import { resolveTeacherForUser } from './utils/teacherAssignmentHelper';
import {
  authorizeSubjectAssessmentWrite,
  authorizeSensitiveAdminAction,
  checkLegacyScoreProtection,
  checkLearningObjectiveInUse,
  checkLearningChapterInUse,
  checkSummativePlanInUse
} from './utils/authorizationGuard';
import {
  aggregateChapterScoresFromSummatives,
  buildDeterministicScoreId,
  computeStudentReportScore,
  filterChaptersForContext,
  getEffectiveSasScore,
  resolveSchoolWeights
} from './utils/assessmentCalculation';
import {
  DEFAULT_GRADE_7_ADMISSION_DATE,
  isGrade7StudentOrClass
} from './utils/studentAdmissionHelper';
import { findDuplicateNisnStudent } from './utils/dataValidationHelper';
import { Header } from './components/layout/Header';
import { Sidebar, MenuId } from './components/layout/Sidebar';
import {
  queueAutoSyncToFirestore,
  syncAllToFirestore,
  fetchFromFirestore,
  fetchFromFirestoreDetailed,
  fetchFromFirestoreCacheOnly,
  wipeFirestoreMasterCollections,
  wipeFirestoreScoresCollections,
  testFirestoreConnection,
  isQuotaExhaustedNow,
  isReadQuotaExhaustedNow,
  subscribeToSyncState,
  listenToFirestoreRealtime,
  saveScoresToFirestoreDirect,
  saveBatchToFirestoreDirect,
  saveKokurikulerScoresDirect,
  saveKokurikulerDescriptionsDirect,
  saveAssessmentPolicyDirect,
  saveDescriptionBankDirect,
  saveDailyAssessmentRecordDirect,
  saveGraduationSnapshotDirect,
  deleteDocFromFirestore,
  deleteBatchFromFirestoreDirect,
  surgicalSync,
  reconnectToCloud,
  CloudSyncState,
  isEntityDeleted,
  addDeletedEntityId,
  removeDeletedEntityId,
  bumpCloudAppStateMeta,
  markPendingMasterCollection,
  clearPendingMasterCollection,
  hasPendingMasterCollection,
  hasQuotaDayRolledOver,
  syncPendingTombstonesAndDeletesDirect,
  flushPendingLocalChangesDirect,
  hasPendingLocalSyncChanges,
  resetTombstonesForJsonRestore,
  getJsonRestoredAtMs,
  getLastBootCheckMs,
  isAutoBootCloudSyncEnabled,
  fetchLoginBootstrapFromFirestore,
  markRestoredMasterCollectionsPending,
  markNotificationsReadInFirestore,
  syncAuthUidBindingsDirect,
  ensureFirebaseAuth
} from './services/firebaseSync';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './services/firebase';
import {
  mergePreservingLocalRecords,
  getUnsyncedLocalRecords,
  hasRecordContentChanged,
  filterChangedRecords,
  isRecordModifiedSince
} from './utils/cloudSyncHelpers';

// Views
import { DashboardView } from './views/DashboardView';
import { DataReferensiView } from './views/DataReferensiView';
import { DataSekolahView } from './views/DataSekolahView';
import { DataGuruView } from './views/DataGuruView';
import { DataSiswaView } from './views/DataSiswaView';
import { KartuPelajarView } from './views/KartuPelajarView';
import { RombelView } from './views/RombelView';
import { DataMapelView } from './views/DataMapelView';
import { DataKurikulumView } from './views/DataKurikulumView';
import { PenugasanGuruView } from './views/PenugasanGuruView';
import { DataPembelajaranView } from './views/DataPembelajaranView';
import { DataEkskulView } from './views/DataEkskulView';
import { DataAbsensiView } from './views/DataAbsensiView';
import { InputNilaiView } from './views/InputNilaiView';
import { PengolahanNilaiView } from './views/PengolahanNilaiView';
import { DeskripsiNilaiView } from './views/DeskripsiNilaiView';
import { RekapNilaiMapelView } from './views/RekapNilaiMapelView';
import { LegerNilaiView } from './views/LegerNilaiView';
import { PengolahanRaporView } from './views/PengolahanRaporView';
import { KenaikanKelasView } from './views/KenaikanKelasView';
import { CetakRaporView } from './views/CetakRaporView';
import { LaporanSekolahView } from './views/LaporanSekolahView';
import { ImporEksporDapodikView } from './views/ImporEksporDapodikView';
import { ManajemenWaliKelasView } from './views/ManajemenWaliKelasView';
import { ManajemenPenggunaView } from './views/ManajemenPenggunaView';
import { PengaturanAplikasiView } from './views/PengaturanAplikasiView';
import { PengaturanBobotNilaiView } from './views/PengaturanBobotNilaiView';
import { ManajemenTahunAjaranView } from './views/ManajemenTahunAjaranView';
import { BukuIndukView } from './views/BukuIndukView';
import { TranskripNilaiView } from './views/TranskripNilaiView';
import { PengolahanNilaiUsView } from './views/PengolahanNilaiUsView';
import { PersuratanKelulusanView } from './views/PersuratanKelulusanView';
import { LoginView } from './views/LoginView';
import {
  getSavedSessionUserId,
  getSavedAuthSessionContext,
  logoutUser,
  sanitizeUserForPublicProfile,
  provisionStaffFirebaseAuthUid,
  verifyAdminGoogleSessionForCloud
} from './services/authService';
import { isWeakOrDefaultPassword } from './utils/passwordSecurity';
import { SecurityAccessDenied } from './components/SecurityAccessDenied';

// Kurikulum Merdeka 2025 Views
import { KKTPConfigView } from './views/KKTPConfigView';
import { PenilaianHarianView } from './views/PenilaianHarianView';
import { AsesmenFormatifView } from './views/AsesmenFormatifView';
import { AsesmenSumatifView } from './views/AsesmenSumatifView';
import { PengolahanNilaiTabelView } from './views/PengolahanNilaiTabelView';

// Modul Penilaian Kokurikuler (e-Rapor SMP Kemendikdasmen 2025.2 / BSKAP 058/H/KR/2025)
import { KokurikulerDataView } from './views/kokurikuler/KokurikulerDataView';
import { KokurikulerNilaiView } from './views/kokurikuler/KokurikulerNilaiView';
import { KokurikulerLaporanView } from './views/kokurikuler/KokurikulerLaporanView';


const EMPTY_ARRAY: any[] = [];

export default function App() {
  const [db, setDb] = useState<AppDatabase>(() => {
    const loaded = loadDatabase();
    loaded.classrooms = sortClassrooms(loaded.classrooms);
    return loaded;
  });
  const dbRef = useRef<AppDatabase>(db);
  dbRef.current = db;
  const realtimeUnsubRef = useRef<(() => void) | null>(null);
  const [activeMenu, setActiveMenu] = useState<MenuId>(() => {
    try {
      const saved = localStorage.getItem('erapor_active_menu');
      if (saved === 'rekap-nilai') return 'leger-nilai';
      if (saved === 'pengolahan-nilai-akhir') return 'pengolahan-nilai-tabel';
      if (saved) return saved as MenuId;
    } catch {}
    return 'dashboard';
  });
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [targetPrintStudentId, setTargetPrintStudentId] = useState<string | undefined>(undefined);
  const [isQuotaModalOpen, setIsQuotaModalOpen] = useState(false);

  // Authentication & Active User Session
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    const savedUserId = getSavedSessionUserId();
    if (!savedUserId) return false;
    const loaded = loadDatabase();
    const found = (loaded.users || []).find((u) => u.id === savedUserId);
    return Boolean(found && found.status !== 'inactive');
  });

  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const savedUserId = getSavedSessionUserId();
      if (savedUserId) {
        const found = db.users.find((u) => u.id === savedUserId);
        if (found && found.status !== 'inactive') return found;
      }
    } catch {}
    return null;
  });

  const [authContext, setAuthContext] = useState<AuthSessionContext | null>(() =>
    getSavedAuthSessionContext()
  );
  const [lastSaveStatus, setLastSaveStatus] = useState<SaveOperationResult | null>(null);
  const [appAlertBanner, setAppAlertBanner] = useState<{
    type: 'error' | 'warning' | 'success';
    text: string;
  } | null>(null);

  const pushAlert = (type: 'error' | 'warning' | 'success', text: string) => {
    setAppAlertBanner({ type, text });
  };

  // Dual duty mode (Wali Kelas vs Guru Mata Pelajaran)
  const [dutyMode, setDutyMode] = useState<DutyMode>(() => {
    try {
      const savedDuty = localStorage.getItem('erapor_active_duty_mode');
      if (savedDuty === 'walikelas' || savedDuty === 'guru') return savedDuty as DutyMode;
    } catch {}
    return currentUser?.role === 'walikelas' ? 'walikelas' : 'guru';
  });

  const handleLoginSuccess = (user: User, semesterChoice?: string) => {
    const savedCtx = getSavedAuthSessionContext();
    setCurrentUser(user);
    setAuthContext(savedCtx);
    setIsAuthenticated(true);
    const newDuty: DutyMode = user.role === 'walikelas' ? 'walikelas' : 'guru';
    setDutyMode(newDuty);
    try {
      localStorage.setItem('erapor_active_duty_mode', newDuty);
    } catch {}
    setActiveMenu('dashboard');

    // Persist newly obtained firebaseUid / verification status on local db.users
    const latestUsers = dbRef.current?.users || db.users;
    let nextUsers = latestUsers;
    if (user.firebaseUid) {
      const idx = latestUsers.findIndex((u) => u.id === user.id);
      if (idx >= 0 && (latestUsers[idx].firebaseUid !== user.firebaseUid || latestUsers[idx].authVerificationStatus !== user.authVerificationStatus)) {
        nextUsers = latestUsers.map((u) =>
          u.id === user.id
            ? {
                ...u,
                firebaseUid: user.firebaseUid,
                authVerificationStatus: user.authVerificationStatus
              }
            : u
        );
        updateDbAndSave((prev) => ({
          ...prev,
          users: prev.users.map((u) =>
            u.id === user.id
              ? {
                  ...u,
                  firebaseUid: user.firebaseUid,
                  authVerificationStatus: user.authVerificationStatus
                }
              : u
          )
        }), true);
      }
    }

    const hasVerifiedSession = Boolean(
      auth.currentUser &&
        !auth.currentUser.isAnonymous &&
        (savedCtx?.verificationStatus === 'verified_google' ||
          savedCtx?.verificationStatus === 'verified_password')
    );

    if (hasVerifiedSession) {
      setCloudSyncState((prev) => ({
        ...prev,
        status: isReadQuotaExhaustedNow() ? 'quota_exceeded' : 'connected',
        permissionDenied: false,
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
        message: 'Sesi Cloud terverifikasi. Menghubungkan sinkronisasi...'
      }));
      testFirestoreConnection(true)
        .then((conn) => {
          if (conn.success && !isReadQuotaExhaustedNow()) {
            startRealtimeSync();
          }
        })
        .catch(() => {});
    } else if (savedCtx?.verificationStatus === 'unverified_anonymous_fallback') {
      setCloudSyncState((prev) => ({
        ...prev,
        status: 'error',
        permissionDenied: true,
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
        message:
          savedCtx.notice ||
          'Sesi Cloud belum terverifikasi aturan Zero-Trust. Aktifkan Email/Password di Firebase Console atau masuk menggunakan Google Admin.'
      }));
    }

    if (
      user.role === 'admin' &&
      (savedCtx?.verificationStatus === 'verified_google' || savedCtx?.verificationStatus === 'verified_password')
    ) {
      syncAuthUidBindingsDirect(nextUsers, user, {
        provisionMissingPasswords: true,
        teachers: dbRef.current?.teachers || db.teachers
      })
        .then((bindRes) => {
          if (bindRes.newlyBoundCount > 0) {
            updateDbAndSave((prev) => ({
              ...prev,
              users: bindRes.updatedUsers
            }), true);
          }
        })
        .catch(() => {});
    }

    if (semesterChoice) {
      const parts = semesterChoice.split(' ');
      const yr = parts[0];
      const sem = parts[1] as 'Ganjil' | 'Genap';
      if (yr && (sem === 'Ganjil' || sem === 'Genap')) {
        if (db.schoolProfile.activeAcademicYear !== yr || db.schoolProfile.activeSemester !== sem) {
          const updatedProfile: SchoolProfile = {
            ...db.schoolProfile,
            activeAcademicYear: yr,
            activeSemester: sem,
            updatedAt: new Date().toISOString(),
            updatedBy: user.name
          };
          markPendingMasterCollection('schools');
          updateDbAndSave(
            (prev) => ({
              ...prev,
              schoolProfile: {
                ...prev.schoolProfile,
                activeAcademicYear: yr,
                activeSemester: sem,
                updatedAt: updatedProfile.updatedAt,
                updatedBy: user.name
              }
            }),
            false,
            { collection: 'schools', id: 'smpn1rangsang', data: updatedProfile }
          );
        }
      }
    }
  };

  const handleLogout = async () => {
    if (realtimeUnsubRef.current) {
      realtimeUnsubRef.current();
      realtimeUnsubRef.current = null;
    }
    await logoutUser(currentUser);
    setIsAuthenticated(false);
    setCurrentUser(null);
    setAuthContext(null);
    setLastSaveStatus(null);
    setAppAlertBanner(null);
    setActiveMenu('dashboard');
    setCloudSyncState((prev) => ({
      ...prev,
      permissionDenied: false
    }));
  };

  const handleSwitchUser = (user: User) => {
    setCurrentUser(user);
    const newDuty: DutyMode = user.role === 'walikelas' ? 'walikelas' : 'guru';
    setDutyMode(newDuty);
    try {
      localStorage.setItem('erapor_active_duty_mode', newDuty);
    } catch {}
  };

  const handleToggleDutyMode = (mode: DutyMode) => {
    setDutyMode(mode);
    try {
      localStorage.setItem('erapor_active_duty_mode', mode);
    } catch {}
  };

  const handleSelectMenu = (menu: MenuId) => {
    const adminOnlyMenus: MenuId[] = [
      'pengolahan-nilai-us',
      'transkrip-nilai',
      'persuratan-kelulusan'
    ];
    if (adminOnlyMenus.includes(menu) && currentUser?.role !== 'admin') {
      return;
    }
    setActiveMenu(menu);
    try {
      localStorage.setItem('erapor_active_menu', menu);
    } catch {}
  };

  // Find associated teacher profile for current user using standardized helper (zero hardcoded names)
  const currentTeacher = React.useMemo(() => {
    return resolveTeacherForUser(currentUser, db.teachers);
  }, [db.teachers, currentUser]);

  const homeroomClass = React.useMemo(() => {
    if (!currentUser) return undefined;
    const cId = currentUser.classId || currentTeacher?.homeroomClassId;
    if (cId) return db.classrooms.find((c) => c.id === cId);
    if (currentTeacher?.id) {
      return db.classrooms.find((c) => c.homeroomTeacherId === currentTeacher.id);
    }
    return undefined;
  }, [currentUser, currentTeacher, db.classrooms]);

  const hasHomeroomDuty = Boolean(currentUser?.classId || currentTeacher?.isHomeroom || homeroomClass);
  const hasTeachingDuties = React.useMemo(() => {
    if (!currentTeacher) return false;
    const hasAssignments = (db.teachingAssignments || []).some(
      (ta) => ta.teacherId === currentTeacher.id && ta.status !== 'inactive'
    );
    const hasMapel = currentTeacher.subjectsTaught && currentTeacher.subjectsTaught.length > 0;
    return Boolean(hasAssignments || hasMapel);
  }, [currentTeacher, db.teachingAssignments]);

  const canSwitchDutyMode = Boolean(
    hasHomeroomDuty && hasTeachingDuties && currentUser && currentUser.role !== 'admin' && currentUser.role !== 'kepsek'
  );

  // Effective User with active role depending on current duty mode
  const effectiveUser: User = React.useMemo(() => {
    if (!currentUser) {
      return db.users[0] || {
        id: 'guest',
        username: 'guest',
        name: 'Tamu',
        role: 'guru',
        status: 'inactive'
      };
    }
    let base = currentUser;
    // Auto-link teacherId and homeroom classId if missing on user record
    if (!base.teacherId && currentTeacher) {
      base = { ...base, teacherId: currentTeacher.id };
    }
    if (!base.classId && homeroomClass?.id) {
      base = { ...base, classId: homeroomClass.id };
    }

    if (!canSwitchDutyMode) return base;
    return {
      ...base,
      role: dutyMode,
      activeDutyMode: dutyMode
    };
  }, [canSwitchDutyMode, currentUser, dutyMode, currentTeacher, homeroomClass, db.users]);

  // Modal for quick academic year switch
  const [isQuickSettingsOpen, setIsQuickSettingsOpen] = useState(false);

  // Cloud Firebase Sync State
  const [cloudSyncState, setCloudSyncState] = useState<CloudSyncState>({
    status: 'connected',
    lastSyncTime: null,
    message: 'Cloud Firebase Aktif',
    isOnline: true
  });

  const scoreKey = (s: AssessmentScore) =>
    `${s.studentId}-${s.subjectId}-${(s.academicYear || '').replace(/\//g, '_')}-${s.semester}`;

  const mergeRemoteDatabaseSafely = (
    prev: AppDatabase,
    remoteData: Partial<AppDatabase>
  ): AppDatabase => {
    const cleanRemoteTeachers = (remoteData.teachers || []).filter(
      (t) => t && t.id && !isEntityDeleted('teachers', t.id)
    );
    const cleanRemoteStudents = (remoteData.students || []).filter(
      (s) => s && s.id && !isEntityDeleted('students', s.id)
    );
    const cleanRemoteClassrooms = (remoteData.classrooms || []).filter(
      (c) => c && c.id && !isEntityDeleted('classrooms', c.id)
    );
    const cleanRemoteSubjects = (remoteData.subjects || []).filter(
      (sub) => sub && sub.id && !isEntityDeleted('subjects', sub.id)
    );
    const cleanRemoteObjectives = (remoteData.learningObjectives || []).filter(
      (tp) =>
        tp &&
        tp.id &&
        !isEntityDeleted('assessments', tp.id) &&
        !isEntityDeleted('learningObjectives', tp.id)
    );

    const normalizedRemotePolicy = normalizeAssessmentPolicy(
      remoteData.assessmentPolicy || prev.assessmentPolicy
    );
    const remoteClearedAt = remoteData.assessmentPolicy?.scoresClearedAt;
    const prevClearedAt = prev.assessmentPolicy?.scoresClearedAt;
    const jsonRestoredAtMs = getJsonRestoredAtMs();
    const remoteClearedAtMs = remoteClearedAt ? Date.parse(remoteClearedAt) : NaN;
    const isStaleRemoteClearBeforeRestore =
      jsonRestoredAtMs > 0 && !Number.isNaN(remoteClearedAtMs) && remoteClearedAtMs <= jsonRestoredAtMs;
    const isNewRemoteClearEvent = Boolean(
      remoteClearedAt && remoteClearedAt !== prevClearedAt && !isStaleRemoteClearBeforeRestore
    );
    const effectiveClearedAt = isNewRemoteClearEvent ? remoteClearedAt : undefined;

    const pickLatestSchoolProfile = (local: SchoolProfile, remote?: SchoolProfile): SchoolProfile => {
      if (!remote) return local;
      if (hasPendingMasterCollection('schools')) return local;
      const localTs = local?.updatedAt ? new Date(local.updatedAt).getTime() : 0;
      const remoteTs = remote?.updatedAt ? new Date(remote.updatedAt).getTime() : 0;
      if (localTs > 0 && (remoteTs === 0 || localTs > remoteTs)) return local;
      return remote;
    };

    const pickLatestAssessmentPolicy = (): AssessmentPolicyConfig => {
      const localPolicy = normalizeAssessmentPolicy(prev.assessmentPolicy);
      if (!remoteData.assessmentPolicy) return localPolicy;
      if (isNewRemoteClearEvent) return normalizedRemotePolicy;
      if (hasPendingMasterCollection('assessment_policy')) return localPolicy;
      const localTs = localPolicy.updatedAt ? new Date(localPolicy.updatedAt).getTime() : 0;
      const remoteTs = normalizedRemotePolicy.updatedAt
        ? new Date(normalizedRemotePolicy.updatedAt).getTime()
        : 0;
      if (localTs > remoteTs) return localPolicy;
      return normalizedRemotePolicy;
    };

    const mergedStudents = mergePreservingLocalRecords(
      prev.students,
      remoteData.students !== undefined ? cleanRemoteStudents : undefined,
      {
        isDeleted: (id) => isEntityDeleted('students', id),
        preserveLocalOnlyIf: (s) => hasPendingMasterCollection('students') || Boolean(s?.updatedAt)
      }
    );

    const mergedTeachers = mergePreservingLocalRecords(
      prev.teachers,
      remoteData.teachers !== undefined ? cleanRemoteTeachers : undefined,
      {
        isDeleted: (id) => isEntityDeleted('teachers', id),
        preserveLocalOnlyIf: (t) => hasPendingMasterCollection('teachers') || Boolean(t?.updatedAt)
      }
    );

    const mergedClassrooms = sortClassrooms(
      mergePreservingLocalRecords(
        prev.classrooms,
        remoteData.classrooms !== undefined ? cleanRemoteClassrooms : undefined,
        {
          isDeleted: (id) => isEntityDeleted('classrooms', id),
          preserveLocalOnlyIf: (c) => hasPendingMasterCollection('classrooms') || Boolean(c?.updatedAt)
        }
      )
    );

    const mergedSubjects = ensureElectiveCodingSubject(
      mergePreservingLocalRecords(
        prev.subjects,
        remoteData.subjects !== undefined ? cleanRemoteSubjects : undefined,
        {
          isDeleted: (id) => isEntityDeleted('subjects', id),
          preserveLocalOnlyIf: (sub) => hasPendingMasterCollection('subjects') || Boolean(sub?.updatedAt)
        }
      ),
      (id) => isEntityDeleted('subjects', id)
    );

    const mergedCurricula = mergePreservingLocalRecords(
      prev.curricula,
      remoteData.curricula !== undefined && remoteData.curricula.length > 0 ? remoteData.curricula : undefined,
      {
        preserveLocalOnlyIf: (c) => hasPendingMasterCollection('curricula') || Boolean(c?.updatedAt)
      }
    );

    const mergedAssignments = mergePreservingLocalRecords(
      prev.teachingAssignments || [],
      remoteData.teachingAssignments !== undefined ? remoteData.teachingAssignments : undefined,
      {
        isDeleted: (id) => isEntityDeleted('teaching_assignments', id),
        preserveLocalOnlyIf: (ta) =>
          hasPendingMasterCollection('teaching_assignments') || Boolean(ta?.updatedAt)
      }
    ).filter(
      (ta) =>
        ta &&
        !isEntityDeleted('teaching_assignments', ta.id) &&
        !isEntityDeleted('teachers', ta.teacherId)
    );

    const mergedUsers = ensureConfiguredAdminUsers(
      mergePreservingLocalRecords(
        prev.users || [],
        remoteData.users !== undefined ? remoteData.users : undefined,
        {
          isDeleted: (id) => isEntityDeleted('users', id),
          preserveLocalOnlyIf: (u) => hasPendingMasterCollection('users') || Boolean(u?.updatedAt)
        }
      ).filter(
        (u) =>
          u &&
          !isEntityDeleted('users', u.id) &&
          (!u.teacherId || !isEntityDeleted('teachers', u.teacherId))
      ),
      (id) => isEntityDeleted('users', id)
    );

    const mergedAcademicYears = mergePreservingLocalRecords(
      prev.academicYears || [],
      remoteData.academicYears !== undefined ? remoteData.academicYears : undefined,
      {
        isDeleted: (id) => isEntityDeleted('academic_years', id),
        preserveLocalOnlyIf: (ay) => hasPendingMasterCollection('academic_years') || Boolean(ay?.updatedAt)
      }
    );

    const mergedMutations = mergePreservingLocalRecords(
      prev.studentMutations || [],
      remoteData.studentMutations !== undefined ? remoteData.studentMutations : undefined,
      {
        isDeleted: (id) => isEntityDeleted('student_mutations', id),
        preserveLocalOnlyIf: (m) => hasPendingMasterCollection('student_mutations') || Boolean(m?.updatedAt)
      }
    );

    const mergedAchievements = mergePreservingLocalRecords(
      prev.studentAchievements || [],
      remoteData.studentAchievements !== undefined ? remoteData.studentAchievements : undefined,
      {
        isDeleted: (id) => isEntityDeleted('student_achievements', id),
        preserveLocalOnlyIf: (a) => hasPendingMasterCollection('student_achievements') || Boolean(a?.updatedAt)
      }
    );

    const mergedKokurikulerProjects = mergePreservingLocalRecords(
      prev.kokurikulerProjects || [],
      remoteData.kokurikulerProjects !== undefined ? remoteData.kokurikulerProjects : undefined,
      {
        isDeleted: (id) => isEntityDeleted('kokurikuler_projects', id),
        preserveLocalOnlyIf: (kp) => hasPendingMasterCollection('kokurikuler_projects') || Boolean(kp?.updatedAt)
      }
    );

    const merged: AppDatabase = {
      ...prev,
      schoolProfile: pickLatestSchoolProfile(prev.schoolProfile, remoteData.schoolProfile),
      students: mergedStudents,
      teachers: mergedTeachers,
      classrooms: mergedClassrooms,
      subjects: mergedSubjects,
      curricula: mergedCurricula,
      learningObjectives: mergePreservingLocalRecords(
        prev.learningObjectives,
        remoteData.learningObjectives !== undefined ? cleanRemoteObjectives : undefined,
        {
          isDeleted: (id) =>
            isEntityDeleted('assessments', id) || isEntityDeleted('learningObjectives', id),
          preserveLocalOnlyIf: (tp) => Boolean(tp.updatedAt)
        }
      ),
      scores: mergePreservingLocalRecords(prev.scores, remoteData.scores, {
        keyFn: scoreKey,
        scoresClearedAt: effectiveClearedAt
      }),
      attendance: mergePreservingLocalRecords(prev.attendance, remoteData.attendance, {
        scoresClearedAt: effectiveClearedAt
      }),
      homeroomNotes: mergePreservingLocalRecords(prev.homeroomNotes, remoteData.homeroomNotes, {
        scoresClearedAt: effectiveClearedAt
      }),
      teachingAssignments: mergedAssignments,
      users: mergedUsers,
      academicYears: mergedAcademicYears,
      studentMutations: mergedMutations,
      studentAchievements: mergedAchievements,
      kokurikulerProjects: mergedKokurikulerProjects,
      formativeAssessments: mergePreservingLocalRecords(
        prev.formativeAssessments,
        remoteData.formativeAssessments,
        {
          isDeleted: (id) => isEntityDeleted('formative_assessments', id),
          scoresClearedAt: effectiveClearedAt
        }
      ),
      summativeAssessments: mergePreservingLocalRecords(
        prev.summativeAssessments,
        remoteData.summativeAssessments,
        {
          isDeleted: (id) => isEntityDeleted('summative_assessments', id),
          scoresClearedAt: effectiveClearedAt
        }
      ),
      learningChapters: mergePreservingLocalRecords(
        prev.learningChapters || [],
        remoteData.learningChapters,
        {
          isDeleted: (id) =>
            isEntityDeleted('summative_chapters', id) || isEntityDeleted('learningChapters', id),
          scoresClearedAt: effectiveClearedAt
        }
      ),
      summativePlans: mergePreservingLocalRecords(
        prev.summativePlans || [],
        remoteData.summativePlans,
        {
          isDeleted: (id) =>
            isEntityDeleted('summative_plans', id) || isEntityDeleted('summativePlans', id),
          scoresClearedAt: effectiveClearedAt
        }
      ),
      kktpConfigs: mergePreservingLocalRecords(prev.kktpConfigs, remoteData.kktpConfigs),
      finalScoreConfigs: mergePreservingLocalRecords(
        prev.finalScoreConfigs,
        remoteData.finalScoreConfigs,
        { keyFn: (c) => `${c.subjectId}_${c.classId}` }
      ),
      extracurriculars: mergePreservingLocalRecords(
        prev.extracurriculars,
        remoteData.extracurriculars,
        {
          isDeleted: (id) => isEntityDeleted('extracurriculars', id),
          preserveLocalOnlyIf: (e) => hasPendingMasterCollection('extracurriculars') || Boolean(e.updatedAt)
        }
      ),
      studentExtracurriculars: mergePreservingLocalRecords(
        prev.studentExtracurriculars,
        remoteData.studentExtracurriculars,
        {
          isDeleted: (id) => isEntityDeleted('student_extracurriculars', id),
          scoresClearedAt: effectiveClearedAt
        }
      ),
      kokurikulerDimensions: mergePreservingLocalRecords(
        prev.kokurikulerDimensions || [],
        remoteData.kokurikulerDimensions,
        {
          preserveLocalOnlyIf: (d) =>
            hasPendingMasterCollection('kokurikuler_dimensions') || Boolean(d.updatedAt)
        }
      ),
      kokurikulerThemes: mergePreservingLocalRecords(
        prev.kokurikulerThemes || [],
        remoteData.kokurikulerThemes,
        {
          preserveLocalOnlyIf: (t) =>
            hasPendingMasterCollection('kokurikuler_themes') || Boolean(t.updatedAt)
        }
      ),
      kokurikulerGroups: mergePreservingLocalRecords(
        prev.kokurikulerGroups || [],
        remoteData.kokurikulerGroups,
        {
          isDeleted: (id) => isEntityDeleted('kokurikulerGroups', id)
        }
      ),
      kokurikulerActivities: mergePreservingLocalRecords(
        prev.kokurikulerActivities || [],
        remoteData.kokurikulerActivities,
        {
          isDeleted: (id) => isEntityDeleted('kokurikulerActivities', id)
        }
      ),
      kokurikulerScores: mergePreservingLocalRecords(
        prev.kokurikulerScores || [],
        remoteData.kokurikulerScores,
        { scoresClearedAt: effectiveClearedAt }
      ),
      kokurikulerDescriptions: mergePreservingLocalRecords(
        prev.kokurikulerDescriptions || [],
        remoteData.kokurikulerDescriptions,
        { scoresClearedAt: effectiveClearedAt }
      ),
      dailyAssessments: mergePreservingLocalRecords(
        prev.dailyAssessments || [],
        remoteData.dailyAssessments,
        {
          isDeleted: (id) => isEntityDeleted('daily_assessments', id),
          scoresClearedAt: effectiveClearedAt
        }
      ),
      graduationSnapshots: mergePreservingLocalRecords(
        prev.graduationSnapshots || [],
        remoteData.graduationSnapshots,
        {}
      ),
      descriptionBank: hasPendingMasterCollection('description_bank')
        ? mergeDescriptionBankWithDefaults(prev.descriptionBank)
        : mergeDescriptionBankWithDefaults(
            remoteData.descriptionBank && remoteData.descriptionBank.length > 0
              ? remoteData.descriptionBank
              : prev.descriptionBank
          ),
      assessmentPolicy: pickLatestAssessmentPolicy()
    };

    const hasMergedScoreData =
      merged.scores.length > 0 ||
      merged.formativeAssessments.length > 0 ||
      merged.summativeAssessments.length > 0 ||
      (merged.dailyAssessments?.length || 0) > 0 ||
      (merged.kokurikulerScores?.length || 0) > 0 ||
      (merged.kokurikulerDescriptions?.length || 0) > 0 ||
      merged.attendance.length > 0 ||
      merged.studentExtracurriculars.length > 0 ||
      merged.homeroomNotes.length > 0;
    if (hasMergedScoreData) {
      setScoresClearedLocally(false);
    } else if (isNewRemoteClearEvent) {
      setScoresClearedLocally(true);
    }

    const result = sanitizeTeachingAssignments(syncUsersWithTeachers(merged));
    delete (result as any).__localStorageCompacted;
    return result;
  };

  const startRealtimeSync = () => {
    if (realtimeUnsubRef.current) {
      realtimeUnsubRef.current();
      realtimeUnsubRef.current = null;
    }
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      return;
    }

    realtimeUnsubRef.current = listenToFirestoreRealtime((payload) => {
      setDb((prev) => {
        let changed = false;
        const updated = { ...prev };
        const incomingClearedAt = payload.assessmentPolicy?.scoresClearedAt;
        const jsonRestoredAtMs = getJsonRestoredAtMs();
        const incomingClearedAtMs = incomingClearedAt ? Date.parse(incomingClearedAt) : NaN;
        const isStaleClearBeforeRestore =
          jsonRestoredAtMs > 0 && !Number.isNaN(incomingClearedAtMs) && incomingClearedAtMs <= jsonRestoredAtMs;
        let seenClearAt = '';
        try {
          seenClearAt = localStorage.getItem('erapor_scores_cleared_at_seen_v1') || '';
        } catch {}
        const isNewClearEvent = Boolean(
          incomingClearedAt &&
            incomingClearedAt !== prev.assessmentPolicy?.scoresClearedAt &&
            incomingClearedAt !== seenClearAt &&
            !isStaleClearBeforeRestore
        );
        const effectiveClearedAt = isNewClearEvent ? incomingClearedAt : undefined;

        const scoreProtectedKeys = new Set<keyof AppDatabase>([
          'scores',
          'formativeAssessments',
          'summativeAssessments',
          'dailyAssessments',
          'learningObjectives',
          'learningChapters',
          'summativePlans',
          'kktpConfigs',
          'attendance',
          'homeroomNotes',
          'studentExtracurriculars',
          'kokurikulerGroups',
          'kokurikulerActivities',
          'kokurikulerScores',
          'kokurikulerDescriptions'
        ]);

        const masterPendingCollByKey: Partial<Record<keyof AppDatabase, string>> = {
          students: 'students',
          teachers: 'teachers',
          classrooms: 'classrooms',
          subjects: 'subjects',
          curricula: 'curricula',
          teachingAssignments: 'teaching_assignments',
          users: 'users',
          extracurriculars: 'extracurriculars',
          academicYears: 'academic_years',
          studentMutations: 'student_mutations',
          studentAchievements: 'student_achievements',
          kokurikulerProjects: 'kokurikuler_projects',
          kokurikulerDimensions: 'kokurikuler_dimensions',
          kokurikulerThemes: 'kokurikuler_themes'
        };

        const mergeList = (key: keyof AppDatabase, incoming: any[] | undefined) => {
          if (incoming === undefined) return;
          const currentList = ((prev[key] as any[]) || []).slice();

          // Filter incoming by tombstone list so deleted items are never revived
          const validIncoming = incoming.filter((item) => {
            if (!item || !item.id) return false;
            if (isEntityDeleted(key as string, item.id)) return false;
            const pendingColl = masterPendingCollByKey[key];
            if (pendingColl && isEntityDeleted(pendingColl, item.id)) return false;
            if (key === 'learningObjectives' && isEntityDeleted('assessments', item.id)) return false;
            if (key === 'learningChapters' && isEntityDeleted('summative_chapters', item.id)) return false;
            if (key === 'summativePlans' && isEntityDeleted('summative_plans', item.id)) return false;
            return true;
          });

          if (key === 'classrooms') {
            const pendingColl = 'classrooms';
            const mergedClassrooms = sortClassrooms(
              mergePreservingLocalRecords(currentList, validIncoming, {
                isDeleted: (id) => isEntityDeleted(pendingColl, id),
                preserveLocalOnlyIf: (c: any) =>
                  hasPendingMasterCollection(pendingColl) || Boolean(c?.updatedAt)
              })
            );
            if (JSON.stringify(currentList) !== JSON.stringify(mergedClassrooms)) {
              (updated as any).classrooms = mergedClassrooms;
              changed = true;
            }
            return;
          }

          if (key === 'finalScoreConfigs') {
            const mergedConfigs = mergePreservingLocalRecords(
              updated.finalScoreConfigs || [],
              validIncoming,
              {
                keyFn: (c: any) => `${c.subjectId}_${c.classId}`,
                removedIds: payload.removedDocIds?.finalScoreConfigs
              }
            );
            if (JSON.stringify(currentList) !== JSON.stringify(mergedConfigs)) {
              updated.finalScoreConfigs = mergedConfigs;
              changed = true;
            }
            return;
          }

          if (scoreProtectedKeys.has(key) || masterPendingCollByKey[key]) {
            const pendingColl = masterPendingCollByKey[key];
            const mergedSafe = mergePreservingLocalRecords(currentList, validIncoming, {
              keyFn: key === 'scores' ? scoreKey : undefined,
              isDeleted: (id) => {
                if (isEntityDeleted(key as string, id)) return true;
                if (pendingColl && isEntityDeleted(pendingColl, id)) return true;
                if (key === 'learningObjectives' && isEntityDeleted('assessments', id)) return true;
                if (key === 'learningChapters' && isEntityDeleted('summative_chapters', id)) return true;
                if (key === 'summativePlans' && isEntityDeleted('summative_plans', id)) return true;
                return false;
              },
              removedIds: payload.removedDocIds?.[key as string],
              scoresClearedAt:
                pendingColl || key === 'kktpConfigs' || key === 'learningObjectives'
                  ? undefined
                  : effectiveClearedAt,
              preserveLocalOnlyIf: pendingColl
                ? (item: any) => hasPendingMasterCollection(pendingColl) || Boolean(item?.updatedAt)
                : key === 'learningObjectives'
                ? (item: any) => Boolean(item?.updatedAt)
                : undefined
            });
            if (JSON.stringify(currentList) !== JSON.stringify(mergedSafe)) {
              (updated as any)[key] = mergedSafe;
              changed = true;
            }
            return;
          }

          if (validIncoming.length === 0 && currentList.length === 0) return;

          if (JSON.stringify(currentList) !== JSON.stringify(validIncoming)) {
            (updated as any)[key] = validIncoming;
            changed = true;
          }
        };

        // Standard Collections
        mergeList('scores', payload.scores);
        if (payload.notifications !== undefined) {
          const removedNotifIds = new Set(payload.removedDocIds?.notifications || []);
          const notifMap = new Map<string, AppNotification>();
          (prev.notifications || []).forEach((n) => {
            if (n && n.id && !removedNotifIds.has(n.id) && !isEntityDeleted('notifications', n.id)) {
              notifMap.set(n.id, n);
            }
          });
          (payload.notifications || []).forEach((n) => {
            if (!n || !n.id || removedNotifIds.has(n.id) || isEntityDeleted('notifications', n.id)) return;
            const existing = notifMap.get(n.id);
            notifMap.set(n.id, {
              ...existing,
              ...n,
              isRead: Boolean(existing?.isRead || n.isRead)
            });
          });
          const mergedNotifs = Array.from(notifMap.values())
            .sort((a, b) =>
              String(b.createdAt || b.timestamp || '').localeCompare(String(a.createdAt || a.timestamp || ''))
            )
            .slice(0, 250);
          if (JSON.stringify(prev.notifications || []) !== JSON.stringify(mergedNotifs)) {
            updated.notifications = mergedNotifs;
            changed = true;
          }
        }
        mergeList('learningChapters', payload.learningChapters);
        mergeList('summativePlans', payload.summativePlans);
        mergeList('formativeAssessments', payload.formativeAssessments);
        mergeList('summativeAssessments', payload.summativeAssessments);
        mergeList('kktpConfigs', payload.kktpConfigs);
        mergeList('finalScoreConfigs', payload.finalScoreConfigs);

        // Master Data Collections
        mergeList('students', payload.students);
        mergeList('teachers', payload.teachers);
        mergeList('classrooms', payload.classrooms);
        if (payload.subjects !== undefined) {
          const validIncomingSubjects = (payload.subjects || []).filter(
            (item) => item && item.id && !isEntityDeleted('subjects', item.id)
          );
          const mergedSubjects = mergePreservingLocalRecords(prev.subjects || [], validIncomingSubjects, {
            isDeleted: (id) => isEntityDeleted('subjects', id),
            preserveLocalOnlyIf: (sub: any) =>
              hasPendingMasterCollection('subjects') || Boolean(sub?.updatedAt)
          });
          const ensuredSubjects = ensureElectiveCodingSubject(
            mergedSubjects,
            (id) => isEntityDeleted('subjects', id)
          );
          if (JSON.stringify(prev.subjects) !== JSON.stringify(ensuredSubjects)) {
            updated.subjects = ensuredSubjects;
            changed = true;
          }
        }
        mergeList('teachingAssignments', payload.teachingAssignments);
        mergeList('learningObjectives', payload.learningObjectives);
        mergeList('curricula', payload.curricula);
        mergeList('users', payload.users);
        mergeList('attendance', payload.attendance);
        mergeList('homeroomNotes', payload.homeroomNotes);

        if (payload.schoolProfile && payload.schoolProfile.length > 0 && !hasPendingMasterCollection('schools')) {
          const remoteSchool = payload.schoolProfile[0];
          const localTs = prev.schoolProfile?.updatedAt ? new Date(prev.schoolProfile.updatedAt).getTime() : 0;
          const remoteTs = remoteSchool?.updatedAt ? new Date(remoteSchool.updatedAt).getTime() : 0;
          if (remoteTs >= localTs && JSON.stringify(prev.schoolProfile) !== JSON.stringify(remoteSchool)) {
            updated.schoolProfile = remoteSchool;
            changed = true;
          }
        }

        mergeList('extracurriculars', payload.extracurriculars);
        mergeList('studentExtracurriculars', payload.studentExtracurriculars);
        mergeList('academicYears', payload.academicYears);
        mergeList('studentMutations', payload.studentMutations);
        mergeList('studentAchievements', payload.studentAchievements);
        mergeList('kokurikulerProjects', payload.kokurikulerProjects);
        mergeList('kokurikulerDimensions', payload.kokurikulerDimensions);
        mergeList('kokurikulerThemes', payload.kokurikulerThemes);
        mergeList('kokurikulerGroups', payload.kokurikulerGroups);
        mergeList('kokurikulerActivities', payload.kokurikulerActivities);
        mergeList('kokurikulerScores', payload.kokurikulerScores);
        mergeList('kokurikulerDescriptions', payload.kokurikulerDescriptions);
        mergeList('dailyAssessments', payload.dailyAssessments);
        mergeList('graduationSnapshots', payload.graduationSnapshots);

        if (payload.descriptionBank && payload.descriptionBank.length > 0 && !hasPendingMasterCollection('description_bank')) {
          const mergedBank = mergeDescriptionBankWithDefaults(payload.descriptionBank);
          if (JSON.stringify(prev.descriptionBank) !== JSON.stringify(mergedBank)) {
            updated.descriptionBank = mergedBank;
            changed = true;
          }
        }

        if (payload.assessmentPolicy) {
          const normalizedPolicy = normalizeAssessmentPolicy(payload.assessmentPolicy);
          if (incomingClearedAt) {
            try {
              localStorage.setItem('erapor_scores_cleared_at_seen_v1', String(incomingClearedAt));
            } catch {}
          }
          if (isNewClearEvent && incomingClearedAt) {
            setScoresClearedLocally(true);
            // Prune pre-clear operational records locally in-memory (0 Cloud reads)
            // instead of triggering a full 22K-read scan across all collections/years.
            const clearTargetKeys: (keyof AppDatabase)[] = [
              'scores',
              'formativeAssessments',
              'summativeAssessments',
              'dailyAssessments',
              'learningChapters',
              'summativePlans',
              'attendance',
              'homeroomNotes',
              'studentExtracurriculars',
              'kokurikulerGroups',
              'kokurikulerActivities',
              'kokurikulerScores',
              'kokurikulerDescriptions'
            ];
            clearTargetKeys.forEach((k) => {
              const cur = (updated[k] as any[]) || [];
              if (cur.length > 0) {
                const pruned = mergePreservingLocalRecords(cur, [], {
                  keyFn: k === 'scores' ? scoreKey : undefined,
                  scoresClearedAt: incomingClearedAt
                });
                if (pruned.length !== cur.length) {
                  (updated as any)[k] = pruned;
                  changed = true;
                }
              }
            });
          }
          const localTs = prev.assessmentPolicy?.updatedAt ? new Date(prev.assessmentPolicy.updatedAt).getTime() : 0;
          const remoteTs = normalizedPolicy.updatedAt ? new Date(normalizedPolicy.updatedAt).getTime() : 0;
          const allowOverwritePolicy =
            isNewClearEvent || (!hasPendingMasterCollection('assessment_policy') && remoteTs >= localTs);
          if (allowOverwritePolicy && JSON.stringify(prev.assessmentPolicy) !== JSON.stringify(normalizedPolicy)) {
            updated.assessmentPolicy = normalizedPolicy;
            changed = true;
          }
        }

        if (changed) {
          const finalDb = syncUsersWithTeachers(updated);
          dbRef.current = finalDb;
          saveDatabase(finalDb);
          return finalDb;
        }
        return prev;
      });
    });
  };

  useEffect(() => {
    if (!isAuthenticated || !currentUser || currentUser.role === 'admin') return;
    const liveUser = (db.users || []).find((u) => u.id === currentUser.id);
    if (liveUser && liveUser.status === 'inactive') {
      logoutUser(currentUser).catch(() => {});
      setIsAuthenticated(false);
      setCurrentUser(null);
      setAuthContext(null);
      setActiveMenu('dashboard');
      pushAlert(
        'error',
        'Akses Anda ditolak oleh Admin. Silakan hubungi Admin (Feri_FiZ) untuk mengaktifkan kembali akun Anda.'
      );
    }
  }, [isAuthenticated, currentUser, db.users]);

  useEffect(() => {
    let isMounted = true;
    const unsubscribeSync = subscribeToSyncState(setCloudSyncState);
    const unsubscribeAuth = onAuthStateChanged(auth, (fbUser) => {
      if (!isMounted) return;
      setAuthContext(getSavedAuthSessionContext());
      if (fbUser && !fbUser.isAnonymous) {
        setCloudSyncState((prev) =>
          prev.permissionDenied
            ? {
                ...prev,
                status: isReadQuotaExhaustedNow() ? 'quota_exceeded' : 'connected',
                permissionDenied: false,
                message: 'Sesi Cloud terverifikasi dan aktif.'
              }
            : prev
        );
        if (!isReadQuotaExhaustedNow()) {
          startRealtimeSync();
        }
      }
    });

    // Initial check & safe fetch from Cloud Firestore on boot (connection check BEFORE attaching listeners)
    const initCloud = async () => {
      try {
        await ensureFirebaseAuth();
        if (!isMounted) return;

        // First, recover from our dedicated IndexedDB mirror if localStorage ever hit its 5MB ceiling
        if (!isScoresClearedLocally()) {
          const mirrorDb = await loadDatabaseFromIndexedDbMirror();
          if (!isMounted) return;
          if (
            mirrorDb &&
            (mirrorDb.scores?.length ||
              mirrorDb.students?.length ||
              mirrorDb.teachers?.length ||
              mirrorDb.teachingAssignments?.length ||
              mirrorDb.formativeAssessments?.length ||
              mirrorDb.summativeAssessments?.length ||
              mirrorDb.dailyAssessments?.length)
          ) {
            const localNow = dbRef.current;
            const mirrorHasExtra =
              Boolean((localNow as any).__localStorageCompacted) ||
              (mirrorDb.scores?.length || 0) > (localNow.scores?.length || 0) ||
              (mirrorDb.students?.length || 0) > (localNow.students?.length || 0) ||
              (mirrorDb.teachers?.length || 0) > (localNow.teachers?.length || 0) ||
              (mirrorDb.classrooms?.length || 0) > (localNow.classrooms?.length || 0) ||
              (mirrorDb.subjects?.length || 0) > (localNow.subjects?.length || 0) ||
              (mirrorDb.curricula?.length || 0) > (localNow.curricula?.length || 0) ||
              (mirrorDb.users?.length || 0) > (localNow.users?.length || 0) ||
              (mirrorDb.teachingAssignments?.length || 0) > (localNow.teachingAssignments?.length || 0) ||
              (mirrorDb.learningObjectives?.length || 0) > (localNow.learningObjectives?.length || 0) ||
              (mirrorDb.kktpConfigs?.length || 0) > (localNow.kktpConfigs?.length || 0) ||
              (mirrorDb.finalScoreConfigs?.length || 0) > (localNow.finalScoreConfigs?.length || 0) ||
              (mirrorDb.extracurriculars?.length || 0) > (localNow.extracurriculars?.length || 0) ||
              (mirrorDb.academicYears?.length || 0) > (localNow.academicYears?.length || 0) ||
              (mirrorDb.studentMutations?.length || 0) > (localNow.studentMutations?.length || 0) ||
              (mirrorDb.studentAchievements?.length || 0) > (localNow.studentAchievements?.length || 0) ||
              (mirrorDb.kokurikulerProjects?.length || 0) > (localNow.kokurikulerProjects?.length || 0) ||
              (mirrorDb.kokurikulerGroups?.length || 0) > (localNow.kokurikulerGroups?.length || 0) ||
              (mirrorDb.kokurikulerActivities?.length || 0) > (localNow.kokurikulerActivities?.length || 0) ||
              (mirrorDb.formativeAssessments?.length || 0) > (localNow.formativeAssessments?.length || 0) ||
              (mirrorDb.summativeAssessments?.length || 0) > (localNow.summativeAssessments?.length || 0) ||
              (mirrorDb.dailyAssessments?.length || 0) > (localNow.dailyAssessments?.length || 0) ||
              (mirrorDb.learningChapters?.length || 0) > (localNow.learningChapters?.length || 0) ||
              (mirrorDb.summativePlans?.length || 0) > (localNow.summativePlans?.length || 0) ||
              (mirrorDb.kokurikulerScores?.length || 0) > (localNow.kokurikulerScores?.length || 0) ||
              (mirrorDb.kokurikulerDescriptions?.length || 0) > (localNow.kokurikulerDescriptions?.length || 0) ||
              (mirrorDb.attendance?.length || 0) > (localNow.attendance?.length || 0) ||
              (mirrorDb.homeroomNotes?.length || 0) > (localNow.homeroomNotes?.length || 0) ||
              (mirrorDb.studentExtracurriculars?.length || 0) > (localNow.studentExtracurriculars?.length || 0);
            if (mirrorHasExtra) {
              const hydrated = mergeRemoteDatabaseSafely(localNow, mirrorDb);
              dbRef.current = hydrated;
              setDb(hydrated);
              saveDatabase(hydrated, { skipMirror: true });
            }
          }
        }

        const localBeforeBoot = dbRef.current;
        let hasSeenMasterSync = false;
        let hasSeenOperationalSync = false;
        try {
          hasSeenMasterSync = Boolean(
            localStorage.getItem('erapor_master_synced_at_ms_v1') ||
              localStorage.getItem('erapor_master_version_seen_v1')
          );
          hasSeenOperationalSync = Boolean(
            localStorage.getItem('erapor_operational_synced_at_ms_v1') ||
              localStorage.getItem('erapor_operational_version_seen_v1')
          );
        } catch {}
        const hasLocalMasterData =
          localBeforeBoot.students.length > 0 &&
          localBeforeBoot.teachers.length > 0 &&
          localBeforeBoot.classrooms.length > 0 &&
          localBeforeBoot.subjects.length > 0 &&
          localBeforeBoot.users.length > 0 &&
          ((localBeforeBoot.teachingAssignments?.length || 0) > 0 || hasSeenMasterSync);
        const hasLocalOperationalData =
          isScoresClearedLocally() ||
          hasSeenOperationalSync ||
          localBeforeBoot.scores.length > 0 ||
          localBeforeBoot.formativeAssessments.length > 0 ||
          localBeforeBoot.summativeAssessments.length > 0 ||
          (localBeforeBoot.dailyAssessments?.length || 0) > 0 ||
          localBeforeBoot.learningObjectives.length > 0;

        // Strict Local-First Quota Shield:
        // Never auto-download all 35 Firestore collections (~15K–22K read units!) on page load,
        // refresh, login, or fresh deploy. Users pull Cloud updates explicitly via "Sinkronkan"
        // or seed new devices at 0 reads via Backup/Restore .json.
        if (!isAutoBootCloudSyncEnabled()) {
          const hasVerifiedFbAuth = Boolean(auth.currentUser && !auth.currentUser.isAnonymous);
          if (hasLocalMasterData && hasLocalOperationalData) {
            if (isAuthenticated && !hasVerifiedFbAuth) {
              setCloudSyncState((prev) => ({
                ...prev,
                status: 'error',
                permissionDenied: true,
                isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
                message:
                  'Sesi Cloud belum terverifikasi aturan Zero-Trust. Klik "Verifikasi Google Admin" (untuk Admin) atau Keluar lalu Masuk ulang agar sinkronisasi Cloud aktif.'
              }));
              return;
            }
            setCloudSyncState((prev) => ({
              ...prev,
              status: isReadQuotaExhaustedNow() ? 'quota_exceeded' : 'connected',
              permissionDenied: false,
              isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
              message:
                'Mode Hemat Kuota (Lokal-Utama): Data siap dari penyimpanan browser (0 baca Cloud). Klik Sinkronkan jika butuh data terbaru.'
            }));
            if (hasVerifiedFbAuth && hasPendingLocalSyncChanges()) {
              flushPendingLocalChangesDirect(dbRef.current, currentUser || undefined).catch(() => {});
            }
            if (hasVerifiedFbAuth && !isReadQuotaExhaustedNow()) {
              startRealtimeSync();
            }
            return;
          }

          // Brand-new browser/deploy with empty local storage:
          // fetch ONLY schools + users (~25 tiny docs) so login works without a 22K-read spike.
          const lastBootMs = getLastBootCheckMs();
          if (!lastBootMs || Date.now() - lastBootMs >= 5 * 60 * 1000) {
            const boot = await fetchLoginBootstrapFromFirestore();
            if (!isMounted) return;
            if (boot.schoolProfile || (boot.users && boot.users.length > 0)) {
              setDb((prev) => {
                const updated: AppDatabase = syncUsersWithTeachers({
                  ...prev,
                  ...(boot.schoolProfile ? { schoolProfile: boot.schoolProfile } : {}),
                  ...(boot.users && boot.users.length > 0 ? { users: boot.users } : {})
                });
                dbRef.current = updated;
                saveDatabase(updated);
                return updated;
              });
            }
          }
          if (isAuthenticated && !hasVerifiedFbAuth) {
            setCloudSyncState((prev) => ({
              ...prev,
              status: 'error',
              permissionDenied: true,
              isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
              message:
                'Sesi Cloud belum terverifikasi aturan Zero-Trust di domain ini. Klik "Verifikasi Google Admin" (untuk Admin) atau Keluar lalu Masuk ulang agar sinkronisasi Cloud aktif.'
            }));
            return;
          }
          setCloudSyncState((prev) => ({
            ...prev,
            status: isReadQuotaExhaustedNow() ? 'quota_exceeded' : 'connected',
            permissionDenied: false,
            isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
            message:
              'Mode Hemat Kuota: Akun & profil sekolah siap. Klik "Sinkronkan" atau pulihkan file .json untuk memuat seluruh data nilai.'
          }));
          return;
        }

        // Optional auto-boot check (only when explicitly enabled by user)
        const lastBootCheckMs = getLastBootCheckMs();
        if (
          hasLocalMasterData &&
          hasLocalOperationalData &&
          lastBootCheckMs &&
          Date.now() - lastBootCheckMs < 15 * 60 * 1000
        ) {
          if (hasPendingLocalSyncChanges()) {
            flushPendingLocalChangesDirect(dbRef.current, currentUser || undefined).catch(() => {});
          }
          if (!isReadQuotaExhaustedNow()) {
            startRealtimeSync();
          }
          return;
        }

        // Check Cloud connectivity cleanly via a single app_state read without resetting daily quota flags
        const conn = await testFirestoreConnection(false);
        if (!isMounted) return;

        // If network/read-quota prevents server reads, still attempt Firestore IndexedDB cache recovery
        if (!conn.success && !conn.readAvailable) {
          const cached = await fetchFromFirestoreCacheOnly();
          if (isMounted && cached) {
            setDb((prev) => {
              const recovered = mergeRemoteDatabaseSafely(prev, cached);
              dbRef.current = recovered;
              saveDatabase(recovered);
              return recovered;
            });
          }
          return;
        }

        const fetchRes = await fetchFromFirestoreDetailed(false, {
          appState: conn.appState,
          hasLocalMasterData,
          hasLocalOperationalData,
          activeAcademicYear: localBeforeBoot.schoolProfile.activeAcademicYear,
          activeSemester: localBeforeBoot.schoolProfile.activeSemester
        });
        if (!isMounted) return;

        if (fetchRes.status === 'success' && fetchRes.data) {
          const remoteData = fetchRes.data;

          if (!conn.writeQuotaExceeded && !fetchRes.fromCache && !fetchRes.skippedUpToDate) {
            // Batch-delete any stale tombstoned docs still lingering in Firestore (1 batch per collection, zero per-doc loops)
            const cleanupDeletedBatch = (collName: string, ids: string[]) => {
              if (ids.length > 0) {
                deleteBatchFromFirestoreDirect(collName, ids).catch(() => {});
              }
            };
            cleanupDeletedBatch(
              'teachers',
              (remoteData.teachers || []).filter((t) => t?.id && isEntityDeleted('teachers', t.id)).map((t) => t.id)
            );
            cleanupDeletedBatch(
              'students',
              (remoteData.students || []).filter((s) => s?.id && isEntityDeleted('students', s.id)).map((s) => s.id)
            );
            cleanupDeletedBatch(
              'classrooms',
              (remoteData.classrooms || []).filter((c) => c?.id && isEntityDeleted('classrooms', c.id)).map((c) => c.id)
            );
            cleanupDeletedBatch(
              'subjects',
              (remoteData.subjects || []).filter((sub) => sub?.id && isEntityDeleted('subjects', sub.id)).map((sub) => sub.id)
            );
            cleanupDeletedBatch(
              'assessments',
              (remoteData.learningObjectives || [])
                .filter((tp) => tp?.id && (isEntityDeleted('assessments', tp.id) || isEntityDeleted('learningObjectives', tp.id)))
                .map((tp) => tp.id)
            );
            cleanupDeletedBatch(
              'summative_chapters',
              (remoteData.learningChapters || [])
                .filter((ch) => ch?.id && (isEntityDeleted('summative_chapters', ch.id) || isEntityDeleted('learningChapters', ch.id)))
                .map((ch) => ch.id)
            );
            cleanupDeletedBatch(
              'summative_plans',
              (remoteData.summativePlans || [])
                .filter((pl) => pl?.id && (isEntityDeleted('summative_plans', pl.id) || isEntityDeleted('summativePlans', pl.id)))
                .map((pl) => pl.id)
            );
            cleanupDeletedBatch(
              'extracurriculars',
              (remoteData.extracurriculars || []).filter((ex) => ex?.id && isEntityDeleted('extracurriculars', ex.id)).map((ex) => ex.id)
            );
            cleanupDeletedBatch(
              'student_extracurriculars',
              (remoteData.studentExtracurriculars || [])
                .filter((se) => se?.id && isEntityDeleted('student_extracurriculars', se.id))
                .map((se) => se.id)
            );
            cleanupDeletedBatch(
              'kokurikuler_groups',
              (remoteData.kokurikulerGroups || [])
                .filter((kg) => kg?.id && isEntityDeleted('kokurikulerGroups', kg.id))
                .map((kg) => kg.id)
            );
            cleanupDeletedBatch(
              'kokurikuler_activities',
              (remoteData.kokurikulerActivities || [])
                .filter((ka) => ka?.id && isEntityDeleted('kokurikulerActivities', ka.id))
                .map((ka) => ka.id)
            );
          }

          setDb((prev) => {
            const cleaned = mergeRemoteDatabaseSafely(prev, remoteData);

            // Remove orphaned users from Firestore in one batch so they never reappear on reload
            if (remoteData.users && !conn.writeQuotaExceeded && !fetchRes.fromCache) {
              const validUserIds = new Set(cleaned.users.map((u: User) => u.id));
              const orphanedUserIds = remoteData.users
                .filter((ru: User) => ru?.id && !validUserIds.has(ru.id))
                .map((ru: User) => ru.id);
              if (orphanedUserIds.length > 0) {
                deleteBatchFromFirestoreDirect('users', orphanedUserIds).catch(() => {});
              }
            }

            // Update currentUser if the user account was deleted or refreshed from Cloud
            setCurrentUser((curr: User | null) => {
              if (!curr) return null;
              const matched = cleaned.users.find((u: User) => u.id === curr.id);
              if (!matched) {
                return cleaned.users.find((u: User) => u.role === 'admin') || cleaned.users[0] || null;
              }
              return matched;
            });

            saveDatabase(cleaned);
            dbRef.current = cleaned;

            if (!conn.writeQuotaExceeded && !fetchRes.fromCache) {
              // Ensure Koding dan Kecerdasan Artifisial subject is persisted in Firestore once if not yet present
              if (remoteData.subjects && remoteData.subjects.length > 0) {
                const remoteHasCoding = remoteData.subjects.some((sub) => isCodingSubject(sub));
                if (!remoteHasCoding && !isEntityDeleted('subjects', CODING_SUBJECT_ID)) {
                  const codingSubject = cleaned.subjects.find((sub) => sub.id === CODING_SUBJECT_ID);
                  if (codingSubject) {
                    surgicalSync('subjects', codingSubject.id, codingSubject).catch(() => {});
                  }
                }
              }

              // Ensure Arif Putra Riau administrator account is persisted in Firestore once if not yet present
              if (remoteData.users && remoteData.users.length > 0) {
                const remoteHasArifAdmin = remoteData.users.some(
                  (u) =>
                    u &&
                    (u.id === ARIF_ADMIN_USER_ID ||
                      (u.username || '').trim().toLowerCase() === ARIF_ADMIN_USER.username)
                );
                if (!remoteHasArifAdmin && !isEntityDeleted('users', ARIF_ADMIN_USER_ID)) {
                  const arifAdmin = cleaned.users.find((u: User) => u.id === ARIF_ADMIN_USER_ID);
                  if (arifAdmin) {
                    surgicalSync('users', arifAdmin.id, arifAdmin).catch(() => {});
                  }
                }
              }
            }

            return cleaned;
          });

          // On idle boot, push ONLY explicitly queued local edits (exact dirty doc IDs / pending deletes),
          // NEVER perform speculative bulk diff writes across untouched collections.
          if (!conn.writeQuotaExceeded) {
            if (hasPendingLocalSyncChanges()) {
              await flushPendingLocalChangesDirect(dbRef.current, currentUser || undefined).catch(
                () => {}
              );
            } else {
              syncPendingTombstonesAndDeletesDirect().catch(() => {});
            }
          }

          // Attach real-time sync listeners only when reads are active (and not from local cache fallback)
          if (!fetchRes.fromCache && !isReadQuotaExhaustedNow()) {
            startRealtimeSync();
          }
        } else if (fetchRes.status === 'empty') {
          // Only seed if Firestore is genuinely empty (never on error/offline/quota)
          if (!conn.writeQuotaExceeded) {
            syncAllToFirestore(dbRef.current, currentUser || undefined).catch(() => {});
          }
          if (!isReadQuotaExhaustedNow()) {
            startRealtimeSync();
          }
        }
      } catch (err) {
        console.warn('Initial cloud sync notice:', err);
      }
    };

    initCloud();

    const handleOnlineRecovery = () => {
      if (!isMounted) return;
      if (!isAutoBootCloudSyncEnabled()) {
        reconnectToCloud()
          .then(async () => {
            if (hasPendingLocalSyncChanges() && !isQuotaExhaustedNow()) {
              await flushPendingLocalChangesDirect(dbRef.current, currentUser || undefined).catch(() => {});
            }
            if (!isReadQuotaExhaustedNow()) {
              startRealtimeSync();
            }
          })
          .catch(() => {});
        return;
      }
      handleReconnect().catch(() => {});
    };
    window.addEventListener('online', handleOnlineRecovery);

    // Check every 3 minutes if Pacific quota day rolled over (~15:00 WIB):
    // push ONLY locally changed records (pending dirty queue) without full 34-collection reads or writes.
    const rolloverInterval = window.setInterval(() => {
      if (!isMounted) return;
      if (hasQuotaDayRolledOver()) {
        reconnectToCloud()
          .then(() => testFirestoreConnection(false))
          .then(async (conn) => {
            if (conn.success && !conn.writeQuotaExceeded && hasPendingLocalSyncChanges()) {
              const res = await flushPendingLocalChangesDirect(
                dbRef.current,
                currentUser || undefined
              ).catch(() => ({ success: false, count: 0 }));
              if (res.count > 0) {
                pushAlert(
                  'success',
                  `Kuota Cloud harian telah reset (~15.00 WIB). ${res.count} perubahan lokal berhasil disinkronkan ke Cloud.`
                );
              }
            }
            if (conn.success && !isReadQuotaExhaustedNow()) {
              startRealtimeSync();
            }
          })
          .catch(() => {});
      }
    }, 180000);

    return () => {
      isMounted = false;
      window.removeEventListener('online', handleOnlineRecovery);
      window.clearInterval(rolloverInterval);
      unsubscribeSync();
      unsubscribeAuth();
      if (realtimeUnsubRef.current) {
        realtimeUnsubRef.current();
        realtimeUnsubRef.current = null;
      }
    };
  }, []);

  // Persist DB helper (Synchronous local update + targeted or debounced Cloud sync)
  const updateDbAndSave = (
    updater: (prev: AppDatabase) => AppDatabase,
    skipCloudSync = false,
    syncHint?: { collection: string; id: string; data: any }
  ) => {
    const next = updater(dbRef.current);
    dbRef.current = next;
    saveDatabase(next);
    setDb(next);

    if (!skipCloudSync) {
      if (syncHint) {
        surgicalSync(syncHint.collection, syncHint.id, syncHint.data)
          .then((res) => {
            if (res.success) {
              if (
                syncHint.collection === 'schools' ||
                syncHint.collection === 'teachers' ||
                syncHint.collection === 'students' ||
                syncHint.collection === 'classrooms' ||
                syncHint.collection === 'subjects' ||
                syncHint.collection === 'users' ||
                syncHint.collection === 'curricula' ||
                syncHint.collection === 'teaching_assignments'
              ) {
                clearPendingMasterCollection(syncHint.collection);
              }
            } else if (
              syncHint.collection === 'schools' ||
              syncHint.collection === 'teachers' ||
              syncHint.collection === 'students' ||
              syncHint.collection === 'classrooms' ||
              syncHint.collection === 'subjects' ||
              syncHint.collection === 'users' ||
              syncHint.collection === 'curricula' ||
              syncHint.collection === 'teaching_assignments'
            ) {
              markPendingMasterCollection(syncHint.collection);
            }
          })
          .catch(() => {
            if (
              syncHint.collection === 'schools' ||
              syncHint.collection === 'teachers' ||
              syncHint.collection === 'students' ||
              syncHint.collection === 'classrooms' ||
              syncHint.collection === 'subjects' ||
              syncHint.collection === 'users' ||
              syncHint.collection === 'curricula' ||
              syncHint.collection === 'teaching_assignments'
            ) {
              markPendingMasterCollection(syncHint.collection);
            }
          });
      } else {
        queueAutoSyncToFirestore(next);
      }
    }
  };

  const pushUnsyncedScoreDeltas = async (
    localDb: AppDatabase,
    remoteData: Partial<AppDatabase>,
    options?: { incrementalOperational?: boolean; incrementalSinceIso?: string }
  ): Promise<number> => {
    const effectiveClearedAt =
      remoteData.assessmentPolicy?.scoresClearedAt || localDb.assessmentPolicy?.scoresClearedAt;
    const isIncrementalOp = Boolean(options?.incrementalOperational && options?.incrementalSinceIso);
    const scopeIncremental = <T extends Record<string, any>>(list: T[]): T[] =>
      isIncrementalOp
        ? (list || []).filter((item) => isRecordModifiedSince(item, options?.incrementalSinceIso))
        : list || [];

    const pendingObjectives =
      remoteData.learningObjectives !== undefined
        ? getUnsyncedLocalRecords(
            scopeIncremental(localDb.learningObjectives || []),
            remoteData.learningObjectives,
            {
              isDeleted: (id) =>
                isEntityDeleted('assessments', id) || isEntityDeleted('learningObjectives', id),
              preserveLocalOnlyIf: (tp) => Boolean(tp.updatedAt),
              skipUnchangedContent: true
            }
          )
        : [];
    const pendingChapters =
      remoteData.learningChapters !== undefined
        ? getUnsyncedLocalRecords(
            scopeIncremental(localDb.learningChapters || []),
            remoteData.learningChapters,
            {
              isDeleted: (id) =>
                isEntityDeleted('summative_chapters', id) || isEntityDeleted('learningChapters', id),
              scoresClearedAt: effectiveClearedAt,
              skipUnchangedContent: true
            }
          )
        : [];
    const pendingPlans =
      remoteData.summativePlans !== undefined
        ? getUnsyncedLocalRecords(
            scopeIncremental(localDb.summativePlans || []),
            remoteData.summativePlans,
            {
              isDeleted: (id) =>
                isEntityDeleted('summative_plans', id) || isEntityDeleted('summativePlans', id),
              scoresClearedAt: effectiveClearedAt,
              skipUnchangedContent: true
            }
          )
        : [];
    const pendingScores =
      remoteData.scores !== undefined
        ? getUnsyncedLocalRecords(scopeIncremental(localDb.scores), remoteData.scores, {
            keyFn: scoreKey,
            scoresClearedAt: effectiveClearedAt,
            skipUnchangedContent: true
          })
        : [];
    const pendingFormatives =
      remoteData.formativeAssessments !== undefined
        ? getUnsyncedLocalRecords(
            scopeIncremental(localDb.formativeAssessments),
            remoteData.formativeAssessments,
            {
              isDeleted: (id) => isEntityDeleted('formative_assessments', id),
              scoresClearedAt: effectiveClearedAt,
              skipUnchangedContent: true
            }
          )
        : [];
    const pendingSummatives =
      remoteData.summativeAssessments !== undefined
        ? getUnsyncedLocalRecords(
            scopeIncremental(localDb.summativeAssessments),
            remoteData.summativeAssessments,
            {
              isDeleted: (id) => isEntityDeleted('summative_assessments', id),
              scoresClearedAt: effectiveClearedAt,
              skipUnchangedContent: true
            }
          )
        : [];
    const pendingDaily =
      remoteData.dailyAssessments !== undefined
        ? getUnsyncedLocalRecords(localDb.dailyAssessments || [], remoteData.dailyAssessments, {
            isDeleted: (id) => isEntityDeleted('daily_assessments', id),
            scoresClearedAt: effectiveClearedAt,
            skipUnchangedContent: true
          })
        : [];
    const pendingAttendance =
      remoteData.attendance !== undefined
        ? getUnsyncedLocalRecords(scopeIncremental(localDb.attendance || []), remoteData.attendance, {
            scoresClearedAt: effectiveClearedAt,
            skipUnchangedContent: true
          })
        : [];
    const pendingHomeroomNotes =
      remoteData.homeroomNotes !== undefined
        ? getUnsyncedLocalRecords(
            scopeIncremental(localDb.homeroomNotes || []),
            remoteData.homeroomNotes,
            {
              scoresClearedAt: effectiveClearedAt,
              skipUnchangedContent: true
            }
          )
        : [];
    const pendingExtracurriculars =
      remoteData.extracurriculars !== undefined
        ? getUnsyncedLocalRecords(localDb.extracurriculars || [], remoteData.extracurriculars, {
            isDeleted: (id) => isEntityDeleted('extracurriculars', id),
            preserveLocalOnlyIf: (e) => Boolean(e.updatedAt),
            skipUnchangedContent: true
          })
        : hasPendingMasterCollection('extracurriculars')
        ? (localDb.extracurriculars || []).filter(
            (e) => e && e.updatedAt && !isEntityDeleted('extracurriculars', e.id)
          )
        : [];
    const pendingStudentExtracurriculars =
      remoteData.studentExtracurriculars !== undefined
        ? getUnsyncedLocalRecords(
            scopeIncremental(localDb.studentExtracurriculars || []),
            remoteData.studentExtracurriculars,
            {
              isDeleted: (id) => isEntityDeleted('student_extracurriculars', id),
              scoresClearedAt: effectiveClearedAt,
              skipUnchangedContent: true
            }
          )
        : [];
    const pendingKokDimensions =
      remoteData.kokurikulerDimensions !== undefined
        ? getUnsyncedLocalRecords(
            localDb.kokurikulerDimensions || [],
            remoteData.kokurikulerDimensions,
            { preserveLocalOnlyIf: (d) => Boolean(d.updatedAt), skipUnchangedContent: true }
          )
        : hasPendingMasterCollection('kokurikuler_dimensions')
        ? (localDb.kokurikulerDimensions || []).filter((d) => d && Boolean(d.updatedAt))
        : [];
    const pendingKokThemes =
      remoteData.kokurikulerThemes !== undefined
        ? getUnsyncedLocalRecords(localDb.kokurikulerThemes || [], remoteData.kokurikulerThemes, {
            preserveLocalOnlyIf: (t) => Boolean(t.updatedAt),
            skipUnchangedContent: true
          })
        : hasPendingMasterCollection('kokurikuler_themes')
        ? (localDb.kokurikulerThemes || []).filter((t) => t && Boolean(t.updatedAt))
        : [];
    const pendingKokGroups =
      remoteData.kokurikulerGroups !== undefined
        ? getUnsyncedLocalRecords(
            scopeIncremental(localDb.kokurikulerGroups || []),
            remoteData.kokurikulerGroups,
            {
              isDeleted: (id) => isEntityDeleted('kokurikulerGroups', id),
              skipUnchangedContent: true
            }
          )
        : [];
    const pendingKokActivities =
      remoteData.kokurikulerActivities !== undefined
        ? getUnsyncedLocalRecords(
            scopeIncremental(localDb.kokurikulerActivities || []),
            remoteData.kokurikulerActivities,
            {
              isDeleted: (id) => isEntityDeleted('kokurikulerActivities', id),
              skipUnchangedContent: true
            }
          )
        : [];
    const pendingKokScores =
      remoteData.kokurikulerScores !== undefined
        ? getUnsyncedLocalRecords(
            scopeIncremental(localDb.kokurikulerScores || []),
            remoteData.kokurikulerScores,
            {
              scoresClearedAt: effectiveClearedAt,
              skipUnchangedContent: true
            }
          )
        : [];
    const pendingKokDescs =
      remoteData.kokurikulerDescriptions !== undefined
        ? getUnsyncedLocalRecords(
            scopeIncremental(localDb.kokurikulerDescriptions || []),
            remoteData.kokurikulerDescriptions,
            { scoresClearedAt: effectiveClearedAt, skipUnchangedContent: true }
          )
        : [];

    let pushed = 0;

    // 0. Sync any queued tombstones & pending doc deletions first
    const deletedSynced = await syncPendingTombstonesAndDeletesDirect();
    pushed += deletedSynced;

    // 1. Sync pending school profile & master collections
    let masterChanged = false;
    const localSchoolTs = localDb.schoolProfile?.updatedAt
      ? new Date(localDb.schoolProfile.updatedAt).getTime()
      : 0;
    const remoteSchoolTs = remoteData.schoolProfile?.updatedAt
      ? new Date(remoteData.schoolProfile.updatedAt).getTime()
      : 0;
    const schoolContentDiffers =
      remoteData.schoolProfile !== undefined
        ? hasRecordContentChanged(remoteData.schoolProfile, localDb.schoolProfile)
        : false;
    if (
      hasPendingMasterCollection('schools') ||
      (schoolContentDiffers && localSchoolTs > 0 && localSchoolTs > remoteSchoolTs)
    ) {
      const res = await surgicalSync('schools', 'smpn1rangsang', localDb.schoolProfile);
      if (res.success) {
        pushed += 1;
        clearPendingMasterCollection('schools');
        masterChanged = true;
      }
    }

    const pushMasterList = async <T extends { id: string; updatedAt?: string }>(
      collName: string,
      localList: T[],
      remoteList: T[] | undefined,
      options?: { isDeleted?: (id: string) => boolean }
    ) => {
      const pendingItems =
        remoteList !== undefined
          ? getUnsyncedLocalRecords(localList, remoteList, {
              isDeleted: options?.isDeleted || ((id) => isEntityDeleted(collName, id)),
              preserveLocalOnlyIf: (item) =>
                hasPendingMasterCollection(collName) || Boolean(item?.updatedAt),
              skipUnchangedContent: true
            })
          : hasPendingMasterCollection(collName)
          ? localList.filter(
              (item) =>
                item &&
                item.id &&
                !(options?.isDeleted ? options.isDeleted(item.id) : isEntityDeleted(collName, item.id)) &&
                (Boolean(item.updatedAt) ||
                  collName === 'curricula' ||
                  collName === 'academic_years' ||
                  collName === 'student_mutations' ||
                  collName === 'student_achievements' ||
                  collName === 'kokurikuler_projects')
            )
          : [];
      if (pendingItems.length > 0) {
        const res = await saveBatchToFirestoreDirect(collName, pendingItems);
        if (res.success) {
          pushed += res.count || pendingItems.length;
          clearPendingMasterCollection(collName);
          masterChanged = true;
          if (collName === 'users') {
            const publicProfiles = pendingItems.map((u) => sanitizeUserForPublicProfile(u as unknown as User));
            await saveBatchToFirestoreDirect('user_profiles', publicProfiles).catch(() => {});
          }
        }
      } else if (hasPendingMasterCollection(collName)) {
        clearPendingMasterCollection(collName);
      }
    };

    await pushMasterList('students', localDb.students || [], remoteData.students);
    await pushMasterList('teachers', localDb.teachers || [], remoteData.teachers);
    await pushMasterList('classrooms', localDb.classrooms || [], remoteData.classrooms);
    await pushMasterList('subjects', localDb.subjects || [], remoteData.subjects);
    await pushMasterList('curricula', localDb.curricula || [], remoteData.curricula);
    await pushMasterList(
      'teaching_assignments',
      localDb.teachingAssignments || [],
      remoteData.teachingAssignments
    );
    await pushMasterList('users', localDb.users || [], remoteData.users);
    await pushMasterList('academic_years', localDb.academicYears || [], remoteData.academicYears);
    await pushMasterList('student_mutations', localDb.studentMutations || [], remoteData.studentMutations);
    await pushMasterList('student_achievements', localDb.studentAchievements || [], remoteData.studentAchievements);
    await pushMasterList('kokurikuler_projects', localDb.kokurikulerProjects || [], remoteData.kokurikulerProjects);

    if (hasPendingMasterCollection('description_bank') && Array.isArray(localDb.descriptionBank)) {
      const res = await saveDescriptionBankDirect(localDb.descriptionBank, currentUser?.name);
      if (res.success) {
        pushed += 1;
        clearPendingMasterCollection('description_bank');
        masterChanged = true;
      }
    }

    const localPolicyTs = localDb.assessmentPolicy?.updatedAt
      ? new Date(localDb.assessmentPolicy.updatedAt).getTime()
      : 0;
    const remotePolicyTs = remoteData.assessmentPolicy?.updatedAt
      ? new Date(remoteData.assessmentPolicy.updatedAt).getTime()
      : 0;
    const policyContentDiffers =
      localDb.assessmentPolicy && remoteData.assessmentPolicy !== undefined
        ? hasRecordContentChanged(remoteData.assessmentPolicy, localDb.assessmentPolicy)
        : false;
    if (
      localDb.assessmentPolicy &&
      (hasPendingMasterCollection('assessment_policy') ||
        (policyContentDiffers && localPolicyTs > 0 && localPolicyTs > remotePolicyTs))
    ) {
      const res = await saveAssessmentPolicyDirect(localDb.assessmentPolicy);
      if (res.success) {
        pushed += 1;
        clearPendingMasterCollection('assessment_policy');
      }
    }

    if (pendingObjectives.length > 0) {
      const res = await saveBatchToFirestoreDirect('assessments', pendingObjectives);
      if (res.success) pushed += res.count || pendingObjectives.length;
    }
    if (pendingChapters.length > 0) {
      const res = await saveBatchToFirestoreDirect('summative_chapters', pendingChapters);
      if (res.success) pushed += res.count || pendingChapters.length;
    }
    if (pendingPlans.length > 0) {
      const res = await saveBatchToFirestoreDirect('summative_plans', pendingPlans);
      if (res.success) pushed += res.count || pendingPlans.length;
    }
    if (pendingScores.length > 0) {
      const res = await saveScoresToFirestoreDirect(pendingScores);
      if (res.success) pushed += res.count || pendingScores.length;
    }
    if (pendingFormatives.length > 0) {
      const res = await saveBatchToFirestoreDirect('formative_assessments', pendingFormatives);
      if (res.success) pushed += res.count || pendingFormatives.length;
    }
    if (pendingSummatives.length > 0) {
      const res = await saveBatchToFirestoreDirect('summative_assessments', pendingSummatives);
      if (res.success) pushed += res.count || pendingSummatives.length;
    }
    for (const rec of pendingDaily) {
      const res = await saveDailyAssessmentRecordDirect(rec);
      if (res.success) pushed += 1;
    }
    if (pendingAttendance.length > 0) {
      const res = await saveBatchToFirestoreDirect('attendance', pendingAttendance);
      if (res.success) pushed += res.count || pendingAttendance.length;
    }
    if (pendingHomeroomNotes.length > 0) {
      const res = await saveBatchToFirestoreDirect('homeroom_notes', pendingHomeroomNotes);
      if (res.success) pushed += res.count || pendingHomeroomNotes.length;
    }
    if (pendingExtracurriculars.length > 0) {
      const res = await saveBatchToFirestoreDirect('extracurriculars', pendingExtracurriculars);
      if (res.success) {
        pushed += res.count || pendingExtracurriculars.length;
        clearPendingMasterCollection('extracurriculars');
        masterChanged = true;
      }
    }
    if (pendingStudentExtracurriculars.length > 0) {
      const res = await saveBatchToFirestoreDirect(
        'student_extracurriculars',
        pendingStudentExtracurriculars
      );
      if (res.success) pushed += res.count || pendingStudentExtracurriculars.length;
    }
    if (pendingKokDimensions.length > 0) {
      const res = await saveBatchToFirestoreDirect('kokurikuler_dimensions', pendingKokDimensions);
      if (res.success) {
        pushed += res.count || pendingKokDimensions.length;
        clearPendingMasterCollection('kokurikuler_dimensions');
        masterChanged = true;
      }
    }
    if (pendingKokThemes.length > 0) {
      const sanitizedThemes = pendingKokThemes.map((t) => ({
        id: t.id,
        name: t.name,
        ...(t.description ? { description: t.description } : {}),
        isActive: t.isActive
      }));
      const res = await saveBatchToFirestoreDirect('kokurikuler_themes', sanitizedThemes);
      if (res.success) {
        pushed += res.count || pendingKokThemes.length;
        clearPendingMasterCollection('kokurikuler_themes');
        masterChanged = true;
      }
    }
    if (pendingKokGroups.length > 0) {
      const res = await saveBatchToFirestoreDirect('kokurikuler_groups', pendingKokGroups);
      if (res.success) pushed += res.count || pendingKokGroups.length;
    }
    if (pendingKokActivities.length > 0) {
      const res = await saveBatchToFirestoreDirect('kokurikuler_activities', pendingKokActivities);
      if (res.success) pushed += res.count || pendingKokActivities.length;
    }
    if (pendingKokScores.length > 0) {
      const res = await saveKokurikulerScoresDirect(pendingKokScores);
      if (res.success) pushed += res.count;
    }
    if (pendingKokDescs.length > 0) {
      const res = await saveKokurikulerDescriptionsDirect(pendingKokDescs);
      if (res.success) pushed += res.count;
    }
    if (masterChanged) {
      bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
    }
    return pushed;
  };

  const handleManualSyncToCloud = async () => {
    try {
      setCloudSyncState((prev) => ({
        ...prev,
        status: 'syncing',
        message: 'Memeriksa koneksi & menyinkronkan perubahan lokal ke Cloud...'
      }));
      const conn = await testFirestoreConnection(false);
      if (!conn.success && !conn.readAvailable) {
        const cached = await fetchFromFirestoreCacheOnly();
        if (
          cached &&
          (cached.scores?.length || cached.formativeAssessments?.length || cached.summativeAssessments?.length)
        ) {
          const merged = mergeRemoteDatabaseSafely(dbRef.current, cached);
          dbRef.current = merged;
          setDb(merged);
          saveDatabase(merged);
          pushAlert(
            'success',
            `Berhasil memulihkan ${merged.scores.length} data nilai dari cache Cloud lokal.`
          );
          return;
        }
        pushAlert(
          'warning',
          conn.message || 'Belum dapat terhubung ke Cloud. Seluruh nilai tetap tersimpan aman di browser.'
        );
        return;
      }

      // 1. Flush ONLY exact locally changed/deleted items first — zero full reads or untouched writes
      let seenOpBeforeFlush: string | null = null;
      let seenMasterBeforeFlush: string | null = null;
      try {
        seenOpBeforeFlush = localStorage.getItem('erapor_operational_version_seen_v1');
        seenMasterBeforeFlush = localStorage.getItem('erapor_master_version_seen_v1');
      } catch {}

      let flushedCount = 0;
      if (!conn.writeQuotaExceeded && hasPendingLocalSyncChanges()) {
        const flushRes = await flushPendingLocalChangesDirect(
          dbRef.current,
          currentUser || undefined
        );
        flushedCount = flushRes.count || 0;
      }

      if (
        !conn.writeQuotaExceeded &&
        currentUser?.role === 'admin' &&
        (authContext?.verificationStatus === 'verified_google' || authContext?.verificationStatus === 'verified_password')
      ) {
        const bindRes = await syncAuthUidBindingsDirect(dbRef.current.users, currentUser, {
          provisionMissingPasswords: true,
          teachers: dbRef.current.teachers
        }).catch(() => null);
        if (bindRes && bindRes.newlyBoundCount > 0) {
          updateDbAndSave((prev) => ({ ...prev, users: bindRes.updatedUsers }), true);
        }
      }

      // If no other user changed Cloud remotely before our own flush, align appState timestamps with our own flush
      let effectiveAppState = conn.appState ? { ...conn.appState } : undefined;
      if (flushedCount > 0 && effectiveAppState) {
        try {
          if (
            seenOpBeforeFlush &&
            effectiveAppState.lastUpdated &&
            seenOpBeforeFlush === String(effectiveAppState.lastUpdated).trim()
          ) {
            const newOpVer = localStorage.getItem('erapor_operational_version_seen_v1');
            if (newOpVer) effectiveAppState.lastUpdated = newOpVer;
          }
          if (
            seenMasterBeforeFlush &&
            effectiveAppState.masterUpdatedAt &&
            seenMasterBeforeFlush === String(effectiveAppState.masterUpdatedAt).trim()
          ) {
            const newMasterVer = localStorage.getItem('erapor_master_version_seen_v1');
            if (newMasterVer) effectiveAppState.masterUpdatedAt = newMasterVer;
          }
        } catch {}
      }

      // 2. Pull only incremental/updated Cloud records using local cache + cursor (never force full 34-collection scan)
      const currentSnapshot = dbRef.current;
      let hasSeenMasterSync = false;
      let hasSeenOperationalSync = false;
      try {
        hasSeenMasterSync = Boolean(
          localStorage.getItem('erapor_master_synced_at_ms_v1') ||
            localStorage.getItem('erapor_master_version_seen_v1')
        );
        hasSeenOperationalSync = Boolean(
          localStorage.getItem('erapor_operational_synced_at_ms_v1') ||
            localStorage.getItem('erapor_operational_version_seen_v1')
        );
      } catch {}
      const hasLocalMasterData =
        currentSnapshot.students.length > 0 &&
        currentSnapshot.teachers.length > 0 &&
        currentSnapshot.classrooms.length > 0 &&
        currentSnapshot.subjects.length > 0 &&
        currentSnapshot.users.length > 0 &&
        ((currentSnapshot.teachingAssignments?.length || 0) > 0 || hasSeenMasterSync);
      const hasLocalOperationalData =
        isScoresClearedLocally() ||
        hasSeenOperationalSync ||
        currentSnapshot.scores.length > 0 ||
        currentSnapshot.formativeAssessments.length > 0 ||
        currentSnapshot.summativeAssessments.length > 0 ||
        (currentSnapshot.dailyAssessments?.length || 0) > 0 ||
        currentSnapshot.learningObjectives.length > 0;

      const fetchRes = await fetchFromFirestoreDetailed(false, {
        appState: effectiveAppState,
        hasLocalMasterData,
        hasLocalOperationalData,
        activeAcademicYear: currentSnapshot.schoolProfile.activeAcademicYear,
        activeSemester: currentSnapshot.schoolProfile.activeSemester
      });
      const currentLocal = dbRef.current;

      if (fetchRes.status === 'success' && fetchRes.data) {
        if (fetchRes.skippedUpToDate) {
          if (!isReadQuotaExhaustedNow()) {
            startRealtimeSync();
          }
          pushAlert(
            'success',
            flushedCount > 0
              ? `Sinkronisasi hemat kuota berhasil: ${flushedCount} perubahan lokal dikirim ke Cloud & data Cloud sudah selaras.`
              : `Data sudah selaras dengan Cloud (${currentLocal.scores.length} catatan nilai).`
          );
          return;
        }

        const remoteData = fetchRes.data;
        const merged = mergeRemoteDatabaseSafely(currentLocal, remoteData);
        dbRef.current = merged;
        setDb(merged);
        saveDatabase(merged);

        if (conn.writeQuotaExceeded) {
          pushAlert(
            'success',
            `Berhasil memuat pembaruan nilai dari Cloud. Simpanan baru tetap aman di browser hingga kuota tulis reset (~15.00 WIB).`
          );
          return;
        }

        const deltaPushed = fetchRes.fromCache
          ? 0
          : await pushUnsyncedScoreDeltas(currentLocal, remoteData, {
              incrementalOperational: fetchRes.incrementalOperational,
              incrementalSinceIso: fetchRes.incrementalSinceIso
            });
        const totalPushed = flushedCount + deltaPushed;
        if (!fetchRes.fromCache && !isReadQuotaExhaustedNow()) {
          startRealtimeSync();
        }
        pushAlert(
          'success',
          fetchRes.fromCache
            ? `Data dipulihkan dari cache lokal (${merged.scores.length} catatan nilai).`
            : totalPushed > 0
            ? `Sinkronisasi berhasil: ${totalPushed} perubahan lokal dikirim ke Cloud & pembaruan Cloud dimuat.`
            : `Sinkronisasi berhasil: ${merged.scores.length} catatan nilai sudah selaras dengan Cloud.`
        );
      } else if (fetchRes.status === 'empty') {
        if (!conn.writeQuotaExceeded) {
          await syncAllToFirestore(currentLocal, currentUser || undefined);
          startRealtimeSync();
          pushAlert('success', 'Data berhasil diunggah ke Cloud Firestore.');
        } else {
          pushAlert(
            'warning',
            'Database Cloud belum terisi dan kuota tulis harian sedang mencapai batas. Data lokal tetap aman.'
          );
        }
      } else {
        pushAlert(
          'warning',
          fetchRes.message || 'Sinkronisasi tertunda. Nilai tetap tersimpan aman di browser.'
        );
      }
    } catch (err: any) {
      console.error('Manual sync failed:', err);
      const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      setCloudSyncState((prev) =>
        prev.status === 'syncing'
          ? {
              ...prev,
              status: isQuotaExhaustedNow() ? 'quota_exceeded' : browserOnline ? 'error' : 'offline',
              isOnline: browserOnline,
              message: err?.message || 'Sinkronisasi tertunda; data aman di browser.'
            }
          : prev
      );
      pushAlert('warning', 'Sinkronisasi tertunda. Seluruh data tetap tersimpan aman di browser.');
    } finally {
      setCloudSyncState((prev) =>
        prev.status === 'syncing'
          ? {
              ...prev,
              status: isQuotaExhaustedNow() ? 'quota_exceeded' : navigator.onLine ? 'connected' : 'offline',
              isOnline: navigator.onLine
            }
          : prev
      );
    }
  };

  const handleReconnect = async () => {
    await reconnectToCloud();
    await handleManualSyncToCloud();
  };

  const handleVerifyCloudWithGoogle = async (): Promise<{ success: boolean; error?: string }> => {
    const res = await verifyAdminGoogleSessionForCloud(
      dbRef.current.users,
      currentUser || effectiveUser
    );
    if (!res.success || !res.user) {
      if (res.error) {
        pushAlert('error', res.error);
      }
      return { success: false, error: res.error };
    }

    setCurrentUser(res.user);
    setAuthContext(res.authContext || getSavedAuthSessionContext());

    // Update Admin firebaseUid locally
    updateDbAndSave((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === res.user!.id
          ? {
              ...u,
              firebaseUid: res.user!.firebaseUid,
              authVerificationStatus: 'verified_google'
            }
          : u
      )
    }), true);

    await reconnectToCloud();

    const bindRes = await syncAuthUidBindingsDirect(dbRef.current.users, res.user, {
      provisionMissingPasswords: true,
      teachers: dbRef.current.teachers
    }).catch(() => null);

    if (bindRes && bindRes.newlyBoundCount > 0) {
      updateDbAndSave((prev) => ({
        ...prev,
        users: bindRes.updatedUsers
      }), true);
    }

    const conn = await testFirestoreConnection(true);
    if (conn.success) {
      if (hasPendingLocalSyncChanges() && !conn.writeQuotaExceeded) {
        await flushPendingLocalChangesDirect(dbRef.current, res.user).catch(() => {});
      }
      if (!isReadQuotaExhaustedNow()) {
        startRealtimeSync();
      }
      pushAlert(
        'success',
        `Sesi Cloud Google terverifikasi (${bindRes?.syncedCount || 1} binding akses aktif disinkronkan) dan koneksi Firestore terhubung.`
      );
      return { success: true };
    }

    pushAlert('warning', conn.message || 'Autentikasi Google berhasil, namun koneksi Firestore belum merespons.');
    return { success: false, error: conn.message };
  };

  // Handlers for School Profile
  const handleSaveSchool = (updated: SchoolProfile) => {
    const stamped: SchoolProfile = {
      ...updated,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || updated.updatedBy
    };
    markPendingMasterCollection('schools');
    updateDbAndSave(
      (prev) => ({ ...prev, schoolProfile: stamped }),
      false,
      { collection: 'schools', id: 'smpn1rangsang', data: stamped }
    );
    bumpCloudAppStateMeta({ schoolUpdated: true, updatedBy: currentUser?.name });
    logActivity(currentUser, 'Ubah Profil Sekolah', 'Memperbarui informasi identitas satuan pendidikan.');
  };

  // Handlers for Teachers
  const handleSaveTeacher = (teacher: Teacher) => {
    const nowIso = new Date().toISOString();
    const stampedTeacher: Teacher = { ...teacher, updatedAt: nowIso };
    removeDeletedEntityId('teachers', stampedTeacher.id);
    markPendingMasterCollection('teachers');
    let classroomsChanged = false;
    const changedClassroomsForSync: Classroom[] = [];
    updateDbAndSave((prev) => {
      const idx = prev.teachers.findIndex((t) => t.id === stampedTeacher.id);
      let newTeachers = [...prev.teachers];
      if (idx >= 0) {
        newTeachers[idx] = stampedTeacher;
      } else {
        newTeachers.push(stampedTeacher);
      }

      // Sync homeroom class assignment in classrooms if applicable
      let updatedClassrooms = [...prev.classrooms];
      if (stampedTeacher.isHomeroom && stampedTeacher.homeroomClassId) {
        updatedClassrooms = updatedClassrooms.map((c) => {
          if (c.id === stampedTeacher.homeroomClassId) {
            classroomsChanged = true;
            const nextCls = { ...c, homeroomTeacherId: stampedTeacher.id, updatedAt: nowIso };
            changedClassroomsForSync.push(nextCls);
            return nextCls;
          }
          if (c.homeroomTeacherId === stampedTeacher.id && c.id !== stampedTeacher.homeroomClassId) {
            classroomsChanged = true;
            const nextCls = { ...c, homeroomTeacherId: '', updatedAt: nowIso };
            changedClassroomsForSync.push(nextCls);
            return nextCls;
          }
          return c;
        });
      } else if (!stampedTeacher.isHomeroom) {
        updatedClassrooms = updatedClassrooms.map((c) => {
          if (c.homeroomTeacherId === stampedTeacher.id) {
            classroomsChanged = true;
            const nextCls = { ...c, homeroomTeacherId: '', updatedAt: nowIso };
            changedClassroomsForSync.push(nextCls);
            return nextCls;
          }
          return c;
        });
      }

      return syncUsersWithTeachers({ ...prev, teachers: newTeachers, classrooms: updatedClassrooms });
    }, false, { collection: 'teachers', id: stampedTeacher.id, data: stampedTeacher });
    if (classroomsChanged && changedClassroomsForSync.length > 0) {
      markPendingMasterCollection('classrooms');
      saveBatchToFirestoreDirect('classrooms', changedClassroomsForSync)
        .then((res) => {
          if (res.success) clearPendingMasterCollection('classrooms');
        })
        .catch(() => {});
    }
    bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
    logActivity(currentUser, 'Simpan Guru', `Menyimpan data guru: ${stampedTeacher.name}`);
  };

  const handleDeleteTeacher = async (teacherId: string) => {
    addDeletedEntityId('teachers', teacherId);
    const teacherToDelete = db.teachers.find((t) => t.id === teacherId);
    
    // Find associated user accounts (by teacherId, nip, or name matching)
    const usersToDelete = db.users.filter(
      (u) =>
        u.teacherId === teacherId ||
        (teacherToDelete && u.nip && u.nip === teacherToDelete.nip) ||
        (teacherToDelete && u.name && u.name.toLowerCase().trim() === teacherToDelete.name.toLowerCase().trim())
    );

    // Record tombstones and delete associated user documents from Firestore immediately
    usersToDelete.forEach((u) => {
      addDeletedEntityId('users', u.id);
      deleteDocFromFirestore('users', u.id).catch(() => {});
    });

    // Check if the currently logged-in user is the one being deleted
    const isCurrentDeleted = currentUser ? (
      currentUser.teacherId === teacherId ||
      usersToDelete.some((u) => u.id === currentUser.id) ||
      (teacherToDelete && currentUser.nip && currentUser.nip === teacherToDelete.nip) ||
      (teacherToDelete && currentUser.name.toLowerCase().trim() === teacherToDelete.name.toLowerCase().trim())
    ) : false;

    if (isCurrentDeleted) {
      const fallbackAdmin = db.users.find((u) => u.role === 'admin' && !usersToDelete.some((del) => del.id === u.id)) || {
        id: 'usr-admin-1',
        username: 'admin',
        name: 'Administrator Rapor',
        role: 'admin',
        isActive: true
      };
      setCurrentUser(fallbackAdmin as User);
    }

    const assignmentsToDelete = (db.teachingAssignments || []).filter((ta) => ta.teacherId === teacherId);
    assignmentsToDelete.forEach((ta) => {
      addDeletedEntityId('teaching_assignments', ta.id);
      deleteDocFromFirestore('teaching_assignments', ta.id).catch(() => {});
    });

    // Update local state and persist to localStorage
    updateDbAndSave((prev) =>
      syncUsersWithTeachers({
        ...prev,
        teachers: prev.teachers.filter((t) => t.id !== teacherId),
        teachingAssignments: (prev.teachingAssignments || []).filter((ta) => ta.teacherId !== teacherId),
        users: prev.users.filter((u) => !usersToDelete.some((del) => del.id === u.id))
      }),
      true
    );

    // Explicitly delete teacher from Cloud Firestore
    await deleteDocFromFirestore('teachers', teacherId);
    bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
    logActivity(currentUser, 'Hapus Guru & Hak Akses', `Menghapus guru ${teacherToDelete?.name || teacherId} dan seluruh akun hak akses terkait.`);
  };

  // Handlers for Students
  const handleSaveStudent = (student: Student) => {
    let studentToSave = student;
    if (effectiveUser.role === 'walikelas') {
      const authorizedClassId = effectiveUser.classId || homeroomClass?.id;
      const existingStudent = db.students.find((s) => s.id === student.id);
      if (!existingStudent || !authorizedClassId || existingStudent.classId !== authorizedClassId) {
        pushAlert(
          'error',
          'Akses ditolak: Wali Kelas hanya dapat mengedit data siswa di kelas perwaliannya.'
        );
        return;
      }
      // Preserve rombel & status when edited by Wali Kelas
      studentToSave = {
        ...student,
        classId: existingStudent.classId,
        status: existingStudent.status
      };
    } else if (effectiveUser.role !== 'admin') {
      pushAlert('error', 'Akses ditolak: Anda tidak memiliki hak akses untuk mengubah data siswa.');
      return;
    }

    const cleanNisn = (studentToSave.nisn || '').replace(/\s+/g, '').trim();
    if (cleanNisn) {
      const duplicate = findDuplicateNisnStudent(
        cleanNisn,
        db.students,
        db.classrooms,
        studentToSave.id
      );
      if (duplicate) {
        pushAlert(
          'error',
          `NISN ${cleanNisn} sudah terdaftar atas nama ${duplicate.student.name} (${duplicate.classLabel}). Penyimpanan ganda dicegah.`
        );
        return;
      }
    }

    const stampedStudent: Student = {
      ...studentToSave,
      updatedAt: new Date().toISOString()
    };

    removeDeletedEntityId('students', stampedStudent.id);
    markPendingMasterCollection('students');
    updateDbAndSave((prev) => {
      const idx = prev.students.findIndex((s) => s.id === stampedStudent.id);
      let newStudents = [...prev.students];
      if (idx >= 0) {
        newStudents[idx] = stampedStudent;
      } else {
        newStudents.push(stampedStudent);
      }
      return { ...prev, students: newStudents };
    }, false, { collection: 'students', id: stampedStudent.id, data: stampedStudent });
    bumpCloudAppStateMeta({
      masterUpdated: true,
      collections: ['students'],
      updatedBy: currentUser?.name
    });
    logActivity(
      currentUser,
      'Simpan Siswa',
      `Menyimpan data peserta didik: ${stampedStudent.name}${effectiveUser.role === 'walikelas' ? ' (oleh Wali Kelas)' : ''}`
    );
  };

  const handleDeleteStudent = async (studentId: string) => {
    if (effectiveUser.role !== 'admin') {
      pushAlert('error', 'Akses ditolak: Hanya Administrator yang dapat menghapus data siswa.');
      return;
    }
    addDeletedEntityId('students', studentId);
    updateDbAndSave((prev) => ({
      ...prev,
      students: prev.students.filter((s) => s.id !== studentId),
      scores: prev.scores.filter((sc) => sc.studentId !== studentId)
    }), true);
    await deleteDocFromFirestore('students', studentId);
    bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
    logActivity(currentUser, 'Hapus Siswa', `Menghapus data siswa ID: ${studentId}`);
  };

  const handleImportStudents = (newStudents: Student[]) => {
    const nowIso = new Date().toISOString();
    const stampedStudents = newStudents.map((s) => ({ ...s, updatedAt: nowIso }));
    stampedStudents.forEach((s) => removeDeletedEntityId('students', s.id));
    markPendingMasterCollection('students');
    updateDbAndSave(
      (prev) => ({
        ...prev,
        students: [...prev.students, ...stampedStudents]
      }),
      true
    );
    saveBatchToFirestoreDirect('students', stampedStudents)
      .then((res) => {
        if (res.success) {
          clearPendingMasterCollection('students');
          bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
        }
      })
      .catch(() => {});
    logActivity(currentUser, 'Impor Siswa Dapodik', `Berhasil mengimpor ${stampedStudents.length} siswa baru.`);
  };

  const handleBatchUpdateStudents = (updatedStudents: Student[], scopeLabel: string = 'Data Siswa') => {
    if (effectiveUser.role !== 'admin') {
      pushAlert('error', 'Akses ditolak: Hanya Administrator yang dapat memperbarui data siswa secara massal.');
      return;
    }
    if (!updatedStudents || updatedStudents.length === 0) return;

    const nowIso = new Date().toISOString();
    const updateMap = new Map<string, Student>();
    updatedStudents.forEach((s) => {
      updateMap.set(s.id, { ...s, updatedAt: nowIso });
    });

    const changedForCloud: Student[] = [];
    markPendingMasterCollection('students');
    updateDbAndSave(
      (prev) => ({
        ...prev,
        students: prev.students.map((existing) => {
          const next = updateMap.get(existing.id);
          if (!next) return existing;
          changedForCloud.push(next);
          return next;
        })
      }),
      true
    );

    if (changedForCloud.length > 0) {
      saveBatchToFirestoreDirect('students', changedForCloud)
        .then((res) => {
          if (res.success) {
            clearPendingMasterCollection('students');
            bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
          }
        })
        .catch(() => {});
      logActivity(
        currentUser,
        `Perbarui Massal (${scopeLabel})`,
        `Memperbarui ${changedForCloud.length} data siswa yang sudah ada tanpa membuat duplikat.`
      );
    }
  };

  // Handlers for Classrooms
  const handleSaveClassroom = (classroom: Classroom) => {
    const stamped: Classroom = { ...classroom, updatedAt: new Date().toISOString() };
    removeDeletedEntityId('classrooms', stamped.id);
    markPendingMasterCollection('classrooms');
    updateDbAndSave((prev) => {
      const idx = prev.classrooms.findIndex((c) => c.id === stamped.id);
      let newCls = [...prev.classrooms];
      if (idx >= 0) {
        newCls[idx] = stamped;
      } else {
        newCls.push(stamped);
      }
      return { ...prev, classrooms: sortClassrooms(newCls) };
    }, false, { collection: 'classrooms', id: stamped.id, data: stamped });
    bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
    logActivity(currentUser, 'Simpan Rombel', `Menyimpan rombel: ${stamped.name}`);
  };

  const handleDeleteClassroom = async (classroomId: string) => {
    addDeletedEntityId('classrooms', classroomId);
    updateDbAndSave((prev) => ({
      ...prev,
      classrooms: prev.classrooms.filter((c) => c.id !== classroomId)
    }), true);
    await deleteDocFromFirestore('classrooms', classroomId);
    bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
    logActivity(currentUser, 'Hapus Rombel', `Menghapus rombel ID: ${classroomId}`);
  };

  // Handlers for Subjects
  const handleSaveSubject = (subject: Subject) => {
    const stamped: Subject = { ...subject, updatedAt: new Date().toISOString() };
    removeDeletedEntityId('subjects', stamped.id);
    markPendingMasterCollection('subjects');
    updateDbAndSave((prev) => {
      const idx = prev.subjects.findIndex((s) => s.id === stamped.id);
      let newSubs = [...prev.subjects];
      if (idx >= 0) {
        newSubs[idx] = stamped;
      } else {
        newSubs.push(stamped);
      }
      return { ...prev, subjects: newSubs };
    }, false, { collection: 'subjects', id: stamped.id, data: stamped });
    bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
    logActivity(currentUser, 'Simpan Mapel', `Menyimpan mata pelajaran: ${stamped.name}`);
  };

  const handleDeleteSubject = async (subjectId: string) => {
    addDeletedEntityId('subjects', subjectId);
    updateDbAndSave((prev) => ({
      ...prev,
      subjects: prev.subjects.filter((s) => s.id !== subjectId)
    }), true);
    await deleteDocFromFirestore('subjects', subjectId);
    bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
    logActivity(currentUser, 'Hapus Mapel', `Menghapus mapel ID: ${subjectId}`);
  };

  // Handlers for Curricula
  const handleSaveCurricula = (curricula: Curriculum[]) => {
    const nowIso = new Date().toISOString();
    const stampedCurricula = curricula.map((c) => ({ ...c, updatedAt: nowIso }));
    markPendingMasterCollection('curricula');
    updateDbAndSave((prev) => ({ ...prev, curricula: stampedCurricula }), true);
    saveBatchToFirestoreDirect('curricula', stampedCurricula)
      .then((res) => {
        if (res.success) {
          clearPendingMasterCollection('curricula');
          bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
        }
      })
      .catch(() => {});
    logActivity(currentUser, 'Ubah Kurikulum', 'Memperbarui konfigurasi bobot nilai & kriteria kurikulum.');
  };

  // Handlers for Learning Objectives (TP)
  const handleSaveObjective = (obj: LearningObjective): { success: boolean; error?: string } => {
    const authRes = authorizeSubjectAssessmentWrite({
      user: effectiveUser,
      subjectId: obj.subjectId,
      classId: obj.classId,
      academicYear: obj.academicYear || db.schoolProfile.activeAcademicYear,
      semester: obj.semester,
      teachers: db.teachers,
      teachingAssignments: db.teachingAssignments,
      assessmentPolicy: db.assessmentPolicy,
      authContext
    });
    if (!authRes.allowed) {
      const msg = authRes.reason || 'Akses ditolak untuk menyimpan Tujuan Pembelajaran.';
      pushAlert('error', msg);
      return { success: false, error: msg };
    }

    removeDeletedEntityId('assessments', obj.id);
    removeDeletedEntityId('learningObjectives', obj.id);
    const enrichedObj: LearningObjective = {
      ...obj,
      teacherId: authRes.resolvedTeacherId || obj.teacherId,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || obj.updatedBy
    };

    updateDbAndSave(
      (prev) => {
        const idx = prev.learningObjectives.findIndex((o) => o.id === enrichedObj.id);
        const newObjectives = [...prev.learningObjectives];
        if (idx >= 0) {
          newObjectives[idx] = enrichedObj;
        } else {
          newObjectives.push(enrichedObj);
        }
        return { ...prev, learningObjectives: newObjectives };
      },
      true
    );

    setLastSaveStatus({
      success: false,
      savedToServer: false,
      status: 'SAVING',
      message: `MENYIMPAN TP ${obj.code} ke server Firestore...`
    });
    surgicalSync('assessments', enrichedObj.id, enrichedObj).then((syncRes) => {
      if (syncRes.success) {
        setLastSaveStatus({
          success: true,
          savedToServer: true,
          status: 'SAVED_SERVER',
          count: 1,
          message: `TP ${enrichedObj.code} BERHASIL TERSIMPAN DI SERVER.`,
          timestamp: new Date().toISOString()
        });
      } else {
        const status = syncRes.quotaExceeded ? 'LOCAL_ONLY_QUOTA' : 'FAILED_SERVER';
        setLastSaveStatus({
          success: false,
          savedToServer: false,
          status,
          quotaExceeded: syncRes.quotaExceeded,
          message: syncRes.error || 'Gagal menyimpan TP ke server Firestore.',
          error: syncRes.error
        });
      }
    });

    logActivity(currentUser, 'Simpan TP', `Menyimpan Tujuan Pembelajaran: ${obj.code}`);
    return { success: true };
  };

  const handleDeleteObjective = async (
    objId: string,
    options?: { force?: boolean }
  ): Promise<{ success: boolean; error?: string }> => {
    const targetTp = db.learningObjectives.find((o) => o.id === objId);
    if (targetTp) {
      const authRes = authorizeSubjectAssessmentWrite({
        user: effectiveUser,
        subjectId: targetTp.subjectId,
        classId: targetTp.classId,
        academicYear: targetTp.academicYear || db.schoolProfile.activeAcademicYear,
        semester: targetTp.semester,
        teachers: db.teachers,
        teachingAssignments: db.teachingAssignments,
        assessmentPolicy: db.assessmentPolicy,
        authContext
      });
      if (!authRes.allowed) {
        const msg = authRes.reason || 'Akses ditolak untuk menghapus TP.';
        pushAlert('error', msg);
        return { success: false, error: msg };
      }
    }

    const usage = checkLearningObjectiveInUse({
      tpId: objId,
      learningChapters: db.learningChapters,
      summativePlans: db.summativePlans,
      formativeAssessments: db.formativeAssessments,
      summativeAssessments: db.summativeAssessments,
      scores: db.scores
    });
    if (usage.inUse && !options?.force) {
      const msg = usage.reason || 'TP sedang dipakai oleh data asesmen atau nilai rapor.';
      pushAlert('error', msg);
      return { success: false, error: msg };
    }

    addDeletedEntityId('assessments', objId);
    addDeletedEntityId('learningObjectives', objId);
    updateDbAndSave(
      (prev) => ({
        ...prev,
        learningObjectives: prev.learningObjectives.filter((o) => o.id !== objId)
      }),
      true
    );
    const deleted = await deleteDocFromFirestore('assessments', objId);
    logActivity(currentUser, 'Hapus TP', `Menghapus Tujuan Pembelajaran ID: ${objId}`);
    if (!deleted) {
      return {
        success: false,
        error: 'TP dihapus secara lokal, tetapi gagal menghapus dokumen di server Firestore.'
      };
    }
    return { success: true };
  };

  // Handlers for Extracurriculars (Local-first + Delta Cloud Sync)
  const handleSaveExtracurricular = (ekskul: Extracurricular) => {
    const stampedEkskul: Extracurricular = {
      ...ekskul,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || ekskul.updatedBy
    };
    removeDeletedEntityId('extracurriculars', stampedEkskul.id);
    updateDbAndSave((prev) => {
      const idx = prev.extracurriculars.findIndex((e) => e.id === stampedEkskul.id);
      const newEkskul = [...prev.extracurriculars];
      if (idx >= 0) {
        newEkskul[idx] = stampedEkskul;
      } else {
        newEkskul.push(stampedEkskul);
      }
      return { ...prev, extracurriculars: newEkskul };
    }, true);
    surgicalSync('extracurriculars', stampedEkskul.id, stampedEkskul)
      .then((res) => {
        if (res.success) {
          clearPendingMasterCollection('extracurriculars');
          bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
        } else {
          markPendingMasterCollection('extracurriculars');
        }
      })
      .catch(() => {
        markPendingMasterCollection('extracurriculars');
      });
    logActivity(currentUser, 'Simpan Ekskul', `Menyimpan kegiatan ekskul: ${stampedEkskul.name}`);
  };

  const handleDeleteExtracurricular = (id: string) => {
    addDeletedEntityId('extracurriculars', id);
    updateDbAndSave(
      (prev) => ({
        ...prev,
        extracurriculars: prev.extracurriculars.filter((e) => e.id !== id)
      }),
      true
    );
    deleteDocFromFirestore('extracurriculars', id)
      .then((ok) => {
        if (ok) bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
      })
      .catch(() => {});
    logActivity(currentUser, 'Hapus Ekskul', `Menghapus kegiatan ekskul ID: ${id}`);
  };

  const handleSaveStudentEkskul = (record: StudentExtracurricular) => {
    const stampedRecord: StudentExtracurricular = {
      ...record,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || record.updatedBy
    };
    removeDeletedEntityId('student_extracurriculars', stampedRecord.id);
    updateDbAndSave(
      (prev) => {
        const idx = prev.studentExtracurriculars.findIndex(
          (se) =>
            se.studentId === stampedRecord.studentId &&
            se.extracurricularId === stampedRecord.extracurricularId &&
            se.academicYear === stampedRecord.academicYear &&
            se.semester === stampedRecord.semester
        );
        const list = [...prev.studentExtracurriculars];
        if (idx >= 0) {
          list[idx] = stampedRecord;
        } else {
          list.push(stampedRecord);
        }
        return { ...prev, studentExtracurriculars: list };
      },
      true
    );
    surgicalSync('student_extracurriculars', stampedRecord.id, stampedRecord).catch(() => {});
  };

  const handleSaveStudentEkskulBatch = (
    recordsToSave: StudentExtracurricular[],
    recordIdsToDelete: string[]
  ) => {
    const nowIso = new Date().toISOString();
    const changedRecords = filterChangedRecords(recordsToSave, db.studentExtracurriculars).map(
      (rec) => ({
        ...rec,
        updatedAt: nowIso,
        updatedBy: currentUser?.name || rec.updatedBy
      })
    );
    const existingIds = new Set(db.studentExtracurriculars.map((se) => se.id));
    const uniqueDeleteIds = Array.from(
      new Set(recordIdsToDelete.filter((id) => Boolean(id) && existingIds.has(id)))
    );

    if (changedRecords.length === 0 && uniqueDeleteIds.length === 0) {
      return;
    }

    changedRecords.forEach((rec) => {
      removeDeletedEntityId('student_extracurriculars', rec.id);
    });
    uniqueDeleteIds.forEach((id) => {
      addDeletedEntityId('student_extracurriculars', id);
    });

    const deleteIdSet = new Set(uniqueDeleteIds);
    updateDbAndSave((prev) => {
      const list = prev.studentExtracurriculars.filter((se) => !deleteIdSet.has(se.id));
      changedRecords.forEach((rec) => {
        const idx = list.findIndex(
          (se) =>
            (rec.id && se.id === rec.id) ||
            (se.studentId === rec.studentId &&
              se.extracurricularId === rec.extracurricularId &&
              se.academicYear === rec.academicYear &&
              se.semester === rec.semester)
        );
        if (idx >= 0) {
          list[idx] = rec;
        } else {
          list.push(rec);
        }
      });
      return { ...prev, studentExtracurriculars: list };
    }, true);

    setLastSaveStatus({
      success: false,
      savedToServer: false,
      status: 'SAVING',
      message: `Menyimpan ${changedRecords.length} data ekstrakurikuler ke Cloud...`
    });

    Promise.all([
      changedRecords.length > 0
        ? saveBatchToFirestoreDirect('student_extracurriculars', changedRecords)
        : Promise.resolve({
            success: true,
            savedToServer: true,
            status: 'SAVED_SERVER' as const,
            count: 0,
            message: 'Penghapusan selesai.'
          }),
      uniqueDeleteIds.length > 0
        ? deleteBatchFromFirestoreDirect('student_extracurriculars', uniqueDeleteIds)
        : Promise.resolve(true)
    ])
      .then(([saveRes]) => {
        setLastSaveStatus(saveRes);
      })
      .catch(() => {
        setLastSaveStatus({
          success: false,
          savedToServer: false,
          status: 'LOCAL_ONLY_QUOTA',
          quotaExceeded: true,
          message: 'Data ekstrakurikuler tersimpan lokal di browser; otomatis masuk ke Cloud saat kuota/koneksi pulih (~15.00 WIB).'
        });
      });

    logActivity(
      currentUser,
      'Simpan Ekskul Siswa',
      `Menyimpan ${changedRecords.length} perubahan peserta aktif & menghapus ${uniqueDeleteIds.length} data non-peserta.`
    );
  };

  // Handlers for Attendance
  const handleSaveAttendance = (records: Attendance[]) => {
    const nowIso = new Date().toISOString();
    const changedRecords = filterChangedRecords(records, dbRef.current.attendance).map((rec) => ({
      ...rec,
      updatedAt: nowIso
    }));
    if (changedRecords.length === 0) {
      return;
    }
    updateDbAndSave((prev) => {
      const newAtt = [...prev.attendance];
      changedRecords.forEach((rec) => {
        const idx = newAtt.findIndex(
          (a) =>
            a.id === rec.id ||
            (a.studentId === rec.studentId &&
              a.academicYear === rec.academicYear &&
              a.semester === rec.semester)
        );
        if (idx >= 0) {
          newAtt[idx] = rec;
        } else {
          newAtt.push(rec);
        }
      });
      return { ...prev, attendance: newAtt };
    }, true); // skip full sync; delta batch write below
    saveBatchToFirestoreDirect('attendance', changedRecords)
      .then((res) => setLastSaveStatus(res))
      .catch(() => {});
    logActivity(
      currentUser,
      'Simpan Absensi',
      `Menyimpan ${changedRecords.length} perubahan rekap absensi siswa.`
    );
  };

  // Handlers for Scores (RBAC guarded, Legacy protected, Conflict checked & Honest server status)
  const handleSaveScores = (
    newScores: AssessmentScore[],
    notification?: AppNotification,
    options?: { summativeIdsToDelete?: string[]; skipConflictCheck?: boolean }
  ) => {
    const latestDb = dbRef.current;
    const scoreKey = (s: AssessmentScore) =>
      `${s.studentId}-${s.subjectId}-${(s.academicYear || '').replace(/\//g, '_')}-${s.semester}`;

    const existingScoreMap = new Map(latestDb.scores.map((s) => [scoreKey(s), s]));
    const baseUpdatedAtById: Record<string, string> = {};
    let hasOtherEditorOnExisting = false;

    const authorizedScores: AssessmentScore[] = [];
    const authorizedKeysForDelete = new Set<string>();
    let rejectedAuthCount = 0;
    let protectedLegacyCount = 0;
    let unchangedSkippedCount = 0;
    let lastRejectionMsg = '';

    newScores.forEach((incoming) => {
      const authRes = authorizeSubjectAssessmentWrite({
        user: effectiveUser,
        subjectId: incoming.subjectId,
        classId: incoming.classId,
        academicYear: incoming.academicYear,
        semester: incoming.semester,
        teachers: latestDb.teachers,
        teachingAssignments: latestDb.teachingAssignments,
        assessmentPolicy: latestDb.assessmentPolicy,
        authContext
      });
      if (!authRes.allowed) {
        rejectedAuthCount++;
        lastRejectionMsg = authRes.reason || 'Akses simpan nilai ditolak.';
        return;
      }

      const key = scoreKey(incoming);
      const existing = existingScoreMap.get(key);
      const legacyCheck = checkLegacyScoreProtection({
        score: existing || incoming,
        academicYears: latestDb.academicYears,
        assessmentPolicy: latestDb.assessmentPolicy,
        user: currentUser
      });

      if (legacyCheck.isProtected && existing && currentUser?.role !== 'admin') {
        protectedLegacyCount++;
        lastRejectionMsg = legacyCheck.reason || 'Nilai arsip/finalisasi tidak dapat diubah.';
        return;
      }

      authorizedKeysForDelete.add(key);

      // Deterministic ID: reuse existing doc ID if present, otherwise deterministic composite ID
      const stableId =
        existing?.id ||
        buildDeterministicScoreId(
          incoming.studentId,
          incoming.subjectId,
          incoming.academicYear,
          incoming.semester
        );

      const candidateScore: AssessmentScore = {
        ...incoming,
        id: stableId,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.name || incoming.updatedBy,
        updatedById: currentUser?.id || incoming.updatedById
      };

      // Delta-only write: never read/write untouched students to Cloud Firestore
      if (existing && !hasRecordContentChanged(existing, candidateScore)) {
        unchangedSkippedCount++;
        return;
      }

      if (existing?.updatedAt) {
        baseUpdatedAtById[stableId] = existing.updatedAt;
        if (existing.updatedById && currentUser?.id && existing.updatedById !== currentUser.id) {
          hasOtherEditorOnExisting = true;
        }
      }

      authorizedScores.push(candidateScore);
    });

    if (rejectedAuthCount > 0 || protectedLegacyCount > 0) {
      pushAlert(
        'warning',
        lastRejectionMsg ||
          `Sebagian data (${rejectedAuthCount + protectedLegacyCount}) dilewati karena batas hak akses atau perlindungan nilai terfinalisasi.`
      );
    }

    const rawDeleteIds = options?.summativeIdsToDelete || [];
    const allowedDeleteSummativeIds = rawDeleteIds.filter((saId) => {
      const sa = (latestDb.summativeAssessments || []).find((item) => item.id === saId);
      if (!sa) return false;
      const saKey = `${sa.studentId}-${sa.subjectId}-${(sa.academicYear || '').replace(/\//g, '_')}-${sa.semester}`;
      if (!authorizedKeysForDelete.has(saKey)) return false;
      return authorizeSubjectAssessmentWrite({
        user: effectiveUser,
        subjectId: sa.subjectId,
        classId: sa.classId,
        academicYear: sa.academicYear,
        semester: sa.semester,
        teachers: latestDb.teachers,
        teachingAssignments: latestDb.teachingAssignments,
        assessmentPolicy: latestDb.assessmentPolicy,
        authContext
      }).allowed;
    });
    const deleteIdSet = new Set(allowedDeleteSummativeIds);

    if (authorizedScores.length === 0 && deleteIdSet.size === 0) {
      if (unchangedSkippedCount > 0 && rejectedAuthCount === 0 && protectedLegacyCount === 0) {
        setLastSaveStatus({
          success: true,
          savedToServer: true,
          status: 'SAVED_SERVER',
          count: 0,
          message: 'Tidak ada perubahan nilai baru (seluruh nilai sudah selaras dengan server).',
          timestamp: new Date().toISOString()
        });
      }
      return;
    }

    const effectiveNotification = authorizedScores.length > 0 ? notification : undefined;

    updateDbAndSave((prev) => {
      const scoreMap = new Map(prev.scores.map((s) => [scoreKey(s), s]));
      authorizedScores.forEach((sc) => {
        scoreMap.set(scoreKey(sc), sc);
      });

      let updatedNotifications = prev.notifications || [];
      if (effectiveNotification) {
        const notifMap = new Map(updatedNotifications.map((n) => [n.id, n]));
        notifMap.set(effectiveNotification.id, effectiveNotification);
        updatedNotifications = Array.from(notifMap.values());
      }

      const updatedSummatives =
        deleteIdSet.size > 0
          ? (prev.summativeAssessments || []).filter((sa) => !deleteIdSet.has(sa.id))
          : prev.summativeAssessments;

      return {
        ...prev,
        scores: Array.from(scoreMap.values()),
        summativeAssessments: updatedSummatives,
        notifications: updatedNotifications
      };
    }, true); // skip whole-database auto sync; targeted delta batch write follows

    if (allowedDeleteSummativeIds.length > 0) {
      deleteBatchFromFirestoreDirect('summative_assessments', allowedDeleteSummativeIds).then(
        (ok) => {
          if (!ok && !isQuotaExhaustedNow()) {
            pushAlert(
              'warning',
              'Penghapusan komponen sumatif disimpan di antrean lokal & akan disinkronkan otomatis ke Cloud saat koneksi pulih.'
            );
          }
        }
      );
    }

    if (authorizedScores.length > 0) {
      setLastSaveStatus({
        success: false,
        savedToServer: false,
        status: 'SAVING',
        message: `MENYIMPAN ${authorizedScores.length} perubahan nilai ke server Firestore...`
      });

      saveScoresToFirestoreDirect(authorizedScores, effectiveNotification, {
        baseUpdatedAtById,
        currentUserId: currentUser?.id,
        checkConflicts: !options?.skipConflictCheck && authorizedScores.length <= 35 && hasOtherEditorOnExisting
      }).then((res) => {
        setLastSaveStatus(res);
        if (!res.success) {
          if (res.conflictDetected) {
            pushAlert(
              'error',
              res.message || res.error || 'Terjadi konflik pembaruan data dengan server.'
            );
          } else if (res.status === 'LOCAL_ONLY_QUOTA' || !navigator.onLine) {
            pushAlert(
              'warning',
              res.message ||
                'Data nilai tersimpan aman di penyimpanan lokal browser & otomatis disinkronkan ke Cloud saat kuota/koneksi pulih (~15.00 WIB).'
            );
          } else {
            pushAlert(
              'warning',
              `${res.message || res.error || 'Gangguan jaringan ke server.'} Data tetap tersimpan aman di browser dan siap disinkronkan ulang.`
            );
          }
        }
      });

      logActivity(
        currentUser,
        'Simpan Nilai Siswa',
        `Menyimpan ${authorizedScores.length} perubahan nilai (${unchangedSkippedCount} tidak berubah, ${rejectedAuthCount + protectedLegacyCount} dilindungi/dilewati).`
      );
    }
  };

  const handleMarkNotificationRead = (notifId: string) => {
    updateDbAndSave(
      (prev) => ({
        ...prev,
        notifications: (prev.notifications || []).map((n) => (n.id === notifId ? { ...n, isRead: true } : n))
      }),
      true
    );
    surgicalSync('notifications', notifId, { isRead: true }).catch(() => {});
  };

  const handleMarkAllNotificationsRead = (notifIds: string[]) => {
    if (!notifIds || notifIds.length === 0) return;
    const idSet = new Set(notifIds);
    updateDbAndSave(
      (prev) => ({
        ...prev,
        notifications: (prev.notifications || []).map((n) => (idSet.has(n.id) ? { ...n, isRead: true } : n))
      }),
      true
    );
    markNotificationsReadInFirestore(notifIds).catch(() => {});
  };

  // Handlers for Homeroom Notes
  const handleSaveHomeroomNotes = (notes: HomeroomNote[]) => {
    const nowIso = new Date().toISOString();
    const changedNotes = filterChangedRecords(notes, dbRef.current.homeroomNotes).map((n) => ({
      ...n,
      updatedAt: nowIso
    }));
    if (changedNotes.length === 0) return;
    updateDbAndSave((prev) => {
      const map = new Map(prev.homeroomNotes.map((n) => [n.id, n]));
      changedNotes.forEach((n) => {
        map.set(n.id, n);
      });
      return { ...prev, homeroomNotes: Array.from(map.values()) };
    }, true);
    saveBatchToFirestoreDirect('homeroom_notes', changedNotes)
      .then((res) => setLastSaveStatus(res))
      .catch(() => {});
    logActivity(
      currentUser,
      'Simpan Catatan Wali Kelas',
      `Menyimpan ${changedNotes.length} perubahan catatan wali kelas.`
    );
  };

  // Handlers for Description Bank
  const handleSaveDescriptionBank = (bank: SubjectDescriptionBank[]) => {
    const normalized = mergeDescriptionBankWithDefaults(bank);
    markPendingMasterCollection('description_bank');
    updateDbAndSave((prev) => ({ ...prev, descriptionBank: normalized }), true);
    saveDescriptionBankDirect(normalized, currentUser?.name)
      .then((res) => {
        if (res.success) {
          clearPendingMasterCollection('description_bank');
          bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
        }
      })
      .catch(() => {});
    logActivity(currentUser, 'Simpan Bank Deskripsi', 'Memperbarui bank deskripsi dan pola capaian TP otomatis.');
  };

  // Handler for Assessment Policy & Period Input Lock (Admin)
  const handleSaveAssessmentPolicy = (policy: AssessmentPolicyConfig) => {
    const adminAuth = authorizeSensitiveAdminAction({
      user: currentUser,
      authContext,
      actionLabel: 'perubahan kebijakan penilaian & bobot nilai rapor',
      allowBoundAdminFallback: true
    });
    if (!adminAuth.allowed) {
      pushAlert('error', adminAuth.reason || 'Hanya Administrator terverifikasi yang dapat mengubah kebijakan penilaian.');
      return;
    }

    const normalized = normalizeAssessmentPolicy({
      ...policy,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || policy.updatedBy || 'Administrator'
    });
    markPendingMasterCollection('assessment_policy');
    updateDbAndSave((prev) => ({ ...prev, assessmentPolicy: normalized }), true);
    saveAssessmentPolicyDirect(normalized)
      .then((res) => {
        if (res.success) {
          clearPendingMasterCollection('assessment_policy');
        } else {
          pushAlert(
            'warning',
            res.quotaExceeded
              ? 'Kebijakan & bobot penilaian disimpan di penyimpanan lokal browser; otomatis masuk ke Cloud saat kuota pulih (~15.00 WIB).'
              : res.error || 'Kebijakan disimpan lokal, namun gagal sinkron ke server Firestore.'
          );
        }
      })
      .catch(() => {});
    logActivity(
      currentUser,
      'Simpan Kebijakan Penilaian',
      `Memperbarui kebijakan ketercapaian TP & status kunci input (${normalized.isInputLocked ? 'Terkunci' : 'Terbuka'}).`
    );
  };

  // Handlers for Class Promotion & Graduation
  const handlePromoteStudents = (studentIds: string[], targetClassId: string) => {
    const nowIso = new Date().toISOString();
    const promoted: Student[] = [];
    markPendingMasterCollection('students');
    updateDbAndSave((prev) => {
      const updatedStudents = prev.students.map((s) => {
        if (studentIds.includes(s.id)) {
          const next = { ...s, classId: targetClassId, updatedAt: nowIso };
          promoted.push(next);
          return next;
        }
        return s;
      });
      return { ...prev, students: updatedStudents };
    }, true);
    if (promoted.length > 0) {
      saveBatchToFirestoreDirect('students', promoted)
        .then((res) => {
          if (res.success) {
            clearPendingMasterCollection('students');
            bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
          }
        })
        .catch(() => {});
    }
    logActivity(currentUser, 'Kenaikan Kelas Siswa', `Memindahkan ${studentIds.length} siswa ke rombel tujuan.`);
  };

  const handleBatchAssignClassrooms = (assignments: { studentId: string; classId: string }[]) => {
    if (effectiveUser.role !== 'admin') {
      pushAlert('error', 'Akses ditolak: Hanya Administrator yang dapat memplot pembagian lokal siswa.');
      return;
    }
    if (!assignments || assignments.length === 0) return;
    const assignMap = new Map(assignments.map((a) => [a.studentId, a.classId]));
    const nowIso = new Date().toISOString();
    const changed: Student[] = [];
    markPendingMasterCollection('students');
    updateDbAndSave((prev) => {
      const updatedStudents = prev.students.map((s) => {
        if (!assignMap.has(s.id)) return s;
        const targetClassId = assignMap.get(s.id) ?? '';
        if ((s.classId || '') === targetClassId) return s;
        const targetCls = prev.classrooms.find((c) => c.id === targetClassId);
        const next: Student = {
          ...s,
          classId: targetClassId,
          gradeLevel: targetCls?.gradeLevel === '7' ? 'VII' : s.gradeLevel || 'VII',
          updatedAt: nowIso
        };
        changed.push(next);
        return next;
      });
      return { ...prev, students: updatedStudents };
    }, true);
    if (changed.length > 0) {
      saveBatchToFirestoreDirect('students', changed)
        .then((res) => {
          if (res.success) {
            clearPendingMasterCollection('students');
            bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
          }
        })
        .catch(() => {});
      logActivity(
        currentUser,
        'Pembagian Lokal Kelas VII',
        `Menerapkan penempatan rombel untuk ${changed.length} peserta didik.`
      );
    }
  };

  const handleBatchGraduation = (graduations: { studentId: string; diplomaNumber: string; graduationDate: string }[]) => {
    const nowIso = new Date().toISOString();
    const graduated: Student[] = [];
    markPendingMasterCollection('students');
    updateDbAndSave((prev) => {
      const gradMap = new Map(graduations.map((g) => [g.studentId, g]));
      const updatedStudents = prev.students.map((s) => {
        const gradEntry = gradMap.get(s.id);
        if (gradEntry) {
          const next = {
            ...s,
            status: 'Lulus' as const,
            diplomaNumber: gradEntry.diplomaNumber?.trim() || s.diplomaNumber || '',
            graduationDate: gradEntry.graduationDate?.trim() || s.graduationDate || '',
            updatedAt: nowIso
          };
          graduated.push(next);
          return next;
        }
        return s;
      });
      return { ...prev, students: updatedStudents };
    }, true);
    if (graduated.length > 0) {
      saveBatchToFirestoreDirect('students', graduated)
        .then((res) => {
          if (res.success) {
            clearPendingMasterCollection('students');
            bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
          }
        })
        .catch(() => {});
    }
    logActivity(
      currentUser,
      'Penetapan Kelulusan Kelas IX',
      `Menetapkan kelulusan untuk ${graduations.length} siswa menjadi Alumni.`
    );
  };

  const handleSaveStudentUsScores = (
    updates: Array<{ studentId: string; usScores: Record<string, number> }>
  ) => {
    const nowIso = new Date().toISOString();
    const updatedForSync: Student[] = [];
    markPendingMasterCollection('students');
    updateDbAndSave((prev) => {
      const patchMap = new Map(updates.map((u) => [u.studentId, u.usScores]));
      const updatedStudents = prev.students.map((s) => {
        if (!patchMap.has(s.id)) return s;
        const next: Student = {
          ...s,
          usScores: patchMap.get(s.id),
          usUpdatedAt: nowIso,
          updatedAt: nowIso
        };
        updatedForSync.push(next);
        return next;
      });
      return { ...prev, students: updatedStudents };
    }, true);

    if (updatedForSync.length > 0) {
      saveBatchToFirestoreDirect('students', updatedForSync)
        .then((res) => {
          if (res.success) {
            clearPendingMasterCollection('students');
            bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
          }
        })
        .catch(() => {});
    }
    logActivity(
      currentUser,
      'Simpan Nilai Ujian Sekolah (US)',
      `Menyimpan nilai Ujian Sekolah untuk ${updates.length} peserta didik ke Buku Induk & Transkrip.`
    );
  };

  // Handlers for Graduation Snapshot Lock / Unlock
  const handleLockGraduationSnapshot = (snapshot: GraduationSnapshot) => {
    if (effectiveUser.role !== 'admin') {
      pushAlert('error', 'Hanya Administrator yang dapat mengunci arsip kelulusan.');
      return;
    }
    const nowIso = new Date().toISOString();
    const stamped: GraduationSnapshot = {
      ...snapshot,
      docType: 'graduation_snapshot',
      isLocked: true,
      lockedAt: nowIso,
      lockedBy: effectiveUser.name || 'Administrator',
      updatedAt: nowIso
    };
    updateDbAndSave((prev) => {
      const list = [...(prev.graduationSnapshots || [])];
      const idx = list.findIndex((s) => s.id === stamped.id || s.cohortKey === stamped.cohortKey);
      if (idx >= 0) {
        list[idx] = stamped;
      } else {
        list.unshift(stamped);
      }
      return { ...prev, graduationSnapshots: list };
    }, true);

    saveGraduationSnapshotDirect(stamped)
      .then((res) => {
        if (res.savedToServer) {
          pushAlert('success', `Snapshot ${stamped.label} (${stamped.studentCount} siswa) dikunci & tersimpan di Cloud serta cadangan lokal.`);
        } else {
          pushAlert('success', `Snapshot ${stamped.label} (${stamped.studentCount} siswa) dikunci & tersimpan aman di browser. Pastikan Backup .json berkala.`);
        }
      })
      .catch(() => {});

    logActivity(
      currentUser,
      'Kunci Snapshot Kelulusan',
      `Mengunci arsip permanen kelulusan ${stamped.label} (${stamped.studentCount} siswa, SK: ${stamped.sklDecisionNumber}).`
    );
  };

  const handleUnlockGraduationSnapshot = (snapshotId: string) => {
    if (effectiveUser.role !== 'admin') {
      pushAlert('error', 'Hanya Administrator yang dapat membuka kunci arsip kelulusan.');
      return;
    }
    const nowIso = new Date().toISOString();
    let unlockedRecord: GraduationSnapshot | null = null;
    updateDbAndSave((prev) => {
      const list = (prev.graduationSnapshots || []).map((snap) => {
        if (snap.id !== snapshotId && snap.cohortKey !== snapshotId) return snap;
        const next: GraduationSnapshot = {
          ...snap,
          isLocked: false,
          unlockedAt: nowIso,
          unlockedBy: effectiveUser.name || 'Administrator',
          updatedAt: nowIso
        };
        unlockedRecord = next;
        return next;
      });
      return { ...prev, graduationSnapshots: list };
    }, true);

    if (unlockedRecord) {
      saveGraduationSnapshotDirect(unlockedRecord).catch(() => {});
      pushAlert(
        'success',
        `Kunci arsip ${(unlockedRecord as GraduationSnapshot).label} dibuka. Perubahan nilai kini akan tercermin kembali hingga dikunci ulang.`
      );
      logActivity(
        currentUser,
        'Buka Kunci Snapshot Kelulusan',
        `Membuka kunci snapshot arsip kelulusan ${(unlockedRecord as GraduationSnapshot).label} untuk revisi data.`
      );
    }
  };

  // Handlers for Academic Years & Semesters
  const handleUpdateAcademicYears = (
    years: AcademicYearPeriod[],
    activeYear?: string,
    activeSemester?: 'Ganjil' | 'Genap'
  ) => {
    const nowIso = new Date().toISOString();
    const stampedYears = years.map((y) => ({ ...y, updatedAt: nowIso }));
    let updatedSchoolForSync: SchoolProfile | null = null;
    markPendingMasterCollection('academic_years');
    updateDbAndSave((prev) => {
      const updatedSchoolProfile: SchoolProfile = { ...prev.schoolProfile };
      if (activeYear && activeSemester) {
        updatedSchoolProfile.activeAcademicYear = activeYear;
        updatedSchoolProfile.activeSemester = activeSemester;
        updatedSchoolProfile.updatedAt = nowIso;
        updatedSchoolProfile.updatedBy = currentUser?.name;
        updatedSchoolForSync = updatedSchoolProfile;
      }
      return {
        ...prev,
        academicYears: stampedYears,
        schoolProfile: updatedSchoolProfile
      };
    }, true);
    saveBatchToFirestoreDirect('academic_years', stampedYears)
      .then((res) => {
        if (res.success) clearPendingMasterCollection('academic_years');
      })
      .catch(() => {});
    if (updatedSchoolForSync) {
      markPendingMasterCollection('schools');
      surgicalSync('schools', 'smpn1rangsang', updatedSchoolForSync)
        .then((res) => {
          if (res.success) clearPendingMasterCollection('schools');
        })
        .catch(() => {});
    }
    bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
    logActivity(
      currentUser,
      'Perubahan Manajemen Tahun Ajaran',
      `Memperbarui data status tahun pelajaran & semester (${activeYear || ''} ${activeSemester || ''})`
    );
  };

  // Handlers for Student Mutations
  const handleSaveMutations = (newMutations: StudentMutation[]) => {
    const nowIso = new Date().toISOString();
    const stamped = newMutations.map((m) => ({ ...m, updatedAt: nowIso }));
    markPendingMasterCollection('student_mutations');
    updateDbAndSave(
      (prev) => ({
        ...prev,
        studentMutations: stamped
      }),
      true
    );
    saveBatchToFirestoreDirect('student_mutations', stamped)
      .then((res) => {
        if (res.success) clearPendingMasterCollection('student_mutations');
      })
      .catch(() => {});
    logActivity(currentUser, 'Simpan Mutasi Siswa', `Menyimpan data mutasi siswa (${stamped.length} catatan).`);
  };

  // Handlers for Student Achievements
  const handleSaveAchievements = (achievements: StudentAchievement[]) => {
    const nowIso = new Date().toISOString();
    const stamped = achievements.map((a) => ({ ...a, updatedAt: nowIso }));
    markPendingMasterCollection('student_achievements');
    updateDbAndSave(
      (prev) => ({
        ...prev,
        studentAchievements: stamped
      }),
      true
    );
    saveBatchToFirestoreDirect('student_achievements', stamped)
      .then((res) => {
        if (res.success) clearPendingMasterCollection('student_achievements');
      })
      .catch(() => {});
    logActivity(currentUser, 'Simpan Prestasi Siswa', `Menyimpan ${stamped.length} catatan prestasi siswa.`);
  };

  // Handlers for Users
  const handleSaveUser = (user: User): boolean => {
    const actor = currentUser || effectiveUser;
    const adminAuth = authorizeSensitiveAdminAction({
      user: actor,
      authContext,
      actionLabel: 'pengelolaan akun pengguna',
      allowBoundAdminFallback: true
    });
    if (!adminAuth.allowed) {
      pushAlert('error', adminAuth.reason || 'Akses ditolak untuk mengubah akun pengguna.');
      return false;
    }

    const normalizedStatus: 'active' | 'inactive' = user.status === 'inactive' ? 'inactive' : 'active';
    if (actor && actor.id === user.id && normalizedStatus === 'inactive') {
      pushAlert('error', 'Anda tidak dapat menonaktifkan akun yang sedang Anda gunakan.');
      return false;
    }

    const existingUser = (dbRef.current?.users || db.users).find((u) => u.id === user.id);
    const stampedUser: User = {
      ...user,
      status: normalizedStatus,
      updatedAt: new Date().toISOString()
    };
    removeDeletedEntityId('users', stampedUser.id);
    markPendingMasterCollection('users');
    updateDbAndSave((prev) => {
      const idx = prev.users.findIndex((u) => u.id === stampedUser.id);
      const newUsers = [...prev.users];
      if (idx >= 0) {
        newUsers[idx] = stampedUser;
      } else {
        newUsers.push(stampedUser);
      }
      return { ...prev, users: newUsers };
    }, false, { collection: 'users', id: stampedUser.id, data: stampedUser });
    if (currentUser && currentUser.id === stampedUser.id) {
      setCurrentUser(stampedUser);
    }
    if (actor?.role === 'admin') {
      (async () => {
        let userToBind = stampedUser;
        if (stampedUser.password && stampedUser.password.length >= 6) {
          const uid = await provisionStaffFirebaseAuthUid(
            stampedUser.username,
            stampedUser.password,
            existingUser?.password
          );
          if (uid && uid !== stampedUser.firebaseUid) {
            userToBind = { ...stampedUser, firebaseUid: uid };
            updateDbAndSave(
              (prev) => ({
                ...prev,
                users: prev.users.map((u) => (u.id === userToBind.id ? { ...u, firebaseUid: uid } : u))
              }),
              false,
              { collection: 'users', id: userToBind.id, data: userToBind }
            );
          }
        }
        await syncAuthUidBindingsDirect([userToBind], actor, {
          teachers: dbRef.current?.teachers
        });
      })().catch(() => {});
    }
    bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: actor?.name });
    logActivity(
      actor,
      'Simpan Pengguna',
      `Menyimpan akun pengguna @${stampedUser.username} (Status: ${normalizedStatus === 'active' ? 'Aktif' : 'Nonaktif'})`
    );
    return true;
  };

  const handleDeleteUser = (userId: string): boolean => {
    const actor = currentUser || effectiveUser;
    const adminAuth = authorizeSensitiveAdminAction({
      user: actor,
      authContext,
      actionLabel: 'penghapusan akun pengguna',
      allowBoundAdminFallback: true
    });
    if (!adminAuth.allowed) {
      pushAlert('error', adminAuth.reason || 'Akses ditolak untuk menghapus akun pengguna.');
      return false;
    }

    if (currentUser && currentUser.id === userId) {
      const fallbackAdmin = (dbRef.current?.users || db.users).find(
        (u) => u.role === 'admin' && u.id !== userId
      ) || {
        id: 'usr-admin-1',
        username: 'admin',
        name: 'Administrator Rapor',
        role: 'admin',
        status: 'active'
      };
      setCurrentUser(fallbackAdmin as User);
    }
    addDeletedEntityId('users', userId);
    deleteDocFromFirestore('users', userId).catch(() => {});
    updateDbAndSave(
      (prev) => ({
        ...prev,
        users: prev.users.filter((u) => u.id !== userId)
      }),
      true
    );
    bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: actor?.name });
    logActivity(actor, 'Hapus Pengguna', `Menghapus akun pengguna ID: ${userId}`);
    return true;
  };

  // Handlers for Homeroom Teacher (Wali Kelas) Accounts
  const handleSaveWaliKelas = (user: User, teacherId: string, classId: string): boolean => {
    const actor = currentUser || effectiveUser;
    const adminAuth = authorizeSensitiveAdminAction({
      user: actor,
      authContext,
      actionLabel: 'pengelolaan akun wali kelas',
      allowBoundAdminFallback: true
    });
    if (!adminAuth.allowed) {
      pushAlert('error', adminAuth.reason || 'Akses ditolak untuk mengubah akun wali kelas.');
      return false;
    }

    const normalizedStatus: 'active' | 'inactive' = user.status === 'inactive' ? 'inactive' : 'active';
    if (actor && actor.id === user.id && normalizedStatus === 'inactive') {
      pushAlert('error', 'Anda tidak dapat menonaktifkan akun yang sedang Anda gunakan.');
      return false;
    }

    const nowIso = new Date().toISOString();
    const updatedUser: User = {
      ...user,
      teacherId,
      classId,
      status: normalizedStatus,
      updatedAt: nowIso
    };
    removeDeletedEntityId('users', updatedUser.id);
    markPendingMasterCollection('users');
    markPendingMasterCollection('classrooms');
    markPendingMasterCollection('teachers');
    let updatedTeachersForSync: Teacher[] = [];
    let updatedClassroomsForSync: Classroom[] = [];
    updateDbAndSave((prev) => {
      // 1. Sync assignment in classrooms & teachers
      const synced = syncHomeroomAssignment(prev, teacherId, classId, updatedUser.id);
      updatedTeachersForSync = synced.teachers.filter((t) => {
        const oldT = prev.teachers.find((pt) => pt.id === t.id);
        return !oldT || oldT.isHomeroom !== t.isHomeroom || oldT.homeroomClassId !== t.homeroomClassId;
      });
      updatedClassroomsForSync = synced.classrooms.filter((c) => {
        const oldC = prev.classrooms.find((pc) => pc.id === c.id);
        return !oldC || oldC.homeroomTeacherId !== c.homeroomTeacherId;
      });

      // 2. Upsert user in users table
      const idx = synced.users.findIndex((u) => u.id === updatedUser.id);
      let newUsers = [...synced.users];
      if (idx >= 0) {
        newUsers[idx] = updatedUser;
      } else {
        newUsers.push(updatedUser);
      }
      return syncUsersWithTeachers({ ...synced, users: newUsers });
    }, false, { collection: 'users', id: updatedUser.id, data: updatedUser });
    if (updatedTeachersForSync.length > 0) {
      saveBatchToFirestoreDirect('teachers', updatedTeachersForSync)
        .then((res) => {
          if (res.success) clearPendingMasterCollection('teachers');
        })
        .catch(() => {});
    }
    if (updatedClassroomsForSync.length > 0) {
      saveBatchToFirestoreDirect('classrooms', updatedClassroomsForSync)
        .then((res) => {
          if (res.success) clearPendingMasterCollection('classrooms');
        })
        .catch(() => {});
    }
    bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: actor?.name });
    const cls = (dbRef.current?.classrooms || db.classrooms).find((c) => c.id === classId);
    logActivity(
      actor,
      'Penugasan Wali Kelas',
      `Menetapkan akun ${updatedUser.name} (@${updatedUser.username}) sebagai Wali ${cls?.name || classId} (Status: ${normalizedStatus === 'active' ? 'Aktif' : 'Nonaktif'})`
    );
    return true;
  };

  // Handlers for Teaching Assignments (Penugasan Guru Mengajar)
  const handleSaveTeachingAssignments = (assignments: TeachingAssignment[]) => {
    const nowIso = new Date().toISOString();
    const changedAssignments = filterChangedRecords(assignments, db.teachingAssignments).map((ta) => ({
      ...ta,
      updatedAt: nowIso
    }));
    const changedMap = new Map(changedAssignments.map((ta) => [ta.id, ta]));
    const nextAssignments = assignments.map((ta) => changedMap.get(ta.id) || ta);
    changedAssignments.forEach((ta) => {
      removeDeletedEntityId('teaching_assignments', ta.id);
    });
    if (changedAssignments.length > 0) {
      markPendingMasterCollection('teaching_assignments');
    }
    updateDbAndSave((prev) => ({
      ...prev,
      teachingAssignments: nextAssignments
    }), true);
    if (changedAssignments.length > 0) {
      saveBatchToFirestoreDirect('teaching_assignments', changedAssignments)
        .then((res) => {
          if (res.success) {
            clearPendingMasterCollection('teaching_assignments');
            bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
          }
        })
        .catch(() => {});
    }
    logActivity(
      currentUser,
      'Penugasan Guru Mengajar',
      `Menyimpan ${changedAssignments.length} perubahan penugasan guru mengajar (total ${assignments.length}).`
    );
  };

  const handleDeleteTeachingAssignment = (assignmentId: string) => {
    addDeletedEntityId('teaching_assignments', assignmentId);
    deleteDocFromFirestore('teaching_assignments', assignmentId)
      .then((ok) => {
        if (ok) bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
      })
      .catch(() => {});
    updateDbAndSave((prev) => ({
      ...prev,
      teachingAssignments: (prev.teachingAssignments || []).filter((a) => a.id !== assignmentId)
    }), true);
    logActivity(
      currentUser,
      'Hapus Penugasan Mengajar',
      `Menghapus penugasan mengajar ID: ${assignmentId}`
    );
  };

  const handleToggleUserStatus = (userId: string, newStatus: 'active' | 'inactive'): boolean => {
    const actor = currentUser || effectiveUser;
    const adminAuth = authorizeSensitiveAdminAction({
      user: actor,
      authContext,
      actionLabel: 'ubah status aktif akun',
      allowBoundAdminFallback: true
    });
    if (!adminAuth.allowed) {
      pushAlert('error', adminAuth.reason || 'Akses ditolak.');
      return false;
    }

    if (actor && actor.id === userId && newStatus === 'inactive') {
      pushAlert('error', 'Anda tidak dapat menonaktifkan akun yang sedang Anda gunakan.');
      return false;
    }

    const nowIso = new Date().toISOString();
    const targetUser = (dbRef.current?.users || db.users).find((u) => u.id === userId);
    if (!targetUser) {
      pushAlert('error', 'Akun pengguna tidak ditemukan.');
      return false;
    }

    const updatedUser: User = { ...targetUser, status: newStatus, updatedAt: nowIso };
    removeDeletedEntityId('users', userId);
    markPendingMasterCollection('users');

    updateDbAndSave(
      (prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.id === userId ? { ...u, status: newStatus, updatedAt: nowIso } : u))
      }),
      false,
      { collection: 'users', id: userId, data: updatedUser }
    );
    if (actor?.role === 'admin' && updatedUser.firebaseUid) {
      syncAuthUidBindingsDirect([updatedUser], actor, {
        teachers: dbRef.current?.teachers
      }).catch(() => {});
    }
    bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: actor?.name });
    logActivity(
      actor,
      'Ubah Status Akun',
      `Mengubah status akun @${targetUser.username} (${targetUser.name}) menjadi ${newStatus === 'active' ? 'Aktif' : 'Nonaktif'}`
    );
    return true;
  };

  const handleResetUserPassword = (userId: string, newPass: string): boolean => {
    const actor = currentUser || effectiveUser;
    const adminAuth = authorizeSensitiveAdminAction({
      user: actor,
      authContext,
      actionLabel: 'reset kata sandi pengguna',
      allowBoundAdminFallback: true
    });
    if (!adminAuth.allowed) {
      pushAlert('error', adminAuth.reason || 'Akses ditolak.');
      return false;
    }

    const nowIso = new Date().toISOString();
    const targetUser = (dbRef.current?.users || db.users).find((u) => u.id === userId);
    if (!targetUser) {
      pushAlert('error', 'Akun pengguna tidak ditemukan.');
      return false;
    }

    const updatedUser: User = { ...targetUser, password: newPass, updatedAt: nowIso };
    markPendingMasterCollection('users');

    updateDbAndSave(
      (prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.id === userId ? { ...u, password: newPass, updatedAt: nowIso } : u))
      }),
      false,
      { collection: 'users', id: userId, data: updatedUser }
    );
    if (currentUser && currentUser.id === userId) {
      setCurrentUser(updatedUser);
    }
    if (actor?.role === 'admin') {
      (async () => {
        const uid = await provisionStaffFirebaseAuthUid(targetUser.username, newPass, targetUser.password);
        let userToBind = updatedUser;
        if (uid && uid !== updatedUser.firebaseUid) {
          userToBind = { ...updatedUser, firebaseUid: uid };
          updateDbAndSave(
            (prev) => ({
              ...prev,
              users: prev.users.map((u) => (u.id === userId ? { ...u, firebaseUid: uid } : u))
            }),
            false,
            { collection: 'users', id: userId, data: userToBind }
          );
        }
        if (userToBind.firebaseUid) {
          await syncAuthUidBindingsDirect([userToBind], actor, {
            teachers: dbRef.current?.teachers
          });
        }
      })().catch(() => {});
    }
    bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: actor?.name });
    logActivity(actor, 'Reset Password', `Mereset password untuk akun @${targetUser.username}`);
    return true;
  };

  // Database Backup / Restore / Reset
  const handleBackupDatabase = () => {
    const snapshot = dbRef.current || db;
    const { __localStorageCompacted: _ignored, ...exportableDb } = snapshot as any;
    const jsonText = JSON.stringify(exportableDb, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', objectUrl);
    downloadAnchor.setAttribute(
      'download',
      `Backup_ERapor_SMPN1Rangsang_${new Date().toISOString().split('T')[0]}.json`
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    pushAlert(
      'success',
      `Cadangan lengkap (.json) diunduh: ${snapshot.students.length} siswa, ${snapshot.teachers.length} guru, ${snapshot.teachingAssignments.length} penugasan, dan ${snapshot.scores.length} nilai.`
    );
    logActivity(currentUser, 'Backup Database', 'Mengunduh cadangan lengkap database aplikasi ke berkas JSON.');
  };

  const handleRestoreDatabase = (jsonContent: string) => {
    try {
      const rawParsed = JSON.parse(jsonContent);
      resetTombstonesForJsonRestore();
      const restored = normalizeRestoredDatabase(rawParsed);
      markRestoredMasterCollectionsPending();
      dbRef.current = restored;
      setDb(restored);
      saveDatabase(restored);
      bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
      pushAlert('success', 'Database lengkap berhasil dipulihkan dari berkas cadangan JSON (termasuk penugasan guru & nilai) dan tersimpan aman di browser.');
      logActivity(currentUser, 'Restore Database', 'Memulihkan database lengkap dari berkas cadangan JSON.');
      void syncAllToFirestore(restored, currentUser || undefined).catch(() => {});
    } catch (e: any) {
      pushAlert('error', `Gagal memulihkan database: ${e.message}`);
    }
  };

  const handleResetDatabase = () => {
    localStorage.removeItem('erapor_smpn1rangsang_db_v3');
    localStorage.removeItem('erapor_smpn1rangsang_db_v1');
    localStorage.removeItem('erapor_deleted_entity_ids_v1');
    setScoresClearedLocally(false);
    const freshDb = loadDatabase();
    setDb(freshDb);
    logActivity(currentUser, 'Reset Database', 'Mengembalikan database ke konfigurasi awal SMP Negeri 1 Rangsang.');
  };

  const handlePurgeScoresOnly = async (
    options: PurgeScoresOptions
  ): Promise<{ success: boolean; deletedCount: number; message: string }> => {
    const adminAuth = authorizeSensitiveAdminAction({
      user: currentUser || effectiveUser,
      authContext,
      actionLabel: 'mengosongkan seluruh nilai dan asesmen lama',
      allowBoundAdminFallback: true
    });
    if (!adminAuth.allowed) {
      const reason = adminAuth.reason || 'Akses ditolak. Hanya Administrator yang dapat mengosongkan nilai.';
      pushAlert('error', reason);
      return { success: false, deletedCount: 0, message: reason };
    }

    try {
      const actorName = effectiveUser?.name || currentUser?.name || 'Administrator';
      const purgedDb = purgeAllScoresAndAssessments(db, {
        ...options,
        clearedBy: actorName
      });

      setDb(purgedDb);
      saveDatabase(purgedDb);

      const cloudRes = await wipeFirestoreScoresCollections({
        clearIntracurricularScores: options.clearIntracurricularScores,
        clearChaptersAndPlans: options.clearChaptersAndPlans,
        clearHomeroomAndAttendance: options.clearHomeroomAndAttendance,
        clearKokurikulerScores: options.clearKokurikulerScores,
        updatedPolicy: purgedDb.assessmentPolicy,
        clearedBy: actorName
      });

      logActivity(
        currentUser,
        'Bersihkan Semua Nilai Lama',
        `Mengosongkan data nilai lama untuk mulai dari awal (${cloudRes.deletedCount} dokumen Cloud Firestore dihapus). Data Siswa, Guru, Rombel, Mapel, Penugasan, dan TP tetap dipertahankan.`
      );

      if (!cloudRes.success) {
        const warnMsg =
          cloudRes.error ||
          'Nilai lokal telah dikosongkan, namun pembersihan Cloud Firestore belum selesai sepenuhnya.';
        pushAlert('warning', warnMsg);
        return {
          success: false,
          deletedCount: cloudRes.deletedCount,
          message: warnMsg
        };
      }

      const okMsg =
        cloudRes.warnings && cloudRes.warnings.length > 0
          ? `Nilai lama berhasil dibersihkan (${cloudRes.deletedCount} dokumen cloud dihapus). Catatan: ${cloudRes.warnings.join('; ')}`
          : `Berhasil! ${cloudRes.deletedCount} data nilai & asesmen lama di Cloud Firestore dan penyimpanan lokal telah dikosongkan. Data Siswa, Guru, Rombel, Penugasan & TP tetap aman.`;
      pushAlert('success', okMsg);
      return {
        success: true,
        deletedCount: cloudRes.deletedCount,
        message: okMsg
      };
    } catch (err: any) {
      const msg = `Gagal mengosongkan nilai lama: ${err?.message || String(err)}`;
      pushAlert('error', msg);
      return { success: false, deletedCount: 0, message: msg };
    }
  };

  const handlePurgeMasterData = async () => {
    try {
      const purged = partialPurgeMasterData(db);
      setDb(purged);
      saveDatabase(purged);
      await wipeFirestoreMasterCollections();
      await syncAllToFirestore(purged, currentUser || undefined);
      logActivity(currentUser, 'Pembersihan Data Master', 'Mengosongkan seluruh data siswa, guru, dan akun guru untuk mulai baru.');
    } catch (e: any) {
      console.error('Purge error:', e);
      pushAlert('error', `Gagal membersihkan data master: ${e.message}`);
    }
  };

  // Kurikulum Merdeka 2025 Handlers (RBAC & Legacy Protected)
  const handleSaveLearningChapter = (ch: LearningChapter): { success: boolean; error?: string } => {
    const authRes = authorizeSubjectAssessmentWrite({
      user: effectiveUser,
      subjectId: ch.subjectId,
      classId: ch.classId,
      academicYear: ch.academicYear || db.schoolProfile.activeAcademicYear,
      semester: ch.semester,
      teachers: db.teachers,
      teachingAssignments: db.teachingAssignments,
      assessmentPolicy: db.assessmentPolicy,
      authContext
    });
    if (!authRes.allowed) {
      const msg = authRes.reason || 'Akses ditolak untuk menyimpan BAB Materi.';
      pushAlert('error', msg);
      return { success: false, error: msg };
    }

    removeDeletedEntityId('summative_chapters', ch.id);
    const enrichedChapter: LearningChapter = {
      ...ch,
      teacherId: authRes.resolvedTeacherId || ch.teacherId,
      updatedAt: new Date().toISOString()
    };

    updateDbAndSave(
      (prev) => {
        const list = (prev.learningChapters || []).filter((item) => item.id !== enrichedChapter.id);
        return { ...prev, learningChapters: [...list, enrichedChapter] };
      },
      true
    );

    setLastSaveStatus({
      success: false,
      savedToServer: false,
      status: 'SAVING',
      message: `MENYIMPAN ${enrichedChapter.code} ke server Firestore...`
    });
    surgicalSync('summative_chapters', enrichedChapter.id, enrichedChapter).then((res) => {
      if (res.success) {
        setLastSaveStatus({
          success: true,
          savedToServer: true,
          status: 'SAVED_SERVER',
          count: 1,
          message: `${enrichedChapter.code} BERHASIL TERSIMPAN DI SERVER.`,
          timestamp: new Date().toISOString()
        });
      } else {
        setLastSaveStatus({
          success: false,
          savedToServer: false,
          status: res.quotaExceeded ? 'LOCAL_ONLY_QUOTA' : 'FAILED_SERVER',
          quotaExceeded: res.quotaExceeded,
          message: res.error || 'Gagal menyimpan BAB Materi ke server.',
          error: res.error
        });
      }
    });

    logActivity(currentUser, 'Simpan BAB Materi', `Menyimpan ${enrichedChapter.code}: ${enrichedChapter.title}`);
    return { success: true };
  };

  const handleDeleteLearningChapter = async (
    chapterId: string,
    options?: { force?: boolean }
  ): Promise<{ success: boolean; error?: string }> => {
    const existing = (db.learningChapters || []).find((ch) => ch.id === chapterId);
    if (existing) {
      const authRes = authorizeSubjectAssessmentWrite({
        user: effectiveUser,
        subjectId: existing.subjectId,
        classId: existing.classId,
        academicYear: existing.academicYear,
        semester: existing.semester,
        teachers: db.teachers,
        teachingAssignments: db.teachingAssignments,
        assessmentPolicy: db.assessmentPolicy,
        authContext
      });
      if (!authRes.allowed) {
        const msg = authRes.reason || 'Akses ditolak untuk menghapus BAB Materi.';
        pushAlert('error', msg);
        return { success: false, error: msg };
      }
    }

    const usage = checkLearningChapterInUse({
      chapterId,
      summativePlans: db.summativePlans,
      summativeAssessments: db.summativeAssessments,
      scores: db.scores
    });
    if (usage.inUse && !options?.force) {
      const msg = usage.reason || 'BAB masih digunakan pada rencana sumatif atau nilai siswa.';
      pushAlert('error', msg);
      return { success: false, error: msg };
    }

    addDeletedEntityId('summative_chapters', chapterId);
    updateDbAndSave(
      (prev) => ({
        ...prev,
        learningChapters: (prev.learningChapters || []).filter((ch) => ch.id !== chapterId)
      }),
      true
    );
    const deleted = await deleteDocFromFirestore('summative_chapters', chapterId);
    logActivity(currentUser, 'Hapus BAB Materi', `Menghapus BAB Materi ID: ${chapterId}`);
    if (!deleted) {
      return {
        success: false,
        error: 'BAB dihapus secara lokal, tetapi gagal menghapus dari server Firestore.'
      };
    }
    return { success: true };
  };

  const handleSaveSummativePlan = (
    plan: SummativeAssessmentPlan
  ): { success: boolean; error?: string } => {
    const authRes = authorizeSubjectAssessmentWrite({
      user: effectiveUser,
      subjectId: plan.subjectId,
      classId: plan.classId,
      academicYear: plan.academicYear || db.schoolProfile.activeAcademicYear,
      semester: plan.semester,
      teachers: db.teachers,
      teachingAssignments: db.teachingAssignments,
      assessmentPolicy: db.assessmentPolicy,
      authContext
    });
    if (!authRes.allowed) {
      const msg = authRes.reason || 'Akses ditolak untuk menyimpan rencana asesmen sumatif.';
      pushAlert('error', msg);
      return { success: false, error: msg };
    }

    removeDeletedEntityId('summative_plans', plan.id);
    const enrichedPlan: SummativeAssessmentPlan = {
      ...plan,
      teacherId: authRes.resolvedTeacherId || plan.teacherId,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || plan.updatedBy
    };

    updateDbAndSave(
      (prev) => {
        const list = (prev.summativePlans || []).filter((item) => item.id !== enrichedPlan.id);
        return { ...prev, summativePlans: [...list, enrichedPlan] };
      },
      true
    );

    setLastSaveStatus({
      success: false,
      savedToServer: false,
      status: 'SAVING',
      message: `MENYIMPAN ${enrichedPlan.title} ke server Firestore...`
    });
    surgicalSync('summative_plans', enrichedPlan.id, enrichedPlan).then((res) => {
      if (res.success) {
        setLastSaveStatus({
          success: true,
          savedToServer: true,
          status: 'SAVED_SERVER',
          count: 1,
          message: `Rencana "${enrichedPlan.title}" BERHASIL TERSIMPAN DI SERVER.`,
          timestamp: new Date().toISOString()
        });
      } else {
        setLastSaveStatus({
          success: false,
          savedToServer: false,
          status: res.quotaExceeded ? 'LOCAL_ONLY_QUOTA' : 'FAILED_SERVER',
          quotaExceeded: res.quotaExceeded,
          message: res.error || 'Gagal menyimpan rencana asesmen sumatif ke server.',
          error: res.error
        });
      }
    });

    logActivity(currentUser, 'Simpan Rencana Sumatif', `Menyimpan ${enrichedPlan.title} (${enrichedPlan.tpIds.length} TP).`);
    return { success: true };
  };

  const handleDeleteSummativePlan = async (
    planId: string
  ): Promise<{ success: boolean; error?: string }> => {
    const existing = (db.summativePlans || []).find((pl) => pl.id === planId);
    if (existing) {
      const authRes = authorizeSubjectAssessmentWrite({
        user: effectiveUser,
        subjectId: existing.subjectId,
        classId: existing.classId,
        academicYear: existing.academicYear,
        semester: existing.semester,
        teachers: db.teachers,
        teachingAssignments: db.teachingAssignments,
        assessmentPolicy: db.assessmentPolicy,
        authContext
      });
      if (!authRes.allowed) {
        const msg = authRes.reason || 'Akses ditolak untuk menghapus rencana asesmen sumatif.';
        pushAlert('error', msg);
        return { success: false, error: msg };
      }
    }

    const usage = checkSummativePlanInUse({
      planId,
      summativeAssessments: db.summativeAssessments
    });
    if (usage.inUse) {
      const msg = usage.reason || 'Rencana asesmen sumatif sudah memiliki nilai siswa dan tidak dapat dihapus.';
      pushAlert('error', msg);
      return { success: false, error: msg };
    }

    addDeletedEntityId('summative_plans', planId);
    updateDbAndSave(
      (prev) => ({
        ...prev,
        summativePlans: (prev.summativePlans || []).filter((pl) => pl.id !== planId)
      }),
      true
    );
    const deleted = await deleteDocFromFirestore('summative_plans', planId);
    logActivity(currentUser, 'Hapus Rencana Sumatif', `Menghapus rencana asesmen sumatif ID: ${planId}`);
    if (!deleted) {
      return {
        success: false,
        error: 'Rencana sumatif dihapus secara lokal, tetapi gagal menghapus dari server Firestore.'
      };
    }
    return { success: true };
  };

  const handleSaveFormativesBatch = (items: FormativeAssessment[]) => {
    const allowedItems = items.filter((item) =>
      authorizeSubjectAssessmentWrite({
        user: effectiveUser,
        subjectId: item.subjectId,
        classId: item.classId,
        academicYear: item.academicYear,
        semester: item.semester,
        teachers: db.teachers,
        teachingAssignments: db.teachingAssignments,
        assessmentPolicy: db.assessmentPolicy,
        authContext
      }).allowed
    );
    const nowIso = new Date().toISOString();
    const changedItems = filterChangedRecords(allowedItems, db.formativeAssessments).map((item) => ({
      ...item,
      updatedAt: nowIso
    }));
    if (changedItems.length === 0) return;

    updateDbAndSave((prev) => {
      const map = new Map((prev.formativeAssessments || []).map((a) => [a.id, a]));
      changedItems.forEach((item) => map.set(item.id, item));
      return { ...prev, formativeAssessments: Array.from(map.values()) };
    }, true);
    setLastSaveStatus({
      success: false,
      savedToServer: false,
      status: 'SAVING',
      message: `MENYIMPAN ${changedItems.length} perubahan data formatif ke server...`
    });
    saveBatchToFirestoreDirect('formative_assessments', changedItems).then((res) => {
      setLastSaveStatus(res);
      if (!res.success) {
        pushAlert('warning', res.message || 'Gagal menyinkronkan batch asesmen formatif ke server.');
      }
    });
  };

  const handleSaveSummativesBatch = (items: SummativeAssessment[]) => {
    const allowedItems = items.filter((item) =>
      authorizeSubjectAssessmentWrite({
        user: effectiveUser,
        subjectId: item.subjectId,
        classId: item.classId,
        academicYear: item.academicYear,
        semester: item.semester,
        teachers: db.teachers,
        teachingAssignments: db.teachingAssignments,
        assessmentPolicy: db.assessmentPolicy,
        authContext
      }).allowed
    );
    const nowIso = new Date().toISOString();
    const changedItems = filterChangedRecords(allowedItems, db.summativeAssessments).map((item) => ({
      ...item,
      updatedAt: nowIso
    }));
    if (changedItems.length === 0) return;

    updateDbAndSave((prev) => {
      const map = new Map((prev.summativeAssessments || []).map((a) => [a.id, a]));
      changedItems.forEach((item) => map.set(item.id, item));
      return { ...prev, summativeAssessments: Array.from(map.values()) };
    }, true);
    setLastSaveStatus({
      success: false,
      savedToServer: false,
      status: 'SAVING',
      message: `MENYIMPAN ${changedItems.length} perubahan data sumatif ke server...`
    });
    saveBatchToFirestoreDirect('summative_assessments', changedItems).then((res) => {
      setLastSaveStatus(res);
      if (!res.success) {
        pushAlert('warning', res.message || 'Gagal menyinkronkan batch asesmen sumatif ke server.');
      }
    });
  };

  const handleConfirmExcelImport = (payload: {
    scoresToSave: AssessmentScore[];
    summativesToSave: SummativeAssessment[];
    notificationMessage: string;
  }) => {
    const { scoresToSave, summativesToSave } = payload;
    handleSaveScores(scoresToSave);
    if (summativesToSave.length > 0) {
      handleSaveSummativesBatch(summativesToSave);
    }
  };

  const handleSaveSpreadsheetBatch = (payload: {
    scoresToSave: AssessmentScore[];
    summativesToSave: SummativeAssessment[];
    summativeIdsToDelete?: string[];
    notification?: AppNotification;
  }) => {
    const { scoresToSave, summativesToSave, summativeIdsToDelete = [], notification } = payload;
    const latestDb = dbRef.current;

    if (summativeIdsToDelete.length > 0) {
      const allowedDeleteIds = summativeIdsToDelete.filter((saId) => {
        const item = (latestDb.summativeAssessments || []).find((a) => a.id === saId);
        if (!item) return false;
        return authorizeSubjectAssessmentWrite({
          user: effectiveUser,
          subjectId: item.subjectId,
          classId: item.classId,
          academicYear: item.academicYear,
          semester: item.semester,
          teachers: latestDb.teachers,
          teachingAssignments: latestDb.teachingAssignments,
          assessmentPolicy: latestDb.assessmentPolicy,
          authContext
        }).allowed;
      });
      if (allowedDeleteIds.length > 0) {
        const deleteSet = new Set(allowedDeleteIds);
        updateDbAndSave((prev) => ({
          ...prev,
          summativeAssessments: (prev.summativeAssessments || []).filter(
            (a) => !deleteSet.has(a.id)
          )
        }), true);
        deleteBatchFromFirestoreDirect('summative_assessments', allowedDeleteIds).catch(() => {});
      }
    }

    if (summativesToSave.length > 0 && scoresToSave.length === 0) {
      handleSaveSummativesBatch(summativesToSave);
      return;
    }
    if (summativesToSave.length > 0) {
      // Save only genuinely changed summative component records without triggering unnecessary batch writes
      const allowedSummatives = summativesToSave.filter((item) =>
        authorizeSubjectAssessmentWrite({
          user: effectiveUser,
          subjectId: item.subjectId,
          classId: item.classId,
          academicYear: item.academicYear,
          semester: item.semester,
          teachers: latestDb.teachers,
          teachingAssignments: latestDb.teachingAssignments,
          assessmentPolicy: latestDb.assessmentPolicy,
          authContext
        }).allowed
      );
      const changedSummatives = filterChangedRecords(allowedSummatives, latestDb.summativeAssessments);
      if (changedSummatives.length > 0) {
        updateDbAndSave((prev) => {
          const map = new Map((prev.summativeAssessments || []).map((a) => [a.id, a]));
          changedSummatives.forEach((item) => map.set(item.id, item));
          return { ...prev, summativeAssessments: Array.from(map.values()) };
        }, true);
        saveBatchToFirestoreDirect('summative_assessments', changedSummatives).then((res) => {
          if (!res.success && !res.quotaExceeded && navigator.onLine) {
            pushAlert('warning', `${res.message || 'Sebagian komponen sumatif tertunda ke server.'} Data tetap aman di penyimpanan lokal browser.`);
          }
        });
      }
    }
    if (scoresToSave.length > 0) {
      handleSaveScores(scoresToSave, notification);
    }
  };

  const handleSaveDailyRecord = async (
    record: DailyAssessmentRecord
  ): Promise<{ success: boolean; message?: string }> => {
    const authRes = authorizeSubjectAssessmentWrite({
      user: effectiveUser,
      subjectId: record.subjectId,
      classId: record.classId,
      academicYear: record.academicYear,
      semester: record.semester,
      teachers: db.teachers,
      teachingAssignments: db.teachingAssignments,
      assessmentPolicy: db.assessmentPolicy,
      authContext
    });
    if (!authRes.allowed) {
      const msg = authRes.reason || 'Akses ditolak untuk menyimpan data Penilaian Harian.';
      pushAlert('error', msg);
      return { success: false, message: msg };
    }

    const enriched: DailyAssessmentRecord = {
      ...record,
      docType: 'penilaian_harian',
      teacherId: authRes.resolvedTeacherId || record.teacherId,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || record.updatedBy,
      updatedById: currentUser?.id || record.updatedById
    };

    updateDbAndSave((prev) => {
      const list = [...(prev.dailyAssessments || [])];
      const idx = list.findIndex((d) => d.id === enriched.id);
      if (idx >= 0) list[idx] = enriched;
      else list.push(enriched);
      return { ...prev, dailyAssessments: list };
    }, true);

    setLastSaveStatus({
      success: false,
      savedToServer: false,
      status: 'SAVING',
      message: 'Menyimpan data Penilaian Harian ke Firebase...'
    });
    const res = await saveDailyAssessmentRecordDirect(enriched);
    setLastSaveStatus(res);
    logActivity(
      currentUser,
      'Simpan Penilaian Harian',
      `Menyimpan nilai harian & pemetaan BAB untuk konteks ${enriched.id}.`
    );
    return {
      success: true,
      message: res.success
        ? res.message
        : res.quotaExceeded || !navigator.onLine
        ? res.message || 'Nilai Penilaian Harian tersimpan aman di penyimpanan lokal browser & siap sinkron otomatis ke Cloud.'
        : 'Nilai Penilaian Harian tersimpan aman di penyimpanan lokal browser (sinkronisasi Cloud tertunda).'
    };
  };

  const handleSyncDailyToSummative = async (payload: {
    updatedDailyRecord: DailyAssessmentRecord;
    scoresToSave: AssessmentScore[];
    summativesToSave: SummativeAssessment[];
    summativeIdsToDelete: string[];
    notification?: AppNotification;
    activityAction: string;
    activityDetails: string;
  }): Promise<{ success: boolean; message?: string }> => {
    const {
      updatedDailyRecord,
      scoresToSave,
      summativesToSave,
      summativeIdsToDelete,
      notification,
      activityAction,
      activityDetails
    } = payload;

    const latestDb = dbRef.current;
    const authRes = authorizeSubjectAssessmentWrite({
      user: effectiveUser,
      subjectId: updatedDailyRecord.subjectId,
      classId: updatedDailyRecord.classId,
      academicYear: updatedDailyRecord.academicYear,
      semester: updatedDailyRecord.semester,
      teachers: latestDb.teachers,
      teachingAssignments: latestDb.teachingAssignments,
      assessmentPolicy: latestDb.assessmentPolicy,
      authContext
    });
    if (!authRes.allowed) {
      const msg = authRes.reason || 'Akses ditolak untuk menyinkronkan nilai ke Asesmen Sumatif.';
      pushAlert('error', msg);
      return { success: false, message: msg };
    }

    const enrichedDaily: DailyAssessmentRecord = {
      ...updatedDailyRecord,
      docType: 'penilaian_harian',
      teacherId: authRes.resolvedTeacherId || updatedDailyRecord.teacherId
    };

    updateDbAndSave((prev) => {
      const list = [...(prev.dailyAssessments || [])];
      const idx = list.findIndex((d) => d.id === enrichedDaily.id);
      if (idx >= 0) list[idx] = enrichedDaily;
      else list.push(enrichedDaily);
      return { ...prev, dailyAssessments: list };
    }, true);

    if (scoresToSave.length > 0 || summativesToSave.length > 0 || summativeIdsToDelete.length > 0) {
      handleSaveSpreadsheetBatch({
        scoresToSave,
        summativesToSave,
        summativeIdsToDelete,
        notification
      });
    }

    const phRes = await saveDailyAssessmentRecordDirect(enrichedDaily);
    logActivity(currentUser, activityAction, activityDetails);
    return {
      success: true,
      message: phRes.success
        ? phRes.message
        : 'Sinkronisasi nilai ke Sumatif tersimpan aman di browser & akan otomatis dikirim ke Cloud saat kuota/koneksi pulih.'
    };
  };

  const handleUpdateSchoolWeights = (babWeight: number, sasWeight: number) => {
    const nowIso = new Date().toISOString();
    const updatedCurricula: Curriculum[] = [];
    markPendingMasterCollection('curricula');
    updateDbAndSave(
      (prev) => {
        const curriculaList = (prev.curricula || []).map((c) => {
          if (c.id === 'cur-merdeka' || c.id === prev.curricula[0]?.id) {
            const next = { ...c, formatifWeight: babWeight, sumatifWeight: sasWeight, updatedAt: nowIso };
            updatedCurricula.push(next);
            return next;
          }
          return c;
        });
        return { ...prev, curricula: curriculaList };
      },
      true
    );
    if (updatedCurricula.length > 0) {
      saveBatchToFirestoreDirect('curricula', updatedCurricula)
        .then((res) => {
          if (res.success) {
            clearPendingMasterCollection('curricula');
            bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
          }
        })
        .catch(() => {});
    }
  };

  const handleSaveFormative = (fa: FormativeAssessment) => {
    const authRes = authorizeSubjectAssessmentWrite({
      user: effectiveUser,
      subjectId: fa.subjectId,
      classId: fa.classId,
      academicYear: fa.academicYear,
      semester: fa.semester,
      teachers: db.teachers,
      teachingAssignments: db.teachingAssignments,
      assessmentPolicy: db.assessmentPolicy,
      authContext
    });
    if (!authRes.allowed) {
      pushAlert('error', authRes.reason || 'Akses simpan asesmen formatif ditolak.');
      return;
    }
    updateDbAndSave(
      (prev) => {
        const filtered = (prev.formativeAssessments || []).filter(a => a.id !== fa.id);
        return { ...prev, formativeAssessments: [...filtered, fa] };
      },
      false,
      { collection: 'formative_assessments', id: fa.id, data: fa }
    );
  };

  const handleSaveSummative = (sa: SummativeAssessment) => {
    const authRes = authorizeSubjectAssessmentWrite({
      user: effectiveUser,
      subjectId: sa.subjectId,
      classId: sa.classId,
      academicYear: sa.academicYear,
      semester: sa.semester,
      teachers: db.teachers,
      teachingAssignments: db.teachingAssignments,
      assessmentPolicy: db.assessmentPolicy,
      authContext
    });
    if (!authRes.allowed) {
      pushAlert('error', authRes.reason || 'Akses simpan asesmen sumatif ditolak.');
      return;
    }

    updateDbAndSave(
      (prev) => {
        const filtered = (prev.summativeAssessments || []).filter(a => a.id !== sa.id);
        const newSummatives = [...filtered, sa];

        // Harmonize sumatifMateriScores without ever overwriting locked/finalized finalScore or forcing 50:50
        const studentSummatives = newSummatives.filter(
          a =>
            a.studentId === sa.studentId &&
            a.subjectId === sa.subjectId &&
            a.academicYear === sa.academicYear &&
            a.semester === sa.semester
        );

        const tpAverages: Record<string, number> = {};
        const tpGroups: Record<string, number[]> = {};
        studentSummatives.forEach(a => {
          getSummativeTpIds(a).forEach((tpId) => {
            if (!tpGroups[tpId]) tpGroups[tpId] = [];
            tpGroups[tpId].push(a.score);
          });
        });
        Object.keys(tpGroups).forEach(tpId => {
          const vals = tpGroups[tpId];
          if (vals.length > 0) {
            tpAverages[tpId] = Math.round(vals.reduce((p, c) => p + c, 0) / vals.length);
          }
        });

        const scoreKey = (s: AssessmentScore) =>
          `${s.studentId}-${s.subjectId}-${(s.academicYear || '').replace(/\//g, '_')}-${s.semester}`;
        const targetKey = `${sa.studentId}-${sa.subjectId}-${(sa.academicYear || '').replace(/\//g, '_')}-${sa.semester}`;

        const existingScore = prev.scores.find(s => scoreKey(s) === targetKey);
        const legacyCheck = checkLegacyScoreProtection({
          score: existingScore,
          academicYears: prev.academicYears,
          assessmentPolicy: prev.assessmentPolicy,
          user: currentUser
        });

        // If existing score is protected/finalized, preserve score row untouched
        if (existingScore && legacyCheck.isProtected) {
          return {
            ...prev,
            summativeAssessments: newSummatives
          };
        }

        const weights = resolveSchoolWeights(prev.curricula, prev.assessmentPolicy);
        const contextChapters = filterChaptersForContext(prev.learningChapters || [], {
          subjectId: sa.subjectId,
          classId: sa.classId,
          academicYear: sa.academicYear,
          semester: sa.semester
        });
        const updatedChapterScores =
          contextChapters.length > 0
            ? aggregateChapterScoresFromSummatives({
                studentId: sa.studentId,
                subjectId: sa.subjectId,
                classId: sa.classId,
                academicYear: sa.academicYear,
                semester: sa.semester,
                chapters: contextChapters,
                summativeAssessments: newSummatives,
                existingChapterScores: existingScore?.chapterScores,
                existingScoreUpdatedAt: existingScore?.updatedAt
              })
            : existingScore?.chapterScores;

        const mergedLegacyMateri = { ...(existingScore?.sumatifMateriScores || {}), ...tpAverages };
        const calcResult = computeStudentReportScore({
          chapters: contextChapters,
          chapterScores: updatedChapterScores,
          sasScore: weights.sasConducted ? getEffectiveSasScore(existingScore) : undefined,
          formatifScores: existingScore?.formatifScores,
          manualFinalScore: existingScore?.manualFinalScore,
          lingkupMateriWeightPercent: weights.configuredLingkupMateriWeightPercent,
          sasWeightPercent: weights.configuredSasWeightPercent,
          sasConducted: weights.sasConducted,
          sasNotConductedPolicy: weights.sasNotConductedPolicy,
          assessmentPolicy: prev.assessmentPolicy,
          passingCriteria: weights.passingCriteria,
          legacyMateriScores: contextChapters.length > 0 ? undefined : mergedLegacyMateri
        });

        // Preserve existing finalScore unless school weights or explicit formula yielded a valid score for non-finalized records
        const resolvedFinalScore =
          existingScore?.manualFinalScore !== undefined
            ? existingScore.finalScore
            : calcResult.finalScore ?? existingScore?.finalScore ?? 0;
        const pred = calculatePredicate(resolvedFinalScore, weights.passingCriteria);
        const isManualOrLockedDesc =
          existingScore?.descriptionStatus === 'Sudah diedit guru' ||
          existingScore?.descriptionStatus === 'Sudah disimpan' ||
          existingScore?.descriptionStatus === 'Sudah difinalisasi';

        const deterministicId =
          existingScore?.id ||
          buildDeterministicScoreId(sa.studentId, sa.subjectId, sa.academicYear, sa.semester);

        const updatedScore: AssessmentScore = existingScore
          ? {
              ...existingScore,
              chapterScores: updatedChapterScores,
              sumatifMateriScores: mergedLegacyMateri,
              babAverage: calcResult.babAverage,
              babWeightPercent: calcResult.effectiveBabWeightPercent,
              sasWeightPercent: calcResult.effectiveSasWeightPercent,
              sumatifAverage: calcResult.sumatifAverage,
              rawFinalScore: calcResult.rawFinalScore,
              finalScoreBreakdown: calcResult.breakdownText,
              completenessStatus: calcResult.completenessStatus,
              hasMissingComponents: calcResult.hasMissingComponents,
              missingComponentNote: calcResult.missingComponentNote,
              finalScore: resolvedFinalScore,
              predicate: pred,
              descriptionStatus: isManualOrLockedDesc
                ? existingScore.descriptionStatus
                : (existingScore.descriptionStatus || 'Belum dibuat'),
              updatedAt: new Date().toISOString(),
              updatedBy: currentUser?.name,
              updatedById: currentUser?.id
            }
          : {
              id: deterministicId,
              studentId: sa.studentId,
              subjectId: sa.subjectId,
              classId: sa.classId,
              academicYear: sa.academicYear,
              semester: sa.semester,
              formatifScores: {},
              chapterScores: updatedChapterScores,
              sumatifMateriScores: tpAverages,
              babAverage: calcResult.babAverage,
              sumatifAverage: calcResult.sumatifAverage,
              sumatifAkhirSemester: 0,
              hasSasScore: false,
              finalScore: resolvedFinalScore,
              predicate: pred,
              highestCompetenceDesc: '',
              lowestCompetenceDesc: '',
              descriptionStatus: 'Belum dibuat',
              updatedAt: new Date().toISOString(),
              updatedBy: currentUser?.name,
              updatedById: currentUser?.id,
              status: 'SELESAI'
            };

        const updatedScores = prev.scores.some(s => scoreKey(s) === targetKey)
          ? prev.scores.map(s => (scoreKey(s) === targetKey ? updatedScore : s))
          : [...prev.scores, updatedScore];

        surgicalSync('assessment_scores', updatedScore.id, updatedScore).catch(() => {});

        return {
          ...prev,
          summativeAssessments: newSummatives,
          scores: updatedScores
        };
      },
      false,
      { collection: 'summative_assessments', id: sa.id, data: sa }
    );
  };

  const handleDeleteSummative = (id: string) => {
    const existing = (db.summativeAssessments || []).find(a => a.id === id);
    if (existing) {
      const authRes = authorizeSubjectAssessmentWrite({
        user: effectiveUser,
        subjectId: existing.subjectId,
        classId: existing.classId,
        academicYear: existing.academicYear,
        semester: existing.semester,
        teachers: db.teachers,
        teachingAssignments: db.teachingAssignments,
        assessmentPolicy: db.assessmentPolicy,
        authContext
      });
      if (!authRes.allowed) {
        pushAlert('error', authRes.reason || 'Akses hapus nilai sumatif ditolak.');
        return;
      }
    }
    updateDbAndSave(
      (prev) => ({
        ...prev,
        summativeAssessments: (prev.summativeAssessments || []).filter(a => a.id !== id)
      }),
      true
    );
    deleteDocFromFirestore('summative_assessments', id).catch(() => {});
  };

  const handleSaveKKTP = (config: KKTPConfig) => {
    const stampedConfig: KKTPConfig = {
      ...config,
      updatedAt: new Date().toISOString()
    };
    updateDbAndSave(
      (prev) => {
        const filtered = (prev.kktpConfigs || []).filter(c => c.tpId !== stampedConfig.tpId);
        return { ...prev, kktpConfigs: [...filtered, stampedConfig] };
      },
      false,
      { collection: 'kktp_configs', id: stampedConfig.id, data: stampedConfig }
    );
  };

  const handleSaveFinalScoreConfig = (config: SubjectFinalScoreConfig) => {
    const stampedConfig: SubjectFinalScoreConfig = {
      ...config,
      updatedAt: new Date().toISOString()
    };
    updateDbAndSave(
      (prev) => {
        const filtered = (prev.finalScoreConfigs || []).filter(c => c.subjectId !== stampedConfig.subjectId || c.classId !== stampedConfig.classId);
        return { ...prev, finalScoreConfigs: [...filtered, stampedConfig] };
      },
      false,
      {
        collection: 'final_score_configs',
        id: `${stampedConfig.subjectId}_${stampedConfig.classId}`,
        data: stampedConfig
      }
    );
  };

  const handleUpdateSchoolSettings = (updated: Partial<SchoolProfile>) => {
    const nowIso = new Date().toISOString();
    const mergedSchool: SchoolProfile = {
      ...dbRef.current.schoolProfile,
      ...updated,
      updatedAt: nowIso,
      updatedBy: currentUser?.name || dbRef.current.schoolProfile.updatedBy
    };
    markPendingMasterCollection('schools');

    const updatedGrade7Students: Student[] = [];
    if (updated.acceptedDateGrade7) {
      markPendingMasterCollection('students');
    }

    updateDbAndSave(
      (prev) => {
        let newStudents = prev.students;
        if (updated.acceptedDateGrade7) {
          const newDate = updated.acceptedDateGrade7.trim() || DEFAULT_GRADE_7_ADMISSION_DATE;
          newStudents = prev.students.map((student) => {
            const cls = prev.classrooms.find((c) => c.id === student.classId);
            if (isGrade7StudentOrClass(student, cls)) {
              const nextStudent: Student = {
                ...student,
                acceptedClass: student.acceptedClass || 'VII',
                acceptedDate: newDate,
                updatedAt: nowIso
              };
              updatedGrade7Students.push(nextStudent);
              return nextStudent;
            }
            return student;
          });
        }

        return {
          ...prev,
          schoolProfile: {
            ...prev.schoolProfile,
            ...updated,
            updatedAt: nowIso,
            updatedBy: currentUser?.name || prev.schoolProfile.updatedBy
          },
          students: newStudents
        };
      },
      false,
      { collection: 'schools', id: 'smpn1rangsang', data: mergedSchool }
    );

    if (updated.acceptedDateGrade7 && updatedGrade7Students.length > 0) {
      saveBatchToFirestoreDirect('students', updatedGrade7Students)
        .then((res) => {
          if (res.success) {
            clearPendingMasterCollection('students');
          }
        })
        .catch(() => {});
    }

    bumpCloudAppStateMeta({
      ...(updatedGrade7Students.length > 0 ? { masterUpdated: true } : { schoolUpdated: true }),
      updatedBy: currentUser?.name
    });
    logActivity(
      currentUser,
      'Ubah Pengaturan Sekolah',
      updated.acceptedDateGrade7
        ? `Memperbarui tanggal diterima Kelas VII ke "${updated.acceptedDateGrade7}" untuk ${updatedGrade7Students.length} siswa.`
        : 'Memperbarui tahun pelajaran, semester, atau tanggal bagi rapor.'
    );
  };

  const handleSetGrade7AcceptedDate = (newDate: string) => {
    const cleanDate = newDate.trim() || DEFAULT_GRADE_7_ADMISSION_DATE;
    handleUpdateSchoolSettings({ acceptedDateGrade7: cleanDate });
  };

  const handleApplyRemoteData = (remoteData: Partial<AppDatabase>) => {
    updateDbAndSave((prev) => mergeRemoteDatabaseSafely(prev, remoteData), true);
    logActivity(currentUser, 'Sinkronisasi Cloud Firestore', 'Memperbarui data lokal dari Cloud Firestore.');
  };

  const handleNavigateToPrint = (studentId?: string) => {
    if (studentId) setTargetPrintStudentId(studentId);
    handleSelectMenu('cetak-rapor');
  };

  // ============================================================================
  // Handlers for Modul Kokurikuler (Local-first + Auto-sync saat Cloud/kuota pulih)
  // ============================================================================
  const handleSaveKokurikulerGroup = async (
    group: KokurikulerGroup
  ): Promise<{
    success: boolean;
    savedToServer?: boolean;
    savedLocally?: boolean;
    quotaExceeded?: boolean;
    message?: string;
    error?: string;
  }> => {
    const stampedGroup: KokurikulerGroup = {
      ...group,
      updatedAt: new Date().toISOString()
    };
    removeDeletedEntityId('kokurikulerGroups', stampedGroup.id);
    updateDbAndSave(
      (prev) => {
        const list = [...(prev.kokurikulerGroups || [])];
        const idx = list.findIndex((g) => g.id === stampedGroup.id);
        if (idx >= 0) list[idx] = stampedGroup;
        else list.push(stampedGroup);
        return { ...prev, kokurikulerGroups: list };
      },
      true
    );
    logActivity(
      currentUser,
      'Simpan Kelompok Kokurikuler',
      `Menyimpan kelompok kokurikuler: ${stampedGroup.name} (${stampedGroup.code})`
    );

    const syncRes = await surgicalSync('kokurikuler_groups', stampedGroup.id, stampedGroup);
    if (syncRes.success) {
      setLastSaveStatus({
        success: true,
        savedToServer: true,
        status: 'SAVED_SERVER',
        count: 1,
        message: `Kelompok "${stampedGroup.name}" tersimpan di server Cloud.`,
        timestamp: new Date().toISOString()
      });
      return { success: true, savedToServer: true };
    }

    const localMsg =
      'Kelompok kokurikuler tersimpan aman di penyimpanan lokal browser dan akan otomatis disinkronkan ke Cloud saat koneksi/kuota pulih (~15.00 WIB).';
    setLastSaveStatus({
      success: false,
      savedToServer: false,
      status: syncRes.quotaExceeded ? 'LOCAL_ONLY_QUOTA' : 'FAILED_SERVER',
      quotaExceeded: syncRes.quotaExceeded,
      message: localMsg,
      error: syncRes.error
    });
    return {
      success: true,
      savedToServer: false,
      savedLocally: true,
      quotaExceeded: syncRes.quotaExceeded,
      message: localMsg
    };
  };

  const handleDeleteKokurikulerGroup = async (
    groupId: string
  ): Promise<{
    success: boolean;
    savedToServer?: boolean;
    savedLocally?: boolean;
    message?: string;
    error?: string;
  }> => {
    addDeletedEntityId('kokurikulerGroups', groupId);
    updateDbAndSave(
      (prev) => ({
        ...prev,
        kokurikulerGroups: (prev.kokurikulerGroups || []).filter((g) => g.id !== groupId)
      }),
      true
    );
    logActivity(currentUser, 'Hapus Kelompok Kokurikuler', `Menghapus kelompok kokurikuler ID: ${groupId}`);
    const deleted = await deleteDocFromFirestore('kokurikuler_groups', groupId);
    return {
      success: true,
      savedToServer: deleted,
      savedLocally: !deleted,
      message: deleted
        ? undefined
        : 'Kelompok dihapus di penyimpanan lokal dan ditandai untuk dihapus di Cloud saat koneksi/kuota pulih.'
    };
  };

  const handleSaveKokurikulerActivity = async (
    activity: KokurikulerActivity
  ): Promise<{
    success: boolean;
    savedToServer?: boolean;
    savedLocally?: boolean;
    quotaExceeded?: boolean;
    message?: string;
    error?: string;
  }> => {
    const stampedActivity: KokurikulerActivity = {
      ...activity,
      updatedAt: new Date().toISOString()
    };
    removeDeletedEntityId('kokurikulerActivities', stampedActivity.id);
    updateDbAndSave(
      (prev) => {
        const list = [...(prev.kokurikulerActivities || [])];
        const idx = list.findIndex((a) => a.id === stampedActivity.id);
        if (idx >= 0) list[idx] = stampedActivity;
        else list.push(stampedActivity);
        return { ...prev, kokurikulerActivities: list };
      },
      true
    );
    logActivity(currentUser, 'Simpan Kegiatan Kokurikuler', `Menyimpan kegiatan kokurikuler: ${stampedActivity.name}`);

    const syncRes = await surgicalSync('kokurikuler_activities', stampedActivity.id, stampedActivity);
    if (syncRes.success) {
      setLastSaveStatus({
        success: true,
        savedToServer: true,
        status: 'SAVED_SERVER',
        count: 1,
        message: `Kegiatan "${stampedActivity.name}" tersimpan di server Cloud.`,
        timestamp: new Date().toISOString()
      });
      return { success: true, savedToServer: true };
    }

    const localMsg =
      'Kegiatan kokurikuler tersimpan aman di penyimpanan lokal browser dan akan otomatis disinkronkan ke Cloud saat koneksi/kuota pulih (~15.00 WIB).';
    setLastSaveStatus({
      success: false,
      savedToServer: false,
      status: syncRes.quotaExceeded ? 'LOCAL_ONLY_QUOTA' : 'FAILED_SERVER',
      quotaExceeded: syncRes.quotaExceeded,
      message: localMsg,
      error: syncRes.error
    });
    return {
      success: true,
      savedToServer: false,
      savedLocally: true,
      quotaExceeded: syncRes.quotaExceeded,
      message: localMsg
    };
  };

  const handleDeleteKokurikulerActivity = async (
    activityId: string
  ): Promise<{
    success: boolean;
    savedToServer?: boolean;
    savedLocally?: boolean;
    message?: string;
    error?: string;
  }> => {
    addDeletedEntityId('kokurikulerActivities', activityId);
    updateDbAndSave(
      (prev) => ({
        ...prev,
        kokurikulerActivities: (prev.kokurikulerActivities || []).filter((a) => a.id !== activityId)
      }),
      true
    );
    logActivity(currentUser, 'Hapus Kegiatan Kokurikuler', `Menghapus kegiatan kokurikuler ID: ${activityId}`);
    const deleted = await deleteDocFromFirestore('kokurikuler_activities', activityId);
    return {
      success: true,
      savedToServer: deleted,
      savedLocally: !deleted,
      message: deleted
        ? undefined
        : 'Kegiatan dihapus di penyimpanan lokal dan ditandai untuk dihapus di Cloud saat koneksi/kuota pulih.'
    };
  };

  const handleSaveKokurikulerDimensions = async (
    dims: KokurikulerDimensionMaster[]
  ): Promise<{
    success: boolean;
    savedToServer?: boolean;
    savedLocally?: boolean;
    quotaExceeded?: boolean;
    message?: string;
    error?: string;
  }> => {
    const nowIso = new Date().toISOString();
    const stampedDims = dims.map((d) => ({ ...d, updatedAt: nowIso }));
    updateDbAndSave((prev) => ({ ...prev, kokurikulerDimensions: stampedDims }), true);
    logActivity(currentUser, 'Simpan Referensi Dimensi Kokurikuler', `Memperbarui status master ${stampedDims.length} dimensi Profil Lulusan.`);

    const res = await saveBatchToFirestoreDirect('kokurikuler_dimensions', stampedDims);
    if (res.success) {
      clearPendingMasterCollection('kokurikuler_dimensions');
      bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
      return { success: true, savedToServer: true };
    }

    markPendingMasterCollection('kokurikuler_dimensions');
    return {
      success: true,
      savedToServer: false,
      savedLocally: true,
      quotaExceeded: res.quotaExceeded,
      message:
        'Referensi dimensi tersimpan di penyimpanan lokal browser dan akan disinkronkan ke Cloud saat koneksi/kuota pulih (~15.00 WIB).'
    };
  };

  const handleSaveKokurikulerThemes = async (
    themes: KokurikulerThemeMaster[]
  ): Promise<{
    success: boolean;
    savedToServer?: boolean;
    savedLocally?: boolean;
    quotaExceeded?: boolean;
    message?: string;
    error?: string;
  }> => {
    const nowIso = new Date().toISOString();
    const stampedThemes = themes.map((t) => ({ ...t, updatedAt: nowIso }));
    updateDbAndSave((prev) => ({ ...prev, kokurikulerThemes: stampedThemes }), true);
    logActivity(currentUser, 'Simpan Tema Kokurikuler', `Memperbarui ${stampedThemes.length} tema kegiatan kokurikuler.`);

    // firestore.rules allows only ['id', 'name', 'description', 'isActive'] on kokurikuler_themes
    const remoteSafeThemes = stampedThemes.map((t) => ({
      id: t.id,
      name: t.name,
      ...(t.description ? { description: t.description } : {}),
      isActive: t.isActive
    }));
    const res = await saveBatchToFirestoreDirect('kokurikuler_themes', remoteSafeThemes);
    if (res.success) {
      clearPendingMasterCollection('kokurikuler_themes');
      bumpCloudAppStateMeta({ masterUpdated: true, updatedBy: currentUser?.name });
      return { success: true, savedToServer: true };
    }

    markPendingMasterCollection('kokurikuler_themes');
    return {
      success: true,
      savedToServer: false,
      savedLocally: true,
      quotaExceeded: res.quotaExceeded,
      message:
        'Daftar tema tersimpan di penyimpanan lokal browser dan akan disinkronkan ke Cloud saat koneksi/kuota pulih (~15.00 WIB).'
    };
  };

  const handleSaveKokurikulerScores = async (
    newScores: KokurikulerScore[]
  ): Promise<{
    success: boolean;
    count: number;
    savedToServer?: boolean;
    savedLocally?: boolean;
    quotaExceeded?: boolean;
    message?: string;
    error?: string;
  }> => {
    const changedScores = filterChangedRecords(newScores, dbRef.current.kokurikulerScores);
    if (changedScores.length === 0) {
      return { success: true, count: 0, savedToServer: true };
    }
    const nowIso = new Date().toISOString();
    const stampedScores = changedScores.map((sc) => ({
      ...sc,
      updatedAt: nowIso
    }));

    updateDbAndSave(
      (prev) => {
        const map = new Map((prev.kokurikulerScores || []).map((s) => [s.id, s]));
        stampedScores.forEach((sc) => map.set(sc.id, sc));
        return { ...prev, kokurikulerScores: Array.from(map.values()) };
      },
      true
    );
    logActivity(
      currentUser,
      'Simpan Nilai Kokurikuler',
      `Menyimpan ${stampedScores.length} perubahan capaian subdimensi kokurikuler.`
    );

    setLastSaveStatus({
      success: false,
      savedToServer: false,
      status: 'SAVING',
      message: `Menyimpan ${stampedScores.length} capaian kokurikuler ke Cloud...`
    });

    const res = await saveKokurikulerScoresDirect(stampedScores);
    if (res.success) {
      setLastSaveStatus({
        success: true,
        savedToServer: true,
        status: 'SAVED_SERVER',
        count: res.count,
        message: `${res.count} capaian kokurikuler berhasil tersimpan di server Cloud.`,
        timestamp: new Date().toISOString()
      });
      return { success: true, count: res.count, savedToServer: true };
    }

    const localMsg = `${stampedScores.length} capaian kokurikuler tersimpan aman di penyimpanan lokal browser dan akan otomatis disinkronkan ke Cloud saat koneksi/kuota pulih (~15.00 WIB).`;
    setLastSaveStatus({
      success: false,
      savedToServer: false,
      status: res.quotaExceeded ? 'LOCAL_ONLY_QUOTA' : 'FAILED_SERVER',
      quotaExceeded: res.quotaExceeded,
      message: localMsg,
      error: res.error
    });
    return {
      success: true,
      count: stampedScores.length,
      savedToServer: false,
      savedLocally: true,
      quotaExceeded: res.quotaExceeded,
      message: localMsg
    };
  };

  const handleSaveKokurikulerDescriptions = async (
    newDescs: KokurikulerDescription[]
  ): Promise<{
    success: boolean;
    count: number;
    savedToServer?: boolean;
    savedLocally?: boolean;
    quotaExceeded?: boolean;
    message?: string;
    error?: string;
  }> => {
    const changedDescs = filterChangedRecords(newDescs, dbRef.current.kokurikulerDescriptions);
    if (changedDescs.length === 0) {
      return { success: true, count: 0, savedToServer: true };
    }
    const nowIso = new Date().toISOString();
    const stampedDescs = changedDescs.map((d) => ({
      ...d,
      updatedAt: nowIso
    }));

    updateDbAndSave(
      (prev) => {
        const map = new Map((prev.kokurikulerDescriptions || []).map((d) => [d.id, d]));
        stampedDescs.forEach((d) => map.set(d.id, d));
        return { ...prev, kokurikulerDescriptions: Array.from(map.values()) };
      },
      true
    );
    logActivity(
      currentUser,
      'Simpan Deskripsi Kokurikuler',
      `Menyimpan ${stampedDescs.length} perubahan deskripsi rapor kokurikuler.`
    );

    setLastSaveStatus({
      success: false,
      savedToServer: false,
      status: 'SAVING',
      message: `Menyimpan ${stampedDescs.length} deskripsi kokurikuler ke Cloud...`
    });

    const res = await saveKokurikulerDescriptionsDirect(stampedDescs);
    if (res.success) {
      setLastSaveStatus({
        success: true,
        savedToServer: true,
        status: 'SAVED_SERVER',
        count: res.count,
        message: `${res.count} deskripsi kokurikuler berhasil tersimpan di server Cloud.`,
        timestamp: new Date().toISOString()
      });
      return { success: true, count: res.count, savedToServer: true };
    }

    const localMsg = `${stampedDescs.length} deskripsi kokurikuler tersimpan aman di penyimpanan lokal browser dan akan otomatis disinkronkan ke Cloud saat koneksi/kuota pulih (~15.00 WIB).`;
    setLastSaveStatus({
      success: false,
      savedToServer: false,
      status: res.quotaExceeded ? 'LOCAL_ONLY_QUOTA' : 'FAILED_SERVER',
      quotaExceeded: res.quotaExceeded,
      message: localMsg,
      error: res.error
    });
    return {
      success: true,
      count: stampedDescs.length,
      savedToServer: false,
      savedLocally: true,
      quotaExceeded: res.quotaExceeded,
      message: localMsg
    };
  };

  // If user is not authenticated or not logged in, show official Login View
  if (!isAuthenticated || !currentUser) {
    return (
      <LoginView
        school={db.schoolProfile}
        allUsers={db.users}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex font-sans text-slate-800 antialiased selection:bg-blue-600 selection:text-white">
      {/* Sidebar navigation */}
      <Sidebar
        activeMenu={activeMenu}
        onSelectMenu={handleSelectMenu}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        userRole={effectiveUser.role}
        counts={{
          students: db.students.length,
          teachers: db.teachers.length,
          classes: db.classrooms.length,
          subjects: db.subjects.length
        }}
      />

      {/* Main Content Container (ml-72 on desktop, full width on mobile) */}
      <div className="flex-1 flex flex-col min-w-0 md:ml-72 min-h-screen print:ml-0 print:m-0 print:w-full print:min-h-0">
        {/* Header bar */}
        <Header
          school={db.schoolProfile}
          currentUser={effectiveUser}
          onSwitchUser={handleSwitchUser}
          allUsers={db.users}
          notifications={db.notifications}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onToggleSidebar={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
          onOpenQuickSettings={() => setIsQuickSettingsOpen(true)}
          cloudSyncState={cloudSyncState}
          onTriggerSync={handleManualSyncToCloud}
          onReconnect={handleReconnect}
          onLogout={handleLogout}
          activeDutyMode={dutyMode}
          onToggleDutyMode={handleToggleDutyMode}
          canSwitchDutyMode={canSwitchDutyMode}
          homeroomClassName={homeroomClass?.name}
          authContext={authContext}
          lastSaveStatus={lastSaveStatus}
        />

        {/* Global App-Wide Local Storage Mode Strip */}
        {(cloudSyncState.status === 'quota_exceeded' ||
          cloudSyncState.status === 'offline' ||
          cloudSyncState.status === 'error') && (
          <div
            className={`mx-4 sm:mx-6 lg:mx-8 mt-4 p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 print:hidden ${
              cloudSyncState.status === 'quota_exceeded'
                ? 'bg-sky-50 border-sky-200 text-sky-900'
                : cloudSyncState.status === 'offline'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
              <HardDrive className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-sky-700" />
              <div className="min-w-0">
                <span className="font-bold">
                  {cloudSyncState.status === 'quota_exceeded'
                    ? 'Penyimpanan Lokal Aktif (Seluruh Aplikasi): '
                    : cloudSyncState.status === 'offline'
                    ? 'Mode Offline (Penyimpanan Lokal Aktif): '
                    : cloudSyncState.permissionDenied
                    ? 'Verifikasi Sesi Cloud Diperlukan: '
                    : 'Sinkronisasi Cloud Tertunda (Penyimpanan Lokal Aktif): '}
                </span>
                <span className="text-slate-700">
                  {cloudSyncState.permissionDenied
                    ? cloudSyncState.message
                    : 'Semua perubahan nilai, ceklis deskripsi, kokurikuler, ekskul, absensi, serta data sekolah & master tetap tersimpan dan terlihat di browser ini, dan otomatis disinkronkan ke Cloud saat kuota reset (~15.00 WIB) atau koneksi pulih.'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {cloudSyncState.permissionDenied && effectiveUser.role === 'admin' && (
                <button
                  type="button"
                  onClick={handleVerifyCloudWithGoogle}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs transition cursor-pointer"
                >
                  Verifikasi Google Admin
                </button>
              )}
              {cloudSyncState.permissionDenied && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-xs transition cursor-pointer"
                >
                  Masuk Ulang
                </button>
              )}
              <button
                type="button"
                onClick={handleReconnect}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-bold shadow-xs transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Cek & Sinkronkan Cloud
              </button>
            </div>
          </div>
        )}

        {/* Admin Weak/Default Password Warning Banner */}
        {effectiveUser.role === 'admin' && isWeakOrDefaultPassword(currentUser) && (
          <div className="mx-4 sm:mx-6 lg:mx-8 mt-4 p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-3 shadow-xs print:hidden">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-amber-600" />
              <div className="min-w-0">
                <span className="font-bold">Peringatan Keamanan Akun Admin: </span>
                <span>
                  Akun Administrator Anda saat ini masih memakai kata sandi bawaan atau kurang dari 6 karakter. Segera ubah kata sandi minimal 8 karakter agar akun sekolah terlindungi.
                </span>
              </div>
            </div>
            {activeMenu !== 'manajemen-pengguna' && (
              <button
                type="button"
                onClick={() => handleSelectMenu('manajemen-pengguna')}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-xs transition shrink-0 cursor-pointer"
              >
                Ganti Sandi Sekarang
              </button>
            )}
          </div>
        )}

        {/* Global Action / Server Error / Conflict Banner */}
        {appAlertBanner && (
          <div
            className={`mx-4 sm:mx-6 lg:mx-8 mt-4 p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 shadow-xs print:hidden ${
              appAlertBanner.type === 'error'
                ? 'bg-rose-50 border-rose-300 text-rose-900'
                : appAlertBanner.type === 'warning'
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-emerald-50 border-emerald-300 text-emerald-900'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {appAlertBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{appAlertBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setAppAlertBanner(null)}
              className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Main Content Area */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 custom-scrollbar print:p-0 print:m-0 print:overflow-visible">
          {activeMenu === 'dashboard' && (
            <DashboardView
              school={db.schoolProfile}
              students={db.students}
              teachers={db.teachers}
              classrooms={db.classrooms}
              subjects={db.subjects}
              scores={db.scores}
              currentUser={effectiveUser}
              onNavigate={handleSelectMenu}
              onOpenQuickSettings={() => setIsQuickSettingsOpen(true)}
              cloudSyncState={cloudSyncState}
              onReconnect={handleReconnect}
            />
          )}

          {activeMenu === 'data-referensi' && <DataReferensiView />}

          {activeMenu === 'buku-induk' && (
            <BukuIndukView
              school={db.schoolProfile}
              students={db.students}
              classrooms={db.classrooms}
              subjects={db.subjects}
              scores={db.scores}
              attendanceList={db.attendance}
              extracurriculars={db.extracurriculars}
              studentExtracurriculars={db.studentExtracurriculars}
              homeroomNotes={db.homeroomNotes}
              studentMutations={db.studentMutations || []}
              studentAchievements={db.studentAchievements || []}
              kokurikulerProjects={db.kokurikulerProjects || []}
              currentUser={effectiveUser}
            />
          )}

          {activeMenu === 'manajemen-tahun-ajaran' && (
            effectiveUser.role === 'admin' || effectiveUser.role === 'kepsek' ? (
              <ManajemenTahunAjaranView
                schoolProfile={db.schoolProfile}
                academicYears={db.academicYears || []}
                students={db.students}
                scores={db.scores}
                auditLogs={db.auditLogs}
                currentUser={effectiveUser}
                onUpdateAcademicYears={(years, activeYear, activeSemester, reportDate) => {
                  handleUpdateAcademicYears(years, activeYear, activeSemester);
                  if (reportDate) {
                    handleUpdateSchoolSettings({ reportDate });
                  }
                }}
                onLogAudit={(action, details) => logActivity(currentUser, action, details)}
              />
            ) : (
              <SecurityAccessDenied
                currentUser={effectiveUser}
                customMessage="Akses Ditolak: Manajemen Tahun Ajaran & Semester hanya dapat diakses oleh Administrator dan Kepala Sekolah."
              />
            )
          )}

          {activeMenu === 'data-sekolah' && (
            effectiveUser.role === 'admin' || effectiveUser.role === 'kepsek' ? (
              <DataSekolahView
                school={db.schoolProfile}
                onSave={handleSaveSchool}
                currentUser={effectiveUser}
              />
            ) : (
              <SecurityAccessDenied
                currentUser={effectiveUser}
                customMessage="Akses Ditolak: Data Identitas Sekolah hanya dapat diakses oleh Administrator dan Kepala Sekolah."
              />
            )
          )}

          {activeMenu === 'data-guru' && (
            effectiveUser.role === 'admin' || effectiveUser.role === 'kepsek' ? (
              <DataGuruView
                teachers={db.teachers}
                subjects={db.subjects}
                classrooms={db.classrooms}
                onSaveTeacher={handleSaveTeacher}
                onDeleteTeacher={handleDeleteTeacher}
                currentUser={effectiveUser}
              />
            ) : (
              <SecurityAccessDenied
                currentUser={effectiveUser}
                customMessage="Akses Ditolak: Pengelolaan Data Guru & GTK hanya diperuntukkan bagi Administrator Sistem."
              />
            )
          )}

          {activeMenu === 'data-siswa' && (
            <DataSiswaView
              students={db.students}
              classrooms={db.classrooms}
              school={db.schoolProfile}
              onSaveStudent={handleSaveStudent}
              onDeleteStudent={handleDeleteStudent}
              onNavigateToImport={() => handleSelectMenu('impor-ekspor')}
              currentUser={effectiveUser}
            />
          )}

          {activeMenu === 'kartu-pelajar' && (
            <KartuPelajarView
              school={db.schoolProfile}
              students={db.students}
              classrooms={db.classrooms}
              currentUser={effectiveUser}
            />
          )}

          {activeMenu === 'rombel' && (
            <RombelView
              classrooms={db.classrooms}
              teachers={db.teachers}
              curricula={db.curricula}
              students={db.students}
              onSaveClassroom={handleSaveClassroom}
              onDeleteClassroom={handleDeleteClassroom}
              currentUser={effectiveUser}
            />
          )}

          {activeMenu === 'data-mapel' && (
            <DataMapelView
              subjects={db.subjects}
              onSaveSubject={handleSaveSubject}
              onDeleteSubject={handleDeleteSubject}
              currentUser={effectiveUser}
            />
          )}

          {activeMenu === 'data-kurikulum' && (
            <DataKurikulumView
              curricula={db.curricula}
              onSaveCurricula={handleSaveCurricula}
              currentUser={effectiveUser}
            />
          )}

          {activeMenu === 'penugasan-guru' && (
            <PenugasanGuruView
              teachers={db.teachers}
              subjects={db.subjects}
              classrooms={db.classrooms}
              students={db.students}
              teachingAssignments={db.teachingAssignments || []}
              onSaveAssignments={handleSaveTeachingAssignments}
              onDeleteAssignment={handleDeleteTeachingAssignment}
              onRefreshFromCloud={handleManualSyncToCloud}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
            />
          )}

          {activeMenu === 'data-pembelajaran' && (
            <DataPembelajaranView
              learningObjectives={db.learningObjectives}
              subjects={db.subjects}
              curricula={db.curricula}
              onSaveObjective={handleSaveObjective}
              onDeleteObjective={handleDeleteObjective}
              currentUser={effectiveUser}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              teachingAssignments={db.teachingAssignments || EMPTY_ARRAY}
              teachers={db.teachers}
              assessmentPolicy={db.assessmentPolicy || DEFAULT_ASSESSMENT_POLICY}
            />
          )}

          {activeMenu === 'data-ekskul' && (
            <DataEkskulView
              extracurriculars={db.extracurriculars}
              studentExtracurriculars={db.studentExtracurriculars}
              classrooms={db.classrooms}
              students={db.students}
              onSaveExtracurricular={handleSaveExtracurricular}
              onDeleteExtracurricular={handleDeleteExtracurricular}
              onSaveStudentEkskul={handleSaveStudentEkskul}
              onSaveStudentEkskulBatch={handleSaveStudentEkskulBatch}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
            />
          )}

          {activeMenu === 'data-absensi' && (
            <DataAbsensiView
              attendanceList={db.attendance}
              classrooms={db.classrooms}
              students={db.students}
              onSaveAttendance={handleSaveAttendance}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
            />
          )}

          {activeMenu === 'kktp-config' && (
            <KKTPConfigView
              subjects={db.subjects}
              learningObjectives={db.learningObjectives}
              kktpConfigs={db.kktpConfigs || []}
              onSaveKKTP={handleSaveKKTP}
              currentUser={effectiveUser}
              teachingAssignments={db.teachingAssignments || []}
              teachers={db.teachers}
            />
          )}

          {activeMenu === 'penilaian-harian' && (
            <PenilaianHarianView
              school={db.schoolProfile}
              classrooms={db.classrooms}
              subjects={db.subjects}
              students={db.students}
              teachers={db.teachers}
              teachingAssignments={db.teachingAssignments || EMPTY_ARRAY}
              curricula={db.curricula}
              learningChapters={db.learningChapters || EMPTY_ARRAY}
              summativeAssessments={db.summativeAssessments || EMPTY_ARRAY}
              scores={db.scores}
              dailyAssessments={db.dailyAssessments || EMPTY_ARRAY}
              academicYears={db.academicYears}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
              assessmentPolicy={db.assessmentPolicy || DEFAULT_ASSESSMENT_POLICY}
              authContext={authContext}
              lastSaveStatus={lastSaveStatus}
              onSaveDailyRecord={handleSaveDailyRecord}
              onSyncDailyToSummative={handleSyncDailyToSummative}
              onNavigateToSumatif={() => handleSelectMenu('asesmen-sumatif')}
              onNavigateToSpreadsheet={() => handleSelectMenu('pengolahan-nilai-tabel')}
              onNavigateToTeachingAssignments={() => handleSelectMenu('penugasan-guru')}
            />
          )}

          {activeMenu === 'asesmen-formatif' && (
            <AsesmenFormatifView
              classrooms={db.classrooms}
              subjects={db.subjects}
              students={db.students}
              learningObjectives={db.learningObjectives}
              learningChapters={db.learningChapters || EMPTY_ARRAY}
              summativePlans={db.summativePlans || EMPTY_ARRAY}
              formativeAssessments={db.formativeAssessments || EMPTY_ARRAY}
              summativeAssessments={db.summativeAssessments || EMPTY_ARRAY}
              scores={db.scores}
              onSaveScores={handleSaveScores}
              onSaveObjective={handleSaveObjective}
              onDeleteObjective={handleDeleteObjective}
              onNavigateToSpreadsheet={() => handleSelectMenu('pengolahan-nilai-tabel')}
              currentUser={effectiveUser}
              teachingAssignments={db.teachingAssignments || EMPTY_ARRAY}
              teachers={db.teachers}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              assessmentPolicy={db.assessmentPolicy || DEFAULT_ASSESSMENT_POLICY}
              authContext={authContext}
            />
          )}

          {activeMenu === 'asesmen-sumatif' && (
            <AsesmenSumatifView
              classrooms={db.classrooms}
              subjects={db.subjects}
              students={db.students}
              curricula={db.curricula}
              learningObjectives={db.learningObjectives}
              learningChapters={db.learningChapters || EMPTY_ARRAY}
              summativePlans={db.summativePlans || EMPTY_ARRAY}
              summativeAssessments={db.summativeAssessments || EMPTY_ARRAY}
              scores={db.scores}
              onSaveScores={handleSaveScores}
              onSaveLearningChapter={handleSaveLearningChapter}
              onDeleteLearningChapter={handleDeleteLearningChapter}
              onNavigateToSpreadsheet={() => handleSelectMenu('pengolahan-nilai-tabel')}
              currentUser={effectiveUser}
              teachingAssignments={db.teachingAssignments || EMPTY_ARRAY}
              teachers={db.teachers}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              assessmentPolicy={db.assessmentPolicy || DEFAULT_ASSESSMENT_POLICY}
              authContext={authContext}
            />
          )}

          {activeMenu === 'pengolahan-nilai-tabel' && (
            <PengolahanNilaiTabelView
              schoolName={db.schoolProfile?.name || 'SMP Negeri 1 Rangsang'}
              classrooms={db.classrooms}
              students={db.students}
              subjects={db.subjects}
              curricula={db.curricula}
              teachers={db.teachers}
              teachingAssignments={db.teachingAssignments || EMPTY_ARRAY}
              learningObjectives={db.learningObjectives}
              learningChapters={db.learningChapters || EMPTY_ARRAY}
              summativePlans={db.summativePlans || EMPTY_ARRAY}
              summativeAssessments={db.summativeAssessments || EMPTY_ARRAY}
              formativeAssessments={db.formativeAssessments || EMPTY_ARRAY}
              scores={db.scores}
              academicYears={db.academicYears}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
              assessmentPolicy={db.assessmentPolicy || DEFAULT_ASSESSMENT_POLICY}
              authContext={authContext}
              lastSaveStatus={lastSaveStatus}
              onSaveSpreadsheetBatch={handleSaveSpreadsheetBatch}
              onConfirmExcelImport={handleConfirmExcelImport}
            />
          )}

          {(activeMenu === 'kokurikuler-kelompok' ||
            activeMenu === 'kokurikuler-kegiatan' ||
            activeMenu === 'kokurikuler-profil') && (
            <KokurikulerDataView
              activeTab={
                activeMenu === 'kokurikuler-kelompok'
                  ? 'kelompok'
                  : activeMenu === 'kokurikuler-kegiatan'
                  ? 'kegiatan'
                  : 'profil-lulusan'
              }
              onChangeTab={(tab) =>
                handleSelectMenu(
                  tab === 'kelompok'
                    ? 'kokurikuler-kelompok'
                    : tab === 'kegiatan'
                    ? 'kokurikuler-kegiatan'
                    : 'kokurikuler-profil'
                )
              }
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
              teachers={db.teachers}
              students={db.students}
              classrooms={db.classrooms}
              dimensions={db.kokurikulerDimensions || EMPTY_ARRAY}
              themes={db.kokurikulerThemes || EMPTY_ARRAY}
              groups={db.kokurikulerGroups || EMPTY_ARRAY}
              activities={db.kokurikulerActivities || EMPTY_ARRAY}
              scores={db.kokurikulerScores || EMPTY_ARRAY}
              descriptions={db.kokurikulerDescriptions || EMPTY_ARRAY}
              onSaveGroup={handleSaveKokurikulerGroup}
              onDeleteGroup={handleDeleteKokurikulerGroup}
              onSaveActivity={handleSaveKokurikulerActivity}
              onDeleteActivity={handleDeleteKokurikulerActivity}
              onSaveDimensions={handleSaveKokurikulerDimensions}
              onSaveThemes={handleSaveKokurikulerThemes}
            />
          )}

          {(activeMenu === 'kokurikuler-input' ||
            activeMenu === 'kokurikuler-import' ||
            activeMenu === 'kokurikuler-deskripsi') && (
            effectiveUser.role === 'admin' ||
            effectiveUser.role === 'guru' ||
            effectiveUser.role === 'walikelas' ? (
              <KokurikulerNilaiView
                activeTab={
                  activeMenu === 'kokurikuler-input'
                    ? 'input'
                    : activeMenu === 'kokurikuler-import'
                    ? 'import'
                    : 'deskripsi'
                }
                onChangeTab={(tab) =>
                  handleSelectMenu(
                    tab === 'input'
                      ? 'kokurikuler-input'
                      : tab === 'import'
                      ? 'kokurikuler-import'
                      : 'kokurikuler-deskripsi'
                  )
                }
                onBackToData={() => handleSelectMenu('kokurikuler-kelompok')}
                schoolName={db.schoolProfile.name}
                academicYear={db.schoolProfile.activeAcademicYear}
                semester={db.schoolProfile.activeSemester}
                currentUser={effectiveUser}
                students={db.students}
                classrooms={db.classrooms}
                dimensions={db.kokurikulerDimensions || EMPTY_ARRAY}
                groups={db.kokurikulerGroups || EMPTY_ARRAY}
                activities={db.kokurikulerActivities || EMPTY_ARRAY}
                scores={db.kokurikulerScores || EMPTY_ARRAY}
                descriptions={db.kokurikulerDescriptions || EMPTY_ARRAY}
                onSaveScores={handleSaveKokurikulerScores}
                onSaveDescriptions={handleSaveKokurikulerDescriptions}
              />
            ) : (
              <SecurityAccessDenied
                currentUser={effectiveUser}
                customMessage="Akses Ditolak: Penginputan & Deskripsi Nilai Kokurikuler hanya diperuntukkan bagi Koordinator/Guru Penilai, Wali Kelas, dan Administrator."
              />
            )
          )}

          {(activeMenu === 'kokurikuler-rekap-siswa' ||
            activeMenu === 'kokurikuler-rekap-kelompok' ||
            activeMenu === 'kokurikuler-cetak') && (
            <KokurikulerLaporanView
              activeTab={
                activeMenu === 'kokurikuler-rekap-siswa'
                  ? 'rekap-siswa'
                  : activeMenu === 'kokurikuler-rekap-kelompok'
                  ? 'rekap-kelompok'
                  : 'cetak-laporan'
              }
              onChangeTab={(tab) =>
                handleSelectMenu(
                  tab === 'rekap-siswa'
                    ? 'kokurikuler-rekap-siswa'
                    : tab === 'rekap-kelompok'
                    ? 'kokurikuler-rekap-kelompok'
                    : 'kokurikuler-cetak'
                )
              }
              school={db.schoolProfile}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
              students={db.students}
              classrooms={db.classrooms}
              dimensions={db.kokurikulerDimensions || EMPTY_ARRAY}
              groups={db.kokurikulerGroups || EMPTY_ARRAY}
              activities={db.kokurikulerActivities || EMPTY_ARRAY}
              scores={db.kokurikulerScores || EMPTY_ARRAY}
              descriptions={db.kokurikulerDescriptions || EMPTY_ARRAY}
            />
          )}

          {activeMenu === 'input-nilai' && (
            <InputNilaiView
              schoolName={db.schoolProfile?.name || 'SMP Negeri 1 Rangsang'}
              classrooms={db.classrooms}
              subjects={db.subjects}
              students={db.students}
              learningObjectives={db.learningObjectives}
              learningChapters={db.learningChapters || EMPTY_ARRAY}
              scores={db.scores}
              curricula={db.curricula}
              teachers={db.teachers}
              teachingAssignments={db.teachingAssignments || EMPTY_ARRAY}
              onSaveScores={handleSaveScores}
              onConfirmExcelImport={handleConfirmExcelImport}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
              summativeAssessments={db.summativeAssessments || EMPTY_ARRAY}
              formativeAssessments={db.formativeAssessments || EMPTY_ARRAY}
              kktpConfigs={db.kktpConfigs || EMPTY_ARRAY}
              descriptionBank={db.descriptionBank}
              assessmentPolicy={db.assessmentPolicy || DEFAULT_ASSESSMENT_POLICY}
            />
          )}

          {activeMenu === 'pengolahan-nilai' && (
            <PengolahanNilaiView
              school={db.schoolProfile}
              classrooms={db.classrooms}
              subjects={db.subjects}
              students={db.students}
              scores={db.scores}
              teachers={db.teachers}
              teachingAssignments={db.teachingAssignments || []}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
            />
          )}

          {activeMenu === 'deskripsi-nilai' && (
            <DeskripsiNilaiView
              classrooms={db.classrooms}
              subjects={db.subjects}
              students={db.students}
              scores={db.scores}
              learningObjectives={db.learningObjectives}
              formativeAssessments={db.formativeAssessments || EMPTY_ARRAY}
              summativeAssessments={db.summativeAssessments || EMPTY_ARRAY}
              kktpConfigs={db.kktpConfigs || EMPTY_ARRAY}
              descriptionBank={db.descriptionBank}
              assessmentPolicy={db.assessmentPolicy || DEFAULT_ASSESSMENT_POLICY}
              teachers={db.teachers}
              teachingAssignments={db.teachingAssignments || []}
              onSaveScores={handleSaveScores}
              onSaveDescriptionBank={handleSaveDescriptionBank}
              onSaveAssessmentPolicy={handleSaveAssessmentPolicy}
              onBack={() => handleSelectMenu('input-nilai')}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
            />
          )}

          {activeMenu === 'rekap-nilai-mapel' && (
            <RekapNilaiMapelView
              db={db}
              currentUser={effectiveUser}
              onSaveScores={handleSaveScores}
            />
          )}

          {activeMenu === 'leger-nilai' && (
            <LegerNilaiView
              school={db.schoolProfile}
              classrooms={db.classrooms}
              subjects={db.subjects}
              students={db.students}
              scores={db.scores}
              teachers={db.teachers}
              teachingAssignments={db.teachingAssignments || EMPTY_ARRAY}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
              cloudSyncState={cloudSyncState}
              onRefreshFromCloud={handleReconnect}
            />
          )}

          {activeMenu === 'pengolahan-rapor' && (
            <PengolahanRaporView
              classrooms={db.classrooms}
              students={db.students}
              subjects={db.subjects}
              scores={db.scores}
              attendanceList={db.attendance}
              studentExtracurriculars={db.studentExtracurriculars}
              homeroomNotes={db.homeroomNotes}
              teachingAssignments={db.teachingAssignments || EMPTY_ARRAY}
              onSaveHomeroomNotes={handleSaveHomeroomNotes}
              onNavigateToPrint={handleNavigateToPrint}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
            />
          )}

          {activeMenu === 'pengolahan-nilai-us' && (
            effectiveUser.role === 'admin' ? (
              <PengolahanNilaiUsView
                school={db.schoolProfile}
                students={db.students}
                classrooms={db.classrooms}
                subjects={db.subjects}
                scores={db.scores}
                currentUser={effectiveUser}
                onSaveScores={handleSaveScores}
                onSaveStudentUsScores={handleSaveStudentUsScores}
                onUpdateSchoolSettings={handleUpdateSchoolSettings}
                onNavigate={(menuId) => handleSelectMenu(menuId as MenuId)}
              />
            ) : (
              <SecurityAccessDenied
                currentUser={effectiveUser}
                customMessage="Akses Ditolak: Pengolahan Nilai S1–S6 & US hanya dapat diakses oleh Administrator."
              />
            )
          )}

          {activeMenu === 'transkrip-nilai' && (
            effectiveUser.role === 'admin' ? (
              <TranskripNilaiView
                school={db.schoolProfile}
                students={db.students}
                classrooms={db.classrooms}
                subjects={db.subjects}
                scores={db.scores}
                homeroomNotes={db.homeroomNotes}
                graduationSnapshots={db.graduationSnapshots || []}
                currentUser={effectiveUser}
                onSaveScores={handleSaveScores}
                onUpdateSchoolSettings={handleUpdateSchoolSettings}
                onLockGraduationSnapshot={handleLockGraduationSnapshot}
                onUnlockGraduationSnapshot={handleUnlockGraduationSnapshot}
                onNavigate={(menuId) => handleSelectMenu(menuId as MenuId)}
              />
            ) : (
              <SecurityAccessDenied
                currentUser={effectiveUser}
                customMessage="Akses Ditolak: Transkrip Nilai hanya dapat diakses oleh Administrator."
              />
            )
          )}

          {activeMenu === 'persuratan-kelulusan' && (
            effectiveUser.role === 'admin' ? (
              <PersuratanKelulusanView
                school={db.schoolProfile}
                students={db.students}
                classrooms={db.classrooms}
                subjects={db.subjects}
                scores={db.scores}
                graduationSnapshots={db.graduationSnapshots || []}
                currentUser={effectiveUser}
                onUpdateSchoolSettings={handleUpdateSchoolSettings}
                onLockGraduationSnapshot={handleLockGraduationSnapshot}
                onUnlockGraduationSnapshot={handleUnlockGraduationSnapshot}
                onNavigate={(menuId) => handleSelectMenu(menuId as MenuId)}
              />
            ) : (
              <SecurityAccessDenied
                currentUser={effectiveUser}
                customMessage="Akses Ditolak: Persuratan (SKL & Rata-Rata) hanya dapat diakses oleh Administrator."
              />
            )
          )}

          {activeMenu === 'kenaikan-kelas' && (
            <KenaikanKelasView
              school={db.schoolProfile}
              classrooms={db.classrooms}
              students={db.students}
              subjects={db.subjects}
              scores={db.scores}
              attendanceList={db.attendance}
              homeroomNotes={db.homeroomNotes}
              mutations={db.studentMutations || []}
              graduationSnapshots={db.graduationSnapshots || []}
              onSaveDecisions={handleSaveHomeroomNotes}
              onPromoteStudents={handlePromoteStudents}
              onBatchAssignClassrooms={handleBatchAssignClassrooms}
              onSaveMutations={handleSaveMutations}
              onAddStudent={handleSaveStudent}
              onUpdateStudent={handleSaveStudent}
              onImportStudents={handleImportStudents}
              onUpdateExistingStudents={handleBatchUpdateStudents}
              onBatchGraduation={handleBatchGraduation}
              onLockGraduationSnapshot={handleLockGraduationSnapshot}
              onUnlockGraduationSnapshot={handleUnlockGraduationSnapshot}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
            />
          )}

          {activeMenu === 'cetak-rapor' && (
            <CetakRaporView
              school={db.schoolProfile}
              classrooms={db.classrooms}
              students={db.students}
              subjects={db.subjects}
              scores={db.scores}
              attendanceList={db.attendance}
              extracurriculars={db.extracurriculars}
              studentExtracurriculars={db.studentExtracurriculars}
              homeroomNotes={db.homeroomNotes}
              teachers={db.teachers}
              teachingAssignments={db.teachingAssignments || EMPTY_ARRAY}
              preselectedStudentId={targetPrintStudentId}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              currentUser={effectiveUser}
              kokurikulerGroups={db.kokurikulerGroups || EMPTY_ARRAY}
              kokurikulerActivities={db.kokurikulerActivities || EMPTY_ARRAY}
              kokurikulerDescriptions={db.kokurikulerDescriptions || EMPTY_ARRAY}
              kokurikulerScores={db.kokurikulerScores || EMPTY_ARRAY}
              onSetGrade7AcceptedDate={handleSetGrade7AcceptedDate}
            />
          )}

          {activeMenu === 'laporan-sekolah' && (
            effectiveUser.role === 'admin' || effectiveUser.role === 'kepsek' ? (
              <LaporanSekolahView
                school={db.schoolProfile}
                classrooms={db.classrooms}
                students={db.students}
                teachers={db.teachers}
                subjects={db.subjects}
                scores={db.scores}
                attendanceList={db.attendance}
                teachingAssignments={db.teachingAssignments || EMPTY_ARRAY}
                academicYear={db.schoolProfile.activeAcademicYear}
                semester={db.schoolProfile.activeSemester}
                currentUser={effectiveUser}
              />
            ) : (
              <SecurityAccessDenied
                currentUser={effectiveUser}
                customMessage="Akses Ditolak: Laporan Statistik Sekolah hanya dapat diakses oleh Kepala Sekolah dan Administrator."
              />
            )
          )}

          {activeMenu === 'impor-ekspor' && (
            effectiveUser.role === 'admin' ? (
              <ImporEksporDapodikView
                students={db.students}
                teachers={db.teachers}
                classrooms={db.classrooms}
                subjects={db.subjects}
                scores={db.scores}
                onImportStudents={handleImportStudents}
                onUpdateExistingStudents={handleBatchUpdateStudents}
                currentUser={effectiveUser}
              />
            ) : (
              <SecurityAccessDenied
                currentUser={effectiveUser}
                customMessage="Akses Ditolak: Fitur Impor & Ekspor Dapodik hanya dapat diakses oleh Administrator."
              />
            )
          )}

          {activeMenu === 'manajemen-wali-kelas' && (
            effectiveUser.role === 'admin' ? (
              <ManajemenWaliKelasView
                users={db.users}
                teachers={db.teachers}
                classrooms={db.classrooms}
                currentUser={effectiveUser}
                onSaveWaliKelas={handleSaveWaliKelas}
                onDeleteUser={handleDeleteUser}
                onToggleStatus={handleToggleUserStatus}
                onResetPassword={handleResetUserPassword}
                onSwitchUser={(u) => {
                  handleSwitchUser(u);
                  handleSelectMenu('dashboard');
                }}
              />
            ) : (
              <SecurityAccessDenied
                currentUser={effectiveUser}
                customMessage="Akses Ditolak: Manajemen Akun Wali Kelas hanya dapat diakses oleh Administrator."
              />
            )
          )}

          {activeMenu === 'manajemen-pengguna' && (
            effectiveUser.role === 'admin' ? (
              <ManajemenPenggunaView
                users={db.users}
                teachers={db.teachers}
                classrooms={db.classrooms}
                currentUser={effectiveUser}
                onSaveUser={handleSaveUser}
                onDeleteUser={handleDeleteUser}
                onToggleUserStatus={handleToggleUserStatus}
                onResetPassword={handleResetUserPassword}
                auditLogs={db.auditLogs}
                subjects={db.subjects}
                teachingAssignments={db.teachingAssignments || []}
              />
            ) : (
              <SecurityAccessDenied
                currentUser={effectiveUser}
                customMessage="Akses Ditolak: Manajemen Akun Pengguna hanya dapat diakses oleh Administrator Sistem."
              />
            )
          )}

          {activeMenu === 'pengaturan-bobot-nilai' && (
            <PengaturanBobotNilaiView
              assessmentPolicy={db.assessmentPolicy || DEFAULT_ASSESSMENT_POLICY}
              currentUser={effectiveUser}
              academicYear={db.schoolProfile.activeAcademicYear}
              semester={db.schoolProfile.activeSemester}
              onSaveAssessmentPolicy={handleSaveAssessmentPolicy}
            />
          )}

          {activeMenu === 'pengaturan-aplikasi' && (
            effectiveUser.role === 'admin' || effectiveUser.role === 'kepsek' ? (
              <PengaturanAplikasiView
                school={db.schoolProfile}
                auditLogs={db.auditLogs}
                onUpdateSchoolSettings={handleUpdateSchoolSettings}
                onBackupDatabase={handleBackupDatabase}
                onRestoreDatabase={handleRestoreDatabase}
                onResetDatabase={handleResetDatabase}
                onPurgeMasterData={handlePurgeMasterData}
                onPurgeScoresOnly={handlePurgeScoresOnly}
                currentUser={effectiveUser}
                db={db}
                onApplyRemoteData={handleApplyRemoteData}
                assessmentPolicy={db.assessmentPolicy || DEFAULT_ASSESSMENT_POLICY}
                onSaveAssessmentPolicy={handleSaveAssessmentPolicy}
                onVerifyCloudWithGoogle={handleVerifyCloudWithGoogle}
                onRelogin={handleLogout}
              />
            ) : (
              <SecurityAccessDenied
                currentUser={effectiveUser}
                customMessage="Akses Ditolak: Pengaturan aplikasi hanya dapat diakses oleh Administrator dan Kepala Sekolah."
              />
            )
          )}
        </main>
      </div>

      {/* Quick Settings Modal (Triggered from header academic pill) */}
      {isQuickSettingsOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-blue-600" />
                Periode & Tahun Pelajaran Aktif
              </h3>
              <button
                onClick={() => setIsQuickSettingsOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Pilih tahun pelajaran aktif untuk penginputan nilai dan pencetakan rapor. Sistem siap beroperasi jangka panjang dan berkelanjutan.
            </p>

            <div className="space-y-3.5 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700">Tahun Pelajaran</label>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = getCurrentSystemAcademicYear();
                      handleUpdateSchoolSettings({
                        activeAcademicYear: cur.academicYear,
                        activeSemester: cur.semester,
                        reportDate: getDefaultReportDate(cur.academicYear, cur.semester)
                      });
                    }}
                    className="text-[11px] text-blue-600 hover:text-blue-700 font-bold hover:underline"
                  >
                    Gunakan Tahun Sekarang ({getCurrentSystemAcademicYear().academicYear})
                  </button>
                </div>
                <select
                  value={db.schoolProfile.activeAcademicYear}
                  onChange={(e) => {
                    const yr = e.target.value;
                    handleUpdateSchoolSettings({
                      activeAcademicYear: yr,
                      reportDate: getDefaultReportDate(yr, db.schoolProfile.activeSemester)
                    });
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold bg-white text-slate-800 focus:ring-2 focus:ring-blue-500"
                >
                  {getAvailableAcademicYears(2023, 10).map((yr) => (
                    <option key={yr} value={yr}>
                      Tahun Pelajaran {yr} {yr === '2026/2027' ? '(Tahun Berjalan Saat Ini)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Semester</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleUpdateSchoolSettings({
                      activeSemester: 'Ganjil',
                      reportDate: getDefaultReportDate(db.schoolProfile.activeAcademicYear, 'Ganjil')
                    })}
                    className={`py-2 px-3 rounded-lg border font-bold text-xs transition ${
                      db.schoolProfile.activeSemester === 'Ganjil'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Semester Ganjil
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateSchoolSettings({
                      activeSemester: 'Genap',
                      reportDate: getDefaultReportDate(db.schoolProfile.activeAcademicYear, 'Genap')
                    })}
                    className={`py-2 px-3 rounded-lg border font-bold text-xs transition ${
                      db.schoolProfile.activeSemester === 'Genap'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Semester Genap
                  </button>
                </div>
              </div>

              {/* Data Safety Assurance Box */}
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] leading-relaxed flex items-start gap-2">
                <span className="text-sm">🛡️</span>
                <div>
                  <span className="font-bold block">Keamanan Data Historis:</span>
                  Data siswa, nilai, dan absensi di tahun-tahun pelajaran sebelumnya tetap aman tersimpan di database. Anda dapat beralih tahun kapan pun untuk memeriksa arsip nilai tanpa risiko data hilang.
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setIsQuickSettingsOpen(false)}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
