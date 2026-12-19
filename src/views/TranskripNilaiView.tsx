import React, { useState, useMemo, useEffect } from 'react';
import {
  Student,
  Classroom,
  Subject,
  AssessmentScore,
  SchoolProfile,
  User,
  HomeroomNote,
  GraduationSnapshot
} from '../types/erapor';
import {
  FileSpreadsheet,
  Printer,
  Search,
  TrendingUp,
  Edit3,
  Save,
  Wand2,
  Check,
  Sparkles,
  Download,
  Layers,
  AlertCircle,
  Calculator,
  Settings,
  FileDown,
  Loader2,
  Info,
  FileText,
  Lock,
  X
} from 'lucide-react';
import {
  evaluateStudentScoreCompleteness,
  validateNumericScoreInput
} from '../utils/dataValidationHelper';
import { resolveEffectiveGraduationDocSource } from '../utils/graduationSnapshotHelper';
import {
  BulkPrintWarningModal,
  GraduationSnapshotPanel,
  IncompleteStudentWarningItem,
  ScoreCompletenessBadge
} from '../components/common/ScoreValidationWidgets';
import { sortClassrooms } from '../utils/classroomSort';
import { sortStudentsAlphabetically } from '../utils/studentSort';
import { formatDisplayDate } from '../utils/dateFormat';
import {
  getElectiveHistoryRows,
  getOfficialTranscriptSubjects,
  hasEnteredNumericScore
} from '../utils/electiveSubjectHelper';
import {
  generateBatchOfficialTranscriptPDF,
  generateElectiveTranscriptPDF,
  generateOfficialTranscriptPDF
} from '../services/pdfService';
import { MerantiLogo } from '../components/common/MerantiLogo';
import { TutWuriHandayaniLogo } from '../components/common/TutWuriHandayaniLogo';
import {
  OFFICIAL_TRANSCRIPT_SUBJECT_DEFS,
  computeStudentTranscript,
  formatIndonesianTitleDate,
  formatTranscriptBirthPlaceDate,
  formatTranscriptDecimal,
  formatTranscriptDocumentNumber,
  getSemesterIndexForAssessmentScore,
  resolveSubjectForTranscriptDef
} from '../utils/transcriptHelper';

interface TranskripNilaiViewProps {
  school: SchoolProfile;
  students: Student[];
  classrooms: Classroom[];
  subjects: Subject[];
  scores: AssessmentScore[];
  homeroomNotes: HomeroomNote[];
  graduationSnapshots?: GraduationSnapshot[];
  currentUser: User;
  onSaveScores?: (newScores: AssessmentScore[]) => void;
  onUpdateSchoolSettings?: (updated: Partial<SchoolProfile>) => void;
  onLockGraduationSnapshot?: (snapshot: GraduationSnapshot) => void;
  onUnlockGraduationSnapshot?: (snapshotId: string) => void;
  onNavigate?: (menuId: string) => void;
}

export const TranskripNilaiView: React.FC<TranskripNilaiViewProps> = ({
  school,
  students,
  classrooms,
  subjects,
  scores,
  graduationSnapshots = [],
  currentUser,
  onSaveScores,
  onUpdateSchoolSettings,
  onLockGraduationSnapshot,
  onUnlockGraduationSnapshot,
  onNavigate
}) => {
  const [search, setSearch] = useState('');
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [activeStudentId, setActiveStudentId] = useState<string>(students[0]?.id || '');
  const [selectedSubjectForChart, setSelectedSubjectForChart] = useState<string>('all');

  // Edit mode & manual S1-S6 override states
  const [isEditMode, setIsEditMode] = useState<boolean>(false);
  const [manualScores, setManualScores] = useState<Record<string, (number | null)[]>>({});
  const [rangeWarningText, setRangeWarningText] = useState<string | null>(null);
  const [saveSuccessToast, setSaveSuccessToast] = useState(false);
  const [autoFillModalOpen, setAutoFillModalOpen] = useState(false);
  const [autoFillTargetScore, setAutoFillTargetScore] = useState<number>(80);
  const [activeTab, setActiveTab] = useState<'official' | 'elective'>('official');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingBatchPdf, setIsExportingBatchPdf] = useState(false);
  const [showBulkPrintWarning, setShowBulkPrintWarning] = useState(false);
  const [showSourceBreakdown, setShowSourceBreakdown] = useState(false);

  // Inline Pengaturan Transkrip Nilai state
  const [showTranscriptSettings, setShowTranscriptSettings] = useState(false);
  const [settingsSaveSuccess, setSettingsSaveSuccess] = useState(false);
  const [transcriptNumberFormat, setTranscriptNumberFormat] = useState(
    school.transcriptNumberFormat || '400.3.5.1/SMPN1R/TN/{TAHUN}/{URUT}'
  );
  const [diplomaNumberDefault, setDiplomaNumberDefault] = useState(
    school.diplomaNumberDefault || '(Belum Terbit)'
  );
  const [graduationDate, setGraduationDate] = useState(school.graduationDate || '2 Juni 2026');
  const [transcriptSignPlace, setTranscriptSignPlace] = useState(
    school.transcriptSignPlace || school.reportPlace || 'Tanjungsamak'
  );
  const [transcriptHeadmasterName, setTranscriptHeadmasterName] = useState(
    school.transcriptHeadmasterName || school.headmasterName || 'KAMARUDDIN, S.Pd'
  );
  const [transcriptHeadmasterNip, setTranscriptHeadmasterNip] = useState(
    school.transcriptHeadmasterNip || school.headmasterNip || '197104241997081001'
  );
  const [muatanLokal1Label, setMuatanLokal1Label] = useState(
    school.muatanLokal1Label || 'Budaya Melayu Kab. Kepulauan Meranti'
  );
  const [muatanLokal2Label, setMuatanLokal2Label] = useState(
    school.muatanLokal2Label || '.....................'
  );
  const [muatanLokal3Label, setMuatanLokal3Label] = useState(
    school.muatanLokal3Label || '.....................'
  );
  const [transcriptFormulaMode, setTranscriptFormulaMode] = useState<'s1_to_s6_only' | 's1_to_s6_plus_us'>(
    school.transcriptFormulaMode === 's1_to_s6_plus_us' ? 's1_to_s6_plus_us' : 's1_to_s6_only'
  );
  const [transcriptS16Weight, setTranscriptS16Weight] = useState<number>(
    typeof school.transcriptS16WeightPercent === 'number' ? school.transcriptS16WeightPercent : 60
  );
  const [nssCode, setNssCode] = useState(school.nss || '20.1.09.12.03.001');
  const [nisCode, setNisCode] = useState(school.nisCode || '20103001');
  const [accreditation, setAccreditation] = useState(school.accreditation || 'A');
  const [schoolPhone, setSchoolPhone] = useState(school.phone || '081266012222');
  const [schoolEmail, setSchoolEmail] = useState(school.email || 'smpn1rangsang.ts@gmail.co.id');

  useEffect(() => {
    setTranscriptNumberFormat(school.transcriptNumberFormat || '400.3.5.1/SMPN1R/TN/{TAHUN}/{URUT}');
    setDiplomaNumberDefault(school.diplomaNumberDefault || '(Belum Terbit)');
    setGraduationDate(school.graduationDate || '2 Juni 2026');
    setTranscriptSignPlace(school.transcriptSignPlace || school.reportPlace || 'Tanjungsamak');
    setTranscriptHeadmasterName(school.transcriptHeadmasterName || school.headmasterName || 'KAMARUDDIN, S.Pd');
    setTranscriptHeadmasterNip(school.transcriptHeadmasterNip || school.headmasterNip || '197104241997081001');
    setMuatanLokal1Label(school.muatanLokal1Label || 'Budaya Melayu Kab. Kepulauan Meranti');
    setMuatanLokal2Label(school.muatanLokal2Label || '.....................');
    setMuatanLokal3Label(school.muatanLokal3Label || '.....................');
    setTranscriptFormulaMode(
      school.transcriptFormulaMode === 's1_to_s6_plus_us' ? 's1_to_s6_plus_us' : 's1_to_s6_only'
    );
    setTranscriptS16Weight(
      typeof school.transcriptS16WeightPercent === 'number' ? school.transcriptS16WeightPercent : 60
    );
    setNssCode(school.nss || '20.1.09.12.03.001');
    setNisCode(school.nisCode || '20103001');
    setAccreditation(school.accreditation || 'A');
    setSchoolPhone(school.phone || '081266012222');
    setSchoolEmail(school.email || 'smpn1rangsang.ts@gmail.co.id');
  }, [school]);

  const handleSaveTranscriptSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateSchoolSettings) return;
    const cleanS16 = Math.min(100, Math.max(0, Math.round(Number(transcriptS16Weight) || 0)));
    const cleanUs = 100 - cleanS16;
    onUpdateSchoolSettings({
      transcriptNumberFormat:
        transcriptNumberFormat.trim().replace(/^(?:nomor|no\.?)\s*:?\s*/i, '') ||
        '400.3.5.1/SMPN1R/TN/{TAHUN}/{URUT}',
      diplomaNumberDefault: diplomaNumberDefault.trim() || '(Belum Terbit)',
      graduationDate: graduationDate.trim() || '2 Juni 2026',
      transcriptSignPlace: transcriptSignPlace.trim() || 'Tanjungsamak',
      transcriptHeadmasterName: transcriptHeadmasterName.trim() || 'KAMARUDDIN, S.Pd',
      transcriptHeadmasterNip: transcriptHeadmasterNip.trim() || '197104241997081001',
      muatanLokal1Label: muatanLokal1Label.trim() || 'Budaya Melayu Kab. Kepulauan Meranti',
      muatanLokal2Label: muatanLokal2Label.trim() || '.....................',
      muatanLokal3Label: muatanLokal3Label.trim() || '.....................',
      transcriptFormulaMode,
      transcriptS16WeightPercent: cleanS16,
      transcriptUsWeightPercent: cleanUs,
      nss: nssCode.trim() || '20.1.09.12.03.001',
      nisCode: nisCode.trim() || '20103001',
      accreditation: accreditation.trim() || 'A',
      phone: schoolPhone.trim() || '081266012222',
      email: schoolEmail.trim() || 'smpn1rangsang.ts@gmail.co.id'
    });
    setSettingsSaveSuccess(true);
    setTimeout(() => setSettingsSaveSuccess(false), 3000);
  };

  const sortedClassrooms = useMemo(() => sortClassrooms(classrooms), [classrooms]);
  const sortedSubjectsList = useMemo(() => getOfficialTranscriptSubjects(subjects), [subjects]);

  const filteredStudents = useMemo(() => {
    return sortStudentsAlphabetically(
      students.filter((std) => {
        const q = search.toLowerCase();
        const matchesSearch =
          std.name.toLowerCase().includes(q) ||
          (std.nisn || '').includes(search) ||
          (std.nis || '').includes(search);
        const matchesClass = selectedClass === 'all' || std.classId === selectedClass;
        return matchesSearch && matchesClass;
      })
    );
  }, [students, search, selectedClass]);

  const currentStudent = useMemo(() => {
    return (
      filteredStudents.find((s) => s.id === activeStudentId) ||
      students.find((s) => s.id === activeStudentId) ||
      filteredStudents[0] ||
      students[0]
    );
  }, [students, activeStudentId, filteredStudents]);

  const currentStudentOrderIndex = useMemo(() => {
    if (!currentStudent) return 1;
    const idx = filteredStudents.findIndex((s) => s.id === currentStudent.id);
    return idx >= 0 ? idx + 1 : 1;
  }, [filteredStudents, currentStudent]);

  const currentClass = useMemo(() => {
    return classrooms.find((c) => c.id === currentStudent?.classId);
  }, [classrooms, currentStudent]);

  const electiveHistoryRows = useMemo(() => {
    return getElectiveHistoryRows({
      student: currentStudent,
      subjects,
      scores,
      classrooms
    });
  }, [currentStudent, subjects, scores, classrooms]);

  const currentGradeNum = useMemo(() => {
    return parseInt(currentClass?.gradeLevel || '7', 10);
  }, [currentClass]);

  const semesterDefinitions = useMemo(() => {
    const activeStartYear = parseInt(school.activeAcademicYear.split('/')[0], 10) || 2026;
    const grade7Year = activeStartYear - (currentGradeNum - 7);
    const grade8Year = grade7Year + 1;
    const grade9Year = grade7Year + 2;

    return [
      { semNum: 1, label: 'Sm 1', classLabel: 'Kelas VII', gradeLevel: '7', semester: 'Ganjil' as const, academicYear: `${grade7Year}/${grade7Year + 1}` },
      { semNum: 2, label: 'Sm 2', classLabel: 'Kelas VII', gradeLevel: '7', semester: 'Genap' as const, academicYear: `${grade7Year}/${grade7Year + 1}` },
      { semNum: 3, label: 'Sm 3', classLabel: 'Kelas VIII', gradeLevel: '8', semester: 'Ganjil' as const, academicYear: `${grade8Year}/${grade8Year + 1}` },
      { semNum: 4, label: 'Sm 4', classLabel: 'Kelas VIII', gradeLevel: '8', semester: 'Genap' as const, academicYear: `${grade8Year}/${grade8Year + 1}` },
      { semNum: 5, label: 'Sm 5', classLabel: 'Kelas IX', gradeLevel: '9', semester: 'Ganjil' as const, academicYear: `${grade9Year}/${grade9Year + 1}` },
      { semNum: 6, label: 'Sm 6', classLabel: 'Kelas IX', gradeLevel: '9', semester: 'Genap' as const, academicYear: `${grade9Year}/${grade9Year + 1}` }
    ];
  }, [currentGradeNum, school.activeAcademicYear]);

  // Synchronize manual S1-S6 edit state whenever active student changes
  useEffect(() => {
    if (!currentStudent) return;

    const studentScores = scores.filter((s) => s.studentId === currentStudent.id);
    const initialMap: Record<string, (number | null)[]> = {};

    sortedSubjectsList.forEach((sub) => {
      const subjectScores = studentScores.filter(
        (s) => s.subjectId === sub.id && hasEnteredNumericScore(s)
      );
      const semArr: (number | null)[] = [null, null, null, null, null, null];

      subjectScores.forEach((sc) => {
        const idx = getSemesterIndexForAssessmentScore(
          sc,
          classrooms,
          currentClass,
          school.activeAcademicYear
        );
        const val = sc.manualFinalScore ?? sc.finalScore;
        if (idx !== null && idx >= 0 && idx < 6 && typeof val === 'number' && Number.isFinite(val)) {
          semArr[idx] = val;
        }
      });

      initialMap[sub.id] = semArr;
    });

    setManualScores(initialMap);
  }, [currentStudent, scores, sortedSubjectsList, classrooms, currentClass, school.activeAcademicYear]);

  // Resolve locked snapshot (if alumni cohort is locked)
  const docSource = useMemo(() => {
    return resolveEffectiveGraduationDocSource({
      student: currentStudent,
      school,
      subjects,
      scores,
      classrooms,
      orderIndex: currentStudentOrderIndex,
      snapshots: graduationSnapshots
    });
  }, [currentStudent, school, subjects, scores, classrooms, currentStudentOrderIndex, graduationSnapshots]);

  const effectiveSchool = docSource.effectiveSchool;

  useEffect(() => {
    if (docSource.isLocked && isEditMode) {
      setIsEditMode(false);
    }
  }, [docSource.isLocked, isEditMode]);

  const completenessByStudentId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateStudentScoreCompleteness>>();
    filteredStudents.forEach((std) => {
      map.set(
        std.id,
        evaluateStudentScoreCompleteness({
          student: std,
          school,
          subjects,
          scores,
          classrooms
        })
      );
    });
    return map;
  }, [filteredStudents, school, subjects, scores, classrooms]);

  const currentStudentCompleteness = useMemo(() => {
    if (!currentStudent) return null;
    return (
      completenessByStudentId.get(currentStudent.id) ||
      evaluateStudentScoreCompleteness({
        student: currentStudent,
        school: effectiveSchool,
        subjects,
        scores,
        classrooms
      })
    );
  }, [currentStudent, completenessByStudentId, effectiveSchool, subjects, scores, classrooms]);

  const incompleteBatchItems: IncompleteStudentWarningItem[] = useMemo(() => {
    return filteredStudents
      .map((std) => {
        const snapSrc = resolveEffectiveGraduationDocSource({
          student: std,
          school,
          subjects,
          scores,
          classrooms,
          snapshots: graduationSnapshots
        });
        if (snapSrc.isLocked) return null;
        const comp = completenessByStudentId.get(std.id);
        if (!comp || !comp.hasAnyIssue) return null;
        const cls = classrooms.find((c) => c.id === std.classId);
        return { student: std, classLabel: cls?.name || '-', completeness: comp };
      })
      .filter((item): item is IncompleteStudentWarningItem => item !== null);
  }, [filteredStudents, completenessByStudentId, classrooms, school, subjects, scores, graduationSnapshots]);

  // Compute Official 11-Subject Transcript using active formula or locked snapshot
  const officialComputation = useMemo(() => {
    if (isEditMode && !docSource.isLocked) {
      return computeStudentTranscript({
        student: currentStudent,
        school,
        subjects,
        scores,
        classrooms,
        manualScoresOverride: manualScores
      });
    }
    return docSource.computation;
  }, [isEditMode, docSource, currentStudent, school, subjects, scores, classrooms, manualScores]);

  // Editable matrix rows mapped to canonical subject IDs
  const transcriptMatrix = useMemo(() => {
    if (!currentStudent) return [];
    return OFFICIAL_TRANSCRIPT_SUBJECT_DEFS.map((def) => {
      const matched = resolveSubjectForTranscriptDef(def, subjects);
      const subId = matched?.id || def.subjectId;
      const semScores = manualScores[subId] || [null, null, null, null, null, null];
      const computedRow = officialComputation.rows.find((r) => r.no === def.no);

      return {
        number: def.no,
        subjectId: subId,
        subjectName: def.isMuatanLokalParent
          ? `Muatan Lokal (${school.muatanLokal1Label || 'Budaya Melayu'})`
          : def.label,
        semScores,
        s16Average: computedRow?.s16Average ?? null,
        usScore: computedRow?.usScore ?? null,
        finalValue: computedRow?.finalValue ?? null
      };
    });
  }, [currentStudent, manualScores, subjects, officialComputation, school.muatanLokal1Label]);

  // Chart data points across semesters
  const semesterAverages = useMemo(() => {
    return semesterDefinitions.map((sem, sIdx) => {
      let values: number[] = [];
      if (selectedSubjectForChart === 'all') {
        values = transcriptMatrix
          .map((r) => r.semScores[sIdx])
          .filter((v): v is number => v !== null && v > 0);
      } else {
        const row = transcriptMatrix.find((r) => r.subjectId === selectedSubjectForChart);
        const val = row?.semScores[sIdx];
        if (val !== null && val !== undefined && val > 0) values.push(val);
      }

      const avg = values.length > 0 ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100 : null;
      return {
        label: `${sem.classLabel} ${sem.label}`,
        avg
      };
    });
  }, [transcriptMatrix, semesterDefinitions, selectedSubjectForChart]);

  const handleScoreChange = (subjectId: string, semIndex: number, valStr: string) => {
    const check = validateNumericScoreInput(valStr);
    if (!check.valid) {
      setRangeWarningText(
        check.error || 'Nilai harus berupa angka valid pada rentang 0–100.'
      );
      return;
    }
    setRangeWarningText(null);
    const val = check.value;
    setManualScores((prev) => {
      const currentArr = prev[subjectId] ? [...prev[subjectId]] : [null, null, null, null, null, null];
      currentArr[semIndex] = val;
      return {
        ...prev,
        [subjectId]: currentArr
      };
    });
  };

  const handleAutoFillRemainingSemesters = (mode: 'copy-current' | 'target-kktp') => {
    if (!currentStudent) return;

    setManualScores((prev) => {
      const nextMap = { ...prev };

      sortedSubjectsList.forEach((sub) => {
        const arr = nextMap[sub.id] ? [...nextMap[sub.id]] : [null, null, null, null, null, null];
        const existingVal = arr.find((v) => v !== null && v > 0) || autoFillTargetScore;

        for (let i = 0; i < 6; i++) {
          if (arr[i] === null || arr[i] === undefined || arr[i] === 0) {
            if (mode === 'copy-current') {
              const variation = (i % 2 === 0 ? 1 : -1) * (i > 0 ? 1 : 0);
              arr[i] = Math.min(98, Math.max(75, Math.round(existingVal + variation)));
            } else {
              arr[i] = Math.min(95, Math.max(75, autoFillTargetScore + ((i % 3) - 1)));
            }
          }
        }
        nextMap[sub.id] = arr;
      });

      return nextMap;
    });

    setAutoFillModalOpen(false);
  };

  const handleSaveAllScores = () => {
    if (!currentStudent || !onSaveScores) return;

    const newScoresToSave: AssessmentScore[] = [];
    const sectionSuffix = currentClass?.name.split('.')[1];

    sortedSubjectsList.forEach((sub) => {
      const arr = manualScores[sub.id] || [];

      arr.forEach((scoreVal, sIdx) => {
        if (scoreVal !== null && scoreVal > 0) {
          const semDef = semesterDefinitions[sIdx];
          const targetClass =
            classrooms.find(
              (c) =>
                c.gradeLevel === semDef.gradeLevel &&
                (!sectionSuffix || c.name.endsWith(`.${sectionSuffix}`))
            ) ||
            classrooms.find((c) => c.gradeLevel === semDef.gradeLevel) ||
            currentClass ||
            classrooms[0];

          const existingScore = scores.find(
            (s) =>
              s.studentId === currentStudent.id &&
              s.subjectId === sub.id &&
              s.semester === semDef.semester &&
              (s.academicYear === semDef.academicYear ||
                classrooms.find((c) => c.id === s.classId)?.gradeLevel === semDef.gradeLevel)
          );

          const predicate = scoreVal >= 90 ? 'A' : scoreVal >= 80 ? 'B' : scoreVal >= 70 ? 'C' : 'D';

          const scoreRecord: AssessmentScore = {
            id:
              existingScore?.id ||
              `sc-${currentStudent.id}-${sub.id}-${semDef.academicYear.replace(/\//g, '-')}-${semDef.semester}`,
            studentId: currentStudent.id,
            studentName: currentStudent.name,
            subjectId: sub.id,
            subjectName: sub.name,
            classId: targetClass.id,
            className: targetClass.name,
            academicYear: semDef.academicYear,
            semester: semDef.semester,
            finalScore: scoreVal,
            manualFinalScore: scoreVal,
            sumatifAkhirSemester: scoreVal,
            predicate,
            formatifScores: existingScore?.formatifScores || {},
            sumatifMateriScores: existingScore?.sumatifMateriScores || {},
            highestCompetenceDesc:
              existingScore?.highestCompetenceDesc ||
              'Menunjukkan pemahaman yang sangat baik dalam capaian materi pembelajaran.',
            lowestCompetenceDesc: existingScore?.lowestCompetenceDesc || '',
            updatedAt: new Date().toISOString()
          };

          newScoresToSave.push(scoreRecord);
        }
      });
    });

    onSaveScores(newScoresToSave);
    setSaveSuccessToast(true);
    setIsEditMode(false);
    setTimeout(() => setSaveSuccessToast(false), 4000);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadOfficialPDF = async () => {
    if (!currentStudent) return;
    setIsExportingPdf(true);
    try {
      await generateOfficialTranscriptPDF({
        school,
        student: currentStudent,
        classroom: currentClass,
        classrooms,
        subjects,
        scores,
        orderIndex: currentStudentOrderIndex,
        computationOverride: isEditMode && !docSource.isLocked ? officialComputation : undefined,
        graduationSnapshots
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const executeBatchDownloadOfficialPDF = async () => {
    if (filteredStudents.length === 0) return;
    setShowBulkPrintWarning(false);
    setIsExportingBatchPdf(true);
    try {
      const targetClassroom =
        selectedClass !== 'all' ? classrooms.find((c) => c.id === selectedClass) : undefined;
      await generateBatchOfficialTranscriptPDF(filteredStudents, {
        school,
        classroom: targetClassroom,
        classrooms,
        subjects,
        scores,
        graduationSnapshots
      });
    } finally {
      setIsExportingBatchPdf(false);
    }
  };

  const handleDownloadBatchOfficialPDF = () => {
    if (filteredStudents.length === 0) return;
    if (incompleteBatchItems.length > 0) {
      setShowBulkPrintWarning(true);
      return;
    }
    void executeBatchDownloadOfficialPDF();
  };

  const handleDownloadElectivePDF = () => {
    if (!currentStudent) return;
    generateElectiveTranscriptPDF({
      school,
      student: currentStudent,
      classroom: currentClass,
      classrooms,
      subjects,
      scores,
      rows: electiveHistoryRows,
      preparedByName: currentUser.name,
      preparedByNip: currentUser.nip
    });
  };

  // Resolved Official Transcript metadata matching TN.png
  const documentNumber = docSource.transcriptDocNumber;

  const diplomaDisplay = docSource.diplomaNumber;
  const graduationDateDisplay = formatIndonesianTitleDate(
    docSource.graduationDate,
    '2 Juni 2026'
  );
  const birthPlaceDateDisplay = formatTranscriptBirthPlaceDate(
    currentStudent?.pob,
    currentStudent?.dob
  );

  const signPlace = effectiveSchool.transcriptSignPlace || effectiveSchool.reportPlace || 'Tanjungsamak';
  const headmasterName =
    effectiveSchool.transcriptHeadmasterName || effectiveSchool.headmasterName || 'KAMARUDDIN, S.Pd';
  const headmasterNip =
    effectiveSchool.transcriptHeadmasterNip || effectiveSchool.headmasterNip || '197104241997081001';
  const kopAddressLine = (school.address || '').toLowerCase().includes('kecamatan')
    ? school.address
    : `${school.address || 'Jl. Pelajar Desa Tanjungsamak'} Kecamatan ${school.kecamatan || 'Rangsang'}`;
  const mlRow = officialComputation.rows.find((r) => r.isMuatanLokalParent);
  const ml1Label = effectiveSchool.muatanLokal1Label?.trim() || 'Budaya Melayu Kab. Kepulauan Meranti';
  const ml2Label = effectiveSchool.muatanLokal2Label?.trim() || '.....................';
  const ml3Label = effectiveSchool.muatanLokal3Label?.trim() || '.....................';

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-200 print:hidden">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-blue-600" />
            Transkrip Nilai Kelulusan &amp; Riwayat Akademik
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pratinjau resmi Transkrip Nilai SMP Negeri 1 Rangsang, unduhan PDF, serta sinkronisasi nilai S1–S6 &amp; Ujian Sekolah.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {saveSuccessToast && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold animate-in fade-in">
              <Check className="w-4 h-4" />
              Nilai Transkrip Berhasil Disimpan!
            </div>
          )}

          {activeTab === 'official' ? (
            <>
              <button
                type="button"
                disabled={docSource.isLocked}
                onClick={() => setIsEditMode(!isEditMode)}
                title={
                  docSource.isLocked
                    ? 'Nilai terkunci oleh Snapshot Kelulusan. Buka kunci di Pengaturan Transkrip Nilai untuk mengedit.'
                    : 'Edit nilai S1–S6 siswa'
                }
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50 disabled:cursor-not-allowed ${
                  isEditMode
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                {docSource.isLocked ? <Lock className="w-4 h-4" /> : <Edit3 className="w-4 h-4" />}
                {docSource.isLocked
                  ? 'Arsip Terkunci'
                  : isEditMode
                  ? 'Kembali ke Pratinjau Resmi'
                  : 'Edit Nilai S1–S6 Siswa'}
              </button>

              {isEditMode && (
                <>
                  <button
                    type="button"
                    onClick={() => setAutoFillModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition"
                  >
                    <Wand2 className="w-4 h-4" />
                    Isi Otomatis S1–S6
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveAllScores}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition"
                  >
                    <Save className="w-4 h-4" />
                    Simpan S1–S6
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleDownloadOfficialPDF}
                disabled={!currentStudent || isExportingPdf}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition"
              >
                {isExportingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileDown className="w-4 h-4" />
                )}
                Unduh PDF Transkrip Nilai
              </button>

              <button
                type="button"
                onClick={handleDownloadBatchOfficialPDF}
                disabled={filteredStudents.length === 0 || isExportingBatchPdf}
                className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 disabled:opacity-50 text-indigo-800 font-bold text-xs flex items-center gap-1.5 transition"
                title="Unduh Transkrip Nilai untuk seluruh siswa pada rombel terpilih"
              >
                {isExportingBatchPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                PDF Kolektif ({filteredStudents.length})
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition"
              >
                <Printer className="w-4 h-4" />
                Cetak
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handlePrint}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center gap-1.5 transition"
              >
                <Printer className="w-4 h-4" />
                Cetak Riwayat Mapel Pilihan
              </button>

              <button
                type="button"
                onClick={handleDownloadElectivePDF}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition"
              >
                <Download className="w-4 h-4" />
                Simpan PDF Riwayat Mapel Pilihan
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 text-xs font-bold print:hidden">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('official')}
            className={`flex items-center gap-2 px-4 py-2.5 border-b-2 transition rounded-t-lg ${
              activeTab === 'official'
                ? 'border-blue-600 text-blue-700 bg-blue-50/60'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            Transkrip Nilai Resmi
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('elective')}
            className={`flex items-center gap-2 px-4 py-2.5 border-b-2 transition rounded-t-lg ${
              activeTab === 'elective'
                ? 'border-cyan-600 text-cyan-800 bg-cyan-50/70'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-4 h-4" />
            Riwayat Nilai Mapel Pilihan (Koding &amp; KA)
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-cyan-100 text-cyan-800 border border-cyan-200">
              {electiveHistoryRows.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pb-1">
          {onNavigate && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('pengolahan-nilai-us')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 transition"
              >
                <Calculator className="w-3.5 h-3.5 text-blue-600" />
                Input Nilai S1–S6 &amp; US
              </button>
              <button
                type="button"
                onClick={() => onNavigate('persuratan-kelulusan')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 transition"
              >
                <FileText className="w-3.5 h-3.5 text-emerald-600" />
                Persuratan (SKL &amp; Rata-Rata)
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowTranscriptSettings((prev) => !prev)}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition border ${
              showTranscriptSettings
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-200'
            }`}
          >
            <Settings className={`w-3.5 h-3.5 ${showTranscriptSettings ? 'text-white' : 'text-indigo-600'}`} />
            Pengaturan Transkrip Nilai
          </button>
        </div>
      </div>

      {/* Inline Pengaturan Transkrip Nilai */}
      {showTranscriptSettings && (
        <div className="bg-white rounded-2xl p-6 border-2 border-indigo-200 shadow-sm space-y-5 print:hidden animate-in fade-in duration-150">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Settings className="w-4 h-4 text-indigo-600" />
                Pengaturan Transkrip Nilai &amp; Rumus Nilai Akhir
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Atur nomor surat Transkrip Nilai, default nomor ijazah, tanggal kelulusan, tanda tangan, label Muatan Lokal, dan rumus perhitungan langsung di sini.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {settingsSaveSuccess && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                  <Check className="w-3.5 h-3.5" />
                  Tersimpan!
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowTranscriptSettings(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                title="Tutup pengaturan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveTranscriptSettings} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Format Nomor Surat Transkrip Nilai
                </label>
                <input
                  type="text"
                  value={transcriptNumberFormat}
                  onChange={(e) => setTranscriptNumberFormat(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
                  placeholder="400.3.5.1/SMPN1R/TN/{TAHUN}/{URUT}"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Placeholder: <code>{'{URUT}'}</code>, <code>{'{TAHUN}'}</code>, <code>{'{NIS}'}</code>, <code>{'{NISN}'}</code>, <code>{'{NPSN}'}</code>
                </p>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Default Nomor Ijazah
                </label>
                <input
                  type="text"
                  value={diplomaNumberDefault}
                  onChange={(e) => setDiplomaNumberDefault(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold"
                  placeholder="(Belum Terbit)"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tanggal Kelulusan / Surat
                </label>
                <input
                  type="text"
                  value={graduationDate}
                  onChange={(e) => setGraduationDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
                  placeholder="2 Juni 2026"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tempat Tanda Tangan
                </label>
                <input
                  type="text"
                  value={transcriptSignPlace}
                  onChange={(e) => setTranscriptSignPlace(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  placeholder="Tanjungsamak"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Kepala Sekolah
                </label>
                <input
                  type="text"
                  value={transcriptHeadmasterName}
                  onChange={(e) => setTranscriptHeadmasterName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold"
                  placeholder="KAMARUDDIN, S.Pd"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  NIP Kepala Sekolah
                </label>
                <input
                  type="text"
                  value={transcriptHeadmasterNip}
                  onChange={(e) => setTranscriptHeadmasterNip(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
                  placeholder="197104241997081001"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Muatan Lokal (a.)</label>
                <input
                  type="text"
                  value={muatanLokal1Label}
                  onChange={(e) => setMuatanLokal1Label(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Muatan Lokal (b.)</label>
                <input
                  type="text"
                  value={muatanLokal2Label}
                  onChange={(e) => setMuatanLokal2Label(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Muatan Lokal (c.)</label>
                <input
                  type="text"
                  value={muatanLokal3Label}
                  onChange={(e) => setMuatanLokal3Label(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
            </div>

            {/* Identitas Kop Surat */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">NSS (Kop)</label>
                <input
                  type="text"
                  value={nssCode}
                  onChange={(e) => setNssCode(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">NIS (Kop)</label>
                <input
                  type="text"
                  value={nisCode}
                  onChange={(e) => setNisCode(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Akreditasi</label>
                <input
                  type="text"
                  value={accreditation}
                  onChange={(e) => setAccreditation(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Telepon (Kop)</label>
                <input
                  type="text"
                  value={schoolPhone}
                  onChange={(e) => setSchoolPhone(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-mono"
                />
              </div>
              <div className="col-span-2 md:col-span-1">
                <label className="block font-semibold text-slate-700 mb-1">E-Mail (Kop)</label>
                <input
                  type="text"
                  value={schoolEmail}
                  onChange={(e) => setSchoolEmail(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
            </div>

            {/* Rumus Perhitungan Nilai Akhir Transkrip */}
            <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-3">
              <div className="font-bold text-blue-950 text-xs">
                Rumus Perhitungan Nilai Akhir Transkrip Nilai
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label
                  className={`p-3 rounded-xl border-2 cursor-pointer transition flex items-start gap-2.5 ${
                    transcriptFormulaMode === 's1_to_s6_only'
                      ? 'border-blue-600 bg-white shadow-xs'
                      : 'border-slate-200 bg-white/70 hover:border-blue-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="inlineTranscriptFormulaMode"
                    checked={transcriptFormulaMode === 's1_to_s6_only'}
                    onChange={() => setTranscriptFormulaMode('s1_to_s6_only')}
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
                    transcriptFormulaMode === 's1_to_s6_plus_us'
                      ? 'border-blue-600 bg-white shadow-xs'
                      : 'border-slate-200 bg-white/70 hover:border-blue-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="inlineTranscriptFormulaMode"
                    checked={transcriptFormulaMode === 's1_to_s6_plus_us'}
                    onChange={() => setTranscriptFormulaMode('s1_to_s6_plus_us')}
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

              {transcriptFormulaMode === 's1_to_s6_plus_us' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-white border border-blue-200 items-center">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Bobot Rata-rata S1–S6 (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={transcriptS16Weight}
                      onChange={(e) =>
                        setTranscriptS16Weight(
                          Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0))
                        )
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-center text-blue-800"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Bobot Nilai US (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={100 - Math.min(100, Math.max(0, transcriptS16Weight))}
                      onChange={(e) => {
                        const us = Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0));
                        setTranscriptS16Weight(100 - us);
                      }}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-center text-amber-800"
                    />
                  </div>
                  <div className="text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                    <div className="font-bold text-slate-800">Simulasi (S1–6: 82.00 | US: 85.00):</div>
                    <div className="font-mono font-bold text-blue-700 mt-0.5">
                      Nilai Akhir ={' '}
                      {(
                        (82 * Math.min(100, Math.max(0, transcriptS16Weight)) +
                          85 * (100 - Math.min(100, Math.max(0, transcriptS16Weight)))) /
                        100
                      ).toFixed(2)}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTranscriptSettings(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 transition"
              >
                Tutup
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 shadow-xs transition"
              >
                <Save className="w-4 h-4" />
                Simpan Pengaturan Transkrip Nilai
              </button>
            </div>
          </form>

          <div className="pt-4 border-t border-slate-200">
            <GraduationSnapshotPanel
              school={school}
              students={students}
              classrooms={classrooms}
              subjects={subjects}
              scores={scores}
              snapshots={graduationSnapshots}
              currentUser={currentUser}
              onLockSnapshot={onLockGraduationSnapshot}
              onUnlockSnapshot={onUnlockGraduationSnapshot}
            />
          </div>
        </div>
      )}

      {/* Selectors Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap gap-4 items-center justify-between print:hidden">
        <div className="flex flex-wrap items-center gap-3 text-xs flex-1">
          <div className="relative min-w-[200px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari Nama / NISN / NIS..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Rombel:</span>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-semibold bg-white text-slate-800"
            >
              <option value="all">Semua Rombel</option>
              {sortedClassrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 flex-1 min-w-[240px]">
            <span className="font-semibold text-slate-600">Pilih Siswa:</span>
            <select
              value={currentStudent?.id || ''}
              onChange={(e) => setActiveStudentId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold bg-white text-slate-900 focus:ring-2 focus:ring-blue-500"
            >
              {filteredStudents.map((std) => {
                const cls = classrooms.find((c) => c.id === std.classId);
                const comp = completenessByStudentId.get(std.id);
                const statusTag =
                  comp?.status === 'complete'
                    ? 'Lengkap'
                    : comp?.status === 'missing_us'
                    ? 'Belum US'
                    : 'Kosong';
                return (
                  <option key={std.id} value={std.id}>
                    {std.name} ({std.nisn || std.nis}) - {cls?.name || '-'} [{statusTag}]
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      </div>

      {/* Active Formula & Snapshot Lock Info Bar (print:hidden) */}
      {activeTab === 'official' && currentStudent && (
        <div className="space-y-2.5 print:hidden">
          {docSource.isLocked && docSource.snapshot && (
            <div className="bg-emerald-50 border border-emerald-300 rounded-xl px-4 py-2.5 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  <strong>Arsip Kelulusan Terkunci ({docSource.snapshot.label}):</strong> Transkrip ini menggunakan snapshot permanen sehingga tidak berubah walau rumus nilai, tahun ajaran aktif, atau nomor surat diperbarui.
                </span>
              </div>
              <span className="text-[11px] font-mono text-emerald-800">
                Dikunci: {docSource.snapshot.lockedBy}
              </span>
            </div>
          )}

          {rangeWarningText && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                {rangeWarningText}
              </span>
              <button
                type="button"
                onClick={() => setRangeWarningText(null)}
                className="text-amber-700 hover:text-amber-950 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-xs text-blue-900 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <Info className="w-4 h-4 text-blue-600 shrink-0" />
              <div>
                <strong>{docSource.isLocked ? 'Rumus pada Snapshot:' : 'Rumus Nilai Akhir Transkrip Aktif:'}</strong>{' '}
                {officialComputation.formulaMode === 's1_to_s6_plus_us' ? (
                  <span>
                    Kombinasi <strong>Rata-rata S1–S6 ({officialComputation.s16WeightPercent}%)</strong> +{' '}
                    <strong>Nilai Ujian Sekolah / US ({officialComputation.usWeightPercent}%)</strong>
                  </span>
                ) : (
                  <span>
                    <strong>Rata-rata Nilai Semester 1 – Semester 6 (100%)</strong>
                  </span>
                )}
                <span className="ml-2 text-blue-700 font-semibold tabular-nums">
                  • Jumlah: {formatTranscriptDecimal(officialComputation.totalScore)} • Rata-rata (/11):{' '}
                  {formatTranscriptDecimal(officialComputation.averageScore)}
                </span>
              </div>
              {currentStudentCompleteness && (
                <ScoreCompletenessBadge result={currentStudentCompleteness} compact />
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowSourceBreakdown((prev) => !prev)}
              className="px-3 py-1 rounded-lg bg-white border border-blue-300 text-blue-800 font-bold hover:bg-blue-100 transition text-[11px]"
            >
              {showSourceBreakdown ? 'Sembunyikan Rincian S1–S6 & US' : 'Lihat Rincian S1–S6 & US'}
            </button>
          </div>
        </div>
      )}

      {/* Information Banner for Edit Mode */}
      {activeTab === 'official' && isEditMode && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs animate-in fade-in print:hidden">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <strong>Mode Edit Cepat Nilai S1–S6 Aktif:</strong> Ubah nilai Semester 1 s/d Semester 6 di bawah ini lalu klik <em>"Simpan S1–S6"</em>. Untuk input massal per kelas dan Nilai Ujian Sekolah (US) + impor Excel, gunakan menu <strong>Pengolahan Nilai Akademik &amp; US</strong>.
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleAutoFillRemainingSemesters('copy-current')}
            className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700 shrink-0 transition"
          >
            ⚡ Salin Nilai Berjalan ke S1–S6
          </button>
        </div>
      )}

      {currentStudent && activeTab === 'official' && (
        <div className="space-y-6">
          {/* Edit Mode OR Source Breakdown Matrix (print:hidden) */}
          {(isEditMode || showSourceBreakdown) && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 print:hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    Rincian Nilai Semester 1–6 &amp; Nilai Ujian Sekolah ({currentStudent.name})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Perhitungan otomatis mengikuti rumus aktif pada Pengaturan Persuratan &amp; Nilai Kelulusan.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-300 rounded-lg">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 text-slate-800 font-extrabold border-b-2 border-slate-300">
                    <tr>
                      <th className="px-2.5 py-2 text-center w-10 border-r border-slate-300" rowSpan={2}>No</th>
                      <th className="px-3 py-2 border-r border-slate-300" rowSpan={2}>Mata Pelajaran</th>
                      <th className="px-2 py-1 text-center border-r border-slate-300 bg-slate-50" colSpan={2}>Kelas VII</th>
                      <th className="px-2 py-1 text-center border-r border-slate-300 bg-slate-50" colSpan={2}>Kelas VIII</th>
                      <th className="px-2 py-1 text-center border-r border-slate-300 bg-slate-50" colSpan={2}>Kelas IX</th>
                      <th className="px-2.5 py-2 text-center w-20 bg-slate-50 border-r border-slate-300" rowSpan={2}>Rerata S1–S6</th>
                      <th className="px-2.5 py-2 text-center w-20 bg-amber-50 border-r border-slate-300" rowSpan={2}>Nilai US</th>
                      <th className="px-2.5 py-2 text-center w-24 bg-blue-50 text-blue-900" rowSpan={2}>Nilai Transkrip</th>
                    </tr>
                    <tr className="border-t border-slate-200 text-[11px] font-bold text-slate-600 bg-slate-50">
                      <th className="px-2 py-1 text-center w-14 border-r border-slate-200">Sm 1</th>
                      <th className="px-2 py-1 text-center w-14 border-r border-slate-300">Sm 2</th>
                      <th className="px-2 py-1 text-center w-14 border-r border-slate-200">Sm 3</th>
                      <th className="px-2 py-1 text-center w-14 border-r border-slate-300">Sm 4</th>
                      <th className="px-2 py-1 text-center w-14 border-r border-slate-200">Sm 5</th>
                      <th className="px-2 py-1 text-center w-14 border-r border-slate-300">Sm 6</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {transcriptMatrix.map((row) => (
                      <tr key={row.subjectId} className="hover:bg-slate-50">
                        <td className="px-2.5 py-2 text-center text-slate-500 font-semibold border-r border-slate-200">
                          {row.number}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-800 border-r border-slate-200">
                          {row.subjectName}
                        </td>
                        {row.semScores.map((sc, sIdx) => (
                          <td key={sIdx} className="px-1.5 py-1.5 text-center font-bold text-slate-800 border-r border-slate-200">
                            {isEditMode ? (
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step="0.01"
                                value={sc !== null ? sc : ''}
                                onChange={(e) => handleScoreChange(row.subjectId, sIdx, e.target.value)}
                                placeholder="-"
                                className="w-14 px-1 py-1 rounded border border-blue-300 text-center font-mono text-xs bg-white focus:ring-1 focus:ring-blue-500"
                              />
                            ) : sc !== null && sc > 0 ? (
                              formatTranscriptDecimal(sc)
                            ) : (
                              <span className="text-slate-300 font-normal">-</span>
                            )}
                          </td>
                        ))}
                        <td className="px-2.5 py-2 text-center font-semibold text-slate-700 border-r border-slate-200">
                          {formatTranscriptDecimal(row.s16Average)}
                        </td>
                        <td className="px-2.5 py-2 text-center font-semibold text-amber-800 bg-amber-50/40 border-r border-slate-200">
                          {formatTranscriptDecimal(row.usScore)}
                        </td>
                        <td className="px-2.5 py-2 text-center font-black text-blue-700 bg-blue-50/40">
                          {formatTranscriptDecimal(row.finalValue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-100 font-black border-t-2 border-slate-300">
                    <tr>
                      <td colSpan={10} className="px-4 py-2 text-right">
                        JUMLAH NILAI / RATA-RATA NILAI (dibagi 11):
                      </td>
                      <td className="px-2.5 py-2 text-center text-blue-800 bg-blue-100/70">
                        {formatTranscriptDecimal(officialComputation.totalScore)} /{' '}
                        {formatTranscriptDecimal(officialComputation.averageScore)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* OFFICIAL PRINTABLE TRANSCRIPT SHEET — PIXEL-FAITHFUL TO TN.png (FORCED LIGHT MODE) */}
          <div className="flex justify-center print:block">
            <div
              className="w-full max-w-[210mm] bg-white text-black border border-slate-300 shadow-sm px-8 py-7 md:px-12 md:py-9 print:border-none print:shadow-none print:p-0 print:max-w-none"
              style={{
                backgroundColor: '#ffffff',
                color: '#000000',
                fontFamily: '"Times New Roman", Times, Georgia, serif'
              }}
            >
              {/* Kop Surat Resmi dengan Logo Kiri & Kanan */}
              <div className="grid grid-cols-[72px_1fr_72px] items-center gap-3 pb-2 border-b-[3px] border-black relative">
                <div className="flex items-center justify-center">
                  <MerantiLogo customSrc={school.schoolLogo} className="w-[64px] h-[72px]" />
                </div>

                <div className="text-center leading-tight text-black">
                  <div className="text-[13.5px] font-bold uppercase tracking-wide">
                    PEMERINTAH KABUPATEN KEPULAUAN MERANTI
                  </div>
                  <div className="text-[14.5px] font-bold uppercase tracking-wide">
                    DINAS PENDIDIKAN DAN KEBUDAYAAN
                  </div>
                  <div className="text-[17px] font-bold uppercase tracking-wide mt-0.5">
                    {(school.name || 'SMP NEGERI 1 RANGSANG').toUpperCase()}
                  </div>
                  <div className="text-[11px] mt-0.5 leading-snug">
                    <div>{kopAddressLine}</div>
                    <div>
                      Kabupaten {school.kabupaten || 'Kepulauan Meranti'} Provinsi {school.provinsi || 'Riau'}
                    </div>
                    <div>
                      NSS : {school.nss || '20.1.09.12.03.001'} – NIS {school.nisCode || '20103001'} – NPSN :{' '}
                      {school.npsn || '10400880'} – Akreditasi {school.accreditation || 'A'}
                    </div>
                    <div>
                      Nomor Telephone / Hand phone : {school.phone || '081266012222'} E-Mail :{' '}
                      {school.email || 'smpn1rangsang.ts@gmail.co.id'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-center">
                  <TutWuriHandayaniLogo className="w-[66px] h-[66px]" />
                </div>
              </div>
              <div className="border-t border-black mt-[2px] mb-4" />

              {/* Judul TRANSKRIP NILAI & Nomor Surat */}
              <div className="text-center mb-4">
                <h2 className="text-[15.5px] font-bold uppercase tracking-wide inline-block border-b-[1.5px] border-black leading-tight px-1">
                  TRANSKRIP NILAI
                </h2>
                <div className="text-[12.5px] mt-1">
                  Nomor : {documentNumber}
                </div>
              </div>

              {/* Identitas Peserta Didik (8 baris sesuai TN.png) */}
              <table className="w-full text-[13px] leading-[1.45] mb-4 text-black border-collapse">
                <tbody>
                  <tr>
                    <td className="w-[215px] py-0.5 align-top">Satuan Pendidikan</td>
                    <td className="w-[14px] py-0.5 text-center align-top">:</td>
                    <td className="py-0.5 font-bold align-top">{school.name || 'SMP Negeri 1 Rangsang'}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5 align-top">Nomor Pokok Sekolah Nasional</td>
                    <td className="py-0.5 text-center align-top">:</td>
                    <td className="py-0.5 font-bold align-top">{school.npsn || '10400880'}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5 align-top">Nama Lengkap</td>
                    <td className="py-0.5 text-center align-top">:</td>
                    <td className="py-0.5 font-bold uppercase align-top">{currentStudent.name}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5 align-top">Tempat, Tanggal Lahir</td>
                    <td className="py-0.5 text-center align-top">:</td>
                    <td className="py-0.5 font-bold align-top">{birthPlaceDateDisplay}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5 align-top">Nomor Induk Siswa</td>
                    <td className="py-0.5 text-center align-top">:</td>
                    <td className="py-0.5 font-bold align-top">{currentStudent.nis || '-'}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5 align-top">Nomor Induk Siswa Nasional</td>
                    <td className="py-0.5 text-center align-top">:</td>
                    <td className="py-0.5 font-bold align-top">{currentStudent.nisn || '-'}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5 align-top">Nomor Ijazah</td>
                    <td className="py-0.5 text-center align-top">:</td>
                    <td className="py-0.5 font-bold align-top">{diplomaDisplay}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5 align-top">Tanggal Kelulusan</td>
                    <td className="py-0.5 text-center align-top">:</td>
                    <td className="py-0.5 align-top">{graduationDateDisplay}</td>
                  </tr>
                </tbody>
              </table>

              {/* Tabel Nilai 11 Mata Pelajaran (Struktur Persis TN.png) */}
              <table className="w-full text-[13px] border-collapse border-[1.5px] border-black text-black">
                <thead>
                  <tr className="bg-slate-100 print:bg-slate-100">
                    <th className="border border-black px-2 py-1.5 text-center font-bold w-[46px]">
                      No.
                    </th>
                    <th className="border border-black px-3 py-1.5 text-left font-bold">
                      Mata Pelajaran
                    </th>
                    <th className="border border-black px-3 py-1.5 text-center font-bold w-[128px]">
                      Nilai
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {officialComputation.rows
                    .filter((r) => !r.isMuatanLokalParent)
                    .map((row) => (
                      <tr key={row.no}>
                        <td className="border border-black px-2 py-1 text-center">
                          {row.no}.
                        </td>
                        <td className="border border-black px-3 py-1 text-left">
                          {row.label}
                        </td>
                        <td className="border border-black px-3 py-1 text-center font-bold">
                          {row.finalValue !== null ? formatTranscriptDecimal(row.finalValue) : ''}
                        </td>
                      </tr>
                    ))}

                  {/* Baris 11: Muatan Lokal dengan kolom No. menyatu vertikal (rowSpan=4) */}
                  <tr>
                    <td
                      rowSpan={4}
                      className="border border-black px-2 py-1 text-center align-top"
                    >
                      11.
                    </td>
                    <td className="border border-black px-3 py-1 text-left font-bold">
                      Muatan Lokal
                    </td>
                    <td className="border border-black px-3 py-1 text-center font-bold" />
                  </tr>
                  <tr>
                    <td className="border border-black pl-7 pr-3 py-1 text-left">
                      a. {ml1Label}
                    </td>
                    <td className="border border-black px-3 py-1 text-center font-bold">
                      {mlRow?.finalValue !== null && mlRow?.finalValue !== undefined
                        ? formatTranscriptDecimal(mlRow.finalValue)
                        : ''}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black pl-7 pr-3 py-1 text-left">
                      b. {ml2Label}
                    </td>
                    <td className="border border-black px-3 py-1 text-center font-bold" />
                  </tr>
                  <tr>
                    <td className="border border-black pl-7 pr-3 py-1 text-left">
                      c. {ml3Label}
                    </td>
                    <td className="border border-black px-3 py-1 text-center font-bold" />
                  </tr>

                  {/* Baris JUMLAH NILAI & RATA-RATA NILAI */}
                  <tr>
                    <td
                      colSpan={2}
                      className="border border-black px-3 py-1.5 text-center font-bold uppercase"
                    >
                      JUMLAH NILAI
                    </td>
                    <td className="border border-black px-3 py-1.5 text-center font-bold">
                      {officialComputation.totalScore !== null
                        ? formatTranscriptDecimal(officialComputation.totalScore)
                        : '-'}
                    </td>
                  </tr>
                  <tr>
                    <td
                      colSpan={2}
                      className="border border-black px-3 py-1.5 text-center font-bold uppercase"
                    >
                      RATA-RATA NILAI
                    </td>
                    <td className="border border-black px-3 py-1.5 text-center font-bold">
                      {officialComputation.averageScore !== null
                        ? formatTranscriptDecimal(officialComputation.averageScore)
                        : '-'}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Tanda Tangan Kepala Sekolah di Kanan Bawah (TANPA Stempel) */}
              <div className="mt-7 flex justify-end text-[13px] text-black leading-snug">
                <div className="w-[260px] text-center">
                  <div>
                    {signPlace}, {graduationDateDisplay}
                  </div>
                  <div className="font-bold">
                    Kepala {school.name || 'SMP Negeri 1 Rangsang'},
                  </div>
                  <div className="h-[68px]" />
                  <div className="font-bold underline decoration-[1.2px] underline-offset-2">
                    {headmasterName}
                  </div>
                  <div>NIP. {headmasterNip}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Visual Trend Chart Card (Hidden on print) */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4 print:hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-slate-800">
                    Grafik Perkembangan Capaian Belajar per Semester ({currentStudent.name})
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Tren hasil belajar dari Semester 1 (Kelas VII) sampai Semester 6 (Kelas IX)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500 font-medium">Filter Mapel:</span>
                <select
                  value={selectedSubjectForChart}
                  onChange={(e) => setSelectedSubjectForChart(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 font-semibold bg-white text-slate-800 text-xs"
                >
                  <option value="all">Rerata Seluruh Mapel</option>
                  {sortedSubjectsList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-6 gap-3 pt-2">
              {semesterAverages.map((pt, idx) => (
                <div key={idx} className="flex flex-col items-center gap-2">
                  <div className="h-24 w-full bg-slate-50 rounded-xl border border-slate-100 flex flex-col justify-end p-2">
                    {pt.avg !== null ? (
                      <div
                        className="w-full bg-gradient-to-t from-blue-600 to-indigo-500 rounded-lg transition-all flex items-center justify-center text-white text-[10px] font-bold shadow-xs"
                        style={{ height: `${Math.min(100, Math.max(20, pt.avg))}%` }}
                      >
                        {pt.avg}
                      </div>
                    ) : (
                      <div className="h-full flex items-center justify-center text-[10px] text-slate-300 italic">
                        -
                      </div>
                    )}
                  </div>
                  <span className="text-[10px] font-bold text-slate-600 text-center leading-tight">
                    {pt.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {currentStudent && activeTab === 'elective' && (
        <div className="space-y-6">
          <div className="bg-cyan-50 border border-cyan-200 rounded-xl p-4 text-xs text-cyan-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-cyan-700 shrink-0 mt-0.5" />
              <div>
                <strong className="block">Catatan Hasil Belajar Mata Pelajaran Pilihan (Tambahan Sekolah)</strong>
                <span className="text-[11px] text-cyan-800">
                  Dokumen ini terpisah dari Transkrip Nilai Resmi Pemerintah agar format transkrip resmi tetap terjaga. Seluruh riwayat nilai <strong>Koding dan Kecerdasan Artifisial</strong> lintas semester dan kenaikan kelas tersimpan melekat pada identitas siswa.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handlePrint}
                className="px-3 py-1.5 rounded-lg border border-cyan-300 bg-white hover:bg-cyan-100 text-cyan-900 font-bold text-xs flex items-center gap-1.5 transition"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak
              </button>
              <button
                type="button"
                onClick={handleDownloadElectivePDF}
                className="px-3.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" />
                Simpan PDF
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-sm space-y-6 print:border-none print:shadow-none print:p-0">
            <div className="border-b-2 border-slate-900 pb-4 text-center space-y-1">
              <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                PEMERINTAH KABUPATEN KEPULAUAN MERANTI
              </div>
              <div className="text-xs font-bold text-slate-800 uppercase">
                DINAS PENDIDIKAN DAN KEBUDAYAAN
              </div>
              <div className="text-lg md:text-xl font-black text-slate-900 uppercase tracking-tight">
                {school.name}
              </div>
              <div className="text-[10px] text-slate-600">
                NPSN: {school.npsn} {school.nss ? `• NSS: ${school.nss}` : ''} • Alamat: {school.address}, Kec. {school.kecamatan}, Kab. {school.kabupaten} - {school.provinsi}
              </div>
            </div>

            <div className="text-center pt-1">
              <h2 className="text-base font-black text-slate-900 uppercase tracking-wider inline-block border-b-2 border-slate-900 pb-1">
                RIWAYAT NILAI MATA PELAJARAN PILIHAN
              </h2>
              <div className="text-xs italic text-slate-600 mt-1.5">
                Catatan Hasil Belajar Tambahan Sekolah — Bukan Transkrip Nilai Resmi Pemerintah
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-1.5 text-xs text-slate-800 pt-1 pb-2 border-b border-slate-200">
              <div className="flex justify-between py-0.5">
                <span className="text-slate-500">Nama Peserta Didik:</span>
                <span className="font-extrabold uppercase text-slate-900">{currentStudent.name}</span>
              </div>
              <div className="flex justify-between py-0.5">
                <span className="text-slate-500">NIS / NISN:</span>
                <span className="font-mono font-bold">{currentStudent.nis || '-'} / {currentStudent.nisn || '-'}</span>
              </div>
              <div className="flex justify-between py-0.5">
                <span className="text-slate-500">Kelas Saat Ini:</span>
                <span className="font-semibold text-blue-700">{currentClass?.name || '-'}</span>
              </div>
              <div className="flex justify-between py-0.5">
                <span className="text-slate-500">Tempat, Tanggal Lahir:</span>
                <span className="font-medium">{currentStudent.pob}, {formatDisplayDate(currentStudent.dob)}</span>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-300 rounded-lg">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-cyan-50 text-slate-800 font-extrabold border-b-2 border-slate-300">
                  <tr>
                    <th className="px-2.5 py-2.5 text-center w-10 border-r border-slate-300">No</th>
                    <th className="px-3 py-2.5 border-r border-slate-300">Mata Pelajaran</th>
                    <th className="px-3 py-2.5 text-center border-r border-slate-300 w-28">Tahun Ajaran</th>
                    <th className="px-3 py-2.5 text-center border-r border-slate-300 w-28">Semester</th>
                    <th className="px-3 py-2.5 text-center border-r border-slate-300 w-24">Kelas</th>
                    <th className="px-3 py-2.5 text-center border-r border-slate-300 w-20 bg-blue-50/70">Nilai Akhir</th>
                    <th className="px-3 py-2.5">Deskripsi Capaian Kompetensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {electiveHistoryRows.length > 0 ? (
                    electiveHistoryRows.map((row, idx) => (
                      <tr key={row.scoreId} className="hover:bg-slate-50 transition">
                        <td className="px-2.5 py-2.5 text-center text-slate-500 font-semibold border-r border-slate-200">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5 font-bold text-slate-900 border-r border-slate-200">
                          {row.subjectName}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono text-slate-700 border-r border-slate-200">
                          {row.academicYear}
                        </td>
                        <td className="px-3 py-2.5 text-center font-semibold text-slate-700 border-r border-slate-200">
                          {row.semesterNumber ? `Sem. ${row.semesterNumber} (${row.semester})` : row.semester}
                        </td>
                        <td className="px-3 py-2.5 text-center font-semibold text-slate-700 border-r border-slate-200">
                          {row.className}
                        </td>
                        <td className="px-3 py-2.5 text-center font-black text-blue-800 bg-blue-50/30 border-r border-slate-200">
                          {row.finalScore}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 leading-relaxed">
                          {row.description}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400 italic">
                        Peserta didik ini belum memiliki riwayat nilai pada mata pelajaran pilihan (Koding dan Kecerdasan Artifisial).
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-300 text-[11px] text-slate-700 leading-relaxed">
              <strong>Keterangan Penting:</strong> Dokumen <em>Riwayat Nilai Mata Pelajaran Pilihan</em> ini merupakan catatan resmi internal {school.name} atas hasil belajar tambahan yang diikuti peserta didik (termasuk mata pelajaran Koding dan Kecerdasan Artifisial) dan <strong>BUKAN merupakan Transkrip Nilai Resmi Pemerintah</strong>.
            </div>

            <div className="pt-6 border-t border-slate-200 grid grid-cols-2 gap-8 text-xs text-slate-800">
              <div>
                <div className="font-semibold text-slate-500 mb-1">Mengetahui,</div>
                <div className="font-bold">Wali Kelas / Guru Pengampu</div>
                <div className="h-16" />
                <div className="font-black underline">{currentUser.name}</div>
                <div className="text-[11px] text-slate-500 font-mono">
                  {currentUser.nip ? `NIP. ${currentUser.nip}` : 'Tenaga Pendidik SMPN 1 Rangsang'}
                </div>
              </div>

              <div className="text-right">
                <div className="text-slate-500 mb-1">{signPlace}, {school.reportDate}</div>
                <div className="font-bold">Kepala {school.name}</div>
                <div className="h-16" />
                <div className="font-black underline text-sm">{headmasterName}</div>
                <div className="text-[11px] text-slate-500 font-mono">NIP. {headmasterNip}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Auto-Fill Modal Dialog */}
      {autoFillModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-800 flex items-center gap-2">
                <Wand2 className="w-5 h-5 text-purple-600" />
                Isi Otomatis Nilai S1 sampai S6
              </h3>
              <button
                type="button"
                onClick={() => setAutoFillModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Pilih metode pengisian otomatis nilai transkrip untuk melengkapi seluruh semester (Sm 1 s/d Sm 6) siswa <strong>{currentStudent?.name}</strong>:
            </p>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => handleAutoFillRemainingSemesters('copy-current')}
                className="w-full text-left p-3 rounded-xl border border-blue-200 bg-blue-50/50 hover:bg-blue-100/70 transition space-y-1"
              >
                <div className="font-bold text-xs text-blue-900 flex items-center justify-between">
                  <span>1. Salin dari Capaian Semester Saat Ini</span>
                  <span className="text-[10px] bg-blue-200 text-blue-800 px-2 py-0.5 rounded font-black">Direkomendasikan</span>
                </div>
                <div className="text-[11px] text-blue-700">
                  Menggunakan nilai mata pelajaran yang sudah ada untuk mengisi semester yang masih kosong.
                </div>
              </button>

              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <div className="font-bold text-xs text-slate-800">
                  2. Isi Standar KKTP Rata-rata
                </div>
                <div className="text-[11px] text-slate-500">
                  Tentukan target nilai tuntas untuk seluruh semester yang kosong:
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    min={75}
                    max={100}
                    value={autoFillTargetScore}
                    onChange={(e) => setAutoFillTargetScore(parseInt(e.target.value, 10) || 75)}
                    className="w-20 px-2 py-1 rounded border border-slate-300 font-bold text-xs text-center"
                  />
                  <button
                    type="button"
                    onClick={() => handleAutoFillRemainingSemesters('target-kktp')}
                    className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs transition"
                  >
                    Terapkan Nilai Standar
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setAutoFillModalOpen(false)}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-semibold"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      <BulkPrintWarningModal
        open={showBulkPrintWarning}
        documentLabel="Transkrip Nilai Kolektif"
        totalStudents={filteredStudents.length}
        incompleteItems={incompleteBatchItems}
        onCancel={() => setShowBulkPrintWarning(false)}
        onProceed={() => void executeBatchDownloadOfficialPDF()}
      />
    </div>
  );
};
