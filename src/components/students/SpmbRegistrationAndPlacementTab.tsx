import React, { useMemo, useRef, useState } from 'react';
import {
  UserPlus,
  Check,
  Shuffle,
  Users,
  Save,
  Search,
  RotateCcw,
  AlertCircle,
  AlertTriangle,
  Download,
  Upload,
  FileSpreadsheet,
  X
} from 'lucide-react';
import {
  checkStudentIdentityConsistency,
  findDuplicateNisnStudent,
  mergeStudentUpdateFromImport
} from '../../utils/dataValidationHelper';
import {
  downloadSpmbImportTemplate,
  exportSpmbStudentsToExcel,
  parseSpmbStudentExcelFile,
  ParseSpmbResult
} from '../../services/excelService';
import { Classroom, Student, User } from '../../types/erapor';
import { formatDisplayDate } from '../../utils/dateFormat';
import {
  DEFAULT_DIPLOMA_NUMBER,
  calculateStudentAge,
  formatPhysicalMeasure
} from '../../utils/studentAdmissionHelper';
import {
  SPMB_DEFAULT_ENTRY_YEAR,
  UNPLOTTED_CLASS_LABEL,
  computeBalancedRoomAssignment,
  formatGrade7ShortLabel,
  isSpmbCandidateStudent,
  isStudentUnplotted,
  resolveGrade7TargetClassrooms
} from '../../utils/studentPlacementHelper';

interface SpmbRegistrationAndPlacementTabProps {
  classrooms: Classroom[];
  students: Student[];
  currentUser: User;
  onAddStudent?: (student: Student) => void;
  onImportStudents?: (newStudents: Student[]) => void;
  onUpdateExistingStudents?: (updatedStudents: Student[], scopeLabel?: string) => void;
  onBatchAssignClassrooms?: (assignments: { studentId: string; classId: string }[]) => void;
}

interface SpmbFormState {
  nisn: string;
  nis: string;
  nik: string;
  name: string;
  gender: 'L' | 'P';
  religion: Student['religion'];
  pob: string;
  dob: string;
  bodyWeight: string;
  bodyHeight: string;
  familyStatus: string;
  childOrder: string;
  homePhone: string;
  address: string;
  fatherName: string;
  fatherJob: string;
  motherName: string;
  motherJob: string;
  parentPhone: string;
  parentAddress: string;
  guardianName: string;
  guardianJob: string;
  guardianPhone: string;
  guardianAddress: string;
  previousSchool: string;
  acceptedDate: string;
  entryYear: string;
  admissionScore: string;
  classId: string;
  notes: string;
}

const createInitialFormState = (): SpmbFormState => ({
  nisn: '',
  nis: '',
  nik: '',
  name: '',
  gender: 'L',
  religion: 'Islam',
  pob: 'Tanjung Samak',
  dob: '2014-07-15',
  bodyWeight: '',
  bodyHeight: '',
  familyStatus: 'Anak Kandung',
  childOrder: '',
  homePhone: '',
  address: 'Kec. Rangsang, Kab. Kepulauan Meranti',
  fatherName: '',
  fatherJob: '',
  motherName: '',
  motherJob: '',
  parentPhone: '',
  parentAddress: '',
  guardianName: '',
  guardianJob: '',
  guardianPhone: '',
  guardianAddress: '',
  previousSchool: '',
  acceptedDate: '',
  entryYear: SPMB_DEFAULT_ENTRY_YEAR,
  admissionScore: '',
  classId: '',
  notes: ''
});

export const SpmbRegistrationAndPlacementTab: React.FC<SpmbRegistrationAndPlacementTabProps> = ({
  classrooms,
  students,
  currentUser,
  onAddStudent,
  onImportStudents,
  onUpdateExistingStudents,
  onBatchAssignClassrooms
}) => {
  const isAdmin = currentUser.role === 'admin';
  const [form, setForm] = useState<SpmbFormState>(createInitialFormState);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Excel Export / Import state
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const [excelParseResult, setExcelParseResult] = useState<ParseSpmbResult | null>(null);
  const [excelFileName, setExcelFileName] = useState<string>('');
  const [isParsingExcel, setIsParsingExcel] = useState<boolean>(false);
  const [updateExistingOnImport, setUpdateExistingOnImport] = useState<boolean>(false);
  const [excelNotice, setExcelNotice] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Plotting state
  const [maxQuota, setMaxQuota] = useState<number>(32);
  const [sortBy, setSortBy] = useState<'name' | 'score'>('name');
  const [balanceGender, setBalanceGender] = useState<boolean>(true);
  const [showAlreadyPlotted, setShowAlreadyPlotted] = useState<boolean>(true);
  const [searchPlot, setSearchPlot] = useState<string>('');
  const [draftAssignments, setDraftAssignments] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [bulkTargetClassId, setBulkTargetClassId] = useState<string>('');
  const [plotNotice, setPlotNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const targetRooms = useMemo(() => resolveGrade7TargetClassrooms(classrooms), [classrooms]);
  const classNameMap = useMemo(() => new Map(classrooms.map((c) => [c.id, formatGrade7ShortLabel(c)])), [classrooms]);
  const liveAge = useMemo(() => calculateStudentAge(form.dob), [form.dob]);

  const duplicateNisnMatch = useMemo(
    () => findDuplicateNisnStudent(form.nisn, students, classrooms),
    [form.nisn, students, classrooms]
  );

  const identityCheck = useMemo(
    () =>
      checkStudentIdentityConsistency(
        {
          nisn: form.nisn,
          dob: form.dob,
          fatherName: form.fatherName,
          motherName: form.motherName,
          guardianName: form.guardianName
        },
        form.dob
      ),
    [form.nisn, form.dob, form.fatherName, form.motherName, form.guardianName]
  );

  // Existing students in VII-1..VII-3 (excluding SPMB 2027 candidates so we know baseline occupancy if any)
  const spmbStudents = useMemo(() => {
    return students
      .filter((s) => isSpmbCandidateStudent(s, classrooms, SPMB_DEFAULT_ENTRY_YEAR))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'id', { sensitivity: 'base' }));
  }, [students, classrooms]);

  const unplottedSpmbStudents = useMemo(
    () => spmbStudents.filter((s) => isStudentUnplotted(s)),
    [spmbStudents]
  );

  const visiblePlotStudents = useMemo(() => {
    const q = searchPlot.trim().toLowerCase();
    return spmbStudents.filter((s) => {
      if (!showAlreadyPlotted && !isStudentUnplotted(s) && !(s.id in draftAssignments)) {
        return false;
      }
      if (!q) return true;
      return (
        (s.name || '').toLowerCase().includes(q) ||
        (s.nisn || '').toLowerCase().includes(q) ||
        (s.nis || '').toLowerCase().includes(q) ||
        (s.previousSchool || '').toLowerCase().includes(q)
      );
    });
  }, [spmbStudents, showAlreadyPlotted, searchPlot, draftAssignments]);

  // Helper: effective classId for a student (draft overrides saved)
  const getEffectiveClassId = (s: Student): string => {
    if (Object.prototype.hasOwnProperty.call(draftAssignments, s.id)) {
      return draftAssignments[s.id];
    }
    return isStudentUnplotted(s) ? '' : s.classId;
  };

  // Room occupancy counts reflecting live draft changes
  const roomCounts = useMemo(() => {
    const map: Record<string, { total: number; L: number; P: number }> = {};
    targetRooms.forEach((cls) => {
      map[cls.id] = { total: 0, L: 0, P: 0 };
    });
    const spmbIdSet = new Set(spmbStudents.map((s) => s.id));

    // Include existing active Grade VII students already in target rooms outside SPMB list
    students.forEach((s) => {
      if (s.status === 'Lulus' || s.status === 'Mutasi' || s.status === 'Keluar') return;
      if (spmbIdSet.has(s.id)) return;
      if (map[s.classId]) {
        map[s.classId].total += 1;
        map[s.classId][s.gender === 'P' ? 'P' : 'L'] += 1;
      }
    });

    // Add SPMB 2027 students using effective (draft-aware) room
    spmbStudents.forEach((s) => {
      const cid = getEffectiveClassId(s);
      if (cid && map[cid]) {
        map[cid].total += 1;
        map[cid][s.gender === 'P' ? 'P' : 'L'] += 1;
      }
    });

    return map;
  }, [students, spmbStudents, targetRooms, draftAssignments]);

  const draftUnplottedCount = useMemo(() => {
    return spmbStudents.filter((s) => !getEffectiveClassId(s)).length;
  }, [spmbStudents, draftAssignments]);

  const pendingChanges = useMemo(() => {
    return spmbStudents
      .filter((s) => {
        if (!Object.prototype.hasOwnProperty.call(draftAssignments, s.id)) return false;
        const savedVal = isStudentUnplotted(s) ? '' : s.classId;
        return draftAssignments[s.id] !== savedVal;
      })
      .map((s) => ({ studentId: s.id, classId: draftAssignments[s.id] }));
  }, [spmbStudents, draftAssignments]);

  const selectedList = useMemo(
    () => visiblePlotStudents.filter((s) => selectedIds[s.id]),
    [visiblePlotStudents, selectedIds]
  );

  const allVisibleSelected =
    visiblePlotStudents.length > 0 && visiblePlotStudents.every((s) => selectedIds[s.id]);

  const showTempNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 4500);
  };

  const showTempPlotNotice = (type: 'success' | 'error' | 'info', text: string) => {
    setPlotNotice({ type, text });
    window.setTimeout(() => setPlotNotice(null), 5000);
  };

  const handleSubmitRegistration = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      showTempNotice('error', 'Hanya Administrator yang dapat mendaftarkan siswa baru.');
      return;
    }
    const cleanNisn = form.nisn.trim();
    const cleanName = form.name.trim();
    if (!cleanNisn || !cleanName) {
      showTempNotice('error', 'NISN dan Nama Lengkap siswa wajib diisi.');
      return;
    }
    const duplicate = findDuplicateNisnStudent(cleanNisn, students, classrooms);
    if (duplicate) {
      showTempNotice(
        'error',
        `NISN ${cleanNisn} sudah terdaftar atas nama ${duplicate.student.name} (${duplicate.classLabel}). Pendaftaran ganda dicegah.`
      );
      return;
    }

    const parsedScore = form.admissionScore.trim()
      ? parseFloat(form.admissionScore.replace(',', '.'))
      : undefined;

    const studentRecord: Student = {
      id: `std-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      nisn: cleanNisn,
      nis: form.nis.trim() || cleanNisn.slice(-5),
      nik: form.nik.replace(/\D/g, '').slice(0, 16),
      name: cleanName.toUpperCase(),
      gender: form.gender,
      pob: form.pob.trim() || 'Tanjung Samak',
      dob: form.dob || '2014-07-15',
      religion: form.religion,
      bodyWeight: form.bodyWeight.trim(),
      bodyHeight: form.bodyHeight.trim(),
      familyStatus: form.familyStatus.trim(),
      childOrder: form.childOrder.trim(),
      homePhone: form.homePhone.trim(),
      address: form.address.trim() || 'Kec. Rangsang, Kab. Kepulauan Meranti',
      fatherName: form.fatherName.trim() || '-',
      fatherJob: form.fatherJob.trim() || '-',
      motherName: form.motherName.trim() || '-',
      motherJob: form.motherJob.trim() || '-',
      parentPhone: form.parentPhone.trim() || '-',
      parentAddress: form.parentAddress.trim(),
      guardianName: form.guardianName.trim(),
      guardianJob: form.guardianJob.trim(),
      guardianPhone: form.guardianPhone.trim(),
      guardianAddress: form.guardianAddress.trim(),
      previousSchool: form.previousSchool.trim(),
      acceptedClass: 'VII',
      acceptedDate: form.acceptedDate.trim(),
      entryYear: form.entryYear.trim() || SPMB_DEFAULT_ENTRY_YEAR,
      gradeLevel: 'VII',
      admissionScore:
        typeof parsedScore === 'number' && Number.isFinite(parsedScore) ? parsedScore : undefined,
      diplomaNumber: DEFAULT_DIPLOMA_NUMBER,
      notes: form.notes.trim(),
      classId: form.classId, // "" = Belum Diplot
      status: 'Aktif'
    };

    onAddStudent?.(studentRecord);
    setForm(createInitialFormState());
    showTempNotice(
      'success',
      `${studentRecord.name} berhasil disimpan ke master Data Siswa (Tingkat VII · Angkatan ${studentRecord.entryYear} · ${
        studentRecord.classId ? 'Sudah diplot' : UNPLOTTED_CLASS_LABEL
      }).`
    );
  };

  const handleAutoBalance = () => {
    if (!isAdmin) return;
    if (targetRooms.length === 0) {
      showTempPlotNotice('error', 'Rombel Kelas VII (VII-1 s.d. VII-3) belum tersedia di data Rombongan Belajar.');
      return;
    }

    // Distribute all currently unplotted SPMB candidates (or all visible SPMB students if none are unplotted)
    const pool = unplottedSpmbStudents.length > 0 ? unplottedSpmbStudents : spmbStudents;
    if (pool.length === 0) {
      showTempPlotNotice('info', 'Belum ada pendaftar SPMB 2027 untuk dibagi.');
      return;
    }

    const poolIds = new Set(pool.map((s) => s.id));
    const existingCounts: Record<string, { total: number; L: number; P: number }> = {};
    targetRooms.forEach((cls) => {
      existingCounts[cls.id] = { total: 0, L: 0, P: 0 };
    });
    students.forEach((s) => {
      if (s.status === 'Lulus' || s.status === 'Mutasi' || s.status === 'Keluar') return;
      if (poolIds.has(s.id)) return;
      if (existingCounts[s.classId]) {
        existingCounts[s.classId].total += 1;
        existingCounts[s.classId][s.gender === 'P' ? 'P' : 'L'] += 1;
      }
    });

    const res = computeBalancedRoomAssignment(pool, targetRooms, existingCounts, {
      sortBy,
      balanceGender,
      maxQuotaPerRoom: maxQuota
    });

    setDraftAssignments((prev) => ({ ...prev, ...res.assignments }));
    const placedCount = Object.keys(res.assignments).length;
    if (res.unassignedIds.length > 0) {
      showTempPlotNotice(
        'info',
        `Draf terbagi untuk ${placedCount} siswa. ${res.unassignedIds.length} siswa belum kebagian lokal karena kuota ${maxQuota}/lokal sudah penuh. Klik "Terapkan Rombel ke Data Siswa" untuk menyimpan.`
      );
    } else {
      showTempPlotNotice(
        'success',
        `Draf pembagian seimbang selesai untuk ${placedCount} siswa (${
          sortBy === 'score' ? 'urut nilai masuk' : 'urut abjad'
        }${balanceGender ? ' · seimbang L/P' : ''}). Klik "Terapkan Rombel ke Data Siswa" untuk menyimpan.`
      );
    }
  };

  const handleBulkAssign = () => {
    if (!isAdmin || selectedList.length === 0) return;
    setDraftAssignments((prev) => {
      const next = { ...prev };
      selectedList.forEach((s) => {
        next[s.id] = bulkTargetClassId;
      });
      return next;
    });
    setSelectedIds({});
    const roomObj = targetRooms.find((r) => r.id === bulkTargetClassId);
    showTempPlotNotice(
      'info',
      `${selectedList.length} siswa ditandai ke ${roomObj ? formatGrade7ShortLabel(roomObj) : UNPLOTTED_CLASS_LABEL}. Klik "Terapkan Rombel ke Data Siswa" untuk menyimpan.`
    );
  };

  const handleApplyToMaster = () => {
    if (!isAdmin || pendingChanges.length === 0) return;
    onBatchAssignClassrooms?.(pendingChanges);
    setDraftAssignments({});
    setSelectedIds({});
    showTempPlotNotice(
      'success',
      `Berhasil menerapkan penempatan rombel untuk ${pendingChanges.length} siswa langsung ke Data Siswa, Buku Induk, dan daftar kelas VII.`
    );
  };

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds({});
    } else {
      const next: Record<string, boolean> = {};
      visiblePlotStudents.forEach((s) => {
        next[s.id] = true;
      });
      setSelectedIds(next);
    }
  };

  const excelPreviewBreakdown = useMemo(() => {
    if (!excelParseResult) return null;
    const newEntries: typeof excelParseResult.entries = [];
    const existingEntries: {
      entry: (typeof excelParseResult.entries)[number];
      existing: Student;
      classLabel: string;
      updated: Student;
      changesCount: number;
    }[] = [];

    excelParseResult.entries.forEach((entry) => {
      const dup = findDuplicateNisnStudent(entry.student.nisn, students, classrooms);
      if (!dup) {
        newEntries.push(entry);
      } else {
        const merged = mergeStudentUpdateFromImport(dup.student, entry.updatePatch, 'filled_fields');
        existingEntries.push({
          entry,
          existing: dup.student,
          classLabel: dup.classLabel,
          updated: merged.updated,
          changesCount: merged.changes.length
        });
      }
    });

    const updatableCount = existingEntries.filter((e) => e.changesCount > 0).length;
    return { newEntries, existingEntries, updatableCount };
  }, [excelParseResult, students, classrooms]);

  const handleResetExcelImport = () => {
    setExcelParseResult(null);
    setExcelFileName('');
    setUpdateExistingOnImport(false);
    if (excelInputRef.current) excelInputRef.current.value = '';
  };

  const handleSpmbExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isAdmin) {
      setExcelNotice({ type: 'error', text: 'Hanya Administrator yang dapat mengimpor file Excel SPMB.' });
      return;
    }

    setExcelFileName(file.name);
    setIsParsingExcel(true);
    setExcelNotice(null);
    setExcelParseResult(null);
    setUpdateExistingOnImport(false);

    try {
      const parsed = await parseSpmbStudentExcelFile(file, classrooms, SPMB_DEFAULT_ENTRY_YEAR);
      setExcelParseResult(parsed);
      if (parsed.totalRows === 0) {
        setExcelNotice({
          type: 'info',
          text: 'File Excel terbaca, tetapi belum ada baris data calon siswa untuk diimpor.'
        });
      }
    } catch (err: any) {
      setExcelNotice({
        type: 'error',
        text: err?.message || 'Gagal memproses file Excel SPMB.'
      });
    } finally {
      setIsParsingExcel(false);
    }
  };

  const handleApplySpmbExcelImport = () => {
    if (!isAdmin || !excelPreviewBreakdown) return;

    const nowTs = Date.now();
    const newStudents: Student[] = [];
    const updatedStudents: Student[] = [];

    excelPreviewBreakdown.newEntries.forEach((item, idx) => {
      const dupRuntime = findDuplicateNisnStudent(item.student.nisn, students, classrooms);
      if (dupRuntime) return;
      newStudents.push({
        ...item.student,
        id: `std-spmb-${nowTs}-${idx}`
      });
    });

    if (updateExistingOnImport) {
      excelPreviewBreakdown.existingEntries.forEach((item) => {
        if (item.changesCount > 0) {
          updatedStudents.push(item.updated);
        }
      });
    }

    if (newStudents.length === 0 && updatedStudents.length === 0) {
      setExcelNotice({
        type: 'info',
        text: 'Tidak ada data baru atau perubahan yang siap disimpan.'
      });
      return;
    }

    if (newStudents.length > 0) {
      if (onImportStudents) {
        onImportStudents(newStudents);
      } else if (onAddStudent) {
        newStudents.forEach((st) => onAddStudent(st));
      }
    }

    if (updatedStudents.length > 0 && onUpdateExistingStudents) {
      onUpdateExistingStudents(updatedStudents, 'SPMB Excel');
    }

    const parts: string[] = [];
    if (newStudents.length > 0) {
      parts.push(`${newStudents.length} pendaftar baru ditambahkan`);
    }
    if (updatedStudents.length > 0) {
      parts.push(`${updatedStudents.length} data pendaftar existing diperbarui`);
    }

    setExcelNotice({
      type: 'success',
      text: `Impor Excel SPMB selesai: ${parts.join(' dan ')}. Data otomatis masuk daftar Pembagian Lokal & tersinkron ke Cloud.`
    });
    handleResetExcelImport();
  };

  return (
    <div className="space-y-6">
      {/* ==================== PANEL EKSPOR & IMPOR EXCEL SPMB ==================== */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              Ekspor &amp; Impor Excel SPMB {SPMB_DEFAULT_ENTRY_YEAR}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Admin dapat mengisi biodata pendaftar secara offline di Excel menggunakan template resmi, lalu mengimpor sekaligus ke aplikasi (atau ekspor data SPMB yang sudah ada).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => downloadSpmbImportTemplate(classrooms, SPMB_DEFAULT_ENTRY_YEAR)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-slate-600" />
              Unduh Template Excel
            </button>

            <button
              type="button"
              onClick={() =>
                exportSpmbStudentsToExcel(spmbStudents, classrooms, SPMB_DEFAULT_ENTRY_YEAR)
              }
              disabled={spmbStudents.length === 0}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              Ekspor Data SPMB ({spmbStudents.length})
            </button>

            <label
              className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition ${
                isAdmin && !isParsingExcel
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                  : 'bg-slate-200 text-slate-500 cursor-not-allowed'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              {isParsingExcel ? 'Membaca Excel...' : 'Impor Excel SPMB'}
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.xls"
                disabled={!isAdmin || isParsingExcel}
                onChange={handleSpmbExcelFileChange}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {excelNotice && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
              excelNotice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : excelNotice.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-blue-50 border-blue-200 text-blue-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {excelNotice.type === 'success' ? (
                <Check className="w-4 h-4 shrink-0" />
              ) : excelNotice.type === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{excelNotice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setExcelNotice(null)}
              className="text-current opacity-60 hover:opacity-100 cursor-pointer"
              aria-label="Tutup pesan"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {excelParseResult && excelPreviewBreakdown && (
          <div className="border border-slate-200 rounded-lg bg-slate-50/70 p-4 space-y-3 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
              <div>
                <div className="font-bold text-slate-900">
                  Pratinjau Impor: <span className="font-mono text-emerald-700">{excelFileName}</span>
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
                  {excelParseResult.totalRows} baris dibaca ·{' '}
                  <strong className="text-emerald-700">
                    {excelPreviewBreakdown.newEntries.length} siswa baru siap diimpor
                  </strong>
                  {excelPreviewBreakdown.existingEntries.length > 0 && (
                    <>
                      {' '}
                      ·{' '}
                      <strong className="text-amber-700">
                        {excelPreviewBreakdown.existingEntries.length} NISN sudah terdaftar
                      </strong>
                    </>
                  )}
                  {excelParseResult.errors.length > 0 && (
                    <>
                      {' '}
                      ·{' '}
                      <strong className="text-rose-700">
                        {excelParseResult.errors.length} baris ditolak
                      </strong>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetExcelImport}
                  className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleApplySpmbExcelImport}
                  disabled={
                    !isAdmin ||
                    (excelPreviewBreakdown.newEntries.length === 0 &&
                      (!updateExistingOnImport || excelPreviewBreakdown.updatableCount === 0))
                  }
                  className="px-4 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Simpan ke Data Siswa
                </button>
              </div>
            </div>

            {excelPreviewBreakdown.existingEntries.length > 0 && (
              <label className="flex items-start gap-2 px-3 py-2 rounded-md border border-amber-200 bg-amber-50/70 text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateExistingOnImport}
                  onChange={(e) => setUpdateExistingOnImport(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400"
                />
                <span>
                  <strong>Perbarui data pendaftar yang NISN-nya sudah ada</strong> (
                  {excelPreviewBreakdown.updatableCount} siswa memiliki pembaruan kolom; kolom kosong di Excel tidak akan menimpa data yang sudah terisi).
                </span>
              </label>
            )}

            {excelParseResult.errors.length > 0 && (
              <div className="px-3 py-2 rounded-md border border-rose-200 bg-rose-50 text-rose-900 space-y-1 max-h-28 overflow-y-auto">
                <div className="font-bold">Baris Error ({excelParseResult.errors.length}):</div>
                {excelParseResult.errors.map((err, i) => (
                  <div key={i} className="text-[11px]">
                    • {err}
                  </div>
                ))}
              </div>
            )}

            {excelParseResult.warnings.length > 0 && (
              <div className="px-3 py-2 rounded-md border border-amber-200 bg-amber-50 text-amber-900 space-y-1 max-h-28 overflow-y-auto">
                <div className="font-bold">Peringatan Validasi ({excelParseResult.warnings.length}):</div>
                {excelParseResult.warnings.map((w, i) => (
                  <div key={i} className="text-[11px]">
                    • {w}
                  </div>
                ))}
              </div>
            )}

            {excelParseResult.entries.length > 0 && (
              <div className="border border-slate-200 rounded-md bg-white overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 border-b border-slate-200">
                    <tr>
                      <th className="px-2.5 py-2 text-center w-10">Baris</th>
                      <th className="px-2.5 py-2">NISN</th>
                      <th className="px-2.5 py-2">Nama Lengkap</th>
                      <th className="px-2.5 py-2 text-center w-10">JK</th>
                      <th className="px-2.5 py-2">Asal Sekolah</th>
                      <th className="px-2.5 py-2 text-right">Nilai</th>
                      <th className="px-2.5 py-2">Rombel</th>
                      <th className="px-2.5 py-2">Status Impor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {excelParseResult.entries.slice(0, 50).map((entry) => {
                      const existingMatch = excelPreviewBreakdown.existingEntries.find(
                        (e) => e.entry.rowNum === entry.rowNum
                      );
                      const rombelText = entry.student.classId
                        ? classNameMap.get(entry.student.classId) || entry.student.classId
                        : UNPLOTTED_CLASS_LABEL;

                      return (
                        <tr key={entry.rowNum} className="hover:bg-slate-50">
                          <td className="px-2.5 py-1.5 text-center text-slate-500 tabular-nums">
                            {entry.rowNum}
                          </td>
                          <td className="px-2.5 py-1.5 font-mono tabular-nums font-semibold text-slate-800">
                            {entry.student.nisn}
                          </td>
                          <td className="px-2.5 py-1.5 font-bold text-slate-900">{entry.student.name}</td>
                          <td className="px-2.5 py-1.5 text-center">{entry.student.gender}</td>
                          <td className="px-2.5 py-1.5 text-slate-600">
                            {entry.student.previousSchool || '-'}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                            {typeof entry.student.admissionScore === 'number'
                              ? entry.student.admissionScore.toFixed(2)
                              : '-'}
                          </td>
                          <td className="px-2.5 py-1.5 text-slate-700">{rombelText}</td>
                          <td className="px-2.5 py-1.5">
                            {!existingMatch ? (
                              <span className="font-semibold text-emerald-700">Baru · Siap Impor</span>
                            ) : updateExistingOnImport && existingMatch.changesCount > 0 ? (
                              <span className="font-semibold text-blue-700">
                                Perbarui ({existingMatch.changesCount} kolom)
                              </span>
                            ) : (
                              <span className="font-medium text-slate-500">
                                Dilewati (sudah di {existingMatch.classLabel})
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {excelParseResult.entries.length > 50 && (
                  <div className="px-3 py-1.5 text-[11px] text-slate-500 bg-slate-50 border-t border-slate-200">
                    Menampilkan 50 dari {excelParseResult.entries.length} baris valid. Seluruh baris valid akan ikut diproses saat disimpan.
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ==================== BAGIAN 1: FORMULIR PENDAFTARAN SISWA BARU (SPMB 2027) ==================== */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-emerald-600" />
              Formulir Pendaftaran Siswa Baru (Kelas VII · SPMB {SPMB_DEFAULT_ENTRY_YEAR})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Field disamakan penuh dengan master Data Siswa agar tidak kerja 2 kali. Data langsung tersimpan ke master siswa dengan tingkat VII, angkatan {SPMB_DEFAULT_ENTRY_YEAR}, dan status rombel default <strong>{UNPLOTTED_CLASS_LABEL}</strong>.
            </p>
          </div>
          {!isAdmin && (
            <span className="text-xs font-medium text-amber-700 shrink-0">
              Mode baca (khusus Admin)
            </span>
          )}
        </div>

        {notice && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs font-medium flex items-center gap-2 ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {notice.type === 'success' ? (
              <Check className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {duplicateNisnMatch && (
          <div className="px-3.5 py-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-xs font-semibold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>
              NISN {form.nisn.trim()} sudah terdaftar atas nama <strong>{duplicateNisnMatch.student.name}</strong> ({duplicateNisnMatch.classLabel}). Pendaftaran tidak dapat disimpan sebelum NISN diperbaiki.
            </span>
          </div>
        )}

        {(form.nisn.trim() || form.dob || form.fatherName || form.motherName || form.guardianName) &&
          identityCheck.hasWarnings && (
            <div className="px-3.5 py-2.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-[11px] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-bold">Catatan Konsistensi Identitas:</div>
                {identityCheck.warningMessages.map((msg, i) => (
                  <div key={i}>• {msg}</div>
                ))}
              </div>
            </div>
          )}

        <form onSubmit={handleSubmitRegistration} className="space-y-6 text-xs">
          {/* Sub-group A: Identitas & Fisik */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-800 pb-1.5 border-b border-slate-100">
              1. Identitas &amp; Data Fisik Siswa
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  NISN (10 Digit) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={10}
                  value={form.nisn}
                  onChange={(e) => setForm({ ...form, nisn: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                  placeholder="Contoh: 0145678901"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">NIS Lokal Sekolah</label>
                <input
                  type="text"
                  value={form.nis}
                  onChange={(e) => setForm({ ...form, nis: e.target.value })}
                  placeholder="Contoh: 27001"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">NIK Siswa (16 Digit)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={16}
                  value={form.nik}
                  onChange={(e) => setForm({ ...form, nik: e.target.value.replace(/\D/g, '').slice(0, 16) })}
                  placeholder="Opsional"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jenis Kelamin</label>
                <select
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value as 'L' | 'P' })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                >
                  <option value="L">Laki-laki (L)</option>
                  <option value="P">Perempuan (P)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Lengkap Siswa <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Sesuai akta lahir / ijazah SD"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold uppercase focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Agama</label>
                <select
                  value={form.religion}
                  onChange={(e) => setForm({ ...form, religion: e.target.value as Student['religion'] })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                >
                  <option value="Islam">Islam</option>
                  <option value="Kristen">Kristen</option>
                  <option value="Katolik">Katolik</option>
                  <option value="Hindu">Hindu</option>
                  <option value="Buddha">Buddha</option>
                  <option value="Konghucu">Konghucu</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Status dalam Keluarga</label>
                <input
                  type="text"
                  value={form.familyStatus}
                  onChange={(e) => setForm({ ...form, familyStatus: e.target.value })}
                  placeholder="Anak Kandung"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tempat Lahir</label>
                <input
                  type="text"
                  value={form.pob}
                  onChange={(e) => setForm({ ...form, pob: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tanggal Lahir <span className="font-normal text-slate-400">(tgl-bln-thn)</span>
                </label>
                <input
                  type="date"
                  value={form.dob}
                  onChange={(e) => setForm({ ...form, dob: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                  {form.dob ? `${formatDisplayDate(form.dob)} · Umur: ${liveAge !== null ? `${liveAge} tahun` : '-'}` : '-'}
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Berat Badan / BB (kg)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={form.bodyWeight}
                  onChange={(e) => setForm({ ...form, bodyWeight: e.target.value })}
                  placeholder="Contoh: 40"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 tabular-nums focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tinggi Badan / TB (cm)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={form.bodyHeight}
                  onChange={(e) => setForm({ ...form, bodyHeight: e.target.value })}
                  placeholder="Contoh: 145"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 tabular-nums focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Anak Ke-</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.childOrder}
                  onChange={(e) => setForm({ ...form, childOrder: e.target.value })}
                  placeholder="Contoh: 1"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 tabular-nums focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">No. Telepon Rumah</label>
                <input
                  type="text"
                  value={form.homePhone}
                  onChange={(e) => setForm({ ...form, homePhone: e.target.value })}
                  placeholder="Opsional"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 tabular-nums focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Alamat Tinggal Siswa</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Sub-group B: Orang Tua & Wali */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-800 pb-1.5 border-b border-slate-100">
              2. Data Orang Tua / Wali
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Ayah</label>
                <input
                  type="text"
                  value={form.fatherName}
                  onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Pekerjaan Ayah</label>
                <input
                  type="text"
                  value={form.fatherJob}
                  onChange={(e) => setForm({ ...form, fatherJob: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Ibu</label>
                <input
                  type="text"
                  value={form.motherName}
                  onChange={(e) => setForm({ ...form, motherName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Pekerjaan Ibu</label>
                <input
                  type="text"
                  value={form.motherJob}
                  onChange={(e) => setForm({ ...form, motherJob: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">No. HP Orang Tua</label>
                <input
                  type="text"
                  value={form.parentPhone}
                  onChange={(e) => setForm({ ...form, parentPhone: e.target.value })}
                  placeholder="08xx-xxxx-xxxx"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 tabular-nums focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Wali (jika ada)</label>
                <input
                  type="text"
                  value={form.guardianName}
                  onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Pekerjaan Wali</label>
                <input
                  type="text"
                  value={form.guardianJob}
                  onChange={(e) => setForm({ ...form, guardianJob: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">No. HP Wali</label>
                <input
                  type="text"
                  value={form.guardianPhone}
                  onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 tabular-nums focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Sub-group C: Asal Sekolah & Penempatan SPMB */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-800 pb-1.5 border-b border-slate-100">
              3. Asal Sekolah &amp; SPMB {SPMB_DEFAULT_ENTRY_YEAR}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Asal Sekolah (SD / MI)</label>
                <input
                  type="text"
                  value={form.previousSchool}
                  onChange={(e) => setForm({ ...form, previousSchool: e.target.value })}
                  placeholder="Contoh: SD Negeri 01 Tanjung Samak"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nilai Masuk / Seleksi <span className="font-normal text-slate-400">(Opsional)</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={form.admissionScore}
                  onChange={(e) => setForm({ ...form, admissionScore: e.target.value })}
                  placeholder="Contoh: 85.50"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tanggal Diterima / Masuk</label>
                <input
                  type="text"
                  value={form.acceptedDate}
                  onChange={(e) => setForm({ ...form, acceptedDate: e.target.value })}
                  placeholder="Contoh: 12 Juli 2027"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tingkat Masuk</label>
                <input
                  type="text"
                  value="VII"
                  readOnly
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 font-bold"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Angkatan / Tahun Masuk</label>
                <input
                  type="text"
                  value={form.entryYear}
                  onChange={(e) => setForm({ ...form, entryYear: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums font-bold focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Penempatan Rombel</label>
                <select
                  value={form.classId}
                  onChange={(e) => setForm({ ...form, classId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">{UNPLOTTED_CLASS_LABEL} (Default SPMB)</option>
                  {targetRooms.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {formatGrade7ShortLabel(cls)} ({cls.name})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Keterangan Singkat</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Opsional"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setForm(createInitialFormState())}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Form
            </button>
            <button
              type="submit"
              disabled={!isAdmin || Boolean(duplicateNisnMatch)}
              className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Simpan Pendaftar ke Data Siswa
            </button>
          </div>
        </form>
      </section>

      {/* ==================== BAGIAN 2: PEMBAGIAN LOKAL KELAS VII (VII-1 s.d. VII-3) ==================== */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" />
                Pembagian Lokal Kelas VII (VII-1 s.d. VII-3)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {spmbStudents.length} pendaftar SPMB {SPMB_DEFAULT_ENTRY_YEAR} · {draftUnplottedCount} belum diplot
                {pendingChanges.length > 0 ? ` · ${pendingChanges.length} perubahan draf menunggu diterapkan` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAutoBalance}
                disabled={!isAdmin || spmbStudents.length === 0}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Shuffle className="w-3.5 h-3.5 text-blue-600" />
                Bagi Otomatis Seimbang
              </button>

              {pendingChanges.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraftAssignments({})}
                  className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                >
                  Batalkan Draf
                </button>
              )}

              <button
                type="button"
                onClick={handleApplyToMaster}
                disabled={!isAdmin || pendingChanges.length === 0}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                Terapkan Rombel ke Data Siswa{pendingChanges.length > 0 ? ` (${pendingChanges.length})` : ''}
              </button>
            </div>
          </div>

          {/* Room occupancy indicators (flat hairline row, tabular numerals) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
            <div className="border border-slate-200 rounded-lg px-3.5 py-2.5 bg-slate-50">
              <div className="text-[11px] font-semibold text-slate-500">{UNPLOTTED_CLASS_LABEL}</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">{draftUnplottedCount}</div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                L: {spmbStudents.filter((s) => !getEffectiveClassId(s) && s.gender !== 'P').length} · P:{' '}
                {spmbStudents.filter((s) => !getEffectiveClassId(s) && s.gender === 'P').length}
              </div>
            </div>

            {targetRooms.map((cls) => {
              const cnt = roomCounts[cls.id] || { total: 0, L: 0, P: 0 };
              const isOver = cnt.total > maxQuota;
              const isFull = cnt.total === maxQuota;
              return (
                <div
                  key={cls.id}
                  className={`border rounded-lg px-3.5 py-2.5 ${
                    isOver
                      ? 'border-rose-300 bg-rose-50/60'
                      : isFull
                      ? 'border-amber-300 bg-amber-50/60'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="text-[11px] font-semibold text-slate-600">
                    {formatGrade7ShortLabel(cls)} · {cls.name}
                  </div>
                  <div className={`text-lg font-bold tabular-nums mt-0.5 ${isOver ? 'text-rose-700' : 'text-slate-900'}`}>
                    {cnt.total}/{maxQuota}
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    L: {cnt.L} · P: {cnt.P}
                    {isOver ? ' · Melebihi kuota' : ''}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Controls row */}
          <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
            <div className="relative min-w-[200px] flex-1 sm:flex-none">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchPlot}
                onChange={(e) => setSearchPlot(e.target.value)}
                placeholder="Cari pendaftar, NISN, asal sekolah..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-600">Kuota/Lokal:</span>
              <input
                type="number"
                min={1}
                max={60}
                value={maxQuota}
                onChange={(e) => setMaxQuota(Math.max(1, Math.min(60, parseInt(e.target.value, 10) || 32)))}
                className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 text-center font-mono tabular-nums"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-600">Urutan Bagi:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'name' | 'score')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-medium"
              >
                <option value="name">Abjad (A–Z)</option>
                <option value="score">Nilai Masuk (Tertinggi)</option>
              </select>
            </div>

            <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={balanceGender}
                onChange={(e) => setBalanceGender(e.target.checked)}
                className="rounded border-slate-300"
              />
              Seimbangkan L/P
            </label>

            <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showAlreadyPlotted}
                onChange={(e) => setShowAlreadyPlotted(e.target.checked)}
                className="rounded border-slate-300"
              />
              Tampilkan yg sudah diplot
            </label>
          </div>

          {/* Bulk assign bar */}
          {isAdmin && selectedList.length > 0 && (
            <div className="flex flex-wrap items-center gap-2.5 px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <span className="font-bold text-slate-800 tabular-nums">
                {selectedList.length} siswa dipilih:
              </span>
              <select
                value={bulkTargetClassId}
                onChange={(e) => setBulkTargetClassId(e.target.value)}
                className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white font-semibold"
              >
                <option value="">{UNPLOTTED_CLASS_LABEL}</option>
                {targetRooms.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {formatGrade7ShortLabel(cls)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleBulkAssign}
                className="px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
              >
                Plot Massal ke Lokal
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds({})}
                className="px-2 py-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Batal Pilih
              </button>
            </div>
          )}

          {plotNotice && (
            <div
              className={`px-3.5 py-2 rounded-lg border text-xs font-medium flex items-center gap-2 ${
                plotNotice.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : plotNotice.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-blue-50 border-blue-200 text-blue-800'
              }`}
            >
              <span>{plotNotice.text}</span>
            </div>
          )}
        </div>

        {/* Plotting Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                {isAdmin && (
                  <th className="px-3 py-2.5 text-center w-10">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAll}
                      aria-label="Pilih semua siswa"
                      className="rounded border-slate-300"
                    />
                  </th>
                )}
                <th className="px-3 py-2.5 text-center w-10">No</th>
                <th className="px-3 py-2.5">NISN / NIS</th>
                <th className="px-3 py-2.5">Nama Lengkap Siswa</th>
                <th className="px-3 py-2.5 text-center w-12">JK</th>
                <th className="px-3 py-2.5">Umur / BB·TB</th>
                <th className="px-3 py-2.5">Asal Sekolah</th>
                <th className="px-3 py-2.5 text-right w-24">Nilai Masuk</th>
                <th className="px-3 py-2.5 text-center w-20">Angkatan</th>
                <th className="px-3 py-2.5 w-44">Plot Lokal (VII-1 s.d. VII-3)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visiblePlotStudents.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 10 : 9} className="px-4 py-10 text-center text-slate-400">
                    Belum ada pendaftar SPMB {SPMB_DEFAULT_ENTRY_YEAR} yang belum diplot. Tambahkan siswa melalui formulir di atas.
                  </td>
                </tr>
              ) : (
                visiblePlotStudents.map((std, idx) => {
                  const savedVal = isStudentUnplotted(std) ? '' : std.classId;
                  const effectiveVal = getEffectiveClassId(std);
                  const isDirty = effectiveVal !== savedVal;
                  const age = calculateStudentAge(std.dob);

                  return (
                    <tr
                      key={std.id}
                      className={`transition ${
                        isDirty ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      {isAdmin && (
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedIds[std.id])}
                            onChange={(e) =>
                              setSelectedIds((prev) => ({
                                ...prev,
                                [std.id]: e.target.checked
                              }))
                            }
                            className="rounded border-slate-300"
                          />
                        </td>
                      )}
                      <td className="px-3 py-2.5 text-center text-slate-500 tabular-nums">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-mono tabular-nums">
                        <div className="font-bold text-slate-800">{std.nisn}</div>
                        <div className="text-[11px] text-slate-500">NIS: {std.nis || '-'}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">{std.name}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {formatDisplayDate(std.dob)}
                          {isDirty ? ' · Draf diubah' : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center font-semibold text-slate-700">
                        {std.gender}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 tabular-nums whitespace-nowrap">
                        {age !== null ? `${age} thn` : '-'} · {formatPhysicalMeasure(std.bodyWeight, 'kg')} /{' '}
                        {formatPhysicalMeasure(std.bodyHeight, 'cm')}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{std.previousSchool || '-'}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800">
                        {typeof std.admissionScore === 'number' && Number.isFinite(std.admissionScore)
                          ? std.admissionScore.toFixed(2)
                          : '-'}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-700">
                        {std.entryYear || SPMB_DEFAULT_ENTRY_YEAR}
                      </td>
                      <td className="px-3 py-2.5">
                        <select
                          value={effectiveVal}
                          disabled={!isAdmin}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setDraftAssignments((prev) => ({ ...prev, [std.id]: nextVal }));
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-md border font-semibold text-xs bg-white ${
                            isDirty
                              ? 'border-blue-400 text-blue-900'
                              : effectiveVal
                              ? 'border-slate-300 text-slate-800'
                              : 'border-amber-300 text-amber-800'
                          }`}
                        >
                          <option value="">{UNPLOTTED_CLASS_LABEL}</option>
                          {targetRooms.map((cls) => (
                            <option key={cls.id} value={cls.id}>
                              {formatGrade7ShortLabel(cls)}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
