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
  AlertCircle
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
  exportSemester1to6Excel,
  exportUsScoresToExcel,
  parseSemester1to6ExcelFile,
  parseUsScoresExcelFile
} from '../services/excelService';

interface PengolahanNilaiUsViewProps {
  school: SchoolProfile;
  students: Student[];
  classrooms: Classroom[];
  subjects: Subject[];
  scores: AssessmentScore[];
  currentUser: User;
  onSaveScores: (newScores: AssessmentScore[]) => void;
  onSaveStudentUsScores: (updates: Array<{ studentId: string; usScores: Record<string, number> }>) => void;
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
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(() => {
    return officialSubjects[0]?.id || canonicalSubjectList[0]?.subjectId || '';
  });
  const [usSubjectFilter, setUsSubjectFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  // Editable S1-S6 buffer for [studentId] -> [s1..s6] for currently selected subject
  const [s16Draft, setS16Draft] = useState<Record<string, (number | null)[]>>({});
  // Editable US buffer: [studentId] -> { [subjectId]: number | undefined }
  const [usDraft, setUsDraft] = useState<Record<string, Record<string, number | undefined>>>({});

  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const s16FileInputRef = useRef<HTMLInputElement | null>(null);
  const usFileInputRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    if (!selectedSubjectId && officialSubjects.length > 0) {
      setSelectedSubjectId(officialSubjects[0].id);
    }
  }, [officialSubjects, selectedSubjectId]);

  const selectedClassroom = useMemo(
    () => classrooms.find((c) => c.id === selectedClassId),
    [classrooms, selectedClassId]
  );

  const selectedSubject = useMemo(
    () =>
      officialSubjects.find((s) => s.id === selectedSubjectId) ||
      subjects.find((s) => s.id === selectedSubjectId) ||
      officialSubjects[0],
    [officialSubjects, subjects, selectedSubjectId]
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

  // Populate S1-S6 draft whenever classStudents, selectedSubjectId, or scores change
  useEffect(() => {
    if (!selectedSubject) return;
    const nextDraft: Record<string, (number | null)[]> = {};
    classStudents.forEach((std) => {
      const stdClass = classrooms.find((c) => c.id === std.classId);
      const arr: (number | null)[] = [null, null, null, null, null, null];
      scores
        .filter(
          (sc) =>
            sc.studentId === std.id &&
            sc.subjectId === selectedSubject.id &&
            hasEnteredNumericScore(sc)
        )
        .forEach((sc) => {
          const idx = getSemesterIndexForAssessmentScore(
            sc,
            classrooms,
            stdClass,
            school.activeAcademicYear
          );
          const val = sc.manualFinalScore ?? sc.finalScore;
          if (idx !== null && idx >= 0 && idx < 6 && typeof val === 'number' && Number.isFinite(val)) {
            arr[idx] = val;
          }
        });
      nextDraft[std.id] = arr;
    });
    setS16Draft(nextDraft);
  }, [classStudents, selectedSubject, scores, classrooms, school.activeAcademicYear]);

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

  // Handlers for S1-S6 Tab
  const handleS16CellChange = (studentId: string, semIdx: number, raw: string) => {
    const cleaned = raw.trim().replace(',', '.');
    const parsed = cleaned === '' ? null : Number(cleaned);
    const val =
      parsed === null || !Number.isFinite(parsed)
        ? null
        : Math.min(100, Math.max(0, roundToTwoDecimals(parsed)));
    setS16Draft((prev) => {
      const arr = prev[studentId] ? [...prev[studentId]] : [null, null, null, null, null, null];
      arr[semIdx] = val;
      return { ...prev, [studentId]: arr };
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
    if (!selectedSubject) return;
    const toSave: AssessmentScore[] = [];

    classStudents.forEach((std) => {
      const stdClass = classrooms.find((c) => c.id === std.classId) || selectedClassroom;
      const gradeNum = parseInt(stdClass?.gradeLevel || '7', 10);
      const sectionSuffix = stdClass?.name.split('.')[1];
      const semDefs = getSemesterDefinitionsForGrade(gradeNum);
      const arr = s16Draft[std.id] || [];

      arr.forEach((scoreVal, sIdx) => {
        if (scoreVal !== null && scoreVal > 0) {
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

          const existing = scores.find(
            (s) =>
              s.studentId === std.id &&
              s.subjectId === selectedSubject.id &&
              s.semester === semDef.semester &&
              (s.academicYear === semDef.academicYear ||
                classrooms.find((c) => c.id === s.classId)?.gradeLevel === semDef.gradeLevel)
          );

          const predicate =
            scoreVal >= 90 ? 'A' : scoreVal >= 80 ? 'B' : scoreVal >= 70 ? 'C' : 'D';

          toSave.push({
            id:
              existing?.id ||
              `sc-${std.id}-${selectedSubject.id}-${semDef.academicYear.replace(/\//g, '-')}-${semDef.semester}`,
            studentId: std.id,
            studentName: std.name,
            subjectId: selectedSubject.id,
            subjectName: selectedSubject.name,
            classId: targetClass?.id || std.classId,
            className: targetClass?.name || stdClass?.name || '-',
            academicYear: semDef.academicYear,
            semester: semDef.semester,
            finalScore: scoreVal,
            manualFinalScore: scoreVal,
            sumatifAkhirSemester: scoreVal,
            predicate,
            formatifScores: existing?.formatifScores || {},
            sumatifMateriScores: existing?.sumatifMateriScores || {},
            highestCompetenceDesc:
              existing?.highestCompetenceDesc ||
              'Menunjukkan penguasaan kompetensi belajar yang sangat baik.',
            lowestCompetenceDesc: existing?.lowestCompetenceDesc || '',
            updatedAt: new Date().toISOString()
          });
        }
      });
    });

    if (toSave.length === 0) {
      showToast('error', 'Belum ada nilai S1–S6 yang diisi untuk disimpan.');
      return;
    }

    onSaveScores(toSave);
    showToast(
      'success',
      `Berhasil menyimpan ${toSave.length} entri nilai Semester 1–6 (${selectedSubject.name}) ke Buku Induk & Transkrip!`
    );
  };

  const handleExportS16Excel = () => {
    if (!selectedSubject) return;
    exportSemester1to6Excel(
      classStudents,
      selectedClassroom,
      selectedSubject,
      scores,
      classrooms,
      school.activeAcademicYear
    );
  };

  const handleImportS16Excel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const result = await parseSemester1to6ExcelFile(file, classStudents);
      setS16Draft((prev) => {
        const next = { ...prev };
        Object.entries(result.updates).forEach(([stdId, arr]) => {
          const cur = next[stdId] ? [...next[stdId]] : [null, null, null, null, null, null];
          arr.forEach((val, idx) => {
            if (val !== null) cur[idx] = val;
          });
          next[stdId] = cur;
        });
        return next;
      });
      showToast(
        'success',
        `Impor Excel S1–S6 selesai: ${result.updatedCellCount} nilai untuk ${result.matchedStudentCount} siswa dimuat. Klik "Simpan Nilai S1–S6" untuk menyimpan ke database.${
          result.errors.length > 0 ? ` (${result.errors.length} catatan dilewati)` : ''
        }`
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal mengimpor file Excel Nilai S1–S6.');
    }
  };

  // Handlers for Tab US (Ujian Sekolah)
  const handleUsCellChange = (studentId: string, subjectId: string, raw: string) => {
    const cleaned = raw.trim().replace(',', '.');
    const parsed = cleaned === '' ? undefined : Number(cleaned);
    const val =
      parsed === undefined || !Number.isFinite(parsed)
        ? undefined
        : Math.min(100, Math.max(0, roundToTwoDecimals(parsed)));
    setUsDraft((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {}),
        [subjectId]: val
      }
    }));
  };

  const handleSaveUsScores = () => {
    const payload = classStudents.map((std) => {
      const merged: Record<string, number> = { ...(std.usScores || {}) };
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
      return {
        studentId: std.id,
        usScores: merged
      };
    });

    onSaveStudentUsScores(payload);
    showToast(
      'success',
      `Berhasil menyimpan Nilai Ujian Sekolah (US) untuk ${payload.length} siswa ke Buku Induk & Transkrip Nilai!`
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
      showToast(
        'success',
        `Impor Excel Nilai US selesai: ${result.updatedCellCount} nilai untuk ${result.matchedStudentCount} siswa dimuat. Klik "Simpan Nilai US ke Buku Induk" untuk menyimpan permanen.${
          result.errors.length > 0 ? ` (${result.errors.length} catatan dilewati)` : ''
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
            <>
              <button
                type="button"
                onClick={() => onNavigate('transkrip-nilai')}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center gap-1.5 transition"
              >
                <FileSpreadsheet className="w-4 h-4 text-blue-600" />
                Pratinjau Transkrip Nilai
              </button>
              <button
                type="button"
                onClick={() => onNavigate('pengaturan-aplikasi')}
                className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold text-xs flex items-center gap-1.5 transition"
              >
                <Settings className="w-4 h-4" />
                Atur Rumus Kelulusan
              </button>
            </>
          )}
        </div>
      </div>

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
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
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
            <div className="flex items-center gap-1.5 min-w-[240px]">
              <span className="font-semibold text-slate-600">Mata Pelajaran:</span>
              <select
                value={selectedSubject?.id || ''}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 font-bold bg-white text-slate-800 focus:ring-2 focus:ring-blue-500 flex-1"
              >
                {officialSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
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

          <div className="relative min-w-[190px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari Nama / NISN..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
            />
          </div>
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
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5 text-blue-600" />
                Ekspor Excel S1–S6
              </button>
              <button
                type="button"
                onClick={() => s16FileInputRef.current?.click()}
                className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold flex items-center gap-1.5 transition"
              >
                <Upload className="w-3.5 h-3.5" />
                Impor Excel S1–S6
              </button>
              <button
                type="button"
                onClick={handleSaveS16}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 shadow-xs transition"
              >
                <Save className="w-4 h-4" />
                Simpan Nilai S1–S6 ke Buku Induk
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

      {/* TAB 1 CONTENT: S1 - S6 INPUT GRID */}
      {activeTab === 's1_s6' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-bold text-slate-800">
              Daftar Nilai Semester 1 – Semester 6 • {selectedSubject?.name || '-'} ({selectedClassroom?.name || 'Semua Kelas'})
            </div>
            <div className="text-slate-500">
              Menampilkan <strong>{classStudents.length}</strong> peserta didik
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 text-slate-800 font-extrabold border-b-2 border-slate-300">
                <tr>
                  <th className="px-3 py-2.5 text-center w-10 border-r border-slate-200" rowSpan={2}>No</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 w-32" rowSpan={2}>NIS / NISN</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 min-w-[200px]" rowSpan={2}>Nama Peserta Didik</th>
                  <th className="px-2 py-1.5 text-center border-r border-slate-200 bg-slate-50" colSpan={2}>Kelas VII</th>
                  <th className="px-2 py-1.5 text-center border-r border-slate-200 bg-slate-50" colSpan={2}>Kelas VIII</th>
                  <th className="px-2 py-1.5 text-center border-r border-slate-200 bg-slate-50" colSpan={2}>Kelas IX</th>
                  <th className="px-3 py-2.5 text-center w-24 bg-blue-50 text-blue-900" rowSpan={2}>Rerata S1–S6</th>
                </tr>
                <tr className="border-t border-slate-200 text-[11px] font-bold text-slate-600 bg-slate-50">
                  <th className="px-2 py-1.5 text-center border-r border-slate-200 w-20">Sm 1</th>
                  <th className="px-2 py-1.5 text-center border-r border-slate-200 w-20">Sm 2</th>
                  <th className="px-2 py-1.5 text-center border-r border-slate-200 w-20">Sm 3</th>
                  <th className="px-2 py-1.5 text-center border-r border-slate-200 w-20">Sm 4</th>
                  <th className="px-2 py-1.5 text-center border-r border-slate-200 w-20">Sm 5</th>
                  <th className="px-2 py-1.5 text-center border-r border-slate-200 w-20">Sm 6</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {classStudents.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-slate-400 italic">
                      Tidak ada peserta didik pada filter kelas / pencarian ini.
                    </td>
                  </tr>
                ) : (
                  classStudents.map((std, idx) => {
                    const arr = s16Draft[std.id] || [null, null, null, null, null, null];
                    const valid = arr.filter((v): v is number => v !== null && v > 0);
                    const avg =
                      valid.length > 0
                        ? roundToTwoDecimals(valid.reduce((a, b) => a + b, 0) / valid.length)
                        : null;
                    const clsName = classrooms.find((c) => c.id === std.classId)?.name || '-';

                    return (
                      <tr key={std.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 text-center text-slate-500 font-semibold border-r border-slate-200">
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
                        {arr.map((val, sIdx) => (
                          <td key={sIdx} className="px-1.5 py-1.5 text-center border-r border-slate-200">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.01"
                              value={val !== null ? val : ''}
                              onChange={(e) => handleS16CellChange(std.id, sIdx, e.target.value)}
                              placeholder="-"
                              className="w-16 px-1.5 py-1 rounded border border-slate-300 text-center font-mono text-xs bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                            />
                          </td>
                        ))}
                        <td className="px-3 py-2 text-center font-black text-blue-700 bg-blue-50/40">
                          {formatTranscriptDecimal(avg)}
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
                    <th className="px-2.5 py-2.5 text-center bg-blue-50 text-blue-900 min-w-[92px]">
                      Rerata Transkrip
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {classStudents.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="px-4 py-10 text-center text-slate-400 italic">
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
                          <td className="px-2.5 py-2 text-center font-black text-blue-700 bg-blue-50/40">
                            {formatTranscriptDecimal(comp.averageScore)}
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
