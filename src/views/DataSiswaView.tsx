import React, { useState, useMemo, useEffect } from 'react';
import { Student, Classroom, User, SchoolProfile } from '../types/erapor';
import {
  GraduationCap,
  Plus,
  Search,
  Filter,
  Download,
  Upload,
  Edit,
  Trash2,
  X,
  User as UserIcon,
  Users,
  History,
  Camera,
  AlertTriangle,
  BarChart3
} from 'lucide-react';
import {
  checkStudentIdentityConsistency,
  findDuplicateNisnStudent
} from '../utils/dataValidationHelper';
import { exportStudentsToExcel } from '../services/excelService';
import { SecurityAccessDenied } from '../components/SecurityAccessDenied';
import { sortClassrooms, parseClassroomRank } from '../utils/classroomSort';
import { formatDisplayDate, normalizeDateToIso } from '../utils/dateFormat';
import {
  DEFAULT_DIPLOMA_NUMBER,
  DEFAULT_GRADE_9_ENTRY_YEAR,
  calculateStudentAge,
  formatPhysicalMeasure,
  resolveStudentAcceptedClass,
  resolveStudentEntryYear
} from '../utils/studentAdmissionHelper';
import {
  formatClassLabelOrUnplotted,
  isStudentUnplotted,
  UNPLOTTED_CLASS_LABEL
} from '../utils/studentPlacementHelper';
import { StudentAgeRecapSection } from '../components/students/StudentAgeRecapSection';

interface DataSiswaViewProps {
  students: Student[];
  classrooms: Classroom[];
  school?: Partial<SchoolProfile> | null;
  onSaveStudent: (student: Student) => void;
  onDeleteStudent: (studentId: string) => void;
  onNavigateToImport: () => void;
  currentUser: User;
}

type StudentFormTab = 'identitas' | 'orangtua' | 'riwayat';

const MAX_STUDENT_PHOTO_DATA_URL_CHARS = 15500; // ~11.5 KB binary JPEG (~15 KB total string -> <= 4 Firestore read units)

const renderResizedJpeg = (
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  quality: number
): string | null => {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const scale = Math.max(targetW / img.width, targetH / img.height);
  const drawW = img.width * scale;
  const drawH = img.height * scale;
  const dx = (targetW - drawW) / 2;
  const dy = (targetH - drawH) / 2;
  ctx.drawImage(img, dx, dy, drawW, drawH);
  return canvas.toDataURL('image/jpeg', quality);
};

const compressImageFileToDataUrl = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const fallbackRaw = String(reader.result || '');
        const qualities = [0.72, 0.62, 0.54, 0.46];
        let best = '';
        for (const q of qualities) {
          const candidate = renderResizedJpeg(img, 210, 280, q);
          if (!candidate) {
            resolve(fallbackRaw);
            return;
          }
          best = candidate;
          if (candidate.length <= MAX_STUDENT_PHOTO_DATA_URL_CHARS) {
            resolve(candidate);
            return;
          }
        }
        const compactCandidate = renderResizedJpeg(img, 180, 240, 0.52);
        resolve(compactCandidate && compactCandidate.length < best.length ? compactCandidate : best);
      };
      img.onerror = () => reject(new Error('File gambar tidak valid.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
};

export const DataSiswaView: React.FC<DataSiswaViewProps> = ({
  students,
  classrooms,
  school,
  onSaveStudent,
  onDeleteStudent,
  onNavigateToImport,
  currentUser
}) => {
  const isAdmin = currentUser.role === 'admin';
  const isWaliKelas = currentUser.role === 'walikelas';
  const authorizedClassId = currentUser.classId || '';
  const authorizedClass = classrooms.find((c) => c.id === authorizedClassId);
  const canShowActionColumn = isAdmin || (isWaliKelas && Boolean(authorizedClassId));
  const canEditStudent = (std: Student) =>
    isAdmin || (isWaliKelas && Boolean(authorizedClassId) && std.classId === authorizedClassId);

  const [viewMode, setViewMode] = useState<'list' | 'age_recap'>('list');
  const [search, setSearch] = useState('');
  const [filterClass, setFilterClass] = useState<string>(
    isWaliKelas ? authorizedClassId || '__unassigned__' : 'all'
  );
  const [filterGender, setFilterGender] = useState<string>('all');
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [originalRawDob, setOriginalRawDob] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<StudentFormTab>('identitas');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [formValidationError, setFormValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (isWaliKelas) {
      setFilterClass(authorizedClassId || '__unassigned__');
    } else if (filterClass === '__unassigned__') {
      setFilterClass('all');
    }
  }, [isWaliKelas, authorizedClassId]);

  const isUnauthorized =
    isWaliKelas && (!authorizedClassId || filterClass !== authorizedClassId);
  const attemptedClass =
    isUnauthorized && filterClass !== '__unassigned__'
      ? classrooms.find((c) => c.id === filterClass)
      : null;

  if (isUnauthorized) {
    return (
      <SecurityAccessDenied
        currentUser={currentUser}
        authorizedClassroom={authorizedClass}
        targetClassroom={attemptedClass}
        customMessage={
          !authorizedClassId
            ? 'Akun Wali Kelas Anda belum ditautkan ke rombel manapun. Hubungi Administrator untuk menautkan kelas perwalian.'
            : undefined
        }
        onResetToAuthorizedClass={
          authorizedClassId ? () => setFilterClass(authorizedClassId) : undefined
        }
      />
    );
  }

  const sortedAllClassrooms = sortClassrooms(classrooms);
  const visibleClassrooms = isWaliKelas
    ? sortedAllClassrooms.filter((c) => c.id === currentUser.classId)
    : sortedAllClassrooms;
  const classMap = new Map(classrooms.map((c) => [c.id, c.name]));

  const filteredStudents = useMemo(() => {
    const raw = students.filter((s) => {
      const q = search.toLowerCase();
      const matchesSearch =
        s.name.toLowerCase().includes(q) ||
        s.nisn.includes(search) ||
        s.nis.includes(search) ||
        (s.nik || '').includes(search);
      const matchesClass =
        filterClass === 'all'
          ? true
          : filterClass === '__unplotted__'
          ? isStudentUnplotted(s)
          : s.classId === filterClass;
      const matchesGender = filterGender === 'all' || s.gender === filterGender;
      return matchesSearch && matchesClass && matchesGender;
    });

    return [...raw].sort((a, b) => {
      const aUnp = isStudentUnplotted(a);
      const bUnp = isStudentUnplotted(b);
      if (aUnp !== bUnp) return aUnp ? 1 : -1;
      const clsA = classrooms.find((c) => c.id === a.classId);
      const clsB = classrooms.find((c) => c.id === b.classId);
      const rankA = parseClassroomRank(clsA);
      const rankB = parseClassroomRank(clsB);
      if (rankA.grade !== rankB.grade) return rankA.grade - rankB.grade;
      if (rankA.section !== rankB.section) return rankA.section - rankB.section;
      return (a.name || '').trim().localeCompare((b.name || '').trim(), 'id', { sensitivity: 'base' });
    });
  }, [students, search, filterClass, filterGender, classrooms]);

  const handleOpenAdd = () => {
    const defaultCls = classrooms[0];
    const defaultRank = parseClassroomRank(defaultCls);
    setEditingStudent({
      id: `std-${Date.now()}`,
      nis: String(Math.floor(24000 + Math.random() * 900)),
      nisn: String(Math.floor(1000000000 + Math.random() * 900000000)),
      nik: '',
      name: '',
      gender: 'L',
      pob: 'Tanjung Samak',
      dob: '2011-01-01',
      religion: 'Islam',
      address: '',
      homePhone: '',
      familyStatus: 'Anak Kandung',
      childOrder: '',
      bodyWeight: '',
      bodyHeight: '',
      fatherName: '',
      motherName: '',
      fatherJob: '',
      motherJob: '',
      parentAddress: '',
      parentPhone: '',
      guardianName: '',
      guardianJob: '',
      guardianPhone: '',
      guardianAddress: '',
      previousSchool: '',
      acceptedClass: 'VII',
      acceptedDate: '',
      entryYear: defaultRank.grade === 9 ? DEFAULT_GRADE_9_ENTRY_YEAR : '',
      exitDate: '',
      diplomaNumber: DEFAULT_DIPLOMA_NUMBER,
      graduationDate: '',
      notes: '',
      photoUrl: '',
      classId: defaultCls?.id || 'cls-vii-1',
      status: 'Aktif'
    });
    setOriginalRawDob('');
    setPhotoError('');
    setFormValidationError(null);
    setActiveTab('identitas');
    setIsEditMode(false);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (s: Student) => {
    if (!canEditStudent(s)) return;
    const normalizedDob = normalizeDateToIso(s.dob);
    const cls = classrooms.find((c) => c.id === s.classId);
    setOriginalRawDob(s.dob || '');
    setEditingStudent({
      ...s,
      nik: s.nik ?? '',
      dob: normalizedDob,
      familyStatus: s.familyStatus ?? '',
      childOrder: s.childOrder ?? '',
      bodyWeight: s.bodyWeight ?? '',
      bodyHeight: s.bodyHeight ?? '',
      homePhone: s.homePhone ?? '',
      motherJob: s.motherJob ?? '',
      parentAddress: s.parentAddress ?? '',
      guardianName: s.guardianName ?? '',
      guardianJob: s.guardianJob ?? '',
      guardianPhone: s.guardianPhone ?? '',
      guardianAddress: s.guardianAddress ?? '',
      previousSchool: s.previousSchool ?? '',
      acceptedClass: s.acceptedClass || resolveStudentAcceptedClass(s, cls),
      acceptedDate: s.acceptedDate ?? '',
      entryYear: s.entryYear || resolveStudentEntryYear(s, cls),
      exitDate: s.exitDate ?? '',
      diplomaNumber: s.diplomaNumber?.trim() ? s.diplomaNumber : DEFAULT_DIPLOMA_NUMBER,
      graduationDate: s.graduationDate ?? '',
      notes: s.notes ?? '',
      photoUrl: s.photoUrl ?? ''
    });
    setPhotoError('');
    setFormValidationError(null);
    setActiveTab('identitas');
    setIsEditMode(true);
    setIsModalOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingStudent) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Pilih file gambar (JPG/PNG).');
      return;
    }
    try {
      setPhotoError('');
      const dataUrl = await compressImageFileToDataUrl(file);
      setEditingStudent({ ...editingStudent, photoUrl: dataUrl });
    } catch (err: any) {
      setPhotoError(err?.message || 'Gagal memuat foto.');
    }
  };

  const duplicateNisnMatch = useMemo(() => {
    if (!editingStudent) return null;
    return findDuplicateNisnStudent(
      editingStudent.nisn,
      students,
      classrooms,
      isEditMode ? editingStudent.id : undefined
    );
  }, [editingStudent, students, classrooms, isEditMode]);

  const identityCheck = useMemo(() => {
    if (!editingStudent) return null;
    return checkStudentIdentityConsistency(
      editingStudent,
      editingStudent.dob || originalRawDob
    );
  }, [editingStudent, originalRawDob]);

  const handleModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    const cleanNisn = (editingStudent.nisn || '').replace(/\s+/g, '').trim();
    const dup = findDuplicateNisnStudent(
      cleanNisn,
      students,
      classrooms,
      isEditMode ? editingStudent.id : undefined
    );
    if (dup) {
      setFormValidationError(
        `NISN ${cleanNisn} sudah terdaftar atas nama ${dup.student.name} (${dup.classLabel}). Simpan dibatalkan untuk mencegah data ganda.`
      );
      setActiveTab('identitas');
      return;
    }
    setFormValidationError(null);
    const cleaned: Student = {
      ...editingStudent,
      name: (editingStudent.name || '').trim(),
      nis: (editingStudent.nis || '').trim(),
      nisn: cleanNisn,
      nik: (editingStudent.nik || '').replace(/\s+/g, '').trim(),
      pob: (editingStudent.pob || '').trim(),
      address: (editingStudent.address || '').trim(),
      diplomaNumber: (editingStudent.diplomaNumber || '').trim() || DEFAULT_DIPLOMA_NUMBER
    };
    onSaveStudent(cleaned);
    setIsModalOpen(false);
    setEditingStudent(null);
    setIsEditMode(false);
    setOriginalRawDob('');
  };

  const handleExportExcel = () => {
    exportStudentsToExcel(filteredStudents, classrooms);
  };

  const liveAge = editingStudent ? calculateStudentAge(editingStudent.dob) : null;
  const editingClassroom = editingStudent
    ? classrooms.find((c) => c.id === editingStudent.classId)
    : undefined;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-blue-600" />
            Data Peserta Didik (Siswa)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Data induk lengkap peserta didik SMP Negeri 1 Rangsang yang tersinkron langsung dengan Buku Induk Siswa, Rapor, dan Transkrip.
          </p>
          {isWaliKelas && authorizedClass && (
            <p className="text-[11px] font-semibold text-blue-700 mt-1">
              Akses Wali Kelas ({authorizedClass.name}): Anda dapat mengedit biodata, data orang tua/wali, serta riwayat Buku Induk siswa pada kelas perwalian Anda.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportExcel}
            className="px-3 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
            title="Ekspor ke Excel lengkap dengan seluruh field Buku Induk"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            Ekspor Excel
          </button>

          {currentUser.role === 'admin' && (
            <button
              onClick={onNavigateToImport}
              className="px-3 py-2 rounded-xl border border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100 text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
              title="Impor Data dari Excel Dapodik"
            >
              <Upload className="w-3.5 h-3.5 text-blue-600" />
              Impor Dapodik
            </button>
          )}

          {currentUser.role === 'admin' && (
            <button
              onClick={handleOpenAdd}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tambah Siswa
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
              viewMode === 'list'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-blue-600" />
            Daftar Siswa
          </button>
          <button
            type="button"
            onClick={() => setViewMode('age_recap')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
              viewMode === 'age_recap'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />
            Rekap Umur Siswa
          </button>
        </div>
      </div>

      {viewMode === 'age_recap' ? (
        <StudentAgeRecapSection
          students={
            isWaliKelas
              ? students.filter((s) => s.classId === authorizedClassId)
              : students
          }
          classrooms={visibleClassrooms}
          school={school}
          scopedClassLabel={isWaliKelas ? authorizedClass?.name : undefined}
          onEditStudent={handleOpenEdit}
          canEditStudent={canEditStudent}
        />
      ) : (
        <>
          {/* Filter and search bar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col md:flex-row gap-3 items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Cari siswa, NISN, NIS, atau NIK..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <Filter className="w-4 h-4 text-slate-400" />
            <span>Filter:</span>
          </div>

          <select
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 bg-white font-medium text-slate-800"
          >
            {!isWaliKelas && <option value="all">Semua Rombel</option>}
            {!isWaliKelas && <option value="__unplotted__">{UNPLOTTED_CLASS_LABEL}</option>}
            {visibleClassrooms.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <select
            value={filterGender}
            onChange={(e) => setFilterGender(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="all">Semua JK</option>
            <option value="L">Laki-Laki (L)</option>
            <option value="P">Perempuan (P)</option>
          </select>

          <span className="text-xs font-medium text-slate-500 ml-2 tabular-nums">
            Total: {filteredStudents.length} siswa
          </span>
        </div>
      </div>

      {/* Student Data Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                <th className="px-3.5 py-3 w-10 text-center">No</th>
                <th className="px-3.5 py-3">NISN / NIS</th>
                <th className="px-3.5 py-3">Nama Lengkap Siswa</th>
                <th className="px-3.5 py-3 text-center">JK</th>
                <th className="px-3.5 py-3">TTL / Umur / BB·TB</th>
                <th className="px-3.5 py-3">Kelas · Angkatan</th>
                <th className="px-3.5 py-3">Orang Tua / Wali</th>
                <th className="px-3.5 py-3 text-center">Status</th>
                {canShowActionColumn && (
                  <th className="px-3.5 py-3 text-right">Aksi</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={canShowActionColumn ? 9 : 8} className="px-4 py-10 text-center text-slate-400">
                    Tidak ada data peserta didik yang cocok dengan filter pencarian.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((std, idx) => {
                  const cls = classrooms.find((c) => c.id === std.classId);
                  const age = calculateStudentAge(std.dob);
                  const entryYear = resolveStudentEntryYear(std, cls);
                  const bb = formatPhysicalMeasure(std.bodyWeight, 'kg');
                  const tb = formatPhysicalMeasure(std.bodyHeight, 'cm');
                  return (
                    <tr key={std.id} className="hover:bg-slate-50/70 transition">
                      <td className="px-3.5 py-3 text-center text-slate-500 font-medium tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3.5 py-3 font-mono tabular-nums">
                        <div className="font-bold text-slate-800">{std.nisn}</div>
                        <div className="text-[11px] text-slate-500">NIS: {std.nis}</div>
                        <div className="text-[11px] text-slate-500">NIK: {std.nik?.trim() || '-'}</div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-bold text-slate-900 text-[13px] flex items-center gap-1.5">
                          <span>{std.name}</span>
                          {(() => {
                            const rowCheck = checkStudentIdentityConsistency(std);
                            if (!rowCheck.hasWarnings) return null;
                            return (
                              <span
                                title={rowCheck.warningMessages.join(' | ')}
                                className="inline-flex items-center text-amber-600 shrink-0"
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                              </span>
                            );
                          })()}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-xs">
                          {std.address || '-'}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 text-center font-semibold text-slate-700">
                        {std.gender}
                      </td>
                      <td className="px-3.5 py-3 text-slate-700">
                        <div>
                          {std.pob || '-'},{' '}
                          <span className="font-mono tabular-nums">{formatDisplayDate(std.dob)}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {age !== null ? `${age} thn` : 'Umur -'} · BB {bb} · TB {tb}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className={`font-bold ${isStudentUnplotted(std) ? 'text-amber-700' : 'text-slate-800'}`}>
                          {formatClassLabelOrUnplotted(std.classId, classMap)}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {std.gradeLevel ? `Tingkat ${std.gradeLevel} · ` : ''}Angkatan {entryYear}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 text-slate-700">
                        <div>Ayah: {std.fatherName || '-'}</div>
                        <div className="text-[11px] text-slate-500">
                          Ibu: {std.motherName || '-'}
                          {std.guardianName ? ` · Wali: ${std.guardianName}` : ''}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 text-center font-semibold text-slate-700">
                        {std.status}
                      </td>
                      {canShowActionColumn && (
                        <td className="px-3.5 py-3 text-right space-x-1 whitespace-nowrap">
                          {canEditStudent(std) && (
                            <button
                              onClick={() => handleOpenEdit(std)}
                              className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                              title="Edit Biodata & Buku Induk Siswa"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              onClick={() => setDeleteConfirmId(std.id)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                              title="Hapus Siswa"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-slate-200 animate-in zoom-in-95">
            <h3 className="text-base font-bold text-slate-900">Konfirmasi Hapus Siswa</h3>
            <p className="text-xs text-slate-600">
              Apakah Anda yakin ingin menghapus data siswa ini beserta riwayat penilaiannya?
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setDeleteConfirmId(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={() => {
                  onDeleteStudent(deleteConfirmId);
                  setDeleteConfirmId(null);
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Student Modal */}
      {isModalOpen && editingStudent && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 animate-in zoom-in-95 max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-200 shrink-0">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  {isEditMode ? 'Edit Data Peserta Didik' : 'Tambah Peserta Didik Baru'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Seluruh data tersinkronisasi otomatis ke halaman Buku Induk Siswa &amp; Rapor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="Tutup form"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Section Tabs */}
            <div className="px-6 pt-3 pb-2 bg-slate-50 border-b border-slate-200 shrink-0">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setActiveTab('identitas')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    activeTab === 'identitas'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserIcon className="w-3.5 h-3.5" />
                  Identitas &amp; Fisik
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('orangtua')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    activeTab === 'orangtua'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  Orang Tua &amp; Wali
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('riwayat')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    activeTab === 'riwayat'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  Riwayat Masuk &amp; Keluar
                </button>
              </div>
            </div>

            <form onSubmit={handleModalSubmit} className="flex flex-col flex-1 overflow-hidden text-xs">
              <div className="p-6 overflow-y-auto space-y-5 flex-1">
                {(formValidationError || duplicateNisnMatch) && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2 text-xs font-semibold">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>
                      {formValidationError ||
                        `NISN ${(editingStudent.nisn || '').trim()} sudah terdaftar atas nama ${duplicateNisnMatch?.student.name} (${duplicateNisnMatch?.classLabel}). Gunakan NISN lain agar tidak ganda.`}
                    </span>
                  </div>
                )}

                {identityCheck?.hasWarnings && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2 text-[11px]">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="font-bold">Catatan Konsistensi Identitas:</div>
                      {identityCheck.warningMessages.map((msg, i) => (
                        <div key={i}>• {msg}</div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === 'identitas' && (
                  <div className="space-y-4">
                    {/* Photo + Core ID row */}
                    <div className="flex flex-col sm:flex-row gap-5 items-start">
                      <div className="flex flex-col items-center gap-2 shrink-0">
                        <div className="w-24 h-32 rounded-lg border border-slate-300 bg-slate-50 overflow-hidden flex items-center justify-center text-slate-400 text-[10px] text-center">
                          {editingStudent.photoUrl ? (
                            <img
                              src={editingStudent.photoUrl}
                              alt={`Pas foto ${editingStudent.name || 'siswa'}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="px-2 leading-snug">Pas Foto 3×4 cm</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <label className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer flex items-center gap-1">
                            <Camera className="w-3 h-3" />
                            Unggah
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handlePhotoUpload}
                              className="hidden"
                            />
                          </label>
                          {editingStudent.photoUrl && (
                            <button
                              type="button"
                              onClick={() => setEditingStudent({ ...editingStudent, photoUrl: '' })}
                              className="px-2 py-1 rounded-md text-[11px] font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              Hapus
                            </button>
                          )}
                        </div>
                        {photoError && (
                          <span className="text-[10px] text-rose-600 max-w-[100px] text-center">{photoError}</span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 w-full">
                        <div className="sm:col-span-2">
                          <label className="block font-semibold text-slate-700 mb-1">Nama Lengkap Siswa</label>
                          <input
                            type="text"
                            value={editingStudent.name}
                            onChange={(e) => setEditingStudent({ ...editingStudent, name: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-bold text-sm"
                            placeholder="Nama sesuai akta lahir / ijazah SD"
                            required
                          />
                        </div>

                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">NISN (10 Digit)</label>
                          <input
                            type="text"
                            value={editingStudent.nisn}
                            onChange={(e) => setEditingStudent({ ...editingStudent, nisn: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono tabular-nums"
                            placeholder="Contoh: 0115432901"
                            required
                          />
                        </div>

                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">NIS Sekolah</label>
                          <input
                            type="text"
                            value={editingStudent.nis}
                            onChange={(e) => setEditingStudent({ ...editingStudent, nis: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono tabular-nums"
                            placeholder="Contoh: 24701"
                            required
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block font-semibold text-slate-700 mb-1">
                            NIK Siswa <span className="font-normal text-slate-400">(16 Digit · Opsional)</span>
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={16}
                            value={editingStudent.nik || ''}
                            onChange={(e) =>
                              setEditingStudent({
                                ...editingStudent,
                                nik: e.target.value.replace(/\D/g, '').slice(0, 16)
                              })
                            }
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono tabular-nums"
                            placeholder="Contoh: 1410011505110001"
                          />
                        </div>

                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Rombel / Kelas</label>
                          <select
                            value={editingStudent.classId}
                            onChange={(e) => {
                              const nextClassId = e.target.value;
                              const nextCls = classrooms.find((c) => c.id === nextClassId);
                              const nextRank = parseClassroomRank(nextCls);
                              setEditingStudent({
                                ...editingStudent,
                                classId: nextClassId,
                                entryYear:
                                  !editingStudent.entryYear && nextRank.grade === 9
                                    ? DEFAULT_GRADE_9_ENTRY_YEAR
                                    : editingStudent.entryYear
                              });
                            }}
                            disabled={isWaliKelas}
                            className={`w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-bold ${
                              isWaliKelas ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : 'bg-white'
                            }`}
                          >
                            {!isWaliKelas && <option value="">{UNPLOTTED_CLASS_LABEL}</option>}
                            {sortedAllClassrooms.map((c) => (
                              <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Status Keaktifan</label>
                          <select
                            value={editingStudent.status}
                            onChange={(e) => setEditingStudent({ ...editingStudent, status: e.target.value as Student['status'] })}
                            disabled={isWaliKelas}
                            className={`w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 ${
                              isWaliKelas ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : 'bg-white'
                            }`}
                          >
                            <option value="Aktif">Aktif</option>
                            <option value="Mutasi">Mutasi Keluar</option>
                            <option value="Lulus">Lulus</option>
                            <option value="Keluar">Keluar</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Jenis Kelamin</label>
                        <select
                          value={editingStudent.gender}
                          onChange={(e) => setEditingStudent({ ...editingStudent, gender: e.target.value as 'L' | 'P' })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="L">Laki-Laki (L)</option>
                          <option value="P">Perempuan (P)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Agama</label>
                        <select
                          value={editingStudent.religion}
                          onChange={(e) => setEditingStudent({ ...editingStudent, religion: e.target.value as Student['religion'] })}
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
                        <label className="block font-semibold text-slate-700 mb-1">Tempat Lahir</label>
                        <input
                          type="text"
                          value={editingStudent.pob}
                          onChange={(e) => setEditingStudent({ ...editingStudent, pob: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                          placeholder="Contoh: Tanjung Samak"
                          required
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Tanggal Lahir <span className="font-normal text-slate-400">(tgl-bln-thn)</span>
                        </label>
                        <input
                          type="date"
                          value={editingStudent.dob || ''}
                          onChange={(e) => setEditingStudent({ ...editingStudent, dob: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono"
                          required
                        />
                        <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                          {editingStudent.dob
                            ? `Tampil: ${formatDisplayDate(editingStudent.dob)} · Umur: ${liveAge !== null ? `${liveAge} tahun` : '-'}`
                            : originalRawDob
                            ? `Format sebelumnya (${originalRawDob}) belum standar.`
                            : 'Pilih tanggal lahir siswa'}
                        </p>
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Berat Badan / BB (kg)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={editingStudent.bodyWeight ?? ''}
                          onChange={(e) => setEditingStudent({ ...editingStudent, bodyWeight: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 tabular-nums"
                          placeholder="Contoh: 45"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Tinggi Badan / TB (cm)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={editingStudent.bodyHeight ?? ''}
                          onChange={(e) => setEditingStudent({ ...editingStudent, bodyHeight: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 tabular-nums"
                          placeholder="Contoh: 152"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Status dalam Keluarga</label>
                        <input
                          type="text"
                          value={editingStudent.familyStatus || ''}
                          onChange={(e) => setEditingStudent({ ...editingStudent, familyStatus: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                          placeholder="Anak Kandung"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Anak Ke-</label>
                        <input
                          type="text"
                          value={editingStudent.childOrder ?? ''}
                          onChange={(e) => setEditingStudent({ ...editingStudent, childOrder: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 tabular-nums"
                          placeholder="Contoh: 1"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">No. Telepon Rumah</label>
                        <input
                          type="text"
                          value={editingStudent.homePhone || ''}
                          onChange={(e) => setEditingStudent({ ...editingStudent, homePhone: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono"
                          placeholder="-"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block font-semibold text-slate-700 mb-1">Alamat Tempat Tinggal</label>
                        <input
                          type="text"
                          value={editingStudent.address}
                          onChange={(e) => setEditingStudent({ ...editingStudent, address: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                          placeholder="Nama jalan, RT/RW, Dusun, Desa, Kecamatan"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'orangtua' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Nama Ayah Kandung</label>
                      <input
                        type="text"
                        value={editingStudent.fatherName}
                        onChange={(e) => setEditingStudent({ ...editingStudent, fatherName: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        placeholder="-"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Pekerjaan Ayah</label>
                      <input
                        type="text"
                        value={editingStudent.fatherJob}
                        onChange={(e) => setEditingStudent({ ...editingStudent, fatherJob: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        placeholder="Contoh: Nelayan / Wiraswasta / PNS"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Nama Ibu Kandung</label>
                      <input
                        type="text"
                        value={editingStudent.motherName}
                        onChange={(e) => setEditingStudent({ ...editingStudent, motherName: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        placeholder="-"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Pekerjaan Ibu</label>
                      <input
                        type="text"
                        value={editingStudent.motherJob || ''}
                        onChange={(e) => setEditingStudent({ ...editingStudent, motherJob: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        placeholder="Contoh: Ibu Rumah Tangga / Pedagang"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">No. HP Orang Tua / WhatsApp</label>
                      <input
                        type="text"
                        value={editingStudent.parentPhone}
                        onChange={(e) => setEditingStudent({ ...editingStudent, parentPhone: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono"
                        placeholder="08..."
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Alamat Orang Tua (jika berbeda)</label>
                      <input
                        type="text"
                        value={editingStudent.parentAddress || ''}
                        onChange={(e) => setEditingStudent({ ...editingStudent, parentAddress: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        placeholder="Kosongkan jika sama dengan alamat siswa"
                      />
                    </div>

                    <div className="sm:col-span-2 pt-3 border-t border-slate-100">
                      <p className="font-bold text-slate-800 text-xs mb-3">
                        Data Wali Peserta Didik (Isi jika siswa tinggal bersama wali)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Nama Wali</label>
                          <input
                            type="text"
                            value={editingStudent.guardianName || ''}
                            onChange={(e) => setEditingStudent({ ...editingStudent, guardianName: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                            placeholder="-"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Pekerjaan Wali</label>
                          <input
                            type="text"
                            value={editingStudent.guardianJob || ''}
                            onChange={(e) => setEditingStudent({ ...editingStudent, guardianJob: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                            placeholder="-"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">No. HP Wali</label>
                          <input
                            type="text"
                            value={editingStudent.guardianPhone || ''}
                            onChange={(e) => setEditingStudent({ ...editingStudent, guardianPhone: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono"
                            placeholder="-"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Alamat Wali</label>
                          <input
                            type="text"
                            value={editingStudent.guardianAddress || ''}
                            onChange={(e) => setEditingStudent({ ...editingStudent, guardianAddress: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                            placeholder="-"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block font-semibold text-slate-700 mb-1">
                            Keterangan / Catatan Singkat (Pekerjaan/Keluarga)
                          </label>
                          <textarea
                            rows={2}
                            value={editingStudent.notes || ''}
                            onChange={(e) => setEditingStudent({ ...editingStudent, notes: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                            placeholder="Catatan singkat tambahan jika ada (mis. penerima PIP, yatim/piatu, dll.)"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'riwayat' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">Asal Sekolah (SD / MI)</label>
                      <input
                        type="text"
                        value={editingStudent.previousSchool || ''}
                        onChange={(e) => setEditingStudent({ ...editingStudent, previousSchool: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        placeholder="Contoh: SD Negeri 01 Tanjung Samak"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Kelas Awal (Diterima di Kelas)</label>
                      <input
                        type="text"
                        value={editingStudent.acceptedClass || ''}
                        onChange={(e) => setEditingStudent({ ...editingStudent, acceptedClass: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        placeholder="VII"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Tanggal Diterima / Masuk</label>
                      <input
                        type="text"
                        value={editingStudent.acceptedDate || ''}
                        onChange={(e) => setEditingStudent({ ...editingStudent, acceptedDate: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        placeholder="Contoh: 16 Juni 2026 atau 17 Juli 2023"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Angkatan / Tahun Masuk
                      </label>
                      <input
                        type="text"
                        value={editingStudent.entryYear || ''}
                        onChange={(e) => setEditingStudent({ ...editingStudent, entryYear: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono tabular-nums"
                        placeholder={
                          parseClassroomRank(editingClassroom).grade === 9
                            ? '2023 (otomatis Kelas IX)'
                            : 'Contoh: 2026'
                        }
                      />
                      <p className="mt-1 text-[11px] text-slate-500">
                        Kelas IX otomatis menggunakan angkatan 2023 bila dikosongkan.
                      </p>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Nilai Masuk SPMB <span className="font-normal text-slate-400">(Opsional)</span>
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={editingStudent.admissionScore ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setEditingStudent({
                            ...editingStudent,
                            admissionScore: raw === '' ? undefined : parseFloat(raw)
                          });
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono tabular-nums"
                        placeholder="Untuk pembagian lokal otomatis"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Tanggal Keluar / Mutasi / Lulus
                      </label>
                      <input
                        type="text"
                        value={editingStudent.exitDate || ''}
                        onChange={(e) => setEditingStudent({ ...editingStudent, exitDate: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        placeholder="Kosongkan jika masih aktif"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Nomor Ijazah</label>
                      <input
                        type="text"
                        value={editingStudent.diplomaNumber ?? ''}
                        onChange={(e) => setEditingStudent({ ...editingStudent, diplomaNumber: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono"
                        placeholder="(Belum Terbit)"
                      />
                      <p className="mt-1 text-[11px] text-slate-500">
                        Nilai bawaan: (Belum Terbit)
                      </p>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Tanggal Kelulusan</label>
                      <input
                        type="text"
                        value={editingStudent.graduationDate || ''}
                        onChange={(e) => setEditingStudent({ ...editingStudent, graduationDate: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        placeholder="Contoh: 2 Juni 2026"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <span className="text-[11px] text-slate-500">
                  {isWaliKelas
                    ? 'Rombel dan status keaktifan dikelola oleh Administrator.'
                    : 'Field opsional yang kosong otomatis tampil sebagai "-" di Buku Induk.'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={Boolean(duplicateNisnMatch)}
                    className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold shadow-xs cursor-pointer"
                  >
                    Simpan Data Siswa
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
