import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AssessmentScore,
  Classroom,
  SchoolProfile,
  Student,
  Subject,
  User
} from '../types/erapor';
import {
  Award,
  BookOpen,
  Calculator,
  Check,
  Download,
  FileSpreadsheet,
  Info,
  Save,
  Search,
  Settings,
  Upload,
  AlertCircle,
  X
} from 'lucide-react';
import { sortClassrooms } from '../utils/classroomSort';
import { sortStudentsAlphabetically } from '../utils/studentSort';
import {
  getOfficialTranscriptSubjects,
  hasEnteredNumericScore
} from '../utils/electiveSubjectHelper';
import {
  OFFICIAL_TRANSCRIPT_SUBJECT_DEFS,
  computeStudentTranscript,
  formatTranscriptDecimal,
  getSemesterIndexForAssessmentScore,
  resolveSubjectForTranscriptDef,
  resolveTranscriptFormulaConfig,
  roundToTwoDecimals
} from '../utils/transcriptHelper';
import {
  exportSemesterMatrixExcel,
  exportUsScoresToExcel,
  parseSemesterMatrixExcelFile,
  parseUsScoresExcelFile
} from '../services/excelService';
import { buildDeterministicScoreId } from '../utils/assessmentCalculation';
import {
  evaluateStudentScoreCompleteness,
  validateNumericScoreInput
} from '../utils/dataValidationHelper';
import { ScoreCompletenessBadge } from '../components/common/ScoreValidationWidgets';

const SEMESTER_OPTIONS = [
  { idx: 0, label: 'Semester 1', shortLabel: 'Sm 1', hint: 'Kelas VII • Ganjil' },
  { idx: 1, label: 'Semester 2', shortLabel: 'Sm 2', hint: 'Kelas VII • Genap' },
  { idx: 2, label: 'Semester 3', shortLabel: 'Sm 3', hint: 'Kelas VIII • Ganjil' },
  { idx: 3, label: 'Semester 4', shortLabel: 'Sm 4', hint: 'Kelas VIII • Genap' },
  { idx: 4, label: 'Semester 5', shortLabel: 'Sm 5', hint: 'Kelas IX • Ganjil' },
  { idx: 5, label: 'Semester 6', shortLabel: 'Sm 6', hint: 'Kelas IX • Genap' }
] as const;

interface PengolahanNilaiUsViewProps {
  school: SchoolProfile;
  students: Student[];
  classrooms: Classroom[];
  subjects: Subject[];
  scores: AssessmentScore[];
  currentUser: User;
  onSaveScores: (
    newScores: AssessmentScore[],
    notification?: any,
    options?: { summativeIdsToDelete?: string[]; skipConflictCheck?: boolean }
  ) => void;
  onSaveStudentUsScores: (updates: Array<{ studentId: string; usScores: Record<string, number> }>) => void;
  onUpdateSchoolSettings?: (updated: Partial<SchoolProfile>) => void;
  onNavigate?: (menuId: string) => void;
}

export const PengolahanNilaiUsView: React.FC<PengolahanNilaiUsViewProps> = ({
  school,
  students,
  classrooms,
  subjects,
  scores,
  onSaveScores,
  onSaveStudentUsScores,
  onUpdateSchoolSettings,
  onNavigate
}) => {
  const sortedClassrooms = useMemo(() => sortClassrooms(classrooms), [classrooms]);
  const officialSubjects = useMemo(() => getOfficialTranscriptSubjects(subjects), [subjects]);

  // Mapping canonical 11 transcript defs to existing Subject IDs
  const canonicalSubjectList = useMemo(() => {
    return OFFICIAL_TRANSCRIPT_SUBJECT_DEFS.map((def) => {
      const matched = resolveSubjectForTranscriptDef(def, subjects);
      return {
        no: def.no,
        defSubjectId: def.subjectId,
        subjectId: matched?.id || def.subjectId,
        code: matched?.code || `M${def.no}`,
        label: def.isMuatanLokalParent
          ? `Muatan Lokal (${school.muatanLokal1Label || 'Budaya Melayu'})`
          : def.label,
        shortLabel: def.isMuatanLokalParent ? 'Muatan Lokal' : (matched?.code || def.label),
        subjectObj: matched
      };
    });
  }, [subjects, school.muatanLokal1Label]);

  const [activeTab, setActiveTab] = useState<'s1_s6' | 'us'>('s1_s6');
  const [selectedClassId, setSelectedClassId] = useState<string>(() => {
    return sortedClassrooms[0]?.id || '';
  });
  const [selectedSemesterIdx, setSelectedSemesterIdx] = useState<number>(0);
  const [usSubjectFilter, setUsSubjectFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  // Editable S1-S6 matrix buffer: [studentId][semesterIdx 0..5][subjectId] -> number | null
  const [s16MatrixDraft, setS16MatrixDraft] = useState<
    Record<string, Record<number, Record<string, number | null>>>
  >({});
  // Tracks unsaved edited cells (`${studentId}::${semIdx}::${subjectId}`) so switching semester/class/search preserves edits
  const dirtyS16Ref = useRef<Set<string>>(new Set());
  const [dirtyS16Version, setDirtyS16Version] = useState(0);

  // Editable US buffer: [studentId] -> { [subjectId]: number | undefined }
  const [usDraft, setUsDraft] = useState<Record<string, Record<string, number | undefined>>>({});

  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [rangeWarningText, setRangeWarningText] = useState<string | null>(null);
  const [importValidationErrors, setImportValidationErrors] = useState<string[]>([]);
  const s16FileInputRef = useRef<HTMLInputElement | null>(null);
  const usFileInputRef = useRef<HTMLInputElement | null>(null);

  // Inline Pengaturan Rumus Kelulusan
  const [showFormulaSettings, setShowFormulaSettings] = useState(false);
  const [formulaModeDraft, setFormulaModeDraft] = useState<'s1_to_s6_only' | 's1_to_s6_plus_us'>(
    school.transcriptFormulaMode === 's1_to_s6_plus_us' ? 's1_to_s6_plus_us' : 's1_to_s6_only'
  );
  const [s16WeightDraft, setS16WeightDraft] = useState<number>(
    typeof school.transcriptS16WeightPercent === 'number' ? school.transcriptS16WeightPercent : 60
  );

  useEffect(() => {
    setFormulaModeDraft(
      school.transcriptFormulaMode === 's1_to_s6_plus_us' ? 's1_to_s6_plus_us' : 's1_to_s6_only'
    );
    setS16WeightDraft(
      typeof school.transcriptS16WeightPercent === 'number' ? school.transcriptS16WeightPercent : 60
    );
  }, [school]);

  const handleSaveFormulaSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateSchoolSettings) return;
    const cleanS16 = Math.min(100, Math.max(0, Math.round(Number(s16WeightDraft) || 0)));
    const cleanUs = 100 - cleanS16;
    onUpdateSchoolSettings({
      transcriptFormulaMode: formulaModeDraft,
      transcriptS16WeightPercent: cleanS16,
      transcriptUsWeightPercent: cleanUs
    });
    setShowFormulaSettings(false);
    setToastMessage({
      type: 'success',
      text:
        formulaModeDraft === 's1_to_s6_only'
          ? 'Rumus Transkrip & SKL diperbarui: Rata-rata S1–S6 (100%).'
          : `Rumus Transkrip & SKL diperbarui: Kombinasi S1–S6 (${cleanS16}%) + Nilai US (${cleanUs}%).`
    });
  };

  // When switching to Tab US for the first time if currently on VII and IX exists, default neatly or stay on user choice
  const handleSwitchTab = (tab: 's1_s6' | 'us') => {
    setActiveTab(tab);
    if (tab === 'us') {
      const currentCls = classrooms.find((c) => c.id === selectedClassId);
      if (!currentCls) {
        const ixClass = sortedClassrooms.find((c) => c.gradeLevel === '9');
        if (ixClass) setSelectedClassId(ixClass.id);
      }
    }
  };

  useEffect(() => {
    if (!selectedClassId && sortedClassrooms.length > 0) {
      setSelectedClassId(sortedClassrooms[0].id);
    }
  }, [sortedClassrooms, selectedClassId]);

  const selectedClassroom = useMemo(
    () => classrooms.find((c) => c.id === selectedClassId),
    [classrooms, selectedClassId]
  );

  const activeSemesterOption = useMemo(
    () => SEMESTER_OPTIONS[selectedSemesterIdx] || SEMESTER_OPTIONS[0],
    [selectedSemesterIdx]
  );

  const classStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortStudentsAlphabetically(
      students.filter((std) => {
        if (selectedClassId !== 'all' && std.classId !== selectedClassId) return false;
        if (!q) return true;
        return (
          std.name.toLowerCase().includes(q) ||
          (std.nisn || '').toLowerCase().includes(q) ||
          (std.nis || '').toLowerCase().includes(q)
        );
      })
    );
  }, [students, selectedClassId, search]);

  // Populate S1-S6 matrix draft across all students & 6 semesters, preserving dirty unsaved edits
  useEffect(() => {
    const sortedScores = [...scores].sort((a, b) =>
      String(a.updatedAt || '').localeCompare(String(b.updatedAt || ''))
    );

    const subjectIdLookup = new Map<string, string>();
    canonicalSubjectList.forEach((cSub) => {
      subjectIdLookup.set(cSub.subjectId, cSub.subjectId);
      subjectIdLookup.set(cSub.defSubjectId, cSub.subjectId);
    });

    const classLookup = new Map(classrooms.map((c) => [c.id, c]));

    setS16MatrixDraft((prev) => {
      const next: Record<string, Record<number, Record<string, number | null>>> = {};
      students.forEach((std) => {
        const semMap: Record<number, Record<string, number | null>> = {
          0: {},
          1: {},
          2: {},
          3: {},
          4: {},
          5: {}
        };
        next[std.id] = semMap;
      });

      sortedScores.forEach((sc) => {
        if (!hasEnteredNumericScore(sc)) return;
        const canonicalSubId = subjectIdLookup.get(sc.subjectId);
        if (!canonicalSubId || !next[sc.studentId]) return;
        const std = students.find((s) => s.id === sc.studentId);
        const stdClass = std ? classLookup.get(std.classId) : undefined;
        const semIdx = getSemesterIndexForAssessmentScore(
          sc,
          classrooms,
          stdClass,
          school.activeAcademicYear
        );
        const val = sc.manualFinalScore ?? sc.finalScore;
        if (
          semIdx !== null &&
          semIdx >= 0 &&
          semIdx < 6 &&
          typeof val === 'number' &&
          Number.isFinite(val)
        ) {
          next[sc.studentId][semIdx][canonicalSubId] = val;
        }
      });

      // Overlay unsaved dirty edits so filtering/searching/switching semesters never loses user input
      dirtyS16Ref.current.forEach((dirtyKey) => {
        const [stdId, semStr, subId] = dirtyKey.split('::');
        const semIdx = Number(semStr);
        if (!next[stdId] || !Number.isInteger(semIdx) || semIdx < 0 || semIdx >= 6) return;
        if (prev[stdId]?.[semIdx] && subId in prev[stdId][semIdx]) {
          next[stdId][semIdx][subId] = prev[stdId][semIdx][subId];
        }
      });

      return next;
    });
  }, [students, canonicalSubjectList, scores, classrooms, school.activeAcademicYear]);

  // Populate US draft whenever classStudents change
  useEffect(() => {
    const nextUs: Record<string, Record<string, number | undefined>> = {};
    classStudents.forEach((std) => {
      const map: Record<string, number | undefined> = {};
      canonicalSubjectList.forEach((cSub) => {
        const val = std.usScores?.[cSub.subjectId] ?? std.usScores?.[cSub.defSubjectId];
        if (typeof val === 'number' && Number.isFinite(val)) {
          map[cSub.subjectId] = val;
        }
      });
      nextUs[std.id] = map;
    });
    setUsDraft(nextUs);
  }, [classStudents, canonicalSubjectList]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 5000);
  };

  const formulaConfig = useMemo(() => resolveTranscriptFormulaConfig(school), [school]);

  // Handlers for S1-S6 Matrix Tab
  const handleS16MatrixCellChange = (
    studentId: string,
    semIdx: number,
    subjectId: string,
    raw: string
  ) => {
    const check = validateNumericScoreInput(raw);
    if (!check.valid) {
      setRangeWarningText(check.error || 'Nilai harus berupa angka dalam rentang 0–100.');
      return;
    }
    setRangeWarningText(null);
    const val = check.empty ? null : check.value;

    const dirtyKey = `${studentId}::${semIdx}::${subjectId}`;
    dirtyS16Ref.current.add(dirtyKey);
    setDirtyS16Version((v) => v + 1);

    setS16MatrixDraft((prev) => {
      const prevStudent = prev[studentId] || {};
      const prevSem = prevStudent[semIdx] || {};
      return {
        ...prev,
        [studentId]: {
          ...prevStudent,
          [semIdx]: {
            ...prevSem,
            [subjectId]: val
          }
        }
      };
    });
  };

  const getSemesterDefinitionsForGrade = (gradeNum: number) => {
    const activeStartYear = parseInt(school.activeAcademicYear.split('/')[0], 10) || 2026;
    const grade7Year = activeStartYear - (gradeNum - 7);
    const grade8Year = grade7Year + 1;
    const grade9Year = grade7Year + 2;

    return [
      { gradeLevel: '7', semester: 'Ganjil' as const, academicYear: `${grade7Year}/${grade7Year + 1}` },
      { gradeLevel: '7', semester: 'Genap' as const, academicYear: `${grade7Year}/${grade7Year + 1}` },
      { gradeLevel: '8', semester: 'Ganjil' as const, academicYear: `${grade8Year}/${grade8Year + 1}` },
      { gradeLevel: '8', semester: 'Genap' as const, academicYear: `${grade8Year}/${grade8Year + 1}` },
      { gradeLevel: '9', semester: 'Ganjil' as const, academicYear: `${grade9Year}/${grade9Year + 1}` },
      { gradeLevel: '9', semester: 'Genap' as const, academicYear: `${grade9Year}/${grade9Year + 1}` }
    ];
  };

  const handleSaveS16 = () => {
    const toSave: AssessmentScore[] = [];
    const sortedScores = [...scores].sort((a, b) =>
      String(a.updatedAt || '').localeCompare(String(b.updatedAt || ''))
    );

    students.forEach((std) => {
      const stdDraft = s16MatrixDraft[std.id];
      if (!stdDraft) return;

      const stdClass = classrooms.find((c) => c.id === std.classId) || selectedClassroom;
      const gradeNum = parseInt(stdClass?.gradeLevel || '7', 10);
      const sectionSuffix = stdClass?.name.split('.')[1];
      const semDefs = getSemesterDefinitionsForGrade(gradeNum);

      const stdScores = sortedScores.filter((s) => s.studentId === std.id);

      for (let sIdx = 0; sIdx < 6; sIdx++) {
        const semDraft = stdDraft[sIdx];
        if (!semDraft) continue;
        const semDef = semDefs[sIdx];

        const targetClass =
          classrooms.find(
            (c) =>
              c.gradeLevel === semDef.gradeLevel &&
              (!sectionSuffix || c.name.endsWith(`.${sectionSuffix}`))
          ) ||
          classrooms.find((c) => c.gradeLevel === semDef.gradeLevel) ||
          stdClass ||
          classrooms[0];

        canonicalSubjectList.forEach((cSub) => {
          const dirtyKey = `${std.id}::${sIdx}::${cSub.subjectId}`;
          const isDirty = dirtyS16Ref.current.has(dirtyKey);
          const draftVal = semDraft[cSub.subjectId] ?? null;

          // Skip untouched clean cells immediately when not modified
          if (!isDirty && draftVal === null) return;

          const matchingExisting = stdScores.filter(
            (s) =>
              (s.subjectId === cSub.subjectId || s.subjectId === cSub.defSubjectId) &&
              getSemesterIndexForAssessmentScore(s, classrooms, stdClass, school.activeAcademicYear) === sIdx
          );
          const existing = matchingExisting[matchingExisting.length - 1];
          const existingHasValue = existing ? hasEnteredNumericScore(existing) : false;
          const existingVal =
            existing && existingHasValue ? (existing.manualFinalScore ?? existing.finalScore ?? null) : null;

          if (draftVal === null) {
            if (isDirty && existing && existingHasValue) {
              toSave.push({
                ...existing,
                finalScore: 0,
                manualFinalScore: undefined,
                sumatifAkhirSemester: 0,
                hasSasScore: false,
                chapterScores: {},
                sumatifMateriScores: {},
                updatedAt: new Date().toISOString()
              });
            }
            return;
          }

          if (draftVal === 0 && !isDirty) return;

          // Delta check: skip if persisted numeric score already matches draftVal
          if (existingVal !== null && Math.abs(existingVal - draftVal) < 0.001) {
            return;
          }

          const targetSubjectId = existing?.subjectId || cSub.subjectObj?.id || cSub.subjectId;
          const targetSubjectName = existing?.subjectName || cSub.subjectObj?.name || cSub.label;
          const predicate =
            draftVal >= 90 ? 'A' : draftVal >= 80 ? 'B' : draftVal >= 70 ? 'C' : 'D';

          toSave.push({
            ...(existing || {}),
            id:
              existing?.id ||
              buildDeterministicScoreId(
                std.id,
                targetSubjectId,
                semDef.academicYear,
                semDef.semester
              ),
            studentId: std.id,
            studentName: std.name,
            subjectId: targetSubjectId,
            subjectName: targetSubjectName,
            classId: existing?.classId || targetClass?.id || std.classId,
            className: existing?.className || targetClass?.name || stdClass?.name || '-',
            academicYear: existing?.academicYear || semDef.academicYear,
            semester: existing?.semester || semDef.semester,
            finalScore: draftVal,
            manualFinalScore: draftVal,
            sumatifAkhirSemester: existing?.sumatifAkhirSemester ?? draftVal,
            predicate,
            formatifScores: existing?.formatifScores || {},
            sumatifMateriScores: existing?.sumatifMateriScores || {},
            highestCompetenceDesc: existing?.highestCompetenceDesc || '',
            lowestCompetenceDesc: existing?.lowestCompetenceDesc || '',
            updatedAt: new Date().toISOString()
          });
        });
      }
    });

    if (toSave.length === 0) {
      showToast(
        'error',
        dirtyS16Ref.current.size > 0
          ? 'Nilai yang diubah sama dengan data yang sudah tersimpan di Buku Induk.'
          : 'Belum ada perubahan nilai Semester 1–6 yang perlu disimpan.'
      );
      dirtyS16Ref.current.clear();
      setDirtyS16Version((v) => v + 1);
      return;
    }

    onSaveScores(toSave, undefined, { skipConflictCheck: true });
    dirtyS16Ref.current.clear();
    setDirtyS16Version((v) => v + 1);
    showToast(
      'success',
      `Berhasil menyimpan ${toSave.length} entri perubahan nilai ke Buku Induk & Transkrip Nilai!`
    );
  };

  const handleExportS16Excel = () => {
    exportSemesterMatrixExcel({
      students: classStudents,
      classroom: selectedClassroom,
      subjects,
      scores,
      classrooms,
      activeAcademicYear: school.activeAcademicYear,
      semesterIdx: selectedSemesterIdx,
      schoolName: school.name
    });
  };

  const handleImportS16Excel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const result = await parseSemesterMatrixExcelFile(file, classStudents, subjects);
      const targetSemIdx = selectedSemesterIdx;

      setS16MatrixDraft((prev) => {
        const next = { ...prev };
        Object.entries(result.updates).forEach(([stdId, patch]) => {
          const prevStd = next[stdId] || {};
          const prevSem = { ...(prevStd[targetSemIdx] || {}) };
          Object.entries(patch).forEach(([subId, val]) => {
            prevSem[subId] = val;
            dirtyS16Ref.current.add(`${stdId}::${targetSemIdx}::${subId}`);
          });
          next[stdId] = {
            ...prevStd,
            [targetSemIdx]: prevSem
          };
        });
        return next;
      });
      setDirtyS16Version((v) => v + 1);
      setImportValidationErrors(result.errors || []);

      showToast(
        'success',
        `Impor Excel ${activeSemesterOption.label} selesai: ${result.updatedCellCount} nilai untuk ${result.matchedStudentCount} siswa dimuat. Klik "Simpan Nilai S1–S6 ke Buku Induk" untuk menyimpan.${
          result.errors.length > 0 ? ` (${result.errors.length} peringatan/baris dilewati)` : ''
        }`
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal mengimpor file Excel Nilai Semester.');
    }
  };

  // Count unsaved cells per semester for indicator badges
  const unsavedCountBySem = useMemo(() => {
    const counts = [0, 0, 0, 0, 0, 0];
    dirtyS16Ref.current.forEach((key) => {
      const semIdx = Number(key.split('::')[1]);
      if (semIdx >= 0 && semIdx < 6) counts[semIdx] += 1;
    });
    return counts;
  }, [dirtyS16Version]);

  const totalUnsavedS16 = useMemo(
    () => unsavedCountBySem.reduce((a, b) => a + b, 0),
    [unsavedCountBySem]
  );

  // Handlers for Tab US (Ujian Sekolah)
  const handleUsCellChange = (studentId: string, subjectId: string, raw: string) => {
    const check = validateNumericScoreInput(raw);
    if (!check.valid) {
      setRangeWarningText(check.error || 'Nilai US harus berupa angka dalam rentang 0–100.');
      return;
    }
    setRangeWarningText(null);
    const val = check.empty || check.value === null ? undefined : check.value;
    setUsDraft((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {}),
        [subjectId]: val
      }
    }));
  };

  const handleSaveUsScores = () => {
    const payload: Array<{ studentId: string; usScores: Record<string, number> }> = [];
    classStudents.forEach((std) => {
      const existing = std.usScores || {};
      const merged: Record<string, number> = { ...existing };
      const draftForStd = usDraft[std.id] || {};
      canonicalSubjectList.forEach((cSub) => {
        const val = draftForStd[cSub.subjectId];
        if (typeof val === 'number' && Number.isFinite(val)) {
          merged[cSub.subjectId] = val;
        } else {
          delete merged[cSub.subjectId];
          delete merged[cSub.defSubjectId];
        }
      });

      const existingKeys = Object.keys(existing).filter((k) => typeof existing[k] === 'number').sort();
      const mergedKeys = Object.keys(merged).filter((k) => typeof merged[k] === 'number').sort();
      const hasChanged =
        existingKeys.length !== mergedKeys.length ||
        mergedKeys.some((k, idx) => existingKeys[idx] !== k || Math.abs((existing[k] ?? -1) - merged[k]) >= 0.001);

      if (hasChanged) {
        payload.push({
          studentId: std.id,
          usScores: merged
        });
      }
    });

    if (payload.length === 0) {
      showToast('error', 'Belum ada perubahan Nilai Ujian Sekolah (US) yang perlu disimpan.');
      return;
    }

    onSaveStudentUsScores(payload);
    showToast(
      'success',
      `Berhasil menyimpan perubahan Nilai Ujian Sekolah (US) untuk ${payload.length} siswa ke Buku Induk & Transkrip Nilai!`
    );
  };

  const handleExportUsExcel = () => {
    exportUsScoresToExcel(classStudents, selectedClassroom, subjects, school.name);
  };

  const handleImportUsExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const result = await parseUsScoresExcelFile(file, classStudents, subjects);
      setUsDraft((prev) => {
        const next = { ...prev };
        Object.entries(result.updates).forEach(([stdId, patch]) => {
          next[stdId] = {
            ...(next[stdId] || {}),
            ...patch
          };
        });
        return next;
      });
      setImportValidationErrors(result.errors || []);
      showToast(
        'success',
        `Impor Excel Nilai US selesai: ${result.updatedCellCount} nilai untuk ${result.matchedStudentCount} siswa dimuat. Klik "Simpan Nilai US ke Buku Induk" untuk menyimpan permanen.${
          result.errors.length > 0 ? ` (${result.errors.length} peringatan/baris dilewati)` : ''
        }`
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal mengimpor file Excel Nilai US.');
    }
  };

  // Focus subject for US preview calculation
  const focusedUsSubject = useMemo(() => {
    if (usSubjectFilter === 'all') return null;
    return canonicalSubjectList.find((c) => c.subjectId === usSubjectFilter) || null;
  }, [usSubjectFilter, canonicalSubjectList]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Calculator className="w-5 h-5 text-blue-600" />
            Pengolahan Nilai Akademik (S1–S6) &amp; Ujian Sekolah (US)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Input &amp; impor nilai Semester 1 sampai Semester 6 seluruh kelas (VII.1–IX.3) serta nilai Ujian Sekolah (US) per mata pelajaran yang tersinkron langsung ke Buku Induk dan Transkrip Nilai.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('transkrip-nilai')}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center gap-1.5 transition"
            >
              <FileSpreadsheet className="w-4 h-4 text-blue-600" />
              Pratinjau Transkrip Nilai
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowFormulaSettings((prev) => !prev)}
            className={`px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 transition border ${
              showFormulaSettings
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-200'
            }`}
          >
            <Settings className="w-4 h-4" />
            Atur Rumus Kelulusan
          </button>
        </div>
      </div>

      {/* Inline Pengaturan Rumus Kelulusan */}
      {showFormulaSettings && (
        <div className="bg-white rounded-2xl p-5 border-2 border-indigo-200 shadow-sm space-y-4 animate-in fade-in duration-150">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Settings className="w-4 h-4 text-indigo-600" />
                Pengaturan Rumus Nilai Akhir Transkrip Nilai &amp; SKL
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Perubahan rumus langsung memengaruhi pratinjau nilai akhir di tabel ini, Transkrip Nilai, dan SKL.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowFormulaSettings(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSaveFormulaSettings} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label
                className={`p-3 rounded-xl border-2 cursor-pointer transition flex items-start gap-2.5 ${
                  formulaModeDraft === 's1_to_s6_only'
                    ? 'border-blue-600 bg-blue-50/40 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-blue-300'
                }`}
              >
                <input
                  type="radio"
                  name="usViewFormulaMode"
                  checked={formulaModeDraft === 's1_to_s6_only'}
                  onChange={() => setFormulaModeDraft('s1_to_s6_only')}
                  className="mt-0.5 text-blue-600"
                />
                <div>
                  <div className="font-bold text-slate-900">(a) Rata-rata Nilai Semester 1 – 6 Saja</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Nilai tiap mapel diambil 100% dari rata-rata rapor Semester 1 s/d 6 (2 desimal).
                  </div>
                </div>
              </label>

              <label
                className={`p-3 rounded-xl border-2 cursor-pointer transition flex items-start gap-2.5 ${
                  formulaModeDraft === 's1_to_s6_plus_us'
                    ? 'border-blue-600 bg-blue-50/40 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-blue-300'
                }`}
              >
                <input
                  type="radio"
                  name="usViewFormulaMode"
                  checked={formulaModeDraft === 's1_to_s6_plus_us'}
                  onChange={() => setFormulaModeDraft('s1_to_s6_plus_us')}
                  className="mt-0.5 text-blue-600"
                />
                <div>
                  <div className="font-bold text-slate-900">
                    (b) Kombinasi Rata-rata S1–S6 + Nilai Ujian Sekolah (US)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Menggabungkan rata-rata S1–S6 dan nilai Ujian Sekolah (US) sesuai persentase bobot.
                  </div>
                </div>
              </label>
            </div>

            {formulaModeDraft === 's1_to_s6_plus_us' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 items-center">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bobot Rata-rata S1–S6 (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={s16WeightDraft}
                    onChange={(e) =>
                      setS16WeightDraft(Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)))
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-center text-blue-800 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bobot Nilai US (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={100 - Math.min(100, Math.max(0, s16WeightDraft))}
                    onChange={(e) => {
                      const us = Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0));
                      setS16WeightDraft(100 - us);
                    }}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-center text-amber-800 bg-white"
                  />
                </div>
                <div className="text-[11px] text-slate-600 bg-white p-2.5 rounded-lg border border-slate-200">
                  <div className="font-bold text-slate-800">Simulasi (S1–6: 82.00 | US: 85.00):</div>
                  <div className="font-mono font-bold text-blue-700 mt-0.5">
                    Nilai Akhir ={' '}
                    {(
                      (82 * Math.min(100, Math.max(0, s16WeightDraft)) +
                        85 * (100 - Math.min(100, Math.max(0, s16WeightDraft)))) /
                      100
                    ).toFixed(2)}
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowFormulaSettings(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 transition"
              >
                Tutup
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 shadow-xs transition"
              >
                <Save className="w-4 h-4" />
                Simpan Rumus Kelulusan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 animate-in fade-in ${
            toastMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {toastMessage.type === 'success' ? (
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Range / Non-Numeric Warning Banner */}
      {rangeWarningText && (
        <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Peringatan Validasi Rentang Nilai: {rangeWarningText} Input di luar rentang 0–100 atau bukan angka tidak diterima.</span>
          </div>
          <button
            type="button"
            onClick={() => setRangeWarningText(null)}
            className="p-1 rounded hover:bg-amber-100 text-amber-700"
            aria-label="Tutup peringatan"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Detailed Excel Import Validation Warnings */}
      {importValidationErrors.length > 0 && (
        <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2 font-bold">
            <span className="flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              Peringatan Impor Excel ({importValidationErrors.length} catatan nilai di luar 0–100 / tidak valid dilewati)
            </span>
            <button
              type="button"
              onClick={() => setImportValidationErrors([])}
              className="text-[11px] underline text-rose-700 hover:text-rose-900"
            >
              Tutup
            </button>
          </div>
          <ul className="list-disc list-inside text-[11px] max-h-28 overflow-y-auto space-y-0.5">
            {importValidationErrors.slice(0, 20).map((err, i) => (
              <li key={i}>{err}</li>
            ))}
            {importValidationErrors.length > 20 && (
              <li>...dan {importValidationErrors.length - 20} catatan lainnya.</li>
            )}
          </ul>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 text-xs font-bold">
        <button
          type="button"
          onClick={() => handleSwitchTab('s1_s6')}
          className={`flex items-center gap-2 px-4 py-2.5 border-b-2 transition rounded-t-lg ${
            activeTab === 's1_s6'
              ? 'border-blue-600 text-blue-700 bg-blue-50/70'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          1. Input Nilai Semester 1 – Semester 6 (Kelas VII – IX)
        </button>
        <button
          type="button"
          onClick={() => handleSwitchTab('us')}
          className={`flex items-center gap-2 px-4 py-2.5 border-b-2 transition rounded-t-lg ${
            activeTab === 'us'
              ? 'border-amber-600 text-amber-800 bg-amber-50/80'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Award className="w-4 h-4" />
          2. Input Nilai Ujian Sekolah (US)
        </button>
      </div>

      {/* Active Formula Banner */}
      <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-xs text-blue-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-blue-600 shrink-0" />
          <div>
            <strong>Rumus Penilaian Transkrip &amp; SKL Saat Ini:</strong>{' '}
            {formulaConfig.mode === 's1_to_s6_plus_us' ? (
              <span>
                Kombinasi <strong>Rata-rata Nilai S1–S6 ({formulaConfig.s16Weight}%)</strong> +{' '}
                <strong>Nilai Ujian Sekolah / US ({formulaConfig.usWeight}%)</strong>
              </span>
            ) : (
              <span>
                <strong>Rata-rata Nilai Semester 1 – Semester 6 (100%)</strong>
              </span>
            )}
          </div>
        </div>
        <span className="text-[11px] font-semibold text-blue-700">
          Nilai otomatis terhubung ke Buku Induk &amp; Transkrip Nilai
        </span>
      </div>

      {/* Toolbar Filters */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-600">Kelas / Rombel:</span>
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 font-bold bg-white text-slate-800 focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">Semua Kelas ({students.length} Siswa)</option>
                {sortedClassrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {activeTab === 's1_s6' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-600 mr-1">Semester:</span>
                <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Pilih Semester">
                  {SEMESTER_OPTIONS.map((sem) => {
                    const isActive = selectedSemesterIdx === sem.idx;
                    const unsaved = unsavedCountBySem[sem.idx] || 0;
                    return (
                      <button
                        key={sem.idx}
                        type="button"
                        onClick={() => setSelectedSemesterIdx(sem.idx)}
                        title={sem.hint}
                        className={`px-3 py-1.5 rounded-lg font-bold border transition flex items-center gap-1.5 ${
                          isActive
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                        }`}
                      >
                        <span>{sem.label}</span>
                        {unsaved > 0 && (
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                              isActive ? 'bg-white text-blue-700' : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {unsaved}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 min-w-[240px]">
                <span className="font-semibold text-slate-600">Tampilan Mapel US:</span>
                <select
                  value={usSubjectFilter}
                  onChange={(e) => setUsSubjectFilter(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 font-bold bg-white text-slate-800 focus:ring-2 focus:ring-blue-500 flex-1"
                >
                  <option value="all">Matriks Seluruh 11 Mapel Transkrip</option>
                  {canonicalSubjectList.map((cSub) => (
                    <option key={cSub.subjectId} value={cSub.subjectId}>
                      {cSub.no}. {cSub.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="relative min-w-[220px] sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari Nama / NISN..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Action Buttons per tab */}
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 's1_s6' ? (
              <>
                <input
                  ref={s16FileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleImportS16Excel}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handleExportS16Excel}
                  title={`Ekspor matriks nilai ${activeSemesterOption.label} ke Excel`}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold flex items-center gap-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5 text-blue-600" />
                  Ekspor Excel ({activeSemesterOption.shortLabel})
                </button>
                <button
                  type="button"
                  onClick={() => s16FileInputRef.current?.click()}
                  title={`Impor matriks nilai ${activeSemesterOption.label} dari Excel`}
                  className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold flex items-center gap-1.5 transition"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Impor Excel ({activeSemesterOption.shortLabel})
                </button>
                <button
                  type="button"
                  onClick={handleSaveS16}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 shadow-xs transition"
                >
                  <Save className="w-4 h-4" />
                  Simpan Nilai S1–S6 ke Buku Induk
                  {totalUnsavedS16 > 0 && (
                    <span className="ml-1 px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] font-extrabold">
                      {totalUnsavedS16}
                    </span>
                  )}
                </button>
              </>
            ) : (
              <>
                <input
                  ref={usFileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleImportUsExcel}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handleExportUsExcel}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold flex items-center gap-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5 text-blue-600" />
                  Ekspor Excel Nilai US
                </button>
                <button
                  type="button"
                  onClick={() => usFileInputRef.current?.click()}
                  className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold flex items-center gap-1.5 transition"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Impor Excel Nilai US
                </button>
                <button
                  type="button"
                  onClick={handleSaveUsScores}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 shadow-xs transition"
                >
                  <Save className="w-4 h-4" />
                  Simpan Nilai US ke Buku Induk &amp; Transkrip
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* TAB 1 CONTENT: MATRIX ALL 11 SUBJECTS FOR SELECTED SEMESTER */}
      {activeTab === 's1_s6' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-blue-50/60 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-bold text-slate-800 flex flex-wrap items-center gap-2">
              <span>
                Input Nilai {activeSemesterOption.label} ({activeSemesterOption.hint}) •{' '}
                {selectedClassroom?.name || 'Semua Kelas'} • Seluruh 11 Mata Pelajaran Transkrip
              </span>
            </div>
            <div className="text-slate-600 flex items-center gap-3">
              {totalUnsavedS16 > 0 && (
                <span className="text-amber-700 font-bold">
                  {totalUnsavedS16} sel belum disimpan
                </span>
              )}
              <span>
                Menampilkan <strong>{classStudents.length}</strong> peserta didik
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 text-slate-800 font-extrabold border-b-2 border-slate-300">
                <tr>
                  <th className="px-2.5 py-2.5 text-center w-10 border-r border-slate-200">No</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 w-32">NIS / NISN</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 min-w-[190px]">
                    Nama Peserta Didik
                  </th>
                  {canonicalSubjectList.map((cSub) => (
                    <th
                      key={cSub.subjectId}
                      className="px-1.5 py-2 text-center border-r border-slate-200 min-w-[74px]"
                      title={cSub.label}
                    >
                      <div className="text-[10px] text-slate-500">#{cSub.no}</div>
                      <div className="truncate max-w-[78px] mx-auto">{cSub.shortLabel}</div>
                    </th>
                  ))}
                  <th className="px-2.5 py-2.5 text-center bg-blue-50 text-blue-900 border-r border-slate-200 min-w-[92px]">
                    Rerata {activeSemesterOption.shortLabel}
                  </th>
                  <th className="px-3 py-2.5 text-left bg-slate-50 text-slate-800 min-w-[180px]">
                    Status Kelengkapan
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {classStudents.length === 0 ? (
                  <tr>
                    <td colSpan={16} className="px-4 py-10 text-center text-slate-400 italic">
                      Tidak ada peserta didik pada filter kelas / pencarian ini.
                    </td>
                  </tr>
                ) : (
                  classStudents.map((std, idx) => {
                    const semDraft = s16MatrixDraft[std.id]?.[selectedSemesterIdx] || {};
                    const validVals = canonicalSubjectList
                      .map((cSub) => semDraft[cSub.subjectId])
                      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
                    const semAvg =
                      validVals.length > 0
                        ? roundToTwoDecimals(validVals.reduce((a, b) => a + b, 0) / validVals.length)
                        : null;
                    const clsName = classrooms.find((c) => c.id === std.classId)?.name || '-';

                    return (
                      <tr key={std.id} className="hover:bg-slate-50">
                        <td className="px-2.5 py-2 text-center text-slate-500 font-semibold border-r border-slate-200">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-600 border-r border-slate-200">
                          <div>{std.nis || '-'}</div>
                          <div className="text-[10px] text-slate-400">{std.nisn || '-'}</div>
                        </td>
                        <td className="px-3 py-2 border-r border-slate-200">
                          <div className="font-bold text-slate-900">{std.name}</div>
                          <div className="text-[10px] text-slate-500">{clsName}</div>
                        </td>
                        {canonicalSubjectList.map((cSub) => {
                          const val = semDraft[cSub.subjectId];
                          const isDirty = dirtyS16Ref.current.has(
                            `${std.id}::${selectedSemesterIdx}::${cSub.subjectId}`
                          );
                          return (
                            <td
                              key={cSub.subjectId}
                              className="px-1 py-1.5 text-center border-r border-slate-200"
                            >
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step="0.01"
                                value={val !== null && val !== undefined ? val : ''}
                                onChange={(e) =>
                                  handleS16MatrixCellChange(
                                    std.id,
                                    selectedSemesterIdx,
                                    cSub.subjectId,
                                    e.target.value
                                  )
                                }
                                placeholder="-"
                                title={`${std.name} • ${cSub.label} (${activeSemesterOption.label})`}
                                className={`w-16 px-1 py-1 rounded border text-center font-mono text-xs focus:border-blue-500 focus:ring-1 focus:ring-blue-500 ${
                                  isDirty
                                    ? 'border-amber-400 bg-amber-50/60 text-slate-900 font-bold'
                                    : 'border-slate-300 bg-white'
                                }`}
                              />
                            </td>
                          );
                        })}
                        <td className="px-2.5 py-2 text-center font-black text-blue-700 bg-blue-50/40 border-r border-slate-200 tabular-nums">
                          {formatTranscriptDecimal(semAvg)}
                        </td>
                        <td className="px-3 py-2 align-middle">
                          <ScoreCompletenessBadge
                            result={evaluateStudentScoreCompleteness({
                              student: std,
                              school,
                              subjects,
                              scores,
                              classrooms
                            })}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2 CONTENT: NILAI UJIAN SEKOLAH (US) */}
      {activeTab === 'us' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-bold text-amber-950">
              Input Nilai Ujian Sekolah (US) • {selectedClassroom?.name || 'Semua Kelas'} •{' '}
              {focusedUsSubject ? focusedUsSubject.label : 'Seluruh 11 Mata Pelajaran Transkrip'}
            </div>
            <div className="text-amber-800">
              Tersimpan permanen per siswa (NISN / ID) ke Buku Induk &amp; Transkrip Nilai
            </div>
          </div>

          <div className="overflow-x-auto">
            {focusedUsSubject ? (
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-100 text-slate-800 font-extrabold border-b-2 border-slate-300">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-10 border-r border-slate-200">No</th>
                    <th className="px-3 py-2.5 border-r border-slate-200 w-32">NIS / NISN</th>
                    <th className="px-3 py-2.5 border-r border-slate-200">Nama Peserta Didik</th>
                    <th className="px-3 py-2.5 text-center border-r border-slate-200 w-28">Rerata S1–S6</th>
                    <th className="px-3 py-2.5 text-center border-r border-slate-200 w-32 bg-amber-50 text-amber-900">
                      Nilai US ({focusedUsSubject.shortLabel})
                    </th>
                    <th className="px-3 py-2.5 text-center w-32 bg-blue-50 text-blue-900">
                      Nilai Akhir Transkrip
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {classStudents.map((std, idx) => {
                    const draftVal = usDraft[std.id]?.[focusedUsSubject.subjectId];
                    const patchedStudent: Student = {
                      ...std,
                      usScores: {
                        ...(std.usScores || {}),
                        ...(draftVal !== undefined ? { [focusedUsSubject.subjectId]: draftVal } : {})
                      }
                    };
                    if (draftVal === undefined && patchedStudent.usScores) {
                      delete patchedStudent.usScores[focusedUsSubject.subjectId];
                      delete patchedStudent.usScores[focusedUsSubject.defSubjectId];
                    }
                    const comp = computeStudentTranscript({
                      student: patchedStudent,
                      school,
                      subjects,
                      scores,
                      classrooms
                    });
                    const rowComp = comp.rows.find((r) => r.no === focusedUsSubject.no);

                    return (
                      <tr key={std.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 text-center text-slate-500 font-semibold border-r border-slate-200">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-600 border-r border-slate-200">
                          <div>{std.nis || '-'}</div>
                          <div className="text-[10px] text-slate-400">{std.nisn || '-'}</div>
                        </td>
                        <td className="px-3 py-2 font-bold text-slate-900 border-r border-slate-200">
                          {std.name}
                        </td>
                        <td className="px-3 py-2 text-center font-semibold text-slate-700 border-r border-slate-200">
                          {formatTranscriptDecimal(rowComp?.s16Average ?? null)}
                        </td>
                        <td className="px-2 py-1.5 text-center bg-amber-50/40 border-r border-slate-200">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.01"
                            value={draftVal !== undefined ? draftVal : ''}
                            onChange={(e) =>
                              handleUsCellChange(std.id, focusedUsSubject.subjectId, e.target.value)
                            }
                            placeholder="-"
                            className="w-20 px-2 py-1 rounded border border-amber-300 text-center font-mono font-bold text-xs bg-white focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                          />
                        </td>
                        <td className="px-3 py-2 text-center font-black text-blue-700 bg-blue-50/40">
                          {formatTranscriptDecimal(rowComp?.finalValue ?? null)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-100 text-slate-800 font-extrabold border-b-2 border-slate-300">
                  <tr>
                    <th className="px-2.5 py-2.5 text-center w-9 border-r border-slate-200">No</th>
                    <th className="px-3 py-2.5 border-r border-slate-200 min-w-[190px]">Nama Siswa &amp; NISN</th>
                    {canonicalSubjectList.map((cSub) => (
                      <th
                        key={cSub.subjectId}
                        className="px-1.5 py-2 text-center border-r border-slate-200 min-w-[74px]"
                        title={cSub.label}
                      >
                        <div className="text-[10px] text-slate-500">#{cSub.no}</div>
                        <div className="truncate max-w-[76px]">{cSub.shortLabel}</div>
                      </th>
                    ))}
                    <th className="px-2.5 py-2.5 text-center bg-blue-50 text-blue-900 border-r border-slate-200 min-w-[92px]">
                      Rerata Transkrip
                    </th>
                    <th className="px-3 py-2.5 text-left bg-slate-50 text-slate-800 min-w-[180px]">
                      Status Kelengkapan
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {classStudents.length === 0 ? (
                    <tr>
                      <td colSpan={15} className="px-4 py-10 text-center text-slate-400 italic">
                        Tidak ada peserta didik pada filter kelas / pencarian ini.
                      </td>
                    </tr>
                  ) : (
                    classStudents.map((std, idx) => {
                      const draftForStd = usDraft[std.id] || {};
                      const mergedUs: Record<string, number> = {};
                      canonicalSubjectList.forEach((cSub) => {
                        const v = draftForStd[cSub.subjectId];
                        if (typeof v === 'number' && Number.isFinite(v)) {
                          mergedUs[cSub.subjectId] = v;
                        }
                      });
                      const comp = computeStudentTranscript({
                        student: { ...std, usScores: mergedUs },
                        school,
                        subjects,
                        scores,
                        classrooms
                      });

                      return (
                        <tr key={std.id} className="hover:bg-slate-50">
                          <td className="px-2.5 py-2 text-center text-slate-500 font-semibold border-r border-slate-200">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200">
                            <div className="font-bold text-slate-900">{std.name}</div>
                            <div className="text-[10px] font-mono text-slate-500">
                              NIS: {std.nis || '-'} • NISN: {std.nisn || '-'}
                            </div>
                          </td>
                          {canonicalSubjectList.map((cSub) => {
                            const val = draftForStd[cSub.subjectId];
                            return (
                              <td key={cSub.subjectId} className="px-1 py-1.5 text-center border-r border-slate-200">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step="0.01"
                                  value={val !== undefined ? val : ''}
                                  onChange={(e) =>
                                    handleUsCellChange(std.id, cSub.subjectId, e.target.value)
                                  }
                                  placeholder="-"
                                  className="w-16 px-1 py-1 rounded border border-slate-300 text-center font-mono text-xs bg-white focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                                />
                              </td>
                            );
                          })}
                          <td className="px-2.5 py-2 text-center font-black text-blue-700 bg-blue-50/40 border-r border-slate-200 tabular-nums">
                            {formatTranscriptDecimal(comp.averageScore)}
                          </td>
                          <td className="px-3 py-2 align-middle">
                            <ScoreCompletenessBadge
                              result={evaluateStudentScoreCompleteness({
                                student: { ...std, usScores: mergedUs },
                                school,
                                subjects,
                                scores,
                                classrooms,
                                computationOverride: comp
                              })}
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
