import React, { useEffect, useMemo, useState } from 'react';
import {
  AssessmentScore,
  Classroom,
  GraduationSnapshot,
  SchoolProfile,
  Student,
  Subject,
  User
} from '../types/erapor';
import {
  Award,
  Calculator,
  Check,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  Lock,
  Printer,
  Save,
  Search,
  Settings,
  Info,
  X
} from 'lucide-react';
import { evaluateStudentScoreCompleteness } from '../utils/dataValidationHelper';
import { resolveEffectiveGraduationDocSource } from '../utils/graduationSnapshotHelper';
import {
  BulkPrintWarningModal,
  GraduationSnapshotPanel,
  IncompleteStudentWarningItem,
  ScoreCompletenessBadge
} from '../components/common/ScoreValidationWidgets';
import { sortClassrooms } from '../utils/classroomSort';
import { sortStudentsAlphabetically } from '../utils/studentSort';
import { getAvailableAcademicYears } from '../utils/academicYear';
import { MerantiLogo } from '../components/common/MerantiLogo';
import { TutWuriHandayaniLogo } from '../components/common/TutWuriHandayaniLogo';
import {
  computeStudentFiveSemesterAverages,
  computeStudentTranscript,
  extractSnpdbYear,
  formatCorrespondenceDocumentNumber,
  formatIndonesianTitleDate,
  formatStudentClassForSurat,
  formatTranscriptBirthPlaceDate,
  formatTranscriptDecimal,
  getSklSubjectLabel
} from '../utils/transcriptHelper';
import {
  generateAverageReportLetterPDF,
  generateBatchAverageReportLetterPDF,
  generateBatchSKLPDF,
  generateSKLPDF
} from '../services/pdfService';

interface PersuratanKelulusanViewProps {
  school: SchoolProfile;
  students: Student[];
  classrooms: Classroom[];
  subjects: Subject[];
  scores: AssessmentScore[];
  graduationSnapshots?: GraduationSnapshot[];
  currentUser?: User;
  onUpdateSchoolSettings?: (updated: Partial<SchoolProfile>) => void;
  onLockGraduationSnapshot?: (snapshot: GraduationSnapshot) => void;
  onUnlockGraduationSnapshot?: (snapshotId: string) => void;
  onNavigate?: (menuId: string) => void;
}

type CorrespondenceTab = 'skl' | 'avg_report';

export const PersuratanKelulusanView: React.FC<PersuratanKelulusanViewProps> = ({
  school,
  students,
  classrooms,
  subjects,
  scores,
  graduationSnapshots = [],
  currentUser,
  onUpdateSchoolSettings,
  onLockGraduationSnapshot,
  onUnlockGraduationSnapshot,
  onNavigate
}) => {
  const [activeTab, setActiveTab] = useState<CorrespondenceTab>('skl');
  const [search, setSearch] = useState('');
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [activeStudentId, setActiveStudentId] = useState<string>(students[0]?.id || '');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingBatchPdf, setIsExportingBatchPdf] = useState(false);
  const [showBulkPrintWarning, setShowBulkPrintWarning] = useState(false);

  // Inline Pengaturan Persuratan (SKL & Rata-Rata Rapor)
  const [showSuratSettings, setShowSuratSettings] = useState(false);
  const [settingsSaveSuccess, setSettingsSaveSuccess] = useState(false);
  const [sklNumberFormat, setSklNumberFormat] = useState(
    school.sklNumberFormat || '400.3.5.1/SMPN1R/SKL/{TAHUN}/{URUT}'
  );
  const [sklDecisionNumber, setSklDecisionNumber] = useState(
    school.sklDecisionNumber || '421.3/SK/SMPN1-R/VI/2026/088'
  );
  const [sklDecisionDateInput, setSklDecisionDateInput] = useState(
    school.sklDecisionDate || school.graduationDate || '2 Juni 2026'
  );
  const [averageReportNumberFormat, setAverageReportNumberFormat] = useState(
    school.averageReportNumberFormat || '1.3/SK/SMPN1-R/VI/{TAHUN}/{URUT}'
  );
  const [averageReportSnpdbYearInput, setAverageReportSnpdbYearInput] = useState(
    school.averageReportSnpdbYear || extractSnpdbYear(school)
  );
  const [averageReportDateInput, setAverageReportDateInput] = useState(
    school.averageReportDate || '2 Juni 2027'
  );
  const [activeAcademicYear, setActiveAcademicYear] = useState(
    school.activeAcademicYear || '2026/2027'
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
    setSklNumberFormat(school.sklNumberFormat || '400.3.5.1/SMPN1R/SKL/{TAHUN}/{URUT}');
    setSklDecisionNumber(school.sklDecisionNumber || '421.3/SK/SMPN1-R/VI/2026/088');
    setSklDecisionDateInput(school.sklDecisionDate || school.graduationDate || '2 Juni 2026');
    setAverageReportNumberFormat(
      school.averageReportNumberFormat || '1.3/SK/SMPN1-R/VI/{TAHUN}/{URUT}'
    );
    setAverageReportSnpdbYearInput(school.averageReportSnpdbYear || extractSnpdbYear(school));
    setAverageReportDateInput(school.averageReportDate || '2 Juni 2027');
    setActiveAcademicYear(school.activeAcademicYear || '2026/2027');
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

  const handleSaveSuratSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateSchoolSettings) return;
    const cleanS16 = Math.min(100, Math.max(0, Math.round(Number(transcriptS16Weight) || 0)));
    const cleanUs = 100 - cleanS16;

    onUpdateSchoolSettings({
      sklNumberFormat:
        sklNumberFormat.trim().replace(/^(?:nomor|no\.?)\s*:?\s*/i, '') ||
        '400.3.5.1/SMPN1R/SKL/{TAHUN}/{URUT}',
      sklDecisionNumber:
        sklDecisionNumber.trim().replace(/^(?:nomor|no\.?)\s*:?\s*/i, '') ||
        '421.3/SK/SMPN1-R/VI/2026/088',
      sklDecisionDate: sklDecisionDateInput.trim() || graduationDate.trim() || '2 Juni 2026',
      averageReportNumberFormat:
        averageReportNumberFormat.trim().replace(/^(?:nomor|no\.?)\s*:?\s*/i, '') ||
        '1.3/SK/SMPN1-R/VI/{TAHUN}/{URUT}',
      averageReportSnpdbYear:
        averageReportSnpdbYearInput.trim() || extractSnpdbYear({ ...school, activeAcademicYear }),
      averageReportDate: averageReportDateInput.trim() || '2 Juni 2027',
      activeAcademicYear: activeAcademicYear.trim() || school.activeAcademicYear,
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

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortStudentsAlphabetically(
      students.filter((std) => {
        const matchesSearch =
          !q ||
          std.name.toLowerCase().includes(q) ||
          (std.nisn || '').toLowerCase().includes(q) ||
          (std.nis || '').toLowerCase().includes(q);
        const matchesClass = selectedClass === 'all' || std.classId === selectedClass;
        return matchesSearch && matchesClass;
      })
    );
  }, [students, search, selectedClass]);

  const currentStudent = useMemo(() => {
    return (
      filteredStudents.find((s) => s.id === activeStudentId) ||
      filteredStudents[0] ||
      students.find((s) => s.id === activeStudentId) ||
      students[0]
    );
  }, [filteredStudents, students, activeStudentId]);

  const currentStudentOrderIndex = useMemo(() => {
    if (!currentStudent) return 1;
    const idx = filteredStudents.findIndex((s) => s.id === currentStudent.id);
    return idx >= 0 ? idx + 1 : 1;
  }, [filteredStudents, currentStudent]);

  const studentClass = useMemo(
    () => classrooms.find((c) => c.id === currentStudent?.classId),
    [classrooms, currentStudent]
  );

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
  const officialComputation = docSource.computation;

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
    if (activeTab !== 'skl') {
      return filteredStudents
        .map((std) => {
          const comp = completenessByStudentId.get(std.id);
          if (!comp || !comp.hasAnyIssue) return null;
          const cls = classrooms.find((c) => c.id === std.classId);
          return { student: std, classLabel: cls?.name || '-', completeness: comp };
        })
        .filter((item): item is IncompleteStudentWarningItem => item !== null);
    }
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
  }, [activeTab, filteredStudents, completenessByStudentId, classrooms, school, subjects, scores, graduationSnapshots]);

  const fiveSemAverages = useMemo(() => {
    return computeStudentFiveSemesterAverages({
      student: currentStudent,
      school,
      subjects,
      scores,
      classrooms
    });
  }, [currentStudent, school, subjects, scores, classrooms]);

  const sklDocNumber = docSource.sklDocNumber;

  const avgReportDocNumber = useMemo(() => {
    return formatCorrespondenceDocumentNumber(
      school.averageReportNumberFormat,
      '1.3/SK/SMPN1-R/VI/{TAHUN}/{URUT}',
      currentStudent,
      school,
      currentStudentOrderIndex
    );
  }, [school, currentStudent, currentStudentOrderIndex]);

  const sklDecisionNo = docSource.sklDecisionNumber;

  const sklDecisionDate = useMemo(() => {
    return formatIndonesianTitleDate(docSource.sklDecisionDate, '2 Juni 2026');
  }, [docSource.sklDecisionDate]);

  const graduationDateDisplay = useMemo(() => {
    return formatIndonesianTitleDate(docSource.graduationDate, '2 Juni 2026');
  }, [docSource.graduationDate]);

  const avgReportSignDateDisplay = useMemo(() => {
    return formatIndonesianTitleDate(
      school.averageReportDate || currentStudent?.graduationDate || school.graduationDate,
      '2 Juni 2027'
    );
  }, [school.averageReportDate, currentStudent, school.graduationDate]);

  const birthPlaceDateDisplay = useMemo(() => {
    return formatTranscriptBirthPlaceDate(currentStudent?.pob, currentStudent?.dob);
  }, [currentStudent]);

  const snpdbYear = useMemo(() => {
    return extractSnpdbYear(school, currentStudent);
  }, [school, currentStudent]);

  const kopAddressLine = useMemo(() => {
    const raw = (school.address || '').trim();
    if (!raw) return 'Jl. Pelajar Desa Tanjungsamak Kecamatan Rangsang';
    if (raw.toLowerCase().includes('kecamatan')) return raw;
    return `${raw} Kecamatan ${school.kecamatan || 'Rangsang'}`;
  }, [school.address, school.kecamatan]);

  const signPlace =
    activeTab === 'skl'
      ? effectiveSchool.transcriptSignPlace || effectiveSchool.reportPlace || 'Tanjungsamak'
      : school.transcriptSignPlace || school.reportPlace || 'Tanjungsamak';
  const headmasterName =
    activeTab === 'skl'
      ? effectiveSchool.transcriptHeadmasterName || effectiveSchool.headmasterName || 'KAMARUDDIN, S.Pd'
      : school.transcriptHeadmasterName || school.headmasterName || 'KAMARUDDIN, S.Pd';
  const headmasterNip =
    activeTab === 'skl'
      ? effectiveSchool.transcriptHeadmasterNip || effectiveSchool.headmasterNip || '197104241997081001'
      : school.transcriptHeadmasterNip || school.headmasterNip || '197104241997081001';
  const schoolNameTitle = school.name || 'SMP Negeri 1 Rangsang';
  const npsn = school.npsn || '10400880';
  const kab = school.kabupaten || 'Kepulauan Meranti';
  const prov = school.provinsi || 'Riau';
  const kec = school.kecamatan || 'Rangsang';

  const mlRow = officialComputation.rows.find((r) => r.isMuatanLokalParent);
  const ml1Label =
    (activeTab === 'skl' ? effectiveSchool.muatanLokal1Label : school.muatanLokal1Label)?.trim() ||
    'Budaya Melayu Kab. Kepulauan Meranti';
  const ml2Label =
    (activeTab === 'skl' ? effectiveSchool.muatanLokal2Label : school.muatanLokal2Label)?.trim() ||
    '.....................';
  const ml3Label =
    (activeTab === 'skl' ? effectiveSchool.muatanLokal3Label : school.muatanLokal3Label)?.trim() ||
    '.....................';

  const parentNameDisplay = (
    currentStudent?.fatherName ||
    currentStudent?.motherName ||
    currentStudent?.guardianName ||
    '-'
  ).toUpperCase();

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPDF = async () => {
    if (!currentStudent) return;
    setIsExportingPdf(true);
    try {
      const opts = {
        school,
        student: currentStudent,
        classroom: studentClass,
        classrooms,
        subjects,
        scores,
        orderIndex: currentStudentOrderIndex,
        graduationSnapshots
      };
      if (activeTab === 'skl') {
        await generateSKLPDF(opts);
      } else {
        await generateAverageReportLetterPDF(opts);
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  const executeBatchDownloadPDF = async () => {
    if (filteredStudents.length === 0) return;
    setShowBulkPrintWarning(false);
    setIsExportingBatchPdf(true);
    try {
      const selectedClassObj =
        selectedClass !== 'all' ? classrooms.find((c) => c.id === selectedClass) : undefined;
      const opts = {
        school,
        classroom: selectedClassObj,
        classrooms,
        subjects,
        scores,
        graduationSnapshots
      };
      if (activeTab === 'skl') {
        await generateBatchSKLPDF(filteredStudents, opts);
      } else {
        await generateBatchAverageReportLetterPDF(filteredStudents, opts);
      }
    } finally {
      setIsExportingBatchPdf(false);
    }
  };

  const handleDownloadBatchPDF = () => {
    if (filteredStudents.length === 0) return;
    if (incompleteBatchItems.length > 0) {
      setShowBulkPrintWarning(true);
      return;
    }
    void executeBatchDownloadPDF();
  };

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="bg-slate-900 text-slate-100 p-5 rounded-2xl border border-slate-800 shadow-xs flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-lg font-extrabold text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-400" />
            Persuratan Kelulusan (SKL &amp; Nilai Rata-Rata Rapor)
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Surat Keterangan Lulus (SKL) dan Surat Keterangan Nilai Rata-Rata Rapor 5 Semester • Terhubung langsung ke Buku Induk &amp; Nilai S1–S6
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPDF}
            disabled={isExportingPdf || !currentStudent}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition disabled:opacity-50"
          >
            {isExportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
            {activeTab === 'skl' ? 'Unduh PDF SKL' : 'Unduh PDF Rata-Rata'}
          </button>

          <button
            type="button"
            onClick={handleDownloadBatchPDF}
            disabled={isExportingBatchPdf || filteredStudents.length === 0}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-bold text-xs flex items-center gap-1.5 transition disabled:opacity-50"
          >
            {isExportingBatchPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
            PDF Kolektif ({filteredStudents.length})
          </button>

          <button
            type="button"
            onClick={handlePrint}
            disabled={!currentStudent}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            Cetak
          </button>
        </div>
      </div>

      {/* Mode Tabs + Quick Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 text-xs font-bold print:hidden">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('skl')}
            className={`flex items-center gap-2 px-4 py-2.5 border-b-2 transition rounded-t-lg ${
              activeTab === 'skl'
                ? 'border-blue-500 text-blue-300 bg-slate-900'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Award className="w-4 h-4" />
            1. Surat Keterangan Lulus (SKL)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('avg_report')}
            className={`flex items-center gap-2 px-4 py-2.5 border-b-2 transition rounded-t-lg ${
              activeTab === 'avg_report'
                ? 'border-emerald-500 text-emerald-300 bg-slate-900'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            2. Surat Keterangan Nilai Rata-Rata Rapor (5 Semester)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pb-1">
          {onNavigate && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('transkrip-nilai')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold flex items-center gap-1.5 transition"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                Transkrip Nilai
              </button>
              <button
                type="button"
                onClick={() => onNavigate('pengolahan-nilai-us')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold flex items-center gap-1.5 transition"
              >
                <Calculator className="w-3.5 h-3.5 text-blue-400" />
                Input Nilai S1–S6 &amp; US
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowSuratSettings((prev) => !prev)}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition border ${
              showSuratSettings
                ? 'bg-indigo-600 text-white border-indigo-500 shadow-xs'
                : 'bg-indigo-950/80 hover:bg-indigo-900 text-indigo-200 border-indigo-700'
            }`}
          >
            <Settings className={`w-3.5 h-3.5 ${showSuratSettings ? 'text-white' : 'text-indigo-400'}`} />
            {activeTab === 'skl' ? 'Pengaturan SKL' : 'Pengaturan Surat Rata-Rata'}
          </button>
        </div>
      </div>

      {/* Inline Pengaturan Kontekstual SKL / Surat Nilai Rata-Rata Rapor */}
      {showSuratSettings && (
        <div className="bg-slate-900 text-slate-100 rounded-2xl p-6 border-2 border-indigo-500/60 shadow-lg space-y-5 print:hidden animate-in fade-in duration-150">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Settings className="w-4 h-4 text-indigo-400" />
                {activeTab === 'skl'
                  ? 'Pengaturan Surat Keterangan Lulus (SKL)'
                  : 'Pengaturan Surat Keterangan Nilai Rata-Rata Rapor (5 Semester)'}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {activeTab === 'skl'
                  ? 'Atur nomor surat SKL, nomor & tanggal SK kelulusan Kepala Sekolah, rumus nilai, label Muatan Lokal, dan tanda tangan langsung di sini.'
                  : 'Atur format nomor surat rata-rata rapor (tanpa awalan "Nomor:"), tahun pelajaran, tanggal surat, serta tanda tangan langsung di sini.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {settingsSaveSuccess && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-950 text-emerald-300 border border-emerald-700 text-xs font-bold">
                  <Check className="w-3.5 h-3.5" />
                  Pengaturan Disimpan!
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowSuratSettings(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                title="Tutup pengaturan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveSuratSettings} className="space-y-4 text-xs">
            {activeTab === 'skl' ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">
                      Format Nomor Surat Kelulusan (SKL)
                    </label>
                    <input
                      type="text"
                      value={sklNumberFormat}
                      onChange={(e) => setSklNumberFormat(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-mono"
                      placeholder="400.3.5.1/SMPN1R/SKL/{TAHUN}/{URUT}"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">
                      Nomor SK Kelulusan Kepala Sekolah
                    </label>
                    <input
                      type="text"
                      value={sklDecisionNumber}
                      onChange={(e) => setSklDecisionNumber(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-mono"
                      placeholder="421.3/SK/SMPN1-R/VI/2026/088"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">
                      Tanggal SK Kelulusan Kepala Sekolah
                    </label>
                    <input
                      type="text"
                      value={sklDecisionDateInput}
                      onChange={(e) => setSklDecisionDateInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-semibold"
                      placeholder="2 Juni 2026"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-800">
                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">Muatan Lokal (a.)</label>
                    <input
                      type="text"
                      value={muatanLokal1Label}
                      onChange={(e) => setMuatanLokal1Label(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">Muatan Lokal (b.)</label>
                    <input
                      type="text"
                      value={muatanLokal2Label}
                      onChange={(e) => setMuatanLokal2Label(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">Muatan Lokal (c.)</label>
                    <input
                      type="text"
                      value={muatanLokal3Label}
                      onChange={(e) => setMuatanLokal3Label(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100"
                    />
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                  <div className="font-bold text-blue-300 text-xs">
                    Rumus Perhitungan Nilai Akhir SKL
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label
                      className={`p-3 rounded-xl border-2 cursor-pointer transition flex items-start gap-2.5 ${
                        transcriptFormulaMode === 's1_to_s6_only'
                          ? 'border-blue-500 bg-slate-900'
                          : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name="sklFormulaMode"
                        checked={transcriptFormulaMode === 's1_to_s6_only'}
                        onChange={() => setTranscriptFormulaMode('s1_to_s6_only')}
                        className="mt-0.5 text-blue-500"
                      />
                      <div>
                        <div className="font-bold text-white">(a) Rata-rata Nilai Semester 1 – 6 Saja</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Nilai tiap mapel diambil 100% dari rata-rata rapor Semester 1 s/d 6 (2 desimal).
                        </div>
                      </div>
                    </label>

                    <label
                      className={`p-3 rounded-xl border-2 cursor-pointer transition flex items-start gap-2.5 ${
                        transcriptFormulaMode === 's1_to_s6_plus_us'
                          ? 'border-blue-500 bg-slate-900'
                          : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name="sklFormulaMode"
                        checked={transcriptFormulaMode === 's1_to_s6_plus_us'}
                        onChange={() => setTranscriptFormulaMode('s1_to_s6_plus_us')}
                        className="mt-0.5 text-blue-500"
                      />
                      <div>
                        <div className="font-bold text-white">
                          (b) Kombinasi Rata-rata S1–S6 + Nilai Ujian Sekolah (US)
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Menggabungkan rata-rata S1–S6 dan nilai Ujian Sekolah (US) sesuai persentase bobot.
                        </div>
                      </div>
                    </label>
                  </div>

                  {transcriptFormulaMode === 's1_to_s6_plus_us' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-900 border border-slate-800 items-center">
                      <div>
                        <label className="block font-semibold text-slate-300 mb-1">Bobot S1–S6 (%)</label>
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
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 font-bold text-center text-blue-300"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-300 mb-1">Bobot US (%)</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={100 - Math.min(100, Math.max(0, transcriptS16Weight))}
                          onChange={(e) => {
                            const us = Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0));
                            setTranscriptS16Weight(100 - us);
                          }}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 font-bold text-center text-amber-300"
                        />
                      </div>
                      <div className="text-[11px] text-slate-400 bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                        <div className="font-bold text-slate-200">Simulasi (S1–6: 82.00 | US: 85.00):</div>
                        <div className="font-mono font-bold text-blue-300 mt-0.5">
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
              </>
            ) : (
              /* TAB 2 SETTINGS: SURAT KETERANGAN NILAI RATA-RATA RAPOR */
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-2">
                  <label className="block font-semibold text-slate-300 mb-1">
                    Format Nomor Surat Keterangan Nilai Rata-Rata Rapor (5 Semester)
                  </label>
                  <input
                    type="text"
                    value={averageReportNumberFormat}
                    onChange={(e) => setAverageReportNumberFormat(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-mono"
                    placeholder="1.3/SK/SMPN1-R/VI/{TAHUN}/{URUT}"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Tulis nomor surat tanpa awalan &ldquo;Nomor:&rdquo;. Placeholder: <code>{'{URUT}'}</code>, <code>{'{TAHUN}'}</code>, <code>{'{NIS}'}</code>, <code>{'{NISN}'}</code>
                  </p>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Tahun Pelajaran pada Surat
                  </label>
                  <select
                    value={activeAcademicYear}
                    onChange={(e) => setActiveAcademicYear(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-bold"
                  >
                    {getAvailableAcademicYears(2023, 10).map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-emerald-300 mb-1">
                    Tahun SNPDB (di bawah tabel)
                  </label>
                  <input
                    type="text"
                    value={averageReportSnpdbYearInput}
                    onChange={(e) => setAverageReportSnpdbYearInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-emerald-600/70 bg-slate-950 text-emerald-200 font-bold font-mono"
                    placeholder="2027"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Mengubah teks &ldquo;tahun ...&rdquo; di bawah tabel SNPDB.
                  </p>
                </div>
              </div>
            )}

            {/* Shared Tanggal, Penandatangan, & Kop Surat */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-800">
              {activeTab === 'skl' ? (
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Tanggal Surat / Kelulusan
                  </label>
                  <input
                    type="text"
                    value={graduationDate}
                    onChange={(e) => setGraduationDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-semibold"
                    placeholder="2 Juni 2026"
                  />
                </div>
              ) : (
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Tanggal Surat Rata-Rata Rapor
                  </label>
                  <input
                    type="text"
                    value={averageReportDateInput}
                    onChange={(e) => setAverageReportDateInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-semibold"
                    placeholder="2 Juni 2027"
                  />
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Tempat Tanda Tangan
                </label>
                <input
                  type="text"
                  value={transcriptSignPlace}
                  onChange={(e) => setTranscriptSignPlace(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100"
                  placeholder="Tanjungsamak"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Nama Kepala Sekolah
                </label>
                <input
                  type="text"
                  value={transcriptHeadmasterName}
                  onChange={(e) => setTranscriptHeadmasterName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-bold"
                  placeholder="KAMARUDDIN, S.Pd"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  NIP Kepala Sekolah
                </label>
                <input
                  type="text"
                  value={transcriptHeadmasterNip}
                  onChange={(e) => setTranscriptHeadmasterNip(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-mono"
                  placeholder="197104241997081001"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 pt-2 border-t border-slate-800">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">NSS (Kop)</label>
                <input
                  type="text"
                  value={nssCode}
                  onChange={(e) => setNssCode(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">NIS (Kop)</label>
                <input
                  type="text"
                  value={nisCode}
                  onChange={(e) => setNisCode(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Akreditasi</label>
                <input
                  type="text"
                  value={accreditation}
                  onChange={(e) => setAccreditation(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Telepon (Kop)</label>
                <input
                  type="text"
                  value={schoolPhone}
                  onChange={(e) => setSchoolPhone(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-mono"
                />
              </div>
              <div className="col-span-2 md:col-span-1">
                <label className="block font-semibold text-slate-300 mb-1">E-Mail (Kop)</label>
                <input
                  type="text"
                  value={schoolEmail}
                  onChange={(e) => setSchoolEmail(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSuratSettings(false)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 font-bold hover:bg-slate-800 transition"
              >
                Tutup
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold flex items-center gap-1.5 shadow-xs transition"
              >
                <Save className="w-4 h-4" />
                {activeTab === 'skl' ? 'Simpan Pengaturan SKL' : 'Simpan Pengaturan Surat Rata-Rata'}
              </button>
            </div>
          </form>

          {activeTab === 'skl' && (
            <div className="pt-4 border-t border-slate-800">
              <GraduationSnapshotPanel
                school={school}
                students={students}
                classrooms={classrooms}
                subjects={subjects}
                scores={scores}
                snapshots={graduationSnapshots}
                currentUser={currentUser}
                darkSurface
                onLockSnapshot={onLockGraduationSnapshot}
                onUnlockSnapshot={onUnlockGraduationSnapshot}
              />
            </div>
          )}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-slate-900 p-4 rounded-xl border border-slate-800 shadow-xs flex flex-wrap gap-4 items-center justify-between print:hidden">
        <div className="flex flex-wrap items-center gap-3 text-xs flex-1">
          <div className="relative min-w-[200px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari Nama / NISN / NIS..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 placeholder-slate-500 text-xs focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-300">Rombel:</span>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="px-2.5 py-2 rounded-lg border border-slate-700 font-semibold bg-slate-950 text-slate-100"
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
            <span className="font-semibold text-slate-300">Pilih Siswa:</span>
            <select
              value={currentStudent?.id || ''}
              onChange={(e) => setActiveStudentId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-700 font-bold bg-slate-950 text-white focus:ring-2 focus:ring-blue-500"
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

      {/* Summary Info Bar */}
      {currentStudent && (
        <div className="space-y-2.5 print:hidden">
          {activeTab === 'skl' && docSource.isLocked && docSource.snapshot && (
            <div className="bg-emerald-950/70 border border-emerald-700/80 rounded-xl px-4 py-2.5 text-xs text-emerald-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Arsip Terkunci: <strong>{docSource.snapshot.label}</strong> • SKL ini membaca salinan permanen (read-only) sehingga tidak terpengaruh perubahan rumus, tahun ajaran, atau nomor surat aktif.
                </span>
              </div>
              <span className="text-[11px] font-mono text-emerald-300">
                No. SK: {docSource.sklDecisionNumber}
              </span>
            </div>
          )}

          <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 text-blue-400 shrink-0" />
              <span>
                {activeTab === 'skl' ? (
                  <>
                    Sumber Nilai SKL: <strong className="text-white">{docSource.isLocked ? 'Snapshot Kelulusan Terkunci' : 'Perhitungan Transkrip Nilai Resmi (11 Mapel)'}</strong> • SK Kelulusan: <strong className="text-blue-300">{sklDecisionNo}</strong> ({sklDecisionDate})
                  </>
                ) : (
                  <>
                    Sumber Nilai Rata-Rata: <strong className="text-white">Rerata Nilai Rapor Semester I – V</strong> • Tahun Pelajaran: <strong className="text-emerald-300">{school.activeAcademicYear || '2026/2027'}</strong> • SNPDB Tahun: <strong className="text-emerald-300">{snpdbYear}</strong>
                  </>
                )}
              </span>
            </div>
            <div className="flex items-center gap-3">
              {currentStudentCompleteness && (
                <ScoreCompletenessBadge result={currentStudentCompleteness} darkSurface />
              )}
              <span className="text-[11px] text-slate-400 hidden lg:inline">
                Pratinjau &amp; cetak selalu kertas putih.
              </span>
            </div>
          </div>
        </div>
      )}

      {!currentStudent ? (
        <div className="bg-slate-900 rounded-2xl border border-slate-800 p-10 text-center text-slate-400 text-sm">
          Belum ada peserta didik yang cocok dengan pencarian Anda.
        </div>
      ) : (
        /* FORCED LIGHT-MODE PRINTABLE DOCUMENT SHEET */
        <div className="flex justify-center print:block">
          <div
            className="w-full max-w-[210mm] bg-white text-black border border-slate-300 shadow-md px-8 py-7 md:px-12 md:py-9 print:border-none print:shadow-none print:p-0 print:max-w-none"
            style={{
              backgroundColor: '#ffffff',
              color: '#000000',
              fontFamily: '"Times New Roman", Times, Georgia, serif'
            }}
          >
            {/* Kop Surat Resmi dengan Logo Kiri & Kanan */}
            <div className="grid grid-cols-[72px_1fr_72px] items-center gap-3 pb-2 border-b-[3px] border-black">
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
                    Kabupaten {kab} Provinsi {prov}
                  </div>
                  <div>
                    NSS : {school.nss || '20.1.09.12.03.001'} – NIS {school.nisCode || '20103001'} – NPSN :{' '}
                    {npsn} – Akreditasi {school.accreditation || 'A'}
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

            {activeTab === 'skl' ? (
              /* TAB 1: SURAT KETERANGAN LULUS (SKL) */
              <div>
                {/* Judul & Nomor SKL */}
                <div className="text-center mb-4">
                  <h2 className="text-[15.5px] font-bold uppercase tracking-wide inline-block border-b-[1.5px] border-black leading-tight px-1">
                    SURAT KETERANGAN LULUS
                  </h2>
                  <div className="text-[12.5px] mt-1">
                    Nomor: {sklDocNumber}
                  </div>
                </div>

                {/* Kalimat Pembuka */}
                <p className="text-[13px] leading-[1.45] mb-3 text-left">
                  Yang Bertanda Tangan Di bawah ini, Kepala {schoolNameTitle}, Nomor Pokok Sekolah Nasional {npsn}, Kabupaten {kab}, Provinsi {prov} Menerangkan Bahwa :
                </p>

                {/* Blok Biodata 4 Baris */}
                <table className="w-full text-[13px] leading-[1.45] mb-3 text-black border-collapse ml-3">
                  <tbody>
                    <tr>
                      <td className="w-[205px] py-0.5 align-top">Nama Lengkap</td>
                      <td className="w-[14px] py-0.5 text-center align-top">:</td>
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
                  </tbody>
                </table>

                {/* Status Kelulusan */}
                <div className="text-center my-2.5">
                  <span className="text-[15px] font-bold uppercase tracking-wider">LULUS</span>
                </div>

                {/* Kalimat Keputusan Kelulusan */}
                <p className="text-[13px] leading-[1.45] mb-2.5 text-left">
                  Berdasarkan Keputusan Kepala {schoolNameTitle} Kecamatan {kec} Nomor {sklDecisionNo} Tanggal {sklDecisionDate} , dengan Nilai sebagai berikut:
                </p>

                {/* Tabel Nilai 3 Kolom */}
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
                            {getSklSubjectLabel(row.no, row.label)}
                          </td>
                          <td className="border border-black px-3 py-1 text-center font-bold">
                            {row.finalValue !== null ? formatTranscriptDecimal(row.finalValue) : ''}
                          </td>
                        </tr>
                      ))}

                    {/* Baris 11: Muatan Lokal dengan rowSpan=4 pada kolom No. */}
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

                    {/* JUMLAH NILAI & RATA-RATA NILAI */}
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

                {/* Catatan Kaki */}
                <p className="text-[12px] mt-2 text-left">
                  Surat keterangan lulus ini bersifat sementara sampai dengan diterimanya ijazah oleh peserta didik.
                </p>

                {/* Tanda Tangan Kepala Sekolah (Kanan Bawah, Tanpa Stempel) */}
                <div className="mt-6 flex justify-end text-[13px] text-black leading-snug">
                  <div className="w-[260px] text-center">
                    <div>
                      {signPlace}, {graduationDateDisplay}
                    </div>
                    <div className="font-bold">
                      Kepala {schoolNameTitle},
                    </div>
                    <div className="h-[64px]" />
                    <div className="font-bold underline decoration-[1.2px] underline-offset-2">
                      {headmasterName}
                    </div>
                    <div>NIP. {headmasterNip}</div>
                  </div>
                </div>
              </div>
            ) : (
              /* TAB 2: SURAT KETERANGAN NILAI RATA-RATA RAPOR (5 SEMESTER) */
              <div>
                {/* Judul & Nomor Surat */}
                <div className="text-center mb-5">
                  <h2 className="text-[15.5px] font-bold uppercase tracking-wide inline-block border-b-[1.5px] border-black leading-tight px-1">
                    SURAT KETERANGAN NILAI RATA-RATA RAPOR
                  </h2>
                  <div className="text-[12.5px] mt-1">
                    Nomor: {avgReportDocNumber}
                  </div>
                </div>

                {/* Kalimat Pembuka */}
                <p className="text-[13.5px] leading-[1.55] mb-3.5 text-left">
                  Kepala {schoolNameTitle}, NPSN : {npsn} dengan ini menyatakan bahwa :
                </p>

                {/* Blok Biodata 6 Baris */}
                <table className="w-full text-[13.5px] leading-[1.55] mb-4 text-black border-collapse ml-5">
                  <tbody>
                    <tr>
                      <td className="w-[185px] py-0.5 font-bold align-top">Nama</td>
                      <td className="w-[16px] py-0.5 text-center font-bold align-top">:</td>
                      <td className="py-0.5 font-bold uppercase align-top">{currentStudent.name}</td>
                    </tr>
                    <tr>
                      <td className="py-0.5 font-bold align-top">Tempat/Tanggal Lahir</td>
                      <td className="py-0.5 text-center font-bold align-top">:</td>
                      <td className="py-0.5 font-bold align-top">{birthPlaceDateDisplay}</td>
                    </tr>
                    <tr>
                      <td className="py-0.5 font-bold align-top">Nama Orang Tua</td>
                      <td className="py-0.5 text-center font-bold align-top">:</td>
                      <td className="py-0.5 font-bold uppercase align-top">{parentNameDisplay}</td>
                    </tr>
                    <tr>
                      <td className="py-0.5 font-bold align-top">NIS</td>
                      <td className="py-0.5 text-center font-bold align-top">:</td>
                      <td className="py-0.5 font-bold align-top">{currentStudent.nis || '-'}</td>
                    </tr>
                    <tr>
                      <td className="py-0.5 font-bold align-top">NISN</td>
                      <td className="py-0.5 text-center font-bold align-top">:</td>
                      <td className="py-0.5 font-bold align-top">{currentStudent.nisn || '-'}</td>
                    </tr>
                    <tr>
                      <td className="py-0.5 font-bold align-top">KELAS</td>
                      <td className="py-0.5 text-center font-bold align-top">:</td>
                      <td className="py-0.5 font-bold uppercase align-top">
                        {formatStudentClassForSurat(studentClass?.name)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Paragraf Pengantar Tabel */}
                <p className="text-[13.5px] leading-[1.55] mb-3.5 text-justify">
                  Siswa tersebut di atas adalah benar siswa {schoolNameTitle} Tahun Pelajaran {school.activeAcademicYear || '2026/2027'} dengan nilai rata-rata rapor dari semester I s.d V ( selama 5 semester ) sebagai berikut:
                </p>

                {/* Tabel Rata-Rata Nilai Rapor 5 Semester */}
                <table className="w-full text-[13.5px] border-collapse border-[1.5px] border-black text-black mb-5">
                  <thead>
                    <tr className="bg-slate-100 print:bg-slate-100">
                      <th
                        colSpan={5}
                        className="border border-black px-3 py-2 text-center font-bold uppercase"
                      >
                        RATA-RATA NILAI RAPOR SEMESTER
                      </th>
                    </tr>
                    <tr className="bg-slate-50 print:bg-slate-50">
                      {(['I', 'II', 'III', 'IV', 'V'] as const).map((rom) => (
                        <th
                          key={rom}
                          className="border border-black px-3 py-1.5 text-center font-bold w-1/5"
                        >
                          {rom}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      {fiveSemAverages.map((avg, idx) => (
                        <td
                          key={idx}
                          className="border border-black px-3 py-2.5 text-center font-bold"
                        >
                          {avg !== null ? formatTranscriptDecimal(avg) : '-'}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>

                {/* Paragraf Penutup SNPDB */}
                <p className="text-[13.5px] leading-[1.6] text-justify mb-8">
                  Apabila dikemudian hari data yang di input tidak sesuai dengan data yang sebenarnya, maka kelulusan siswa pada pelaksanaan Seleksi Nasional Peserta Didik Baru (SNPDB) SMA/SMK/MAN/Sekolah Sederajat tahun {snpdbYear} dapat diperbaiki. Demikian Surat Keterangan Nilai Rata-rata ini dibuat untuk dapat dipergunakan dengan sebagaimana mestinya.
                </p>

                {/* Tanda Tangan Kepala Sekolah (Kanan Bawah, Tanpa Stempel) */}
                <div className="mt-8 flex justify-end text-[13.5px] text-black leading-snug">
                  <div className="w-[260px] text-center">
                    <div>
                      {signPlace}, {avgReportSignDateDisplay}
                    </div>
                    <div className="font-bold">
                      Kepala {schoolNameTitle},
                    </div>
                    <div className="h-[68px]" />
                    <div className="font-bold underline decoration-[1.2px] underline-offset-2">
                      {headmasterName}
                    </div>
                    <div>NIP. {headmasterNip}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <BulkPrintWarningModal
        open={showBulkPrintWarning}
        documentLabel={activeTab === 'skl' ? 'SKL Kolektif' : 'Surat Nilai Rata-Rata Rapor Kolektif'}
        totalStudents={filteredStudents.length}
        incompleteItems={incompleteBatchItems}
        onCancel={() => setShowBulkPrintWarning(false)}
        onProceed={() => void executeBatchDownloadPDF()}
      />
    </div>
  );
};
