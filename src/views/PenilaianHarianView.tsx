import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AcademicYearPeriod,
  AppNotification,
  AssessmentPolicyConfig,
  AssessmentScore,
  AuthSessionContext,
  Classroom,
  Curriculum,
  DailyAssessmentColumn,
  DailyAssessmentRecord,
  LearningChapter,
  SaveOperationResult,
  SchoolProfile,
  Student,
  Subject,
  SummativeAssessment,
  Teacher,
  TeachingAssignment,
  User
} from '../types/erapor';
import {
  AlertTriangle,
  ArrowRightLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  History,
  Info,
  Layers,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { getAvailableAcademicYears } from '../utils/academicYear';
import { sortClassrooms } from '../utils/classroomSort';
import { sortSubjects } from '../utils/subjectSort';
import { getVisibleSubjectsForUser } from '../utils/teacherAssignmentHelper';
import {
  authorizeSubjectAssessmentWrite,
  getAuthorizedSubjectClassIds
} from '../utils/authorizationGuard';
import {
  isStudentParticipatingInSubject,
  matchesAssignmentPeriod,
  normalizeAcademicYearValue,
  normalizeSemesterValue
} from '../utils/electiveSubjectHelper';
import {
  filterChaptersForContext,
  formatScoreDecimal,
  resolveSchoolWeights
} from '../utils/assessmentCalculation';
import { parseSpreadsheetPasteGrid } from '../utils/spreadsheetScoreHelper';
import {
  addDailyColumn,
  buildDailyAssessmentContextId,
  buildDailyToSummativeSyncPayloads,
  buildDailyUnsyncPayloads,
  computeStudentChapterAverageFromDaily,
  createEmptyDailyAssessmentRecord,
  deleteDailyColumn,
  getPhMappingSummary,
  inspectChapterSyncStatus,
  parseDailyScoreInput,
  PhMappingConflictInfo,
  renameDailyColumn,
  setStudentDailyScore,
  togglePhMappingForChapter
} from '../utils/dailyAssessmentHelper';
import {
  DailyExcelImportValidationResult,
  exportDailyBlankoExcel,
  exportDailyBlankoPdf,
  parseDailyBlankoExcelBuffer
} from '../services/dailyAssessmentExcelPdfService';
import { isQuotaExhaustedNow } from '../services/firebaseSync';

interface PenilaianHarianViewProps {
  school: SchoolProfile;
  classrooms: Classroom[];
  subjects: Subject[];
  students: Student[];
  teachers: Teacher[];
  teachingAssignments: TeachingAssignment[];
  curricula: Curriculum[];
  learningChapters: LearningChapter[];
  summativeAssessments: SummativeAssessment[];
  scores: AssessmentScore[];
  dailyAssessments: DailyAssessmentRecord[];
  academicYears?: AcademicYearPeriod[];
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  currentUser: User;
  assessmentPolicy?: AssessmentPolicyConfig;
  authContext?: AuthSessionContext | null;
  lastSaveStatus?: SaveOperationResult | null;
  onSaveDailyRecord: (record: DailyAssessmentRecord) => Promise<{ success: boolean; message?: string }> | void;
  onSyncDailyToSummative: (payload: {
    updatedDailyRecord: DailyAssessmentRecord;
    scoresToSave: AssessmentScore[];
    summativesToSave: SummativeAssessment[];
    summativeIdsToDelete: string[];
    notification?: AppNotification;
    activityAction: string;
    activityDetails: string;
  }) => Promise<{ success: boolean; message?: string }> | void;
  onNavigateToSumatif?: () => void;
  onNavigateToSpreadsheet?: () => void;
  onNavigateToTeachingAssignments?: () => void;
}

export const PenilaianHarianView: React.FC<PenilaianHarianViewProps> = ({
  school,
  classrooms,
  subjects,
  students,
  teachers,
  teachingAssignments,
  curricula,
  learningChapters,
  summativeAssessments,
  scores,
  dailyAssessments,
  academicYears = [],
  academicYear,
  semester,
  currentUser,
  assessmentPolicy,
  authContext,
  lastSaveStatus,
  onSaveDailyRecord,
  onSyncDailyToSummative,
  onNavigateToSumatif,
  onNavigateToSpreadsheet,
  onNavigateToTeachingAssignments
}) => {
  const [selectedYear, setSelectedYear] = useState<string>(academicYear);
  const [selectedSemester, setSelectedSemester] = useState<'Ganjil' | 'Genap'>(semester);

  useEffect(() => {
    setSelectedYear(academicYear);
  }, [academicYear]);

  useEffect(() => {
    setSelectedSemester(semester);
  }, [semester]);

  const yearOptions = useMemo(() => {
    const base = getAvailableAcademicYears(2023, 6);
    const existing = [
      ...learningChapters.map((c) => c.academicYear),
      ...dailyAssessments.map((d) => d.academicYear)
    ].filter((y): y is string => Boolean(y));
    return Array.from(new Set([academicYear, ...base, ...existing]))
      .sort()
      .reverse();
  }, [academicYear, learningChapters, dailyAssessments]);

  const weights = useMemo(
    () => resolveSchoolWeights(curricula, assessmentPolicy),
    [curricula, assessmentPolicy]
  );

  // RBAC: Admin, Kepsek, Wali Kelas can see all subjects in their scope; Guru sees assigned subjects
  const visibleSubjects = useMemo(() => {
    if (
      currentUser.role === 'admin' ||
      currentUser.role === 'kepsek' ||
      currentUser.role === 'walikelas'
    ) {
      return sortSubjects(subjects);
    }
    return getVisibleSubjectsForUser({
      currentUser,
      subjects,
      teachingAssignments,
      teachers,
      includeAllForWaliKelas: false
    });
  }, [currentUser, subjects, teachingAssignments, teachers]);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(visibleSubjects[0]?.id || '');

  useEffect(() => {
    if (visibleSubjects.length > 0 && !visibleSubjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(visibleSubjects[0].id);
    } else if (visibleSubjects.length === 0 && selectedSubjectId !== '') {
      setSelectedSubjectId('');
    }
  }, [visibleSubjects, selectedSubjectId]);

  const visibleClassrooms = useMemo(() => {
    const sorted = sortClassrooms(classrooms);
    const authScope = getAuthorizedSubjectClassIds({
      user: currentUser,
      teachers,
      teachingAssignments,
      subjectId: selectedSubjectId || undefined,
      academicYear: selectedYear,
      semester: selectedSemester
    });
    if (authScope.allowAll) return sorted;
    if (authScope.classIds.length > 0) {
      return sorted.filter((c) => authScope.classIds.includes(c.id));
    }
    if (currentUser.role === 'walikelas' && currentUser.classId) {
      return sorted.filter((c) => c.id === currentUser.classId);
    }
    return [];
  }, [
    classrooms,
    currentUser,
    teachers,
    teachingAssignments,
    selectedSubjectId,
    selectedYear,
    selectedSemester
  ]);

  const [selectedClassId, setSelectedClassId] = useState<string>(visibleClassrooms[0]?.id || '');

  useEffect(() => {
    if (visibleClassrooms.length > 0 && !visibleClassrooms.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(visibleClassrooms[0].id);
    } else if (visibleClassrooms.length === 0 && selectedClassId !== '') {
      setSelectedClassId('');
    }
  }, [visibleClassrooms, selectedClassId]);

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId),
    [subjects, selectedSubjectId]
  );
  const selectedClassroom = useMemo(
    () => classrooms.find((c) => c.id === selectedClassId),
    [classrooms, selectedClassId]
  );

  // Active teaching assignment teacher for this context
  const resolvedContextTeacher = useMemo(() => {
    if (!selectedSubjectId || !selectedClassId) return undefined;
    const assignment = teachingAssignments.find(
      (ta) =>
        ta.status !== 'inactive' &&
        ta.subjectId === selectedSubjectId &&
        ta.classId === selectedClassId &&
        matchesAssignmentPeriod(ta, selectedYear, selectedSemester)
    );
    if (assignment) {
      const matchedTeacher =
        teachers.find((t) => t.id === assignment.teacherId) ||
        teachers.find(
          (t) =>
            assignment.teacherName &&
            t.name.trim().toLowerCase() === assignment.teacherName.trim().toLowerCase()
        );
      if (matchedTeacher) return matchedTeacher;
      if (assignment.teacherName) {
        return {
          id: assignment.teacherId || 'ta-teacher',
          name: assignment.teacherName,
          nip: ''
        };
      }
    }
    if (currentUser.teacherId) {
      return teachers.find((t) => t.id === currentUser.teacherId);
    }
    return undefined;
  }, [
    selectedSubjectId,
    selectedClassId,
    selectedYear,
    selectedSemester,
    teachingAssignments,
    teachers,
    currentUser
  ]);

  const writeAuth = useMemo(() => {
    if (!selectedSubjectId || !selectedClassId) {
      return {
        allowed: false,
        readOnly: true,
        reason: 'Pilih Mata Pelajaran dan Kelas/Rombel terlebih dahulu.'
      };
    }
    return authorizeSubjectAssessmentWrite({
      user: currentUser,
      subjectId: selectedSubjectId,
      classId: selectedClassId,
      academicYear: selectedYear,
      semester: selectedSemester,
      teachers,
      teachingAssignments,
      assessmentPolicy,
      authContext
    });
  }, [
    currentUser,
    selectedSubjectId,
    selectedClassId,
    selectedYear,
    selectedSemester,
    teachers,
    teachingAssignments,
    assessmentPolicy,
    authContext
  ]);

  const isReadOnly = !writeAuth.allowed;

  // Context students (active + participating in elective subject if applicable)
  const contextStudents = useMemo(() => {
    if (!selectedClassroom || !selectedSubject) return [];
    const inClass = students.filter(
      (s) => s.classId === selectedClassroom.id && (s.status === 'Aktif' || !s.status)
    );
    const filtered = inClass.filter((s) =>
      isStudentParticipatingInSubject({
        subject: selectedSubject,
        studentId: s.id,
        classId: selectedClassroom.id,
        academicYear: selectedYear,
        semester: selectedSemester,
        teachingAssignments,
        scores
      })
    );
    return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
  }, [students, selectedClassroom, selectedSubject, teachingAssignments, scores, selectedYear, selectedSemester]);

  // Context BABs from Asesmen Sumatif
  const contextChapters = useMemo(() => {
    if (!selectedSubjectId || !selectedClassId) return [];
    return filterChaptersForContext(learningChapters, {
      subjectId: selectedSubjectId,
      classId: selectedClassId,
      academicYear: selectedYear,
      semester: selectedSemester
    });
  }, [learningChapters, selectedSubjectId, selectedClassId, selectedYear, selectedSemester]);

  // Deterministic Context ID and stored record
  const contextId = useMemo(() => {
    if (!selectedSubjectId || !selectedClassId) return '';
    return buildDailyAssessmentContextId(
      selectedYear,
      selectedSemester,
      selectedSubjectId,
      selectedClassId
    );
  }, [selectedYear, selectedSemester, selectedSubjectId, selectedClassId]);

  const persistedRecord = useMemo(() => {
    if (!contextId) return null;
    const normYear = normalizeAcademicYearValue(selectedYear);
    const normSem = normalizeSemesterValue(selectedSemester);
    return (
      dailyAssessments.find(
        (d) =>
          d.id === contextId ||
          (d.subjectId === selectedSubjectId &&
            d.classId === selectedClassId &&
            normalizeAcademicYearValue(d.academicYear) === normYear &&
            normalizeSemesterValue(d.semester) === normSem)
      ) || null
    );
  }, [dailyAssessments, contextId, selectedYear, selectedSemester, selectedSubjectId, selectedClassId]);

  // Draft working state for active context
  const [draftRecord, setDraftRecord] = useState<DailyAssessmentRecord | null>(null);
  const [rawCellInputs, setRawCellInputs] = useState<Record<string, Record<string, string>>>({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const hasUnsavedChangesRef = useRef(false);
  const prevDraftContextRef = useRef<string>('');
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [editingColName, setEditingColName] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'warning' | 'error' | 'info'; text: string } | null>(null);

  useEffect(() => {
    hasUnsavedChangesRef.current = hasUnsavedChanges;
  }, [hasUnsavedChanges]);

  // Sync draft state when context or persisted cloud data changes (if user doesn't have local unsaved edits)
  useEffect(() => {
    const targetContextKey =
      selectedSubjectId && selectedClassId
        ? `${contextId}::${selectedYear}::${selectedSemester}`
        : '';
    const isContextChanged = prevDraftContextRef.current !== targetContextKey;

    if (!isContextChanged && hasUnsavedChangesRef.current) {
      return;
    }

    prevDraftContextRef.current = targetContextKey;

    if (!selectedSubjectId || !selectedClassId) {
      setDraftRecord(null);
      setRawCellInputs({});
      hasUnsavedChangesRef.current = false;
      setHasUnsavedChanges(false);
      return;
    }

    const base =
      persistedRecord ||
      createEmptyDailyAssessmentRecord({
        academicYear: selectedYear,
        semester: selectedSemester,
        subjectId: selectedSubjectId,
        classId: selectedClassId,
        teacherId: resolvedContextTeacher?.id || currentUser.teacherId,
        teacherName: resolvedContextTeacher?.name || currentUser.name,
        updatedBy: currentUser.name,
        updatedById: currentUser.id
      });

    setDraftRecord(base);
    const initialRaw: Record<string, Record<string, string>> = {};
    Object.entries(base.scoresByStudent || {}).forEach(([stdId, cols]) => {
      initialRaw[stdId] = {};
      Object.entries(cols || {}).forEach(([colId, numVal]) => {
        if (typeof numVal === 'number' && Number.isFinite(numVal)) {
          initialRaw[stdId][colId] = String(numVal);
        }
      });
    });
    setRawCellInputs(initialRaw);
    hasUnsavedChangesRef.current = false;
    setHasUnsavedChanges(false);
    setEditingColId(null);
  }, [
    contextId,
    persistedRecord,
    selectedYear,
    selectedSemester,
    selectedSubjectId,
    selectedClassId
  ]);

  // Modals State
  const [pendingDeleteColumn, setPendingDeleteColumn] = useState<DailyAssessmentColumn | null>(null);
  const [duplicateConflictModal, setDuplicateConflictModal] = useState<{
    chapter: LearningChapter;
    column: DailyAssessmentColumn;
    conflicts: PhMappingConflictInfo[];
  } | null>(null);
  const [previewChapterIds, setPreviewChapterIds] = useState<string[] | null>(null);
  const [overwriteManualInSync, setOverwriteManualInSync] = useState(false);
  const [allowAdminOverrideLocked, setAllowAdminOverrideLocked] = useState(false);
  const [pendingUnsyncChapter, setPendingUnsyncChapter] = useState<LearningChapter | null>(null);

  // Import Excel Modal State
  const [showImportModal, setShowImportModal] = useState(false);
  const [importResult, setImportResult] = useState<DailyExcelImportValidationResult | null>(null);
  const [importFileName, setImportFileName] = useState('');
  const [confirmOverwriteImport, setConfirmOverwriteImport] = useState(false);
  const [isParsingExcel, setIsParsingExcel] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);

  // Validation across all visible cells
  const invalidCells = useMemo(() => {
    const errs: { studentId: string; studentName: string; colId: string; colLabel: string; message: string }[] = [];
    if (!draftRecord) return errs;
    const cols = draftRecord.columns || [];
    contextStudents.forEach((std) => {
      const rowMap = rawCellInputs[std.id] || {};
      cols.forEach((col) => {
        const raw = rowMap[col.id] ?? '';
        const parsed = parseDailyScoreInput(raw);
        if (parsed.error) {
          errs.push({
            studentId: std.id,
            studentName: std.name,
            colId: col.id,
            colLabel: col.code,
            message: parsed.error
          });
        }
      });
    });
    return errs;
  }, [draftRecord, contextStudents, rawCellInputs]);

  const invalidCellKeySet = useMemo(
    () => new Set(invalidCells.map((e) => `${e.studentId}::${e.colId}`)),
    [invalidCells]
  );

  // Mapping summary (mapped vs unmapped PHs)
  const mappingSummary = useMemo(() => {
    if (!draftRecord) return { mappedPhs: [], unmappedPhs: [], duplicatePhs: [] };
    return getPhMappingSummary(draftRecord, contextChapters);
  }, [draftRecord, contextChapters]);

  // Live inspection of every BAB's calculation, stale state, lock, and manual overrides
  const chapterInspections = useMemo(() => {
    if (!draftRecord) return [];
    return contextChapters.map((ch) =>
      inspectChapterSyncStatus({
        record: draftRecord,
        chapter: ch,
        students: contextStudents,
        existingScores: scores,
        summativeAssessments,
        academicYears,
        assessmentPolicy,
        currentUser
      })
    );
  }, [
    draftRecord,
    contextChapters,
    contextStudents,
    scores,
    summativeAssessments,
    academicYears,
    assessmentPolicy,
    currentUser
  ]);

  const anyStaleChapters = useMemo(
    () => chapterInspections.filter((ci) => ci.isStale),
    [chapterInspections]
  );
  const mappedChapterIds = useMemo(
    () => chapterInspections.filter((ci) => ci.mappedColumnIds.length > 0).map((ci) => ci.chapter.id),
    [chapterInspections]
  );
  const syncedChapterIds = useMemo(
    () => chapterInspections.filter((ci) => ci.hasSyncedBefore).map((ci) => ci.chapter.id),
    [chapterInspections]
  );

  // Sorted PH columns
  const sortedColumns = useMemo(
    () => [...(draftRecord?.columns || [])].sort((a, b) => a.orderIndex - b.orderIndex),
    [draftRecord]
  );

  // Cell input change
  const handleCellChange = (studentId: string, colId: string, rawValue: string) => {
    if (isReadOnly || !draftRecord) return;
    setRawCellInputs((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {}),
        [colId]: rawValue
      }
    }));

    const parsed = parseDailyScoreInput(rawValue);
    if (!parsed.error) {
      setDraftRecord((prev) =>
        prev
          ? setStudentDailyScore(prev, studentId, colId, parsed.isEmpty ? undefined : parsed.value)
          : prev
      );
    }
    setHasUnsavedChanges(true);
  };

  // Spreadsheet Keyboard navigation
  const focusCell = (rowIdx: number, colIdx: number) => {
    if (rowIdx < 0 || rowIdx >= contextStudents.length || colIdx < 0 || colIdx >= sortedColumns.length) {
      return;
    }
    const target = tableRef.current?.querySelector<HTMLInputElement>(
      `input[data-ph-cell="${rowIdx}:${colIdx}"]`
    );
    if (target && !target.disabled) {
      target.focus();
      target.select();
    }
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number
  ) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      focusCell(rowIdx + 1, colIdx);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusCell(rowIdx - 1, colIdx);
    } else if (e.key === 'ArrowRight' && e.currentTarget.selectionStart === e.currentTarget.value.length) {
      e.preventDefault();
      focusCell(rowIdx, colIdx + 1);
    } else if (e.key === 'ArrowLeft' && e.currentTarget.selectionStart === 0) {
      e.preventDefault();
      focusCell(rowIdx, colIdx - 1);
    }
  };

  const handleCellPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    startRowIdx: number,
    startColIdx: number
  ) => {
    if (isReadOnly || !draftRecord) return;
    const text = e.clipboardData.getData('text');
    if (!text.includes('\t') && !text.includes('\n') && !text.includes('\r')) return;
    e.preventDefault();

    const parsed = parseSpreadsheetPasteGrid(text);
    if (parsed.errors.length > 0) {
      setBanner({
        type: 'error',
        text: `Data tempel tidak valid: ${parsed.errors
          .slice(0, 3)
          .map((er) => er.error)
          .join(' | ')}`
      });
      return;
    }

    let working = draftRecord;
    const nextRaw = { ...rawCellInputs };
    let applied = 0;

    parsed.grid.forEach((rowVals, rOffset) => {
      const targetStd = contextStudents[startRowIdx + rOffset];
      if (!targetStd) return;
      nextRaw[targetStd.id] = { ...(nextRaw[targetStd.id] || {}) };
      rowVals.forEach((numVal, cOffset) => {
        const targetCol = sortedColumns[startColIdx + cOffset];
        if (!targetCol) return;
        const strVal = numVal !== undefined ? String(numVal) : '';
        nextRaw[targetStd.id][targetCol.id] = strVal;
        working = setStudentDailyScore(working, targetStd.id, targetCol.id, numVal);
        applied++;
      });
    });

    setRawCellInputs(nextRaw);
    setDraftRecord(working);
    setHasUnsavedChanges(true);
    setBanner({
      type: 'info',
      text: `${applied} sel berhasil ditempel ke tabel Penilaian Harian. Klik "Simpan Nilai Harian" untuk menyimpan ke Firebase.`
    });
  };

  // Column actions
  const handleAddColumn = () => {
    if (isReadOnly || !draftRecord) return;
    const res = addDailyColumn(draftRecord);
    setDraftRecord(res.record);
    setHasUnsavedChanges(true);
    setBanner({
      type: 'info',
      text: `Kolom "${res.addedColumn.code}" ditambahkan. Klik nama kolom untuk memberi judul khusus (mis. Ulangan Harian 1, Kuis 1).`
    });
  };

  const handleCommitRenameColumn = (colId: string) => {
    if (isReadOnly || !draftRecord) return;
    setDraftRecord((prev) => (prev ? renameDailyColumn(prev, colId, editingColName) : prev));
    setEditingColId(null);
    setHasUnsavedChanges(true);
  };

  const handleRequestDeleteColumn = (col: DailyAssessmentColumn) => {
    if (isReadOnly || !draftRecord) return;
    const hasScores = Object.values(draftRecord.scoresByStudent || {}).some(
      (m) => typeof m?.[col.id] === 'number'
    );
    const isMapped = Object.values(draftRecord.mappingsByChapter || {}).some((m) =>
      (m?.phColumnIds || []).includes(col.id)
    );
    if (hasScores || isMapped) {
      setPendingDeleteColumn(col);
      return;
    }
    setDraftRecord((prev) => (prev ? deleteDailyColumn(prev, col.id) : prev));
    setHasUnsavedChanges(true);
  };

  const handleConfirmDeleteColumn = () => {
    if (!pendingDeleteColumn || !draftRecord) return;
    const colId = pendingDeleteColumn.id;
    setDraftRecord((prev) => (prev ? deleteDailyColumn(prev, colId) : prev));
    setRawCellInputs((prev) => {
      const next: Record<string, Record<string, string>> = {};
      Object.entries(prev).forEach(([stdId, cols]) => {
        const copy = { ...cols };
        delete copy[colId];
        next[stdId] = copy;
      });
      return next;
    });
    setPendingDeleteColumn(null);
    setHasUnsavedChanges(true);
  };

  // Save PH record to Firebase & local storage
  const handleSaveDailyOnly = async () => {
    if (isReadOnly || !draftRecord) return;
    if (invalidCells.length > 0) {
      setBanner({
        type: 'error',
        text: `Masih terdapat ${invalidCells.length} sel tidak valid (${invalidCells[0].studentName} - ${invalidCells[0].colLabel}: ${invalidCells[0].message}). Perbaiki sebelum menyimpan.`
      });
      return;
    }

    const recordToSave: DailyAssessmentRecord = {
      ...draftRecord,
      teacherId: resolvedContextTeacher?.id || draftRecord.teacherId || currentUser.teacherId,
      teacherName: resolvedContextTeacher?.name || draftRecord.teacherName || currentUser.name,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser.name,
      updatedById: currentUser.id
    };

    const res = await onSaveDailyRecord(recordToSave);
    hasUnsavedChangesRef.current = false;
    setHasUnsavedChanges(false);
    const isLocalMode = isQuotaExhaustedNow() || (typeof navigator !== 'undefined' && !navigator.onLine);
    setBanner({
      type: res && !res.success && !isLocalMode ? 'warning' : 'success',
      text:
        (res && res.message) ||
        (isLocalMode
          ? 'Nilai Penilaian Harian tersimpan aman di penyimpanan lokal browser dan akan otomatis disinkronkan ke Cloud saat kuota pulih (~15.00 WIB).'
          : 'Nilai Penilaian Harian dan pemetaan BAB berhasil disimpan ke Firebase.')
    });
  };

  // Mapping checkbox toggle with duplicate conflict protection
  const handleToggleMapping = (chapter: LearningChapter, col: DailyAssessmentColumn) => {
    if (isReadOnly || !draftRecord) return;
    const res = togglePhMappingForChapter({
      record: draftRecord,
      chapter,
      allContextChapters: contextChapters,
      phColumnId: col.id,
      actorName: currentUser.name
    });

    if (res.status === 'locked') {
      setBanner({ type: 'warning', text: res.reason || 'BAB sedang terkunci.' });
      return;
    }

    if (res.status === 'conflict') {
      setDuplicateConflictModal({
        chapter,
        column: col,
        conflicts: res.conflicts
      });
      return;
    }

    setDraftRecord(res.record);
    setHasUnsavedChanges(true);
  };

  const handleResolveDuplicateConflict = (mode: 'move' | 'allow_duplicate') => {
    if (!duplicateConflictModal || !draftRecord) return;
    const { chapter, column } = duplicateConflictModal;
    const res = togglePhMappingForChapter({
      record: draftRecord,
      chapter,
      allContextChapters: contextChapters,
      phColumnId: column.id,
      moveFromOtherChapters: mode === 'move',
      allowDuplicate: mode === 'allow_duplicate',
      actorName: currentUser.name
    });
    setDraftRecord(res.record);
    setDuplicateConflictModal(null);
    setHasUnsavedChanges(true);
    setBanner({
      type: 'info',
      text:
        mode === 'move'
          ? `${column.code} dipindahkan ke ${chapter.code}.`
          : `${column.code} tetap dipetakan ganda ke ${chapter.code}.`
    });
  };

  // Open Preview Modal
  const handleOpenPreview = (chapterIds: string[]) => {
    if (chapterIds.length === 0) {
      setBanner({
        type: 'warning',
        text: 'Centang minimal satu kolom PH pada BAB Materi terlebih dahulu untuk melihat pratinjau nilai BAB.'
      });
      return;
    }
    setOverwriteManualInSync(false);
    setPreviewChapterIds(chapterIds);
  };

  // Sync / Update Nilai BAB to Asesmen Sumatif
  const handleExecuteSync = async (
    targetChapterIds: string[],
    actionType: 'sync' | 'update',
    options?: { overwriteManual?: boolean }
  ) => {
    if (isReadOnly || !draftRecord || !selectedSubject || !selectedClassroom) return;
    if (invalidCells.length > 0) {
      setBanner({
        type: 'error',
        text: 'Perbaiki nilai harian yang tidak valid (skala 0–100) sebelum menyinkronkan ke Asesmen Sumatif.'
      });
      return;
    }
    if (targetChapterIds.length === 0) {
      setBanner({
        type: 'warning',
        text: 'Belum ada BAB yang dipetakan dengan Penilaian Harian.'
      });
      return;
    }

    const syncResult = buildDailyToSummativeSyncPayloads({
      record: draftRecord,
      targetChapterIds,
      students: contextStudents,
      contextChapters,
      existingScores: scores,
      existingSummatives: summativeAssessments,
      subject: selectedSubject,
      classroom: selectedClassroom,
      weights,
      academicYears,
      assessmentPolicy,
      currentUser,
      resolvedTeacherId: resolvedContextTeacher?.id || currentUser.teacherId,
      actionType,
      overwriteManualOverrides: options?.overwriteManual ?? overwriteManualInSync,
      allowAdminOverrideLocked: currentUser.role === 'admin' && allowAdminOverrideLocked
    });

    if (
      syncResult.affectedCount === 0 &&
      syncResult.skippedManualOverrideCount === 0 &&
      syncResult.skippedLockedCount === 0
    ) {
      setBanner({
        type: 'warning',
        text: 'Belum ada nilai harian yang diisi pada PH yang dipetakan (sel kosong tidak dianggap 0).'
      });
      return;
    }

    const chapterCodes = targetChapterIds
      .map((id) => contextChapters.find((c) => c.id === id)?.code || id)
      .join(', ');

    await onSyncDailyToSummative({
      updatedDailyRecord: syncResult.updatedRecord,
      scoresToSave: syncResult.scoresToSave,
      summativesToSave: syncResult.summativesToSave,
      summativeIdsToDelete: syncResult.summativeIdsToDelete,
      activityAction: actionType === 'update' ? 'Perbarui Nilai BAB dari PH' : 'Sinkronkan PH ke Sumatif',
      activityDetails: `${selectedSubject.name} ${selectedClassroom.name} (${chapterCodes}): ${syncResult.affectedCount} nilai siswa disinkronkan, ${syncResult.skippedManualOverrideCount} editan manual dipertahankan, ${syncResult.skippedLockedCount} terkunci dilewati.`
    });

    setDraftRecord(syncResult.updatedRecord);
    setHasUnsavedChanges(false);
    setPreviewChapterIds(null);
    setOverwriteManualInSync(false);

    const extraNotes: string[] = [];
    if (syncResult.skippedManualOverrideCount > 0) {
      extraNotes.push(
        `${syncResult.skippedManualOverrideCount} nilai editan manual di Asesmen Sumatif tetap dipertahankan`
      );
    }
    if (syncResult.skippedLockedCount > 0) {
      extraNotes.push(`${syncResult.skippedLockedCount} nilai terkunci dilindungi`);
    }

    setBanner({
      type: 'success',
      text: `Sinkronisasi selesai (${chapterCodes}): ${syncResult.affectedCount} nilai siswa masuk ke Asesmen Sumatif${
        extraNotes.length > 0 ? ` (${extraNotes.join('; ')})` : ''
      }.`
    });
  };

  // Unsync / Batalkan Sinkronisasi
  const handleConfirmUnsync = async () => {
    if (!pendingUnsyncChapter || !draftRecord || !selectedSubject) return;
    const ch = pendingUnsyncChapter;
    const unsyncResult = buildDailyUnsyncPayloads({
      record: draftRecord,
      chapter: ch,
      students: contextStudents,
      contextChapters,
      existingScores: scores,
      existingSummatives: summativeAssessments,
      subject: selectedSubject,
      weights,
      academicYears,
      assessmentPolicy,
      currentUser,
      allowAdminOverrideLocked: currentUser.role === 'admin' && allowAdminOverrideLocked
    });

    await onSyncDailyToSummative({
      updatedDailyRecord: unsyncResult.updatedRecord,
      scoresToSave: unsyncResult.scoresToSave,
      summativesToSave: [],
      summativeIdsToDelete: unsyncResult.summativeIdsToDelete,
      activityAction: 'Batalkan Sinkronisasi PH',
      activityDetails: `${selectedSubject.name} ${selectedClassroom?.name || ''} (${ch.code}): ${unsyncResult.affectedCount} nilai dikembalikan, ${unsyncResult.skippedManualOverrideCount} editan manual dipertahankan.`
    });

    setDraftRecord(unsyncResult.updatedRecord);
    setHasUnsavedChanges(false);
    setPendingUnsyncChapter(null);

    setBanner({
      type: 'info',
      text: `Sinkronisasi ${ch.code} dibatalkan (${unsyncResult.affectedCount} data dilepas${
        unsyncResult.skippedManualOverrideCount > 0
          ? `, ${unsyncResult.skippedManualOverrideCount} editan manual tetap aman`
          : ''
      }).`
    });
  };

  // Excel & PDF Blanko handlers
  const handleDownloadBlankoExcel = () => {
    if (!selectedSubject || !selectedClassroom || !draftRecord) return;
    const fileName = exportDailyBlankoExcel({
      school,
      academicYear: selectedYear,
      semester: selectedSemester,
      subject: selectedSubject,
      classroom: selectedClassroom,
      teacherName: resolvedContextTeacher?.name || currentUser.name,
      teacherNip: resolvedContextTeacher?.nip,
      students: contextStudents,
      columns: sortedColumns
    });
    setBanner({
      type: 'success',
      text: `Blanko Excel berhasil diunduh: ${fileName}`
    });
  };

  const handleDownloadBlankoPdf = () => {
    if (!selectedSubject || !selectedClassroom || !draftRecord) return;
    const fileName = exportDailyBlankoPdf({
      school,
      academicYear: selectedYear,
      semester: selectedSemester,
      subject: selectedSubject,
      classroom: selectedClassroom,
      teacherName: resolvedContextTeacher?.name || currentUser.name,
      teacherNip: resolvedContextTeacher?.nip,
      students: contextStudents,
      columns: sortedColumns
    });
    setBanner({
      type: 'success',
      text: `Blanko PDF (A4 Landscape) berhasil dibuat: ${fileName}`
    });
  };

  const handleUploadExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedSubject || !selectedClassroom || !draftRecord) return;
    setIsParsingExcel(true);
    setImportFileName(file.name);
    setImportResult(null);
    setConfirmOverwriteImport(false);
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseDailyBlankoExcelBuffer(buf, {
        academicYear: selectedYear,
        semester: selectedSemester,
        subject: selectedSubject,
        classroom: selectedClassroom,
        students: contextStudents,
        columns: sortedColumns,
        existingScoresByStudent: draftRecord.scoresByStudent
      });
      setImportResult(parsed);
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: `Gagal membaca file Excel: ${err?.message || 'Format berkas tidak valid.'}`
      });
    } finally {
      setIsParsingExcel(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyExcelImport = async () => {
    if (!importResult || !importResult.canImport || !draftRecord) return;
    if (importResult.hasOverwriteConflicts && !confirmOverwriteImport) {
      setBanner({
        type: 'warning',
        text: 'Centang konfirmasi penimpaan nilai lama terlebih dahulu sebelum menyimpan hasil impor.'
      });
      return;
    }

    let working = draftRecord;
    const nextRaw = { ...rawCellInputs };
    let appliedCells = 0;

    importResult.previewRows.forEach((pr) => {
      if (pr.matchedBy === 'none') return;
      nextRaw[pr.studentId] = { ...(nextRaw[pr.studentId] || {}) };
      Object.entries(pr.importedScores).forEach(([colId, val]) => {
        if (typeof val === 'number' && Number.isFinite(val)) {
          nextRaw[pr.studentId][colId] = String(val);
          working = setStudentDailyScore(working, pr.studentId, colId, val);
          appliedCells++;
        }
      });
    });

    const savedRecord: DailyAssessmentRecord = {
      ...working,
      teacherId: resolvedContextTeacher?.id || working.teacherId || currentUser.teacherId,
      teacherName: resolvedContextTeacher?.name || working.teacherName || currentUser.name,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser.name,
      updatedById: currentUser.id
    };

    setRawCellInputs(nextRaw);
    setDraftRecord(savedRecord);
    setHasUnsavedChanges(false);
    setShowImportModal(false);
    setImportResult(null);
    setImportFileName('');

    const saveRes = await onSaveDailyRecord(savedRecord);
    setBanner({
      type: saveRes && !saveRes.success ? 'warning' : 'success',
      text: `Impor berhasil: ${appliedCells} nilai harian dari "${importFileName}" diterapkan dan disimpan.${
        importResult.unmatchedFileRows.length > 0
          ? ` (${importResult.unmatchedFileRows.length} baris siswa tidak cocok ditolak).`
          : ''
      }`
    });
  };

  const handleResetDraft = () => {
    if (!persistedRecord) {
      if (!selectedSubjectId || !selectedClassId) return;
      setDraftRecord(
        createEmptyDailyAssessmentRecord({
          academicYear: selectedYear,
          semester: selectedSemester,
          subjectId: selectedSubjectId,
          classId: selectedClassId
        })
      );
      setRawCellInputs({});
      setHasUnsavedChanges(false);
      return;
    }
    setDraftRecord(persistedRecord);
    const nextRaw: Record<string, Record<string, string>> = {};
    Object.entries(persistedRecord.scoresByStudent || {}).forEach(([stdId, cols]) => {
      nextRaw[stdId] = {};
      Object.entries(cols || {}).forEach(([colId, val]) => {
        if (typeof val === 'number' && Number.isFinite(val)) {
          nextRaw[stdId][colId] = String(val);
        }
      });
    });
    setRawCellInputs(nextRaw);
    setHasUnsavedChanges(false);
  };

  const previewInspections = useMemo(() => {
    if (!previewChapterIds) return [];
    return chapterInspections.filter((ci) => previewChapterIds.includes(ci.chapter.id));
  }, [chapterInspections, previewChapterIds]);

  const previewHasManualOverrides = useMemo(
    () => previewInspections.some((ci) => ci.manualOverrideCount > 0),
    [previewInspections]
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">Penilaian Harian</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Input nilai harian (ulangan, kuis, tugas) satu kali, petakan ke BAB Sumatif, lalu sinkronkan rata-ratanya ke Asesmen Sumatif tanpa mengetik ulang.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadBlankoExcel}
            disabled={!selectedSubject || !selectedClassroom || contextStudents.length === 0}
            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            Unduh Blanko Excel
          </button>

          {!isReadOnly && (
            <button
              type="button"
              onClick={() => {
                setImportResult(null);
                setImportFileName('');
                setConfirmOverwriteImport(false);
                setShowImportModal(true);
              }}
              disabled={!selectedSubject || !selectedClassroom || contextStudents.length === 0}
              className="px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Impor Excel
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadBlankoPdf}
            disabled={!selectedSubject || !selectedClassroom || contextStudents.length === 0}
            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-rose-600" />
            Cetak Blanko PDF
          </button>

          {!isReadOnly && (
            <button
              type="button"
              onClick={handleSaveDailyOnly}
              disabled={!draftRecord || invalidCells.length > 0}
              className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition cursor-pointer ${
                hasUnsavedChanges
                  ? 'bg-blue-600 hover:bg-blue-700 text-white'
                  : 'bg-slate-800 hover:bg-slate-900 text-white'
              } disabled:opacity-50`}
            >
              <Save className="w-4 h-4" />
              Simpan Nilai Harian
              {hasUnsavedChanges ? ' *' : ''}
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
            Tahun Ajaran
          </label>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
          >
            {yearOptions.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
            Semester
          </label>
          <select
            value={selectedSemester}
            onChange={(e) => setSelectedSemester(e.target.value as 'Ganjil' | 'Genap')}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
          >
            <option value="Ganjil">Ganjil</option>
            <option value="Genap">Genap</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
            Mata Pelajaran
          </label>
          <select
            value={selectedSubjectId}
            onChange={(e) => setSelectedSubjectId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
          >
            {visibleSubjects.length === 0 ? (
              <option value="">Belum ada penugasan mapel</option>
            ) : (
              visibleSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
            Kelas / Rombel
          </label>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
          >
            {visibleClassrooms.length === 0 ? (
              <option value="">Tidak ada rombel tersedia</option>
            ) : (
              visibleClassrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {/* Role & Access Info + Admin Context */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>
            Guru Pengampu:{' '}
            <strong className="text-slate-900">
              {resolvedContextTeacher?.name || 'Belum ditetapkan di Penugasan Mengajar'}
            </strong>
          </span>
          <span>
            Siswa Terdaftar: <strong className="text-slate-900">{contextStudents.length}</strong>
          </span>
          <span>
            BAB Sumatif Tersedia:{' '}
            <strong className="text-slate-900">{contextChapters.length} BAB</strong>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {currentUser.role === 'admin' && onNavigateToTeachingAssignments && (
            <button
              type="button"
              onClick={onNavigateToTeachingAssignments}
              className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
              Kelola Hak Akses Guru
            </button>
          )}
          {lastSaveStatus && lastSaveStatus.status !== 'IDLE' && (
            <span className="text-[11px] font-semibold text-slate-600">
              {lastSaveStatus.message}
            </span>
          )}
        </div>
      </div>

      {/* RBAC Read-only Notice */}
      {isReadOnly && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            <strong>Mode Lihat Saja (Read-Only):</strong>{' '}
            {writeAuth.reason ||
              'Anda dapat melihat nilai harian & pemetaan BAB untuk kelas ini tanpa mengubah nilai mata pelajaran guru lain.'}
          </span>
        </div>
      )}

      {/* Stale warning if PH scores changed after previous BAB sync */}
      {anyStaleChapters.length > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Perubahan Terdeteksi:</strong> Nilai harian atau pemetaan untuk{' '}
              <strong>{anyStaleChapters.map((c) => c.chapter.code).join(', ')}</strong> telah berubah sejak sinkronisasi terakhir — nilai BAB perlu disinkronkan kembali.
            </div>
          </div>
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => handleExecuteSync(anyStaleChapters.map((c) => c.chapter.id), 'update')}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Perbarui Nilai BAB Sekarang
            </button>
          )}
        </div>
      )}

      {/* Action Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : banner.type === 'error'
              ? 'bg-rose-50 border-rose-300 text-rose-900'
              : banner.type === 'warning'
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : banner.type === 'info' ? (
              <Info className="w-4 h-4 text-blue-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-bold underline shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* SECTION 2: TABEL INPUT NILAI HARIAN (SPREADSHEET) */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/70">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-blue-600" />
              Tabel Input Nilai Harian (Skala 0–100)
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Sel kosong tidak dihitung sebagai 0. Nilai 0 yang sengaja diinput tetap dihitung sah. Mendukung navigasi panah/Enter dan Copy-Paste dari Excel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasUnsavedChanges && !isReadOnly && (
              <button
                type="button"
                onClick={handleResetDraft}
                className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Perubahan
              </button>
            )}
            {!isReadOnly && (
              <button
                type="button"
                onClick={handleAddColumn}
                disabled={!draftRecord}
                className="px-3.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Kolom PH
              </button>
            )}
          </div>
        </div>

        <div ref={tableRef} className="overflow-x-auto max-h-[60vh]">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-800 sticky top-0 z-20 border-b border-slate-200">
              <tr>
                <th className="border-r border-slate-200 px-3 py-3 text-center w-12 sticky left-0 z-30 bg-slate-50 font-bold">
                  No
                </th>
                <th className="border-r border-slate-200 px-3 py-3 text-left min-w-[220px] sticky left-12 z-30 bg-slate-50 font-bold">
                  Nama Siswa
                </th>
                {sortedColumns.map((col) => {
                  const mappedInfo = mappingSummary.mappedPhs.find((m) => m.column.id === col.id);
                  const isEditingThis = editingColId === col.id;
                  return (
                    <th
                      key={col.id}
                      className="border-r border-slate-200 px-2.5 py-2.5 text-center min-w-[140px] bg-slate-50 align-top"
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="font-extrabold text-slate-900">{col.code}</span>
                        {!isReadOnly && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title="Ubah nama penilaian (mis. Ulangan Harian 1, Kuis 1)"
                              onClick={() => {
                                setEditingColId(col.id);
                                setEditingColName(col.name);
                              }}
                              className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            {sortedColumns.length > 1 && (
                              <button
                                type="button"
                                title={`Hapus kolom ${col.code}`}
                                onClick={() => handleRequestDeleteColumn(col)}
                                className="p-1 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {isEditingThis ? (
                        <div className="flex items-center gap-1 mt-1">
                          <input
                            type="text"
                            autoFocus
                            value={editingColName}
                            onChange={(e) => setEditingColName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleCommitRenameColumn(col.id);
                              if (e.key === 'Escape') setEditingColId(null);
                            }}
                            placeholder="Nama penilaian..."
                            className="w-full px-2 py-1 text-[11px] rounded border border-blue-400 bg-white font-medium"
                          />
                          <button
                            type="button"
                            onClick={() => handleCommitRenameColumn(col.id)}
                            className="p-1 rounded bg-blue-600 text-white cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="text-[11px] font-medium text-slate-600 truncate max-w-[130px] mx-auto">
                          {col.name !== col.code ? col.name : 'Klik pensil utk judul'}
                        </div>
                      )}

                      {mappedInfo && (
                        <div className="mt-1 text-[10px] font-bold text-blue-700">
                          → {mappedInfo.chapters.map((c) => c.code).join(', ')}
                        </div>
                      )}
                    </th>
                  );
                })}
                <th className="px-3 py-3 text-center min-w-[110px] bg-slate-100 text-slate-800 font-bold">
                  <div>Rata-rata PH</div>
                  <div className="text-[10px] font-normal text-slate-500">Terisi Saja</div>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200">
              {contextStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={sortedColumns.length + 3}
                    className="px-6 py-10 text-center text-slate-500"
                  >
                    Belum ada siswa aktif pada kelas dan mata pelajaran yang dipilih.
                  </td>
                </tr>
              ) : (
                contextStudents.map((std, rowIdx) => {
                  const rowRaw = rawCellInputs[std.id] || {};
                  const avgAllPh = computeStudentChapterAverageFromDaily(
                    draftRecord?.scoresByStudent?.[std.id],
                    sortedColumns.map((c) => c.id)
                  );
                  return (
                    <tr key={std.id} className="bg-white hover:bg-slate-50/70">
                      <td className="border-r border-slate-200 px-2.5 py-2 text-center font-mono text-slate-500 sticky left-0 bg-inherit z-10">
                        {rowIdx + 1}
                      </td>
                      <td className="border-r border-slate-200 px-3 py-2 sticky left-12 bg-inherit z-10">
                        <div className="font-bold text-slate-900 uppercase leading-tight">
                          {std.name}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          NISN: {std.nisn || '-'} • NIS: {std.nis || '-'}
                        </div>
                      </td>

                      {sortedColumns.map((col, colIdx) => {
                        const rawVal = rowRaw[col.id] ?? '';
                        const isInvalid = invalidCellKeySet.has(`${std.id}::${col.id}`);
                        const isZeroExplicit = rawVal.trim() === '0';
                        return (
                          <td key={col.id} className="border-r border-slate-200 p-0">
                            <input
                              type="text"
                              inputMode="decimal"
                              data-ph-cell={`${rowIdx}:${colIdx}`}
                              disabled={isReadOnly}
                              value={rawVal}
                              placeholder="-"
                              onChange={(e) => handleCellChange(std.id, col.id, e.target.value)}
                              onKeyDown={(e) => handleCellKeyDown(e, rowIdx, colIdx)}
                              onPaste={(e) => handleCellPaste(e, rowIdx, colIdx)}
                              className={`w-full h-10 px-2 text-center font-semibold tabular-nums font-mono bg-transparent focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-500 ${
                                isInvalid
                                  ? 'bg-rose-100 text-rose-800 ring-2 ring-inset ring-rose-500'
                                  : isZeroExplicit
                                  ? 'text-amber-700 bg-amber-50/40'
                                  : 'text-slate-900'
                              }`}
                            />
                          </td>
                        );
                      })}

                      <td className="px-3 py-2 text-center font-bold tabular-nums font-mono bg-slate-50 text-slate-800">
                        {avgAllPh.average !== undefined ? formatScoreDecimal(avgAllPh.average) : '--'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 3 & 4 & 5: PEMETAAN NILAI HARIAN KE SUMATIF BAB & SINKRONISASI */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600" />
              PEMETAAN NILAI HARIAN KE SUMATIF BAB
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Centang penilaian harian yang membentuk nilai masing-masing BAB. Hanya nilai harian yang Anda pilih yang akan dihitung rata-ratanya ke Asesmen Sumatif BAB.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleOpenPreview(mappedChapterIds)}
              disabled={mappedChapterIds.length === 0}
              className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-4 h-4 text-blue-600" />
              Pratinjau Nilai BAB
            </button>

            {!isReadOnly && (
              <>
                <button
                  type="button"
                  onClick={() => handleExecuteSync(mappedChapterIds, 'sync')}
                  disabled={mappedChapterIds.length === 0 || invalidCells.length > 0}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  Sinkronkan ke Asesmen Sumatif
                </button>

                <button
                  type="button"
                  onClick={() => handleExecuteSync(mappedChapterIds, 'update')}
                  disabled={syncedChapterIds.length === 0 || invalidCells.length > 0}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  Perbarui Nilai BAB
                </button>
              </>
            )}

            {onNavigateToSpreadsheet && (
              <button
                type="button"
                onClick={onNavigateToSpreadsheet}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs cursor-pointer"
              >
                Buka 15. Pengolahan Nilai →
              </button>
            )}
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {/* Summary of Mapped vs Unmapped PH */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <div className="font-bold text-emerald-900 mb-1.5">
                PH Sudah Dipetakan ({mappingSummary.mappedPhs.length})
              </div>
              {mappingSummary.mappedPhs.length === 0 ? (
                <p className="text-emerald-800/80">Belum ada PH yang dipetakan ke BAB.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {mappingSummary.mappedPhs.map(({ column, chapters }) => (
                    <span
                      key={column.id}
                      className="px-2 py-1 rounded-md bg-white border border-emerald-200 text-emerald-900 font-semibold"
                    >
                      {column.code}
                      {column.name !== column.code ? ` (${column.name})` : ''} →{' '}
                      {chapters.map((c) => c.code).join(', ')}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="font-bold text-slate-800 mb-1.5">
                PH Belum Dipetakan ({mappingSummary.unmappedPhs.length})
              </div>
              {mappingSummary.unmappedPhs.length === 0 ? (
                <p className="text-slate-500">Semua kolom PH sudah dipetakan ke BAB.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {mappingSummary.unmappedPhs.map((col) => (
                    <span
                      key={col.id}
                      className="px-2 py-1 rounded-md bg-white border border-slate-300 text-slate-700 font-medium"
                    >
                      {col.code}
                      {col.name !== col.code ? ` (${col.name})` : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {currentUser.role === 'admin' && (
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-rose-700 cursor-pointer">
              <input
                type="checkbox"
                checked={allowAdminOverrideLocked}
                onChange={(e) => setAllowAdminOverrideLocked(e.target.checked)}
                className="rounded border-rose-300"
              />
              Izinkan Admin menyinkronkan/memperbarui nilai pada siswa berstatus terkunci
            </label>
          )}

          {/* BAB Cards Grid */}
          {contextChapters.length === 0 ? (
            <div className="p-8 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 text-center space-y-3">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
              <div>
                <h3 className="text-sm font-bold text-slate-800">
                  Belum Ada BAB Materi di Menu Asesmen Sumatif
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                  Tambahkan BAB 1, BAB 2, dst. terlebih dahulu pada menu <strong>14. Asesmen Sumatif</strong> untuk {selectedSubject?.name || 'mapel ini'} di {selectedClassroom?.name || 'kelas ini'} ({selectedYear} {selectedSemester}).
                </p>
              </div>
              {onNavigateToSumatif && (
                <button
                  type="button"
                  onClick={onNavigateToSumatif}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
                >
                  Buka 14. Asesmen Sumatif →
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {chapterInspections.map((ci) => {
                const { chapter, mappedColumnIds } = ci;
                const mappedSet = new Set(mappedColumnIds);
                const chLocked = Boolean(chapter.isLocked);

                return (
                  <div
                    key={chapter.id}
                    className={`rounded-xl border p-4 space-y-3 ${
                      ci.isStale
                        ? 'border-amber-300 bg-amber-50/30'
                        : ci.hasSyncedBefore
                        ? 'border-emerald-200 bg-emerald-50/20'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-sm text-slate-900">
                            {chapter.code}
                          </span>
                          <span className="text-xs font-semibold text-slate-700">
                            {chapter.title}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px]">
                          {chLocked && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-200 text-slate-800 font-bold">
                              <Lock className="w-3 h-3" />
                              BAB Terkunci
                            </span>
                          )}
                          {ci.hasSyncedBefore ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Dari Penilaian Harian ({new Date(ci.lastSyncedAt!).toLocaleDateString('id-ID')})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                              Belum disinkronkan
                            </span>
                          )}
                          {ci.isStale && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                              Perlu Sinkronisasi Ulang
                            </span>
                          )}
                          {ci.manualOverrideCount > 0 && (
                            <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold">
                              {ci.manualOverrideCount} Nilai Editan Manual Dilindungi
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Checkboxes for PH Columns */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                      {sortedColumns.map((col) => {
                        const checked = mappedSet.has(col.id);
                        const otherConflicts = mappingSummary.mappedPhs
                          .find((m) => m.column.id === col.id)
                          ?.chapters.filter((c) => c.id !== chapter.id);
                        const hasOther = Boolean(otherConflicts && otherConflicts.length > 0);
                        return (
                          <label
                            key={col.id}
                            className={`flex items-start gap-2 p-2 rounded-lg border text-xs transition ${
                              isReadOnly || chLocked
                                ? 'opacity-60 cursor-not-allowed bg-slate-50 border-slate-200'
                                : checked
                                ? 'bg-blue-50 border-blue-300 text-blue-950 cursor-pointer'
                                : hasOther
                                ? 'bg-slate-50 border-slate-200 text-slate-600 hover:border-amber-300 cursor-pointer'
                                : 'bg-white border-slate-200 text-slate-800 hover:border-blue-300 cursor-pointer'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isReadOnly || chLocked}
                              onChange={() => handleToggleMapping(chapter, col)}
                              className="mt-0.5 rounded border-slate-300 text-blue-600"
                            />
                            <div className="min-w-0">
                              <div className="font-bold leading-tight">{col.code}</div>
                              {col.name !== col.code && (
                                <div className="text-[10px] text-slate-500 truncate">{col.name}</div>
                              )}
                              {!checked && hasOther && (
                                <div className="text-[10px] text-amber-700 font-medium">
                                  Di {otherConflicts!.map((c) => c.code).join(', ')}
                                </div>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    {/* Per-BAB Actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80">
                      <button
                        type="button"
                        onClick={() => handleOpenPreview([chapter.id])}
                        disabled={mappedColumnIds.length === 0}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-blue-600" />
                        Pratinjau {chapter.code}
                      </button>

                      {!isReadOnly && !chLocked && (
                        <>
                          {!ci.hasSyncedBefore ? (
                            <button
                              type="button"
                              onClick={() => handleExecuteSync([chapter.id], 'sync')}
                              disabled={mappedColumnIds.length === 0 || invalidCells.length > 0}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              Sinkronkan
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleExecuteSync([chapter.id], 'update')}
                              disabled={mappedColumnIds.length === 0 || invalidCells.length > 0}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              Perbarui {chapter.code}
                            </button>
                          )}

                          {ci.hasSyncedBefore && (
                            <button
                              type="button"
                              onClick={() => setPendingUnsyncChapter(chapter)}
                              className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] flex items-center gap-1 ml-auto cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Batalkan Sinkronisasi
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* SECTION 6: RIWAYAT SINKRONISASI & SUMBER PEMBENTUK NILAI BAB */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-slate-600" />
              Riwayat Sinkronisasi &amp; Rincian Sumber Nilai BAB
            </h2>
            <p className="text-[11px] text-slate-500">
              Catatan penelusuran PH mana saja yang membentuk nilai BAB pada Asesmen Sumatif.
            </p>
          </div>
        </div>
        <div className="p-4">
          {!draftRecord?.syncHistory || draftRecord.syncHistory.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-4">
              Belum ada riwayat sinkronisasi Penilaian Harian ke Asesmen Sumatif untuk kelas dan mapel ini.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 text-left">Waktu</th>
                    <th className="px-3 py-2 text-left">Aksi</th>
                    <th className="px-3 py-2 text-left">Target BAB</th>
                    <th className="px-3 py-2 text-left">Sumber PH</th>
                    <th className="px-3 py-2 text-center">Diproses</th>
                    <th className="px-3 py-2 text-left">Oleh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {draftRecord.syncHistory.slice(0, 15).map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                        {new Date(entry.timestamp).toLocaleString('id-ID')}
                      </td>
                      <td className="px-3 py-2 font-bold">
                        {entry.action === 'sync'
                          ? 'Sinkronisasi'
                          : entry.action === 'update'
                          ? 'Perbarui Nilai'
                          : 'Batalkan Sinkronisasi'}
                      </td>
                      <td className="px-3 py-2 font-semibold text-slate-900">
                        {entry.chapterCode}
                        {entry.chapterTitle ? ` — ${entry.chapterTitle}` : ''}
                      </td>
                      <td className="px-3 py-2 text-slate-700">
                        {entry.sourcePhNames.length > 0 ? entry.sourcePhNames.join(', ') : '-'}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span className="font-bold text-slate-900">{entry.affectedCount}</span> siswa
                        {entry.skippedManualOverrideCount > 0 && (
                          <div className="text-[10px] text-indigo-700">
                            {entry.skippedManualOverrideCount} manual dijaga
                          </div>
                        )}
                        {entry.skippedLockedCount > 0 && (
                          <div className="text-[10px] text-slate-500">
                            {entry.skippedLockedCount} terkunci
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-slate-700">{entry.actorName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* MODAL: DUPLICATE PH MAPPING CONFLICT GUARD */}
      {duplicateConflictModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-amber-50 flex items-center gap-2.5 text-amber-950">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <h3 className="font-extrabold text-sm">Peringatan Pemetaan Ganda PH</h3>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-700 leading-relaxed">
              <p>
                Kolom <strong>{duplicateConflictModal.column.code}</strong>
                {duplicateConflictModal.column.name !== duplicateConflictModal.column.code
                  ? ` (${duplicateConflictModal.column.name})`
                  : ''}{' '}
                sudah dipetakan ke:{' '}
                <strong className="text-slate-900">
                  {duplicateConflictModal.conflicts
                    .map((c) => `${c.chapterCode}${c.chapterTitle ? ` (${c.chapterTitle})` : ''}`)
                    .join(', ')}
                </strong>
                .
              </p>
              <p>
                Untuk mencegah satu nilai harian masuk ke beberapa BAB secara tidak sengaja, pilih tindakan berikut:
              </p>
            </div>
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row justify-end gap-2">
              <button
                type="button"
                onClick={() => setDuplicateConflictModal(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold text-xs cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => handleResolveDuplicateConflict('allow_duplicate')}
                className="px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-xs cursor-pointer"
              >
                Tetap Pakai di Kedua BAB
              </button>
              <button
                type="button"
                onClick={() => handleResolveDuplicateConflict('move')}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
              >
                Pindahkan ke {duplicateConflictModal.chapter.code}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRM DELETE PH COLUMN */}
      {pendingDeleteColumn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-rose-50 flex items-center gap-2 text-rose-900">
              <Trash2 className="w-5 h-5 text-rose-600 shrink-0" />
              <h3 className="font-extrabold text-sm">Hapus Kolom {pendingDeleteColumn.code}?</h3>
            </div>
            <div className="p-5 text-xs text-slate-700 space-y-2">
              <p>
                Kolom <strong>{pendingDeleteColumn.code}</strong> ({pendingDeleteColumn.name}) sudah memiliki nilai atau pemetaan BAB. Menghapus kolom ini akan menghapus nilai harian pada kolom tersebut di konteks ini.
              </p>
            </div>
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteColumn(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold text-xs cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteColumn}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer"
              >
                Ya, Hapus Kolom
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRM UNSYNC BAB */}
      {pendingUnsyncChapter && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-rose-50 flex items-center gap-2 text-rose-900">
              <RotateCcw className="w-5 h-5 text-rose-600 shrink-0" />
              <h3 className="font-extrabold text-sm">
                Batalkan Sinkronisasi {pendingUnsyncChapter.code}?
              </h3>
            </div>
            <div className="p-5 text-xs text-slate-700 space-y-2">
              <p>
                Tindakan ini akan melepaskan nilai <strong>{pendingUnsyncChapter.code}</strong> yang berasal dari Penilaian Harian pada menu Asesmen Sumatif / Pengolahan Nilai.
              </p>
              <p className="text-indigo-800 font-semibold">
                Nilai BAB siswa yang sudah Anda edit manual di menu Asesmen Sumatif / Pengolahan Nilai maupun nilai yang terkunci akan tetap dipertahankan.
              </p>
            </div>
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingUnsyncChapter(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold text-xs cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmUnsync}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer"
              >
                Ya, Batalkan Sinkronisasi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: PRATINJAU NILAI BAB SEBELUM SINKRONISASI */}
      {previewChapterIds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-300 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Pratinjau Nilai BAB Hasil Penilaian Harian
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedSubject?.name} • {selectedClassroom?.name} ({selectedYear} {selectedSemester})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewChapterIds(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              {previewHasManualOverrides && !isReadOnly && (
                <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <strong>Perlindungan Editan Manual Aktif:</strong> Sebagian siswa memiliki nilai BAB yang sudah diisi/diubah manual di Asesmen Sumatif. Secara bawaan, sinkronisasi tidak akan menimpa nilai manual tersebut.
                  </div>
                  <label className="inline-flex items-center gap-2 font-bold text-indigo-900 shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overwriteManualInSync}
                      onChange={(e) => setOverwriteManualInSync(e.target.checked)}
                      className="rounded border-indigo-300"
                    />
                    Timpa nilai editan manual?
                  </label>
                </div>
              )}

              {previewInspections.map((ci) => (
                <div key={ci.chapter.id} className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-extrabold text-slate-900">
                      {ci.chapter.code} — {ci.chapter.title}
                    </div>
                    <div className="text-[11px] font-semibold text-blue-700">
                      Sumber PH: {ci.mappedColumnLabels.join(', ') || 'Belum dipilih'}
                    </div>
                  </div>
                  <div className="overflow-x-auto max-h-64">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-slate-50 text-slate-700 sticky top-0 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2 text-center w-10">No</th>
                          <th className="px-3 py-2 text-left">Nama Siswa</th>
                          <th className="px-3 py-2 text-left">Rincian Nilai PH</th>
                          <th className="px-3 py-2 text-center">Rata-rata BAB</th>
                          <th className="px-3 py-2 text-center">Nilai Saat Ini di Sumatif</th>
                          <th className="px-3 py-2 text-left">Status Sinkron</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {ci.studentInspections.map((st, idx) => (
                          <tr key={st.studentId} className="hover:bg-slate-50">
                            <td className="px-3 py-2 text-center text-slate-500">{idx + 1}</td>
                            <td className="px-3 py-2 font-bold text-slate-900 uppercase">
                              {st.studentName}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-700">
                              {ci.mappedColumnIds
                                .map((colId) => {
                                  const col = sortedColumns.find((c) => c.id === colId);
                                  const val = st.breakdown[colId];
                                  return `${col?.code || colId}: ${val !== undefined ? val : '-'}`;
                                })
                                .join(' • ')}
                            </td>
                            <td className="px-3 py-2 text-center font-extrabold font-mono text-blue-700">
                              {st.computedAverage !== undefined ? formatScoreDecimal(st.computedAverage) : '-'}
                            </td>
                            <td className="px-3 py-2 text-center font-bold font-mono text-slate-700">
                              {st.existingBabScore !== undefined ? formatScoreDecimal(st.existingBabScore) : '-'}
                            </td>
                            <td className="px-3 py-2">
                              {st.isLocked ? (
                                <span className="text-slate-600 font-bold">Terkunci (Dilindungi)</span>
                              ) : st.isManualOverride && !overwriteManualInSync ? (
                                <span className="text-indigo-700 font-bold">
                                  Editan Manual Dilindungi
                                </span>
                              ) : st.computedAverage === undefined ? (
                                <span className="text-slate-400">Kosong (tidak dihitung 0)</span>
                              ) : (
                                <span className="text-emerald-700 font-bold">Siap Sinkron</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewChapterIds(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold text-xs cursor-pointer"
              >
                Tutup
              </button>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() =>
                    handleExecuteSync(
                      previewChapterIds,
                      previewInspections.some((ci) => ci.hasSyncedBefore) ? 'update' : 'sync'
                    )
                  }
                  disabled={invalidCells.length > 0}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  Sinkronkan ke Asesmen Sumatif
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: IMPOR BLANKO EXCEL */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-300 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Impor Nilai dari Blanko Excel Penilaian Harian
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedSubject?.name} • {selectedClassroom?.name} ({selectedYear} {selectedSemester})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900">
                Sistem otomatis memeriksa kesesuaian <strong>Tahun Ajaran, Semester, Mata Pelajaran, Kelas, dan ID Siswa</strong>. Data ganda, nama siswa tidak cocok, atau nilai di luar skala 0–100 akan ditolak.
              </div>

              <div className="border-2 border-dashed border-slate-300 rounded-2xl p-6 text-center bg-slate-50">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleUploadExcelFile}
                  className="hidden"
                  id="ph-excel-upload"
                />
                <label
                  htmlFor="ph-excel-upload"
                  className="cursor-pointer inline-flex flex-col items-center gap-2"
                >
                  <Upload className="w-8 h-8 text-emerald-600" />
                  <span className="font-bold text-slate-800">
                    {importFileName ? `Berkas dipilih: ${importFileName}` : 'Pilih Berkas Blanko Excel (.xlsx)'}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Klik untuk mengunggah blanko yang sudah diisi nilai
                  </span>
                </label>
              </div>

              {isParsingExcel && (
                <div className="p-4 text-center text-slate-600 font-semibold">
                  Memvalidasi berkas Excel...
                </div>
              )}

              {importResult && (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-bold">
                      {importResult.validStudentsCount} siswa cocok • {importResult.validScoreCellCount} sel nilai valid
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-blue-100 text-blue-800 font-bold">
                      {importResult.mappedColumns.length} kolom PH terdeteksi
                    </span>
                  </div>

                  {importResult.metadataErrors.length > 0 && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 space-y-1">
                      <div className="font-extrabold">Identitas Berkas Tidak Cocok (Ditolak):</div>
                      {importResult.metadataErrors.map((err, i) => (
                        <div key={i}>• {err}</div>
                      ))}
                    </div>
                  )}

                  {importResult.generalErrors.length > 0 && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 space-y-1">
                      <div className="font-extrabold">Kesalahan Validasi Data:</div>
                      {importResult.generalErrors.map((err, i) => (
                        <div key={i}>• {err}</div>
                      ))}
                      {importResult.invalidCells.slice(0, 6).map((ic, i) => (
                        <div key={i} className="text-[11px]">
                          - Baris {ic.rowNumber} ({ic.studentName}, {ic.colLabel}): {ic.error}
                        </div>
                      ))}
                    </div>
                  )}

                  {(importResult.metadataWarnings.length > 0 ||
                    importResult.generalWarnings.length > 0 ||
                    importResult.unmatchedFileRows.length > 0) && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 space-y-1">
                      <div className="font-extrabold">Peringatan:</div>
                      {importResult.metadataWarnings.map((w, i) => (
                        <div key={`mw-${i}`}>• {w}</div>
                      ))}
                      {importResult.generalWarnings.map((w, i) => (
                        <div key={`gw-${i}`}>• {w}</div>
                      ))}
                      {importResult.unmatchedFileRows.slice(0, 5).map((ur, i) => (
                        <div key={`ur-${i}`} className="text-[11px]">
                          - Baris {ur.rowNumber}: {ur.reason}
                        </div>
                      ))}
                    </div>
                  )}

                  {importResult.hasOverwriteConflicts && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-2">
                      <div className="font-bold">
                        Konfirmasi Timpa Nilai Lama: Terdapat {importResult.overwriteCellCount} sel yang sudah berisi nilai harian berbeda di aplikasi.
                      </div>
                      <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmOverwriteImport}
                          onChange={(e) => setConfirmOverwriteImport(e.target.checked)}
                          className="rounded border-amber-400"
                        />
                        Saya mengonfirmasi untuk menimpa nilai harian lama dengan nilai dari Excel ini
                      </label>
                    </div>
                  )}

                  {importResult.previewRows.length > 0 && (
                    <div className="border border-slate-200 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead className="bg-slate-100 sticky top-0 text-slate-700">
                          <tr>
                            <th className="px-2 py-1.5 text-center w-10">No</th>
                            <th className="px-3 py-1.5 text-left">Nama Siswa</th>
                            <th className="px-2 py-1.5 text-center">Pencocokan</th>
                            {importResult.mappedColumns.map((mc) => (
                              <th key={mc.colId} className="px-2 py-1.5 text-center">
                                {mc.code}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {importResult.previewRows.map((pr, idx) => (
                            <tr key={pr.studentId} className="hover:bg-slate-50">
                              <td className="px-2 py-1.5 text-center text-slate-500">{idx + 1}</td>
                              <td className="px-3 py-1.5 font-bold text-slate-900">{pr.studentName}</td>
                              <td className="px-2 py-1.5 text-center">
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                  {pr.matchedBy.toUpperCase()}
                                </span>
                              </td>
                              {importResult.mappedColumns.map((mc) => {
                                const val = pr.importedScores[mc.colId];
                                const isOverwrite = pr.overwritesExistingCols.includes(mc.code);
                                return (
                                  <td
                                    key={mc.colId}
                                    className={`px-2 py-1.5 text-center font-mono font-bold ${
                                      isOverwrite ? 'bg-amber-50 text-amber-800' : 'text-slate-900'
                                    }`}
                                  >
                                    {val !== undefined ? val : '-'}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold text-xs cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={
                  !importResult ||
                  !importResult.canImport ||
                  (importResult.hasOverwriteConflicts && !confirmOverwriteImport)
                }
                onClick={handleApplyExcelImport}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Simpan Hasil Impor ke Firebase
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
