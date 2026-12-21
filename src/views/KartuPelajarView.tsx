import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Download,
  IdCard,
  Palette,
  Printer,
  RotateCcw,
  Search,
  CheckSquare,
  Users
} from 'lucide-react';
import { Classroom, SchoolProfile, Student, User } from '../types/erapor';
import { MerantiLogo } from '../components/common/MerantiLogo';
import { TutWuriHandayaniLogo } from '../components/common/TutWuriHandayaniLogo';
import { sortClassrooms } from '../utils/classroomSort';
import { sortStudentsAlphabetically } from '../utils/studentSort';
import {
  buildStudentCardQrPayload,
  CARDS_PER_A4_PAGE,
  chunkCardsIntoA4Pages,
  DEFAULT_KARTU_PELAJAR_THEME,
  filterStudentsForKartuPelajar,
  formatStudentShortTtl,
  getStudentInitials,
  KARTU_PELAJAR_THEME_PRESETS,
  KartuPelajarFilterMode,
  KartuPelajarTheme,
  loadKartuPelajarTheme,
  saveKartuPelajarTheme,
  toTitleCaseName
} from '../utils/kartuPelajarHelper';
import { generateKartuPelajarPDF } from '../services/kartuPelajarPdfService';

interface KartuPelajarViewProps {
  school: SchoolProfile;
  students: Student[];
  classrooms: Classroom[];
  currentUser: User;
}

const StudentCardPhoto: React.FC<{
  student: Student;
  primaryColor: string;
}> = ({ student, primaryColor }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const hasPhoto = Boolean(student.photoUrl && student.photoUrl.trim()) && !imgFailed;
  const initials = getStudentInitials(student.name);

  return (
    <div
      className="relative shrink-0 overflow-hidden bg-slate-50 flex flex-col items-center justify-center rounded-[1.4mm] border border-slate-300"
      style={{
        width: '17.2mm',
        height: '22.2mm'
      }}
    >
      {hasPhoto ? (
        <img
          src={student.photoUrl}
          alt={toTitleCaseName(student.name)}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div
          className="w-full h-full flex flex-col items-center justify-center select-none"
          style={{
            backgroundColor: `${primaryColor}14`,
            color: primaryColor
          }}
        >
          <span className="font-bold text-[12pt] leading-none tracking-tight">
            {initials}
          </span>
          <span className="text-[4.2pt] text-slate-500 mt-1 uppercase tracking-wider">
            Pas Foto 3×4
          </span>
        </div>
      )}
    </div>
  );
};

const StudentCardQrSvg: React.FC<{ payload: string }> = ({ payload }) => {
  const modules = useMemo(() => {
    try {
      const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
      const size = qr.modules.size;
      const cells: { r: number; c: number }[] = [];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (qr.modules.get(r, c)) {
            cells.push({ r, c });
          }
        }
      }
      return { size, cells };
    } catch {
      return null;
    }
  }, [payload]);

  return (
    <div
      className="shrink-0 bg-white rounded-[0.8mm] border-[0.28mm] border-slate-800 flex items-center justify-center p-[0.65mm]"
      style={{ width: '12.2mm', height: '12.2mm' }}
    >
      {modules ? (
        <svg
          viewBox={`0 0 ${modules.size} ${modules.size}`}
          className="w-full h-full block"
          shapeRendering="crispEdges"
          aria-label="QR Code Identitas Siswa"
        >
          <rect width={modules.size} height={modules.size} fill="#FFFFFF" />
          {modules.cells.map((cell) => (
            <rect
              key={`${cell.r}-${cell.c}`}
              x={cell.c}
              y={cell.r}
              width={1}
              height={1}
              fill="#0F172A"
            />
          ))}
        </svg>
      ) : (
        <span className="text-[4pt] text-slate-400">QR</span>
      )}
    </div>
  );
};

const CardCornerSwooshesSvg: React.FC<{
  primaryColor: string;
  accentColor: string;
}> = ({ primaryColor, accentColor }) => (
  <svg
    viewBox="0 0 85.6 54"
    preserveAspectRatio="none"
    className="absolute inset-0 w-full h-full pointer-events-none select-none"
    style={{ zIndex: 1 }}
    aria-hidden="true"
  >
    {/* Top-left accent & primary crescent swoosh */}
    <path d="M 0,0 L 34,0 C 18,1.8 8,7.2 0,14.5 Z" fill={accentColor} />
    <path d="M 0,0 L 28,0 C 14,1.5 6,5.8 0,11.6 Z" fill={primaryColor} />

    {/* Bottom smooth gold & primary wave */}
    <path d="M 0,48.8 C 24,52.8 62,53.0 85.6,38.0 L 85.6,54 L 0,54 Z" fill={accentColor} />
    <path d="M 0,51.0 C 24,53.6 63,53.6 85.6,42.0 L 85.6,54 L 0,54 Z" fill={primaryColor} />
  </svg>
);

const TransparentSchoolStamp: React.FC<{ uid: string }> = ({ uid }) => {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '_');
  const topId = `kp-stamp-top-${safeUid}`;
  const botId = `kp-stamp-bot-${safeUid}`;
  return (
    <svg
      viewBox="0 0 100 100"
      className="pointer-events-none select-none"
      style={{
        width: '12.5mm',
        height: '12.5mm',
        opacity: 0.34,
        mixBlendMode: 'multiply'
      }}
      aria-hidden="true"
    >
      <defs>
        <path id={topId} d="M 16,50 A 34,34 0 1,1 84,50" />
        <path id={botId} d="M 84,52 A 34,34 0 1,1 16,52" />
      </defs>
      <circle cx="50" cy="50" r="46" fill="none" stroke="#1E3A8A" strokeWidth="3.2" />
      <circle cx="50" cy="50" r="40" fill="none" stroke="#1E3A8A" strokeWidth="1.2" />
      <circle cx="50" cy="50" r="24" fill="none" stroke="#1E3A8A" strokeWidth="1.3" />
      <text
        fill="#1E3A8A"
        fontSize="7.4"
        fontWeight="700"
        letterSpacing="1.1"
        textAnchor="middle"
      >
        <textPath href={`#${topId}`} startOffset="50%">
          PEMERINTAH KAB. KEP. MERANTI
        </textPath>
      </text>
      <text
        fill="#1E3A8A"
        fontSize="7.2"
        fontWeight="700"
        letterSpacing="1.1"
        textAnchor="middle"
      >
        <textPath href={`#${botId}`} startOffset="50%">
          KECAMATAN RANGSANG
        </textPath>
      </text>
      <text
        x="50"
        y="47"
        textAnchor="middle"
        fill="#1E3A8A"
        fontSize="8.8"
        fontWeight="800"
      >
        SMPN 1
      </text>
      <text
        x="50"
        y="57"
        textAnchor="middle"
        fill="#1E3A8A"
        fontSize="7.6"
        fontWeight="800"
      >
        RANGSANG
      </text>
    </svg>
  );
};

const StudentIdCardFront: React.FC<{
  student: Student;
  school: SchoolProfile;
  theme: KartuPelajarTheme;
}> = ({ student, school, theme }) => {
  const schoolNameUpper = (school.name || 'SMP NEGERI 1 RANGSANG').toUpperCase();
  const kabupatenUpper = (school.kabupaten || 'KEPULAUAN MERANTI').toUpperCase();
  const provinsiUpper = (school.provinsi || 'RIAU').toUpperCase();
  const displayName = toTitleCaseName(student.name);
  const ttlText = formatStudentShortTtl(student.pob, student.dob);
  const addrText = (student.address || '-').trim();
  const qrPayload = buildStudentCardQrPayload(student, school.name);

  return (
    <div
      className="kartu-pelajar-card-slot relative bg-white overflow-hidden select-none"
      style={{
        width: '85.6mm',
        height: '54mm',
        border: '0.35mm dashed #94A3B8',
        boxSizing: 'border-box',
        fontFamily: "'Plus Jakarta Sans', 'Public Sans', system-ui, sans-serif"
      }}
    >
      {/* Curved Corner Swooshes matching sample design */}
      <CardCornerSwooshesSvg
        primaryColor={theme.primaryColor}
        accentColor={theme.accentColor}
      />

      {/* Header Area: Logo Meranti (Kiri) + Nama Sekolah (Tengah) + Logo Tut Wuri (Kanan) */}
      <div
        className="relative flex items-center justify-between px-[5.0mm] pt-[2.0mm]"
        style={{ height: '15.2mm', zIndex: 2 }}
      >
        <div className="shrink-0 flex items-center justify-center" style={{ width: '10.0mm', height: '11.0mm' }}>
          <MerantiLogo customSrc={school.schoolLogo} className="w-full h-full" />
        </div>

        <div className="flex-1 text-center px-[1.5mm] min-w-0">
          <div
            className="text-[8.1pt] font-extrabold tracking-tight uppercase leading-[1.1] truncate"
            style={{ color: theme.primaryColor }}
          >
            {schoolNameUpper}
          </div>
          <div className="text-[4.6pt] font-bold text-slate-900 uppercase tracking-[0.03em] leading-tight mt-[0.45mm] truncate">
            KABUPATEN {kabupatenUpper} - PROVINSI {provinsiUpper}
          </div>
          <div
            className="mx-auto mt-[0.8mm]"
            style={{
              width: '46mm',
              height: '0.68mm',
              backgroundColor: theme.accentColor
            }}
          />
        </div>

        <div className="shrink-0 flex items-center justify-center" style={{ width: '10.4mm', height: '11.0mm' }}>
          <TutWuriHandayaniLogo className="w-full h-full" />
        </div>
      </div>

      {/* Banner KARTU PELAJAR full-width dengan garis aksen kiri & kanan */}
      <div
        className="relative flex items-center justify-between px-[3.8mm]"
        style={{
          height: '5.3mm',
          backgroundColor: theme.primaryColor,
          color: theme.headerTextColor,
          zIndex: 2
        }}
      >
        <div
          style={{
            width: '16.5mm',
            height: '0.72mm',
            backgroundColor: theme.accentColor
          }}
        />
        <span className="text-[8.4pt] font-extrabold tracking-[0.08em] uppercase leading-none">
          KARTU PELAJAR
        </span>
        <div
          style={{
            width: '16.5mm',
            height: '0.72mm',
            backgroundColor: theme.accentColor
          }}
        />
      </div>

      {/* Body: Pas Foto (Kiri) | Identitas Siswa tanpa Kelas (Tengah) | QR Code (Kanan) */}
      <div
        className="relative px-[4.6mm] pt-[1.5mm] flex items-start gap-[2.2mm]"
        style={{ zIndex: 2 }}
      >
        <StudentCardPhoto student={student} primaryColor={theme.primaryColor} />

        <div className="flex-1 min-w-0 pt-[0.15mm] space-y-[0.55mm] text-[5.75pt] leading-[1.14]">
          <div className="grid grid-cols-[12.2mm_2.0mm_1fr] items-baseline">
            <span className="font-bold text-slate-900">Nama</span>
            <span className="font-bold text-slate-900 text-center">:</span>
            <span className="text-[7.0pt] font-extrabold text-slate-900 leading-[1.08] line-clamp-2">
              {displayName}
            </span>
          </div>

          <div className="grid grid-cols-[12.2mm_2.0mm_1fr] items-baseline">
            <span className="font-bold text-slate-900">NIS / NISN</span>
            <span className="font-bold text-slate-900 text-center">:</span>
            <span className="font-semibold text-slate-900 tabular-nums truncate">
              {student.nis || '-'} / {student.nisn || '-'}
            </span>
          </div>

          <div className="grid grid-cols-[12.2mm_2.0mm_1fr] items-baseline">
            <span className="font-bold text-slate-900">TTL</span>
            <span className="font-bold text-slate-900 text-center">:</span>
            <span className="font-medium text-slate-900 truncate">{ttlText}</span>
          </div>

          <div className="grid grid-cols-[12.2mm_2.0mm_1fr] items-start">
            <span className="font-bold text-slate-900">Alamat</span>
            <span className="font-bold text-slate-900 text-center">:</span>
            <span className="font-medium text-slate-800 leading-[1.12] line-clamp-2">
              {addrText}
            </span>
          </div>
        </div>

        <div className="shrink-0 pt-[1.8mm]">
          <StudentCardQrSvg payload={qrPayload} />
        </div>
      </div>

      {/* Status Aktif Siswa */}
      <div
        className="absolute flex items-center gap-[1.1mm] px-[1.6mm] rounded-[0.75mm] whitespace-nowrap"
        style={{
          left: '23.8mm',
          bottom: '7.3mm',
          width: '40.6mm',
          height: '3.5mm',
          backgroundColor: `${theme.primaryColor}12`,
          border: `0.2mm solid ${theme.primaryColor}45`,
          zIndex: 2
        }}
      >
        <span
          className="shrink-0 rounded-full"
          style={{
            width: '1.25mm',
            height: '1.25mm',
            backgroundColor: theme.primaryColor
          }}
        />
        <span
          className="text-[4.15pt] font-extrabold tracking-[0.02em] leading-none"
          style={{ color: theme.primaryColor }}
        >
          STATUS AKTIF
        </span>
        <span className="text-[3.95pt] font-medium text-slate-700 leading-none">
          — Berlaku selama menjadi siswa
        </span>
      </div>
    </div>
  );
};

const StudentIdCardBack: React.FC<{
  uid: string;
  school: SchoolProfile;
  theme: KartuPelajarTheme;
}> = ({ uid, school, theme }) => {
  const headmasterName =
    school.transcriptHeadmasterName || school.headmasterName || 'KAMARUDDIN, S.Pd';
  const headmasterNip = school.transcriptHeadmasterNip || school.headmasterNip || '-';
  const signPlace = school.reportPlace || 'Tanjungsamak';

  return (
    <div
      className="kartu-pelajar-card-slot relative bg-white overflow-hidden select-none flex flex-col justify-between"
      style={{
        width: '85.6mm',
        height: '54mm',
        border: '0.35mm dashed #94A3B8',
        boxSizing: 'border-box',
        fontFamily: "'Plus Jakarta Sans', 'Public Sans', system-ui, sans-serif"
      }}
    >
      <div>
        <div
          className="flex items-center justify-center px-[3mm]"
          style={{
            height: '8.2mm',
            backgroundColor: theme.primaryColor,
            color: theme.headerTextColor
          }}
        >
          <span className="text-[6pt] font-bold tracking-wider uppercase">
            KETENTUAN &amp; TATA TERTIB PEMEGANG KARTU
          </span>
        </div>
        <div style={{ height: '0.75mm', backgroundColor: theme.accentColor }} />
        <ol className="px-[4.5mm] pt-[2.4mm] space-y-[0.9mm] text-[5pt] text-slate-700 leading-[1.25]">
          <li>1. Kartu ini adalah identitas resmi peserta didik aktif sekolah.</li>
          <li>2. Wajib dibawa selama mengikuti kegiatan belajar &amp; layanan sekolah.</li>
          <li>3. Kartu tidak boleh dipindahtangankan atau disalahgunakan.</li>
          <li>4. Apabila kartu hilang/rusak, segera laporkan ke Tata Usaha sekolah.</li>
          <li>
            5. Apabila ditemukan, harap dikembalikan ke{' '}
            <span className="font-semibold">{school.name || 'SMP Negeri 1 Rangsang'}</span>.
          </li>
        </ol>
      </div>

      {/* Blok Tanda Tangan Kepala Sekolah dengan Stempel Transparan di sebelah kiri nama */}
      <div className="px-[4.5mm] pb-[2.4mm] flex items-end justify-end">
        <div className="relative flex items-end justify-end shrink-0 pr-[0.5mm]">
          <div
            className="absolute pointer-events-none"
            style={{ left: '-8mm', bottom: '-0.6mm', zIndex: 1 }}
          >
            <TransparentSchoolStamp uid={`back-${uid}`} />
          </div>
          <div className="relative text-center leading-tight min-w-[31mm]" style={{ zIndex: 2 }}>
            <div className="text-[4.3pt] text-slate-600">{signPlace}, Kepala Sekolah</div>
            <div className="h-[5.2mm]" />
            <div className="text-[5.2pt] font-bold text-slate-900 underline decoration-slate-700 underline-offset-1 truncate">
              {headmasterName}
            </div>
            <div className="text-[4.3pt] text-slate-600 tabular-nums">
              NIP. {headmasterNip}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const KartuPelajarView: React.FC<KartuPelajarViewProps> = ({
  school,
  students,
  classrooms,
  currentUser
}) => {
  const isAdmin = currentUser.role === 'admin';

  const sortedClassrooms = useMemo(() => sortClassrooms(classrooms), [classrooms]);
  const sortedAllStudents = useMemo(
    () => sortStudentsAlphabetically(students),
    [students]
  );

  const [filterMode, setFilterMode] = useState<KartuPelajarFilterMode>('class');
  const [selectedClassId, setSelectedClassId] = useState<string>(() => {
    return sortedClassrooms[0]?.id || '';
  });
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>(() => {
    const first =
      sortedAllStudents.find((s) => s.status === 'Aktif')?.id ||
      sortedAllStudents[0]?.id;
    return first ? [first] : [];
  });
  const [studentQuery, setStudentQuery] = useState('');
  const [pickerClassFilter, setPickerClassFilter] = useState<string>('all');
  const [includeBackSheet, setIncludeBackSheet] = useState(false);
  const [theme, setTheme] = useState<KartuPelajarTheme>(() => loadKartuPelajarTheme());
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Scope @page 6mm 10mm cleanly ONLY while Kartu Pelajar view is active
  useEffect(() => {
    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-kartu-pelajar-page', 'true');
    styleEl.textContent = `
      @media print {
        @page {
          size: A4 portrait;
          margin: 6mm 10mm;
        }
      }
    `;
    document.head.appendChild(styleEl);
    return () => {
      styleEl.remove();
    };
  }, []);

  useEffect(() => {
    if (!selectedClassId && sortedClassrooms.length > 0) {
      setSelectedClassId(sortedClassrooms[0].id);
    }
  }, [selectedClassId, sortedClassrooms]);

  const classMap = useMemo(
    () => new Map(sortedClassrooms.map((c) => [c.id, c.name])),
    [sortedClassrooms]
  );

  const selectedStudentIdSet = useMemo(
    () => new Set(selectedStudentIds),
    [selectedStudentIds]
  );

  const searchablePickerStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return sortedAllStudents.filter((s) => {
      if (s.status !== 'Aktif') return false;
      if (pickerClassFilter !== 'all' && s.classId !== pickerClassFilter) return false;
      if (!q) return true;
      const name = (s.name || '').toLowerCase();
      const nisn = (s.nisn || '').toLowerCase();
      const nis = (s.nis || '').toLowerCase();
      return name.includes(q) || nisn.includes(q) || nis.includes(q);
    });
  }, [sortedAllStudents, studentQuery, pickerClassFilter]);

  const toggleStudentSelection = (studentId: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(studentId)
        ? prev.filter((id) => id !== studentId)
        : [...prev, studentId]
    );
  };

  const selectAllVisibleInPicker = () => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      searchablePickerStudents.forEach((s) => next.add(s.id));
      return Array.from(next);
    });
  };

  const clearSelectedStudents = () => {
    setSelectedStudentIds([]);
  };

  const filteredStudents = useMemo(
    () =>
      filterStudentsForKartuPelajar(
        students,
        sortedClassrooms,
        filterMode,
        selectedStudentIds,
        selectedClassId
      ),
    [students, sortedClassrooms, filterMode, selectedStudentIds, selectedClassId]
  );

  const a4Pages = useMemo(
    () => chunkCardsIntoA4Pages(filteredStudents, CARDS_PER_A4_PAGE),
    [filteredStudents]
  );

  const activeStudentsCount = useMemo(
    () => students.filter((s) => s.status === 'Aktif').length,
    [students]
  );

  const handleUpdateTheme = (patch: Partial<KartuPelajarTheme>) => {
    if (!isAdmin) return;
    setTheme((prev) => saveKartuPelajarTheme({ ...prev, ...patch }));
  };

  const handleApplyPreset = (presetTheme: KartuPelajarTheme) => {
    if (!isAdmin) return;
    setTheme(saveKartuPelajarTheme(presetTheme));
  };

  const handleResetTheme = () => {
    if (!isAdmin) return;
    setTheme(saveKartuPelajarTheme(DEFAULT_KARTU_PELAJAR_THEME));
  };

  const handlePrint = () => {
    if (filteredStudents.length === 0) return;
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (filteredStudents.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const filterLabel =
        filterMode === 'selected'
          ? filteredStudents.length === 1
            ? toTitleCaseName(filteredStudents[0]?.name || 'Siswa')
            : `Pilihan_${filteredStudents.length}_Siswa`
          : filterMode === 'class'
            ? classMap.get(selectedClassId) || 'Per_Kelas'
            : 'Semua_Kelas';

      await generateKartuPelajarPDF({
        school,
        students: filteredStudents,
        theme,
        filterLabel,
        includeBackSheet
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="print:hidden bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <IdCard className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 tracking-tight">
              Cetak Kartu Pelajar Resmi (CR80)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Standar ukuran 85.6 × 54 mm (10 kartu per lembar A4) · Terhubung langsung dengan Data Siswa &amp; Profil Sekolah.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handlePrint}
            disabled={filteredStudents.length === 0}
            className="whitespace-nowrap shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Cetak (Print A4)
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={filteredStudents.length === 0 || isExportingPdf}
            className="whitespace-nowrap shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {isExportingPdf ? 'Menyiapkan PDF...' : 'Unduh PDF (A4)'}
          </button>
        </div>
      </div>

      {/* Control Grid: Filter Cetak + Pengaturan Warna Dinamis */}
      <div className="print:hidden grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Filter Cetak Fleksibel */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-700" />
              <h2 className="text-sm font-bold text-slate-900">Filter Data Siswa</h2>
            </div>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {activeStudentsCount} siswa aktif terdaftar
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'selected', label: 'Pilih Siswa', icon: CheckSquare },
                { id: 'class', label: 'Per Kelas', icon: Users },
                { id: 'all', label: 'Semua Kelas', icon: IdCard }
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = filterMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilterMode(opt.id)}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {filterMode === 'selected' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Cari Nama / NIS / NISN
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={studentQuery}
                      onChange={(e) => setStudentQuery(e.target.value)}
                      placeholder="Ketik nama atau NISN..."
                      className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Saring Kelas di Daftar
                  </label>
                  <select
                    value={pickerClassFilter}
                    onChange={(e) => setPickerClassFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  >
                    <option value="all">Semua Kelas ({activeStudentsCount} siswa)</option>
                    {sortedClassrooms.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-slate-700 tabular-nums">
                  {selectedStudentIds.length} siswa dipilih untuk dicetak
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={selectAllVisibleInPicker}
                    disabled={searchablePickerStudents.length === 0}
                    className="font-semibold text-slate-700 hover:text-slate-900 underline disabled:opacity-40 cursor-pointer"
                  >
                    Pilih Semua Terlihat ({searchablePickerStudents.length})
                  </button>
                  <button
                    type="button"
                    onClick={clearSelectedStudents}
                    disabled={selectedStudentIds.length === 0}
                    className="font-semibold text-rose-600 hover:text-rose-700 underline disabled:opacity-40 cursor-pointer"
                  >
                    Kosongkan Pilihan
                  </button>
                </div>
              </div>

              <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white">
                {searchablePickerStudents.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400">
                    Tidak ada siswa aktif yang cocok dengan pencarian.
                  </div>
                ) : (
                  searchablePickerStudents.map((s) => {
                    const checked = selectedStudentIdSet.has(s.id);
                    return (
                      <label
                        key={s.id}
                        className={`flex items-center justify-between gap-3 px-3 py-2 text-xs cursor-pointer transition-colors ${
                          checked ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleStudentSelection(s.id)}
                            className="rounded border-slate-300 text-slate-900 focus:ring-0 shrink-0"
                          />
                          <span className="font-semibold text-slate-800 truncate">
                            {toTitleCaseName(s.name)}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                          {s.nisn || s.nis || '-'} · {classMap.get(s.classId) || '-'}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {filterMode === 'class' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Pilih Rombongan Belajar / Kelas
              </label>
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="w-full md:w-72 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              >
                {sortedClassrooms.map((cls) => {
                  const countInClass = students.filter(
                    (s) => s.classId === cls.id && s.status === 'Aktif'
                  ).length;
                  return (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({countInClass} siswa aktif)
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {filterMode === 'all' && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
              Menampilkan seluruh siswa berstatus <span className="font-semibold text-slate-900">Aktif</span>{' '}
              dari semua kelas ({sortedClassrooms.length} rombel), diurutkan per kelas dan abjad.
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeBackSheet}
                onChange={(e) => setIncludeBackSheet(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-0"
              />
              <span>Sertakan halaman belakang (Tata Tertib &amp; TTD Kepala Sekolah)</span>
            </label>

            <div className="flex items-center gap-4 text-xs text-slate-600 tabular-nums">
              <span>
                Kartu: <strong className="text-slate-900">{filteredStudents.length}</strong>
              </span>
              <span>
                Lembar A4:{' '}
                <strong className="text-slate-900">
                  {includeBackSheet ? a4Pages.length * 2 : a4Pages.length}
                </strong>
              </span>
            </div>
          </div>
        </section>

        {/* Pengaturan Warna Dinamis */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-slate-700" />
              <h2 className="text-sm font-bold text-slate-900">Tema Warna Kartu</h2>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={handleResetTheme}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Default
              </button>
            )}
          </div>

          {!isAdmin && (
            <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Pengaturan tema warna kartu hanya dapat diubah oleh Administrator.
            </div>
          )}

          <div>
            <div className="text-[11px] font-semibold text-slate-600 mb-2">
              Palet Warna Pilihan
            </div>
            <div className="flex flex-wrap gap-2">
              {KARTU_PELAJAR_THEME_PRESETS.map((preset) => {
                const isSelected =
                  theme.primaryColor === preset.theme.primaryColor &&
                  theme.accentColor === preset.theme.accentColor &&
                  theme.headerTextColor === preset.theme.headerTextColor;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => handleApplyPreset(preset.theme)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                      isSelected
                        ? 'border-slate-900 bg-slate-50 text-slate-900 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    } ${!isAdmin ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <span
                      className="w-3 h-3 rounded-xs border border-black/10"
                      style={{ backgroundColor: preset.theme.primaryColor }}
                    />
                    <span
                      className="w-2 h-3 rounded-xs border border-black/10"
                      style={{ backgroundColor: preset.theme.accentColor }}
                    />
                    <span>{preset.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Warna Utama
              </label>
              <label className="flex items-center gap-2 px-2 py-1.5 border border-slate-300 rounded-lg bg-white cursor-pointer">
                <input
                  type="color"
                  disabled={!isAdmin}
                  value={theme.primaryColor}
                  onChange={(e) => handleUpdateTheme({ primaryColor: e.target.value })}
                  className="w-6 h-6 p-0 border-0 bg-transparent cursor-pointer disabled:cursor-not-allowed"
                />
                <span className="text-[11px] font-mono text-slate-700 tabular-nums">
                  {theme.primaryColor}
                </span>
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Warna Aksen
              </label>
              <label className="flex items-center gap-2 px-2 py-1.5 border border-slate-300 rounded-lg bg-white cursor-pointer">
                <input
                  type="color"
                  disabled={!isAdmin}
                  value={theme.accentColor}
                  onChange={(e) => handleUpdateTheme({ accentColor: e.target.value })}
                  className="w-6 h-6 p-0 border-0 bg-transparent cursor-pointer disabled:cursor-not-allowed"
                />
                <span className="text-[11px] font-mono text-slate-700 tabular-nums">
                  {theme.accentColor}
                </span>
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Teks Header
              </label>
              <label className="flex items-center gap-2 px-2 py-1.5 border border-slate-300 rounded-lg bg-white cursor-pointer">
                <input
                  type="color"
                  disabled={!isAdmin}
                  value={theme.headerTextColor}
                  onChange={(e) => handleUpdateTheme({ headerTextColor: e.target.value })}
                  className="w-6 h-6 p-0 border-0 bg-transparent cursor-pointer disabled:cursor-not-allowed"
                />
                <span className="text-[11px] font-mono text-slate-700 tabular-nums">
                  {theme.headerTextColor}
                </span>
              </label>
            </div>
          </div>
        </section>
      </div>

      {/* Empty State */}
      {filteredStudents.length === 0 ? (
        <div className="print:hidden bg-white border border-slate-200 rounded-xl p-10 text-center">
          <IdCard className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-900">
            Belum ada kartu pelajar untuk ditampilkan
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Pastikan kelas atau siswa yang dipilih memiliki data siswa berstatus aktif pada menu Data Siswa.
          </p>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className="mt-4 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
          >
            Tampilkan Semua Siswa Aktif
          </button>
        </div>
      ) : (
        /* A4 Print & Preview Root */
        <div className="kartu-pelajar-print-root space-y-6 print:space-y-0">
          {a4Pages.map((pageStudents, pageIdx) => (
            <React.Fragment key={`front-page-${pageIdx}`}>
              <div className="print:flex print:flex-col print:items-center">
                <div className="print:hidden flex items-center justify-between max-w-[210mm] mx-auto mb-2 px-1 text-xs text-slate-500">
                  <span className="font-semibold text-slate-700">
                    Pratinjau Lembar A4 #{pageIdx + 1} (Sisi Depan)
                  </span>
                  <span className="tabular-nums">
                    {pageStudents.length} dari {CARDS_PER_A4_PAGE} slot kartu · Margin cetak 6mm × 10mm
                  </span>
                </div>

                <div className="overflow-x-auto pb-2 print:overflow-visible print:pb-0">
                  <div
                    className="kartu-pelajar-a4-page mx-auto bg-white border border-slate-200 shadow-xs rounded-sm"
                    style={{
                      width: '210mm',
                      padding: '6mm 10mm',
                      boxSizing: 'border-box'
                    }}
                  >
                    <div
                      className="kartu-pelajar-grid grid justify-between mx-auto"
                      style={{
                        gridTemplateColumns: 'repeat(2, 85.6mm)',
                        width: '181mm',
                        rowGap: '3.2mm'
                      }}
                    >
                      {pageStudents.map((student) => (
                        <StudentIdCardFront
                          key={student.id}
                          student={student}
                          school={school}
                          theme={theme}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {includeBackSheet && (
                <div className="print:flex print:flex-col print:items-center">
                  <div className="print:hidden flex items-center justify-between max-w-[210mm] mx-auto mb-2 px-1 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">
                      Lembar A4 #{pageIdx + 1} (Sisi Belakang — Cetak Bolak-Balik)
                    </span>
                    <span className="tabular-nums">
                      Tata tertib &amp; pengesahan Kepala Sekolah
                    </span>
                  </div>

                  <div className="overflow-x-auto pb-2 print:overflow-visible print:pb-0">
                    <div
                      className="kartu-pelajar-a4-page mx-auto bg-white border border-slate-200 shadow-xs rounded-sm"
                      style={{
                        width: '210mm',
                        padding: '6mm 10mm',
                        boxSizing: 'border-box'
                      }}
                    >
                      <div
                        className="kartu-pelajar-grid grid justify-between mx-auto"
                        style={{
                          gridTemplateColumns: 'repeat(2, 85.6mm)',
                          width: '181mm',
                          rowGap: '3.2mm'
                        }}
                      >
                        {pageStudents.map((student) => (
                          <StudentIdCardBack
                            key={`back-${student.id}`}
                            uid={student.id}
                            school={school}
                            theme={theme}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
};
