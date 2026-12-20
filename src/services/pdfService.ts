import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  SchoolProfile,
  Student,
  Classroom,
  Subject,
  AssessmentScore,
  Attendance,
  StudentExtracurricular,
  Extracurricular,
  HomeroomNote,
  Teacher,
  KokurikulerGroup,
  KokurikulerActivity,
  KokurikulerDescription,
  KokurikulerScore,
  KokurikulerDimensionMaster,
  TeachingAssignment,
  StudentMutation,
  StudentAchievement,
  GraduationSnapshot
} from '../types/erapor';
import { resolveEffectiveGraduationDocSource } from '../utils/graduationSnapshotHelper';
import { getTutWuriHandayaniDataUrl } from '../components/common/TutWuriHandayaniLogo';
import { getMerantiLogoDataUrl } from '../components/common/MerantiLogo';
import { sortSubjects } from '../utils/subjectSort';
import { sortStudentsAlphabetically } from '../utils/studentSort';
import { formatDisplayDate } from '../utils/dateFormat';
import {
  DEFAULT_DIPLOMA_NUMBER,
  formatPhysicalMeasure,
  formatStudentAge,
  resolveStudentAcceptedClass,
  resolveStudentAcceptedDate,
  resolveStudentDiplomaNumber,
  resolveStudentEntryYear,
  resolveStudentExitDate,
  resolveStudentGraduationDate
} from '../utils/studentAdmissionHelper';
import {
  isStudentUnplotted,
  UNPLOTTED_CLASS_LABEL
} from '../utils/studentPlacementHelper';
import {
  formatKokurikulerDescriptionForRapor,
  getSubdimensionMap
} from '../utils/kokurikulerHelper';
import {
  buildPdfExtracurricularTableBody,
  resolveStudentExtracurricularRows
} from '../utils/extracurricularReportHelper';
import {
  buildElectiveTranscriptTableRows,
  buildReportGradeRows,
  ELECTIVE_TRANSCRIPT_DISCLAIMER,
  ELECTIVE_TRANSCRIPT_SUBTITLE,
  ELECTIVE_TRANSCRIPT_TITLE,
  ElectiveHistoryRow,
  getElectiveHistoryRows,
  hasEnteredAssessmentScore,
  hasEnteredNumericScore,
  normalizeAcademicYearValue,
  normalizeSemesterValue
} from '../utils/electiveSubjectHelper';
import {
  StudentTranscriptComputation,
  computeStudentFiveSemesterAverages,
  computeStudentTranscript,
  extractSnpdbYear,
  formatCorrespondenceDocumentNumber,
  formatIndonesianTitleDate,
  formatStudentClassForSurat,
  formatTranscriptBirthPlaceDate,
  formatTranscriptDecimal,
  formatTranscriptDocumentNumber,
  getSklSubjectLabel
} from '../utils/transcriptHelper';

export interface ReportCardExportOptions {
  school: SchoolProfile;
  student: Student;
  classroom: Classroom;
  homeroomTeacher: Teacher | undefined;
  subjects: Subject[];
  scores: AssessmentScore[];
  attendance: Attendance | undefined;
  extracurriculars: Extracurricular[];
  studentExtracurriculars: StudentExtracurricular[];
  homeroomNote: HomeroomNote | undefined;
  academicYear: string;
  semester: string;
  teachingAssignments?: TeachingAssignment[];
  kokurikulerGroups?: KokurikulerGroup[];
  kokurikulerActivities?: KokurikulerActivity[];
  kokurikulerDescriptions?: KokurikulerDescription[];
  kokurikulerScores?: KokurikulerScore[];
}

export interface BatchClassReportOptions {
  school: SchoolProfile;
  classroom: Classroom;
  students: Student[];
  homeroomTeacher: Teacher | undefined;
  subjects: Subject[];
  scores: AssessmentScore[];
  attendanceList: Attendance[];
  extracurriculars: Extracurricular[];
  studentExtracurriculars: StudentExtracurricular[];
  homeroomNotes: HomeroomNote[];
  academicYear: string;
  semester: string;
  mode?: 'complete' | 'gradesOnly';
  teachingAssignments?: TeachingAssignment[];
  kokurikulerGroups?: KokurikulerGroup[];
  kokurikulerActivities?: KokurikulerActivity[];
  kokurikulerDescriptions?: KokurikulerDescription[];
  kokurikulerScores?: KokurikulerScore[];
}

/**
 * HALAMAN 1: SAMPUL RAPOR (Cover Sheet)
 * Berdasarkan gambar referensi 1 (cover_73cd4ce7.jfif)
 */
export const buildCoverPage = (
  doc: jsPDF,
  school: SchoolProfile,
  student: Student,
  academicYear: string,
  logoBase64?: string
) => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('LAPORAN', pageWidth / 2, 42, { align: 'center' });
  doc.setFontSize(12.5);
  doc.text('HASIL BELAJAR PESERTA DIDIK', pageWidth / 2, 50, { align: 'center' });
  doc.text('SEKOLAH MENENGAH PERTAMA', pageWidth / 2, 57.5, { align: 'center' });
  doc.text('(SMP)', pageWidth / 2, 65, { align: 'center' });

  // Center: Tut Wuri Handayani Logo
  if (logoBase64) {
    const logoSize = 58;
    const logoX = (pageWidth - logoSize) / 2;
    doc.addImage(logoBase64, 'PNG', logoX, 90, logoSize, logoSize);
  } else {
    // Vector placeholder if logo not available
    const logoSize = 50;
    const logoX = (pageWidth - logoSize) / 2;
    doc.setDrawColor(2, 132, 199);
    doc.setLineWidth(1);
    doc.circle(pageWidth / 2, 115, 25);
    doc.setFontSize(9);
    doc.text('TUT WURI HANDAYANI', pageWidth / 2, 116, { align: 'center' });
  }

  // Student Identity Box
  const boxW = 138;
  const boxX = (pageWidth - boxW) / 2;

  // Nama Siswa Box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('NAMA PESERTA DIDIK', pageWidth / 2, 172, { align: 'center' });

  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.5);
  doc.rect(boxX, 178, boxW, 12);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(student.name.toUpperCase(), pageWidth / 2, 185.5, { align: 'center' });

  // NIS / NISN Box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('NIS / NISN', pageWidth / 2, 202, { align: 'center' });

  doc.rect(boxX, 208, boxW, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text(`${student.nis || '-'} / ${student.nisn || '-'}`, pageWidth / 2, 215, { align: 'center' });

  // Bottom Institution Signature
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH', pageWidth / 2, pageHeight - 38, { align: 'center' });
  doc.text('REPUBLIK INDONESIA', pageWidth / 2, pageHeight - 31, { align: 'center' });
};

/**
 * HALAMAN 2: IDENTITAS SEKOLAH (School Identity Sheet)
 * Berdasarkan gambar referensi 2 (data_sekolah_dc5b549c.jfif)
 * Catatan instruksi user: "Logo Garuda Pancasila.( hilangkan logo garuda nya)"
 */
export const buildSchoolProfilePage = (
  doc: jsPDF,
  school: SchoolProfile
) => {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Judul Halaman Resmi
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('LAPORAN', pageWidth / 2, 45, { align: 'center' });
  doc.setFontSize(11.5);
  doc.text('HASIL PENCAPAIAN KOMPETENSI PESERTA DIDIK', pageWidth / 2, 53, { align: 'center' });
  doc.text('SEKOLAH MENENGAH PERTAMA', pageWidth / 2, 60, { align: 'center' });
  doc.text('( SMP )', pageWidth / 2, 67, { align: 'center' });

  // Data Tabel Identitas Sekolah (3 kolom agar tanda ':' sejajar rapi & tanpa tab)
  const schoolRows = [
    ['Nama Sekolah', ':', school.name || '-'],
    ['NPSN', ':', school.npsn || '-'],
    ['NSS', ':', school.nss || '-'],
    ['Alamat Sekolah', ':', school.address || '-'],
    ['Kode Pos', ':', school.postalCode || '-'],
    ['Telepon', ':', school.phone || '-'],
    ['Kelurahan / Desa', ':', school.desa || '-'],
    ['Kecamatan', ':', school.kecamatan || '-'],
    ['Kabupaten / Kota', ':', school.kabupaten || '-'],
    ['Provinsi', ':', school.provinsi || '-'],
    ['Website', ':', school.website || '-'],
    ['E-mail', ':', school.email || '-']
  ];

  autoTable(doc, {
    startY: 90,
    body: schoolRows,
    theme: 'plain',
    rowPageBreak: 'avoid',
    styles: {
      fontSize: 9.5,
      cellPadding: 3,
      textColor: [20, 20, 20],
      font: 'helvetica'
    },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: 'normal' },
      1: { cellWidth: 5, halign: 'center' },
      2: { cellWidth: 115 }
    },
    margin: { left: 24, right: 20 }
  });
};

/**
 * HALAMAN 3: IDENTITAS PESERTA DIDIK (Student Biodata Sheet)
 */
export const buildStudentBiodataPage = (
  doc: jsPDF,
  school: SchoolProfile,
  student: Student,
  classroom: Classroom
) => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Judul Resmi Halaman Identitas
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(20, 20, 20);
  doc.text('IDENTITAS PESERTA DIDIK', pageWidth / 2, 28, { align: 'center' });

  // Numbered fields 1 to 16
  const parentAddress = student.parentAddress || student.address;
  const acceptedClass = resolveStudentAcceptedClass(student, classroom);
  const acceptedDate = resolveStudentAcceptedDate(student, classroom, school);
  const familyStatus = student.familyStatus || 'Anak Kandung';
  const childOrder = student.childOrder ? String(student.childOrder) : '-';
  const homePhone = student.homePhone || student.parentPhone || '-';
  const previousSchool = student.previousSchool || 'SD / Sederajat';

  // 4-Column structure: [No, Label, Colon, Value] ensures 100% straight vertical alignment
  const rows = [
    ['1.', 'Nama Peserta Didik (Lengkap)', ':', student.name],
    ['2.', 'Nomor Induk Siswa Nasional', ':', student.nisn || '-'],
    ['3.', 'Tempat Tanggal Lahir', ':', `${student.pob || '-'}, ${formatDisplayDate(student.dob)}`],
    ['4.', 'Jenis Kelamin', ':', student.gender === 'L' ? 'Laki-laki' : 'Perempuan'],
    ['5.', 'Agama', ':', student.religion || '-'],
    ['6.', 'Status dalam keluarga', ':', familyStatus],
    ['7.', 'Anak ke', ':', childOrder],
    ['8.', 'Alamat Peserta Didik', ':', student.address || '-'],
    ['9.', 'Nomor Telepon Rumah', ':', homePhone],
    ['10.', 'Sekolah Asal', ':', previousSchool],
    ['11.', 'Diterima di sekolah ini', '', ''],
    ['', '   Di kelas', ':', acceptedClass],
    ['', '   Pada tanggal', ':', acceptedDate],
    ['12.', 'Nama Orang Tua', '', ''],
    ['', '   a. Ayah', ':', student.fatherName || '-'],
    ['', '   b. Ibu', ':', student.motherName || '-'],
    ['13.', 'Alamat Orang Tua', ':', parentAddress],
    ['14.', 'Nomor Telepon Rumah', ':', student.parentPhone || homePhone || '-'],
    ['15.', 'Pekerjaan Orang Tua', '', ''],
    ['', '   a. Ayah', ':', student.fatherJob || '-'],
    ['', '   b. Ibu', ':', student.motherJob || '-'],
    ['16.', 'Nama Wali Peserta Didik', ':', student.guardianName || '-'],
    ['', '   Alamat Wali Peserta Didik', ':', student.guardianAddress || '-'],
    ['', '   Nomor Telepon Rumah', ':', student.guardianPhone || '-'],
    ['', '   Pekerjaan Wali Peserta Didik', ':', student.guardianJob || '-']
  ];

  autoTable(doc, {
    startY: 34,
    body: rows,
    theme: 'plain',
    styles: {
      fontSize: 8.5,
      cellPadding: 1.3,
      textColor: [20, 20, 20],
      font: 'helvetica'
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'left' },
      1: { cellWidth: 54, fontStyle: 'normal' },
      2: { cellWidth: 4, halign: 'center' },
      3: { cellWidth: 110 }
    },
    margin: { left: 18, right: 16 }
  });

  const finalY = (doc as any).lastAutoTable.finalY + 6;

  // Kotak Pas Foto Siswa (3 x 4 cm = 28mm x 37mm) diposisikan di dekat tanda tangan (posisi cap sebelumnya)
  const photoW = 28;
  const photoH = 37;
  const photoX = 66;
  const photoY = Math.min(finalY, pageHeight - 55);

  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.4);
  doc.rect(photoX, photoY, photoW, photoH);
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Pas Foto\n3 x 4 cm', photoX + photoW / 2, photoY + 16, { align: 'center' });

  // Tanda Tangan Kepala Sekolah di kanan bawah
  const signX = pageWidth - 68;
  const signY = photoY;
  doc.setTextColor(20, 20, 20);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`${school.reportPlace.toUpperCase()}, ${school.reportDate}`, signX, signY);
  doc.text('Kepala Sekolah,', signX, signY + 4.5);

  const nameY = signY + 28;
  doc.setFont('helvetica', 'bold');
  doc.text(school.headmasterName, signX, nameY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`NIP. ${school.headmasterNip}`, signX, nameY + 4);
};

/**
 * HALAMAN 4 DAN SETERUSNYA: ISI RAPOR HASIL BELAJAR (Grades, Ekskul, Absensi, Tanda Tangan)
 */
export const buildReportContentPages = (
  doc: jsPDF,
  options: ReportCardExportOptions,
  startOnNewPage = true
) => {
  if (startOnNewPage) {
    doc.addPage();
  }

  const {
    school,
    student,
    classroom,
    homeroomTeacher,
    subjects,
    scores,
    attendance,
    extracurriculars,
    studentExtracurriculars,
    homeroomNote,
    academicYear,
    semester,
    teachingAssignments = [],
    kokurikulerGroups = [],
    kokurikulerActivities = [],
    kokurikulerDescriptions = [],
    kokurikulerScores = []
  } = options;

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const sideMargin = 10;
  const maxContentY = pageHeight - 10;

  // Title (Standar Kurikulum Merdeka - Tanpa Kop Surat di Halaman Nilai)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('LAPORAN HASIL BELAJAR (RAPOR)', pageWidth / 2, 13, { align: 'center' });
  doc.setFontSize(8.5);
  doc.text(`KURIKULUM MERDEKA - TAHUN PELAJARAN ${academicYear}`, pageWidth / 2, 17.5, { align: 'center' });

  // Student Identity Grid with perfectly aligned colons using autoTable (total width 190mm)
  const identityRows = [
    ['Nama Peserta Didik', ':', student.name, 'Kelas', ':', classroom.name],
    ['NIS / NISN', ':', `${student.nis || '-'} / ${student.nisn || '-'}`, 'Fase', ':', 'Fase D'],
    ['Nama Sekolah', ':', school.name, 'Semester', ':', semester],
    ['Alamat Sekolah', ':', school.address, 'Tahun Pelajaran', ':', academicYear]
  ];

  autoTable(doc, {
    startY: 22,
    body: identityRows,
    theme: 'plain',
    rowPageBreak: 'avoid',
    styles: {
      fontSize: 8.2,
      cellPadding: 1,
      textColor: [20, 20, 20],
      font: 'helvetica'
    },
    columnStyles: {
      0: { cellWidth: 33, fontStyle: 'normal' },
      1: { cellWidth: 3.5, halign: 'center' },
      2: { cellWidth: 71.5, fontStyle: 'bold' },
      3: { cellWidth: 28, fontStyle: 'normal' },
      4: { cellWidth: 3.5, halign: 'center' },
      5: { cellWidth: 50.5, fontStyle: 'bold' }
    },
    margin: { left: sideMargin, right: sideMargin, top: 10, bottom: 10 }
  });

  let currentY = (doc as any).lastAutoTable.finalY + 5;

  // A. Subject Grades Table Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text('A. Nilai Hasil Belajar & Capaian Kompetensi', sideMargin, currentY);
  currentY += 3;

  // Subject Grades Table (total width 190mm -> roomier padding fills Page 1 cleanly from No. 1–12 BMR)
  const tableRows = buildReportGradeRows({
    subjects,
    scores,
    studentId: student.id,
    studentName: student.name,
    classId: classroom.id,
    academicYear,
    semester: (semester === 'Genap' ? 'Genap' : 'Ganjil'),
    teachingAssignments
  }).map((row) => [
    row.no,
    row.subjectName,
    row.finalScoreText,
    row.competenceText
  ]);

  autoTable(doc, {
    startY: currentY,
    head: [['No', 'Mata Pelajaran', 'Nilai Akhir', 'Capaian Kompetensi']],
    body: tableRows,
    theme: 'plain',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: {
      fontSize: 7.5,
      cellPadding: { top: 2.1, bottom: 2.1, left: 2.2, right: 2.2 },
      lineColor: [100, 100, 100],
      lineWidth: 0.1,
      textColor: [20, 20, 20],
      valign: 'top',
      overflow: 'linebreak'
    },
    headStyles: {
      fillColor: [240, 244, 248],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
      cellPadding: { top: 2, bottom: 2, left: 2, right: 2 }
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 42 },
      2: { halign: 'center', cellWidth: 14, fontStyle: 'bold' },
      3: { cellWidth: 125 }
    },
    margin: { left: sideMargin, right: sideMargin, top: 10, bottom: 10 }
  });

  // Clean page break before Section B so Page 1 = Identity + A (1–12 BMR), Page 2 = B, C, D, E, F + Signatures
  doc.addPage();
  let finalY = 14;

  // B. Kegiatan Kokurikuler (Capaian Profil Lulusan)
  const studentGroups = kokurikulerGroups.filter(
    (g) =>
      g.academicYear === academicYear &&
      g.semester === semester &&
      Array.isArray(g.studentIds) &&
      g.studentIds.includes(student.id)
  );
  const studentGroupIds = new Set(studentGroups.map((g) => g.id));
  const studentActivities = kokurikulerActivities
    .filter(
      (a) =>
        a.academicYear === academicYear &&
        a.semester === semester &&
        studentGroupIds.has(a.groupId)
    )
    .sort((a, b) => a.orderIndex - b.orderIndex);

  const studentDescMap = new Map(
    kokurikulerDescriptions
      .filter(
        (d) =>
          d.studentId === student.id &&
          d.academicYear === academicYear &&
          d.semester === semester
      )
      .map((d) => [`${d.groupId}_${d.activityId}`, d])
  );

  const studentKokScores = kokurikulerScores.filter(
    (sc) =>
      sc.studentId === student.id &&
      sc.academicYear === academicYear &&
      sc.semester === semester
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('B. Kegiatan Kokurikuler (Capaian Profil Lulusan)', sideMargin, finalY);
  finalY += 2.5;

  const kokurikulerRows = studentActivities.map((act, idx) => {
    const grp = studentGroups.find((g) => g.id === act.groupId);
    const savedDesc = studentDescMap.get(`${act.groupId}_${act.id}`);
    const actScores = studentKokScores.filter(
      (sc) => sc.activityId === act.id && sc.groupId === act.groupId
    );

    let descText = savedDesc?.description?.trim() || '';
    if (!descText) {
      if (actScores.length > 0) {
        const levelsText = Array.from(new Set(actScores.map((s) => s.level))).join(', ');
        descText = `Peserta didik telah mengikuti kegiatan ${act.name} dengan capaian kompetensi pada tingkatan ${levelsText}. (Deskripsi akhir belum difinalisasi).`;
      } else {
        descText = 'Capaian kegiatan kokurikuler untuk periode ini belum diinput oleh koordinator/guru terkait.';
      }
    }

    const formattedDescText = formatKokurikulerDescriptionForRapor(descText, {
      studentName: student.name,
      activityName: act.name
    });

    return [
      idx + 1,
      `${act.name}\nTema: ${act.theme}${grp ? ` (${grp.name})` : ''}`,
      formattedDescText
    ];
  });

  if (kokurikulerRows.length === 0) {
    kokurikulerRows.push([
      '-',
      'Belum ada kegiatan kokurikuler terdaftar',
      `Siswa belum terdaftar pada kelompok kegiatan kokurikuler untuk Tahun Pelajaran ${academicYear} Semester ${semester}.`
    ] as any);
  }

  autoTable(doc, {
    startY: finalY,
    head: [['No', 'Kegiatan Kokurikuler & Tema', 'Capaian & Deskripsi Profil Lulusan']],
    body: kokurikulerRows,
    theme: 'plain',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: {
      fontSize: 7.8,
      cellPadding: { top: 2, bottom: 2, left: 2.2, right: 2.2 },
      lineColor: [100, 100, 100],
      lineWidth: 0.1,
      textColor: [20, 20, 20],
      valign: 'top'
    },
    headStyles: { fillColor: [240, 244, 248], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 56, fontStyle: 'bold' },
      2: { cellWidth: 125 }
    },
    margin: { left: sideMargin, right: sideMargin, top: 10, bottom: 10 }
  });

  finalY = (doc as any).lastAutoTable.finalY + 6;
  if (finalY > maxContentY - 26) {
    doc.addPage();
    finalY = 12;
  }

  // C. Extracurriculars
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('C. Kegiatan Ekstrakurikuler', sideMargin, finalY);
  finalY += 2.5;

  const resolvedEkskulRows = resolveStudentExtracurricularRows({
    studentId: student.id,
    academicYear,
    semester,
    extracurriculars,
    studentExtracurriculars
  });
  const ekskulRows = buildPdfExtracurricularTableBody(resolvedEkskulRows);

  autoTable(doc, {
    startY: finalY,
    head: [['No', 'Kegiatan Ekstrakurikuler', 'Predikat', 'Keterangan']],
    body: ekskulRows,
    theme: 'plain',
    rowPageBreak: 'avoid',
    styles: {
      fontSize: 7.4,
      cellPadding: { top: 1.3, bottom: 1.3, left: 1.8, right: 1.8 },
      lineColor: [100, 100, 100],
      lineWidth: 0.1
    },
    headStyles: { fillColor: [240, 244, 248], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 52 },
      2: { halign: 'center', cellWidth: 26 },
      3: { cellWidth: 103 }
    },
    margin: { left: sideMargin, right: sideMargin, top: 10, bottom: 10 }
  });

  finalY = (doc as any).lastAutoTable.finalY + 6;
  if (finalY > maxContentY - 24) {
    doc.addPage();
    finalY = 14;
  }

  // D. Attendance Box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('D. Ketidakhadiran', sideMargin, finalY);
  finalY += 2.5;

  autoTable(doc, {
    startY: finalY,
    body: [
      ['Sakit', `${attendance?.sakit ?? 0} hari`],
      ['Izin', `${attendance?.izin ?? 0} hari`],
      ['Tanpa Keterangan', `${attendance?.alpa ?? 0} hari`]
    ],
    theme: 'plain',
    tableWidth: 90,
    rowPageBreak: 'avoid',
    styles: {
      fontSize: 7.4,
      cellPadding: { top: 1.2, bottom: 1.2, left: 2, right: 2 },
      lineColor: [100, 100, 100],
      lineWidth: 0.1
    },
    columnStyles: {
      0: { cellWidth: 52 },
      1: { cellWidth: 38, halign: 'center' }
    },
    margin: { left: sideMargin, right: sideMargin, top: 10, bottom: 10 }
  });

  finalY = (doc as any).lastAutoTable.finalY + 6;
  if (finalY > maxContentY - 18) {
    doc.addPage();
    finalY = 14;
  }

  // E. Homeroom Note
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('E. Catatan Wali Kelas', sideMargin, finalY);
  finalY += 2.5;

  const noteText = homeroomNote?.growthNote
    ? `${homeroomNote.growthNote} ${homeroomNote.suggestions || ''}`
    : 'Terus pertahankan motivasi belajar, tingkatkan kedisiplinan dan keaktifan di kelas.';

  autoTable(doc, {
    startY: finalY,
    body: [[noteText]],
    theme: 'plain',
    rowPageBreak: 'avoid',
    styles: {
      fontSize: 7.4,
      cellPadding: { top: 1.8, bottom: 1.8, left: 2.2, right: 2.2 },
      lineColor: [100, 100, 100],
      lineWidth: 0.1
    },
    margin: { left: sideMargin, right: sideMargin, top: 10, bottom: 10 }
  });

  finalY = (doc as any).lastAutoTable.finalY + 6;

  // F. Promotion decision (if Genap semester)
  if (semester === 'Genap') {
    if (finalY > maxContentY - 15) {
      doc.addPage();
      finalY = 14;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('F. Keputusan Kenaikan Kelas / Kelulusan', sideMargin, finalY);
    finalY += 2.5;

    const defaultDecision =
      classroom.gradeLevel === '7'
        ? 'Naik ke Kelas VIII'
        : classroom.gradeLevel === '8'
        ? 'Naik ke Kelas IX'
        : 'Lulus dari Satuan Pendidikan SMP Negeri 1 Rangsang';
    const decision =
      homeroomNote?.promotionDecision && homeroomNote.promotionDecision !== 'Belum Ditentukan'
        ? homeroomNote.promotionDecision
        : defaultDecision;
    autoTable(doc, {
      startY: finalY,
      body: [[`Berdasarkan pencapaian seluruh kriteria, siswa ditetapkan: ${decision.toUpperCase()}`]],
      theme: 'plain',
      rowPageBreak: 'avoid',
      styles: {
        fontSize: 7.8,
        cellPadding: { top: 1.8, bottom: 1.8, left: 2.2, right: 2.2 },
        fontStyle: 'bold',
        lineColor: [100, 100, 100],
        lineWidth: 0.1
      },
      margin: { left: sideMargin, right: sideMargin, top: 10, bottom: 10 }
    });
    finalY = (doc as any).lastAutoTable.finalY + 4;
  }

  // Check if enough space for signatures (~56mm needed)
  if (finalY > maxContentY - 58) {
    doc.addPage();
    finalY = 14;
  }

  // Signatures Section
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const signY = finalY + 3;
  const col1 = 18;
  const col2 = pageWidth - 65;

  doc.text('Mengetahui,', col1, signY);
  doc.text('Orang Tua / Wali Siswa,', col1, signY + 4);

  doc.text(`${school.reportPlace}, ${school.reportDate}`, col2, signY);
  doc.text('Wali Kelas,', col2, signY + 4);

  const nameY = signY + 21;
  const parentSignName = student.fatherName || student.motherName || 'Orang Tua / Wali Siswa';
  doc.setFont('helvetica', 'bold');
  doc.text(`( ${parentSignName} )`, col1, nameY);
  doc.setFont('helvetica', 'normal');

  const teacherName = homeroomTeacher?.name || 'Wali Kelas';
  const teacherNip = homeroomTeacher?.nip || '-';
  doc.setFont('helvetica', 'bold');
  doc.text(teacherName, col2, nameY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.text(`NIP. ${teacherNip}`, col2, nameY + 3.8);

  // Center: Kepala Sekolah
  const kepsekY = nameY + 10;
  doc.setFontSize(8.2);
  doc.text('Mengetahui,', pageWidth / 2, kepsekY, { align: 'center' });
  doc.text('Kepala SMP Negeri 1 Rangsang,', pageWidth / 2, kepsekY + 4, { align: 'center' });

  const kepsekNameY = kepsekY + 20;
  doc.setFont('helvetica', 'bold');
  doc.text(school.headmasterName, pageWidth / 2, kepsekNameY, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`NIP. ${school.headmasterNip}`, pageWidth / 2, kepsekNameY + 4, { align: 'center' });
};

/**
 * A. CETAK RAPOR LENGKAP (Full Report Card: Sampul + Identitas Sekolah + Identitas Siswa + Isi Rapor)
 */
export const generateCompleteReportPDF = async (options: ReportCardExportOptions) => {
  const { school, student, classroom, academicYear } = options;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const logoBase64 = await getTutWuriHandayaniDataUrl();

  // 1. Halaman 1: Sampul
  buildCoverPage(doc, school, student, academicYear, logoBase64);

  // 2. Halaman 2: Identitas Sekolah
  doc.addPage();
  buildSchoolProfilePage(doc, school);

  // 3. Halaman 3: Keterangan Tentang Diri Peserta Didik
  doc.addPage();
  buildStudentBiodataPage(doc, school, student, classroom);

  // 4. Halaman 4+: Isi Rapor Nilai & Capaian
  buildReportContentPages(doc, options, true);

  // Save
  doc.save(
    `Rapor_Lengkap_${student.nisn}_${student.name.replace(/\s+/g, '_')}_${classroom.name.replace(/\s+/g, '_')}.pdf`
  );
};

/**
 * B. CETAK ISI RAPOR SAJA (Grades only, without cover and identity pages)
 */
export const buildSingleReportCardPDFDoc = (options: ReportCardExportOptions): jsPDF => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  buildReportContentPages(doc, options, false);
  return doc;
};

export const generateSingleReportCardPDF = (options: ReportCardExportOptions) => {
  const { student, classroom } = options;
  const doc = buildSingleReportCardPDFDoc(options);

  doc.save(
    `Isi_Rapor_${student.nisn}_${student.name.replace(/\s+/g, '_')}_${classroom.name.replace(/\s+/g, '_')}.pdf`
  );
};

/**
 * D. CETAK SELURUH SISWA DALAM KELAS (Batch Export)
 */
export const generateClassBatchReportPDF = async (
  options: BatchClassReportOptions,
  onProgress?: (current: number, total: number, name: string) => void
) => {
  const {
    school,
    classroom,
    students,
    homeroomTeacher,
    subjects,
    scores,
    attendanceList,
    extracurriculars,
    studentExtracurriculars,
    homeroomNotes,
    academicYear,
    semester,
    mode = 'complete',
    teachingAssignments = [],
    kokurikulerGroups = [],
    kokurikulerActivities = [],
    kokurikulerDescriptions = [],
    kokurikulerScores = []
  } = options;

  if (!students || students.length === 0) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const logoBase64 = mode === 'complete' ? await getTutWuriHandayaniDataUrl() : undefined;
  const sortedStudents = sortStudentsAlphabetically(students);
  const total = sortedStudents.length;

  for (let i = 0; i < total; i++) {
    const student = sortedStudents[i];
    if (onProgress) {
      onProgress(i + 1, total, student.name);
    }

    const studentScores = scores.filter(
      (sc) =>
        sc.studentId === student.id &&
        sc.academicYear === academicYear &&
        sc.semester === semester
    );

    const studentAtt = attendanceList.find(
      (a) =>
        a.studentId === student.id &&
        a.academicYear === academicYear &&
        a.semester === semester
    );

    const studentEkskuls = studentExtracurriculars.filter(
      (e) =>
        e.studentId === student.id &&
        e.academicYear === academicYear &&
        e.semester === semester
    );

    const studentNote = homeroomNotes.find(
      (n) =>
        n.studentId === student.id &&
        n.academicYear === academicYear &&
        n.semester === semester
    );

    const reportOpts: ReportCardExportOptions = {
      school,
      student,
      classroom,
      homeroomTeacher,
      subjects,
      scores: studentScores,
      attendance: studentAtt,
      extracurriculars,
      studentExtracurriculars: studentEkskuls,
      homeroomNote: studentNote,
      academicYear,
      semester,
      teachingAssignments,
      kokurikulerGroups,
      kokurikulerActivities,
      kokurikulerDescriptions,
      kokurikulerScores
    };

    if (i > 0) {
      doc.addPage();
    }

    if (mode === 'complete') {
      // Halaman 1: Sampul
      buildCoverPage(doc, school, student, academicYear, logoBase64);
      // Halaman 2: Identitas Sekolah
      doc.addPage();
      buildSchoolProfilePage(doc, school);
      // Halaman 3: Biodata Siswa
      doc.addPage();
      buildStudentBiodataPage(doc, school, student, classroom);
      // Halaman 4+: Isi Rapor
      buildReportContentPages(doc, reportOpts, true);
    } else {
      // Hanya Isi Rapor
      buildReportContentPages(doc, reportOpts, false);
    }

    // Small delay to let browser breathe
    await new Promise((r) => setTimeout(r, 20));
  }

  const modeName = mode === 'complete' ? 'Lengkap' : 'Isi_Nilai';
  doc.save(
    `Rapor_${modeName}_Kelas_${classroom.name.replace(/\s+/g, '_')}_${academicYear.replace('/', '-')}_${semester}.pdf`
  );
};

// Export Biodata Lengkap Saja
export const generateBiodataSiswaPDF = (options: {
  school: SchoolProfile;
  student: Student;
  classroom: Classroom;
}) => {
  const { school, student, classroom } = options;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  buildStudentBiodataPage(doc, school, student, classroom);

  doc.save(`Biodata_${student.nisn}_${student.name.replace(/\s+/g, '_')}.pdf`);
};

// Export Leger PDF (buildable cleanly for both browser download & verification)
export const buildLegerPDFDoc = (
  classroom: Classroom,
  students: Student[],
  subjects: Subject[],
  scores: AssessmentScore[],
  school: SchoolProfile,
  academicYear: string,
  semester: string,
  homeroomTeacher?: Teacher,
  logoBase64?: string
): jsPDF => {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
  const margin = 10;
  const usableWidth = pageWidth - margin * 2; // 277mm

  const schoolName = school.name || 'SMP Negeri 1 Rangsang';
  const schoolKab = school.kabupaten || 'Kepulauan Meranti';
  const schoolKec = school.kecamatan || 'Rangsang';
  const schoolAddress = school.address || 'Jl. Pendidikan';
  const waliName = homeroomTeacher?.name || '-';
  const waliNip = homeroomTeacher?.nip ? `NIP. ${homeroomTeacher.nip}` : '';

  // 1. Top decorative gradient-style accent bar (Navy Blue + Emerald + Amber strip)
  doc.setFillColor(30, 64, 175); // Blue-800
  doc.rect(0, 0, pageWidth, 3.2, 'F');
  doc.setFillColor(16, 185, 129); // Emerald-500
  doc.rect(pageWidth * 0.65, 0, pageWidth * 0.22, 3.2, 'F');
  doc.setFillColor(245, 158, 11); // Amber-500
  doc.rect(pageWidth * 0.87, 0, pageWidth * 0.13, 3.2, 'F');

  // 2. Kop Sekolah
  if (logoBase64) {
    doc.addImage(logoBase64, 'PNG', margin + 2, 6, 15, 15);
  }

  doc.setTextColor(30, 58, 138);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`PEMERINTAH KABUPATEN ${schoolKab.toUpperCase()} • DINAS PENDIDIKAN DAN KEBUDAYAAN`, pageWidth / 2, 9.5, {
    align: 'center'
  });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11.5);
  doc.text(`LEGER NILAI HASIL BELAJAR PESERTA DIDIK — ${schoolName.toUpperCase()}`, pageWidth / 2, 14.8, {
    align: 'center'
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `NPSN: ${school.npsn || '10400880'} • ${schoolAddress}, Kec. ${schoolKec}, Kab. ${schoolKab}`,
    pageWidth / 2,
    19.2,
    { align: 'center' }
  );

  // 3. Kartu Info Rombel, Wali Kelas & Tahun Pelajaran (Soft Colored Banner)
  doc.setFillColor(239, 246, 255); // Blue-50
  doc.setDrawColor(147, 197, 253); // Blue-300
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, 22, usableWidth, 9.5, 1.8, 1.8, 'FD');

  // Left accent inside info pill
  doc.setFillColor(37, 99, 235);
  doc.roundedRect(margin, 22, 2.2, 9.5, 1, 1, 'F');

  doc.setFontSize(8);
  doc.setTextColor(30, 58, 138);
  doc.setFont('helvetica', 'bold');
  doc.text(`Kelas / Rombel : ${classroom.name}`, margin + 6, 27.8);

  doc.setTextColor(6, 95, 70);
  doc.text(
    `Wali Kelas : ${waliName}${waliNip ? ` (${waliNip})` : ''}`,
    pageWidth / 2,
    27.8,
    { align: 'center' }
  );

  doc.setTextColor(55, 48, 163);
  doc.text(
    `TP ${academicYear} • Semester ${semester}`,
    pageWidth - margin - 5,
    27.8,
    { align: 'right' }
  );

  // 4. Map scores (aligned with Cetak Rapor)
  const normYear = normalizeAcademicYearValue(academicYear);
  const normSem = normalizeSemesterValue(semester);
  const classStudentIdSet = new Set(students.map((s) => s.id));
  const scoreMap = new Map<string, Map<string, number>>();
  scores.forEach((sc) => {
    if (
      (sc.classId === classroom.id || classStudentIdSet.has(sc.studentId)) &&
      normalizeSemesterValue(sc.semester) === normSem &&
      normalizeAcademicYearValue(sc.academicYear) === normYear &&
      hasEnteredNumericScore(sc)
    ) {
      const resolvedVal = sc.manualFinalScore ?? sc.finalScore;
      if (typeof resolvedVal === 'number' && Number.isFinite(resolvedVal)) {
        if (!scoreMap.has(sc.studentId)) scoreMap.set(sc.studentId, new Map());
        scoreMap.get(sc.studentId)!.set(sc.subjectId, resolvedVal);
      }
    }
  });

  const sortedSubjects = sortSubjects(subjects);
  const headers = ['No', 'NISN', 'Nama Siswa', 'JK', ...sortedSubjects.map((s) => s.code), 'Jml', 'Rata', 'Rank'];

  const subjectSums = new Array<number>(sortedSubjects.length).fill(0);
  const subjectCounts = new Array<number>(sortedSubjects.length).fill(0);

  const rowsData = students.map((std, idx) => {
    const sMap = scoreMap.get(std.id) || new Map();
    let total = 0;
    let count = 0;

    const numericSubjectVals: Array<number | undefined> = [];
    const subjectScores = sortedSubjects.map((s, sIdx) => {
      const val = sMap.get(s.id);
      if (typeof val === 'number') {
        total += val;
        count++;
        subjectSums[sIdx] += val;
        subjectCounts[sIdx] += 1;
        numericSubjectVals.push(val);
        return String(val);
      }
      numericSubjectVals.push(undefined);
      return '-';
    });

    const avg = count > 0 ? Number((total / count).toFixed(1)) : 0;
    return {
      idx: idx + 1,
      nisn: std.nisn || std.nis || '-',
      name: std.name,
      jk: std.gender,
      subjectScores,
      numericSubjectVals,
      total,
      avg,
      count
    };
  });

  // Calculate ranks
  const sorted = [...rowsData].sort((a, b) => b.avg - a.avg);
  const rankLookup = new Map<any, number>();
  sorted.forEach((item, rIdx) => rankLookup.set(item, rIdx + 1));

  const tableBody = rowsData.map((item) => [
    String(item.idx),
    item.nisn,
    item.name,
    item.jk,
    ...item.subjectScores,
    item.count > 0 ? String(item.total) : '-',
    item.count > 0 ? String(item.avg) : '-',
    String(rankLookup.get(item) || 1)
  ]);

  const gradedStudents = rowsData.filter((r) => r.count > 0);
  const overallAvg =
    gradedStudents.length > 0
      ? (gradedStudents.reduce((acc, r) => acc + r.avg, 0) / gradedStudents.length).toFixed(1)
      : '-';
  const avgTotal =
    gradedStudents.length > 0
      ? Math.round(gradedStudents.reduce((acc, r) => acc + r.total, 0) / gradedStudents.length)
      : '-';

  const footerRow = [
    '',
    '',
    'Rata-Rata Kelas',
    '',
    ...sortedSubjects.map((_, sIdx) =>
      subjectCounts[sIdx] > 0 ? (subjectSums[sIdx] / subjectCounts[sIdx]).toFixed(1) : '-'
    ),
    String(avgTotal),
    String(overallAvg),
    '-'
  ];

  const subjectStartCol = 4;
  const jmlColIdx = subjectStartCol + sortedSubjects.length;
  const rataColIdx = jmlColIdx + 1;
  const rankColIdx = jmlColIdx + 2;

  autoTable(doc, {
    startY: 34,
    head: [headers],
    body: tableBody,
    foot: [footerRow],
    theme: 'grid',
    styles: {
      fontSize: 7.2,
      cellPadding: 1.6,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
      textColor: [30, 41, 59]
    },
    headStyles: {
      fillColor: [30, 64, 175], // Blue-800
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle'
    },
    footStyles: {
      fillColor: [219, 234, 254], // Blue-100
      textColor: [30, 58, 138],
      fontStyle: 'bold',
      halign: 'center'
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { halign: 'center', cellWidth: 20 },
      2: { cellWidth: 42, fontStyle: 'bold' },
      3: { halign: 'center', cellWidth: 7 },
      [jmlColIdx]: { halign: 'center', fontStyle: 'bold' },
      [rataColIdx]: { halign: 'center', fontStyle: 'bold' },
      [rankColIdx]: { halign: 'center', fontStyle: 'bold' }
    },
    didParseCell: (data) => {
      if (data.section === 'head') {
        if (data.column.index === jmlColIdx) {
          data.cell.styles.fillColor = [30, 58, 138]; // Navy
        } else if (data.column.index === rataColIdx) {
          data.cell.styles.fillColor = [67, 56, 202]; // Indigo-700
        } else if (data.column.index === rankColIdx) {
          data.cell.styles.fillColor = [180, 83, 9]; // Amber-700
        }
      }
      if (data.section === 'foot' && data.column.index === 2) {
        data.cell.styles.halign = 'left';
      }
      if (data.section === 'body') {
        const rowData = rowsData[data.row.index];
        if (!rowData) return;

        // Subject score columns
        if (data.column.index >= subjectStartCol && data.column.index < jmlColIdx) {
          data.cell.styles.halign = 'center';
          const sIdx = data.column.index - subjectStartCol;
          const val = rowData.numericSubjectVals[sIdx];
          const kkm = sortedSubjects[sIdx]?.kkm || 75;
          if (val === undefined) {
            data.cell.styles.textColor = [148, 163, 184];
          } else if (val < kkm) {
            data.cell.styles.fillColor = [255, 241, 242]; // Rose-50
            data.cell.styles.textColor = [190, 18, 60]; // Rose-700
            data.cell.styles.fontStyle = 'bold';
          }
        } else if (data.column.index === jmlColIdx) {
          data.cell.styles.fillColor = [239, 246, 255];
          data.cell.styles.textColor = [30, 64, 175];
        } else if (data.column.index === rataColIdx) {
          data.cell.styles.fillColor = [238, 242, 255];
          data.cell.styles.textColor = [55, 48, 163];
        } else if (data.column.index === rankColIdx) {
          const rankVal = rankLookup.get(rowData) || 1;
          if (rankVal === 1) {
            data.cell.styles.fillColor = [254, 243, 199]; // Gold
            data.cell.styles.textColor = [146, 64, 14];
          } else if (rankVal === 2) {
            data.cell.styles.fillColor = [226, 232, 240]; // Silver
            data.cell.styles.textColor = [30, 41, 59];
          } else if (rankVal === 3) {
            data.cell.styles.fillColor = [254, 235, 200]; // Bronze
            data.cell.styles.textColor = [154, 52, 18];
          } else {
            data.cell.styles.fillColor = [255, 251, 235];
            data.cell.styles.textColor = [100, 116, 139];
          }
        }
      }
    },
    margin: { left: margin, right: margin }
  });

  // 5. Keterangan & Blok Tanda Tangan Kepala Sekolah + Wali Kelas
  let afterTableY = ((doc as any).lastAutoTable?.finalY || 140) + 4;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Keterangan: Sel berwarna merah muda menandakan nilai di bawah KKTP masing-masing mata pelajaran. Peringkat 1–3 ditandai warna emas, perak, dan perunggu.',
    margin,
    afterTableY
  );

  let signY = afterTableY + 6;
  if (signY + 30 > pageHeight - 8) {
    doc.addPage();
    signY = 18;
  }

  const reportPlace = school.reportPlace || schoolKec || 'Tanjung Samak';
  const reportDate =
    school.reportDate ||
    new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });

  const leftSignX = margin + 12;
  const rightSignX = pageWidth - margin - 72;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Mengetahui,', leftSignX, signY);
  doc.setFont('helvetica', 'bold');
  doc.text(`Kepala ${schoolName},`, leftSignX, signY + 4.5);
  doc.text(school.headmasterName || '.........................', leftSignX, signY + 21);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`NIP. ${school.headmasterNip || '-'}`, leftSignX, signY + 25);

  doc.setFontSize(8.5);
  doc.text(`${reportPlace}, ${reportDate}`, rightSignX, signY);
  doc.setFont('helvetica', 'bold');
  doc.text(`Wali Kelas ${classroom.name},`, rightSignX, signY + 4.5);
  doc.text(waliName !== '-' ? waliName : '.........................', rightSignX, signY + 21);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(homeroomTeacher?.nip ? `NIP. ${homeroomTeacher.nip}` : 'NIP. -', rightSignX, signY + 25);

  return doc;
};

export const generateLegerPDF = async (
  classroom: Classroom,
  students: Student[],
  subjects: Subject[],
  scores: AssessmentScore[],
  school: SchoolProfile,
  academicYear: string,
  semester: string,
  homeroomTeacher?: Teacher
) => {
  let logoBase64 = '';
  try {
    logoBase64 = await getTutWuriHandayaniDataUrl();
  } catch {
    logoBase64 = '';
  }
  const doc = buildLegerPDFDoc(
    classroom,
    students,
    subjects,
    scores,
    school,
    academicYear,
    semester,
    homeroomTeacher,
    logoBase64
  );
  doc.save(`Leger_${classroom.name.replace(/\s+/g, '_')}_${academicYear.replace('/', '-')}.pdf`);
};

export interface KokurikulerReportPDFOptions {
  school: SchoolProfile;
  academicYear: string;
  semester: string;
  title: string;
  groups: KokurikulerGroup[];
  activities: KokurikulerActivity[];
  scores: KokurikulerScore[];
  descriptions: KokurikulerDescription[];
  students: Student[];
  classrooms: Classroom[];
  dimensions: KokurikulerDimensionMaster[];
}

export const generateKokurikulerReportPDF = (opts: KokurikulerReportPDFOptions) => {
  const {
    school,
    academicYear,
    semester,
    title,
    groups,
    activities,
    scores,
    descriptions,
    students,
    classrooms,
    dimensions
  } = opts;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const classMap = new Map(classrooms.map((c) => [c.id, c.name]));
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const subMap = getSubdimensionMap(dimensions);

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title.toUpperCase(), pageWidth / 2, 13, { align: 'center' });
  doc.setFontSize(10);
  doc.text(`${school.name.toUpperCase()} (${school.npsn})`, pageWidth / 2, 18.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Tahun Pelajaran: ${academicYear} | Semester: ${semester} | Acuan: BSKAP No. 058/H/KR/2025 & e-Rapor SMP 2025.2`,
    pageWidth / 2,
    23.5,
    { align: 'center' }
  );

  // Table 1: Ringkasan Kelompok & Rekap Distribusi Capaian
  const summaryRows: any[] = [];
  activities.forEach((act, idx) => {
    const grp = groups.find((g) => g.id === act.groupId);
    if (!grp) return;
    const actScores = scores.filter(
      (sc) => sc.activityId === act.id && sc.groupId === grp.id && sc.academicYear === academicYear && sc.semester === semester
    );
    const bCount = actScores.filter((s) => s.level === 'Berkembang').length;
    const cCount = actScores.filter((s) => s.level === 'Cakap').length;
    const mCount = actScores.filter((s) => s.level === 'Mahir').length;
    const targetSubCodes = (act.subdimensionIds || [])
      .map((sid) => subMap.get(sid)?.sub.code || sid)
      .join(', ');

    summaryRows.push([
      idx + 1,
      `${grp.code} - ${grp.name}`,
      act.name,
      act.theme,
      grp.studentIds.length,
      targetSubCodes || '-',
      bCount,
      cCount,
      mCount
    ]);
  });

  autoTable(doc, {
    startY: 28,
    head: [['No', 'Kelompok', 'Kegiatan Kokurikuler', 'Tema', 'Peserta', 'Subdimensi Target', 'B', 'C', 'M']],
    body: summaryRows.length ? summaryRows : [['-', 'Belum ada kegiatan kokurikuler pada filter terpilih', '-', '-', 0, '-', 0, 0, 0]],
    theme: 'plain',
    styles: { fontSize: 7.5, cellPadding: 1.8, lineColor: [130, 130, 130], lineWidth: 0.1 },
    headStyles: { fillColor: [232, 240, 252], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      4: { halign: 'center', cellWidth: 16 },
      6: { halign: 'center', cellWidth: 12 },
      7: { halign: 'center', cellWidth: 12 },
      8: { halign: 'center', cellWidth: 12 }
    },
    margin: { left: 10, right: 10 }
  });

  // Table 2: Daftar Capaian & Deskripsi per Peserta Didik
  const participantRows: any[] = [];
  let rowNo = 1;
  activities.forEach((act) => {
    const grp = groups.find((g) => g.id === act.groupId);
    if (!grp) return;
    (grp.studentIds || []).forEach((sid) => {
      const std = studentMap.get(sid);
      if (!std) return;
      const actScores = scores.filter(
        (sc) =>
          sc.studentId === sid &&
          sc.activityId === act.id &&
          sc.groupId === grp.id &&
          sc.academicYear === academicYear &&
          sc.semester === semester
      );
      const desc = descriptions.find(
        (d) =>
          d.studentId === sid &&
          d.activityId === act.id &&
          d.groupId === grp.id &&
          d.academicYear === academicYear &&
          d.semester === semester
      );

      const levelBreakdown =
        actScores.length > 0
          ? actScores
              .map((sc) => `${subMap.get(sc.subdimensionId)?.sub.code || sc.subdimensionId}: ${sc.level}`)
              .join('; ')
          : 'Belum dinilai';

      participantRows.push([
        rowNo++,
        std.nisn || std.nis || '-',
        std.name,
        classMap.get(std.classId) || '-',
        `${act.name} (${grp.code})`,
        levelBreakdown,
        desc?.status || 'Belum diisi',
        desc?.description || '-'
      ]);
    });
  });

  let nextY = (doc as any).lastAutoTable.finalY + 6;
  if (nextY > 165) {
    doc.addPage();
    nextY = 15;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('REKAP CAPAIAN SUBDIMENSI & DESKRIPSI RAPOR PESERTA DIDIK', 10, nextY);

  autoTable(doc, {
    startY: nextY + 3,
    head: [['No', 'NISN', 'Nama Peserta Didik', 'Rombel', 'Kegiatan / Kelompok', 'Capaian Subdimensi', 'Status', 'Deskripsi Rapor']],
    body: participantRows.length
      ? participantRows
      : [['-', '-', 'Belum ada data peserta pada filter terpilih', '-', '-', '-', '-', '-']],
    theme: 'plain',
    styles: { fontSize: 7, cellPadding: 1.6, lineColor: [140, 140, 140], lineWidth: 0.1 },
    headStyles: { fillColor: [240, 244, 248], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { halign: 'center', cellWidth: 20 },
      2: { cellWidth: 36 },
      3: { halign: 'center', cellWidth: 18 },
      4: { cellWidth: 36 },
      5: { cellWidth: 48 },
      6: { halign: 'center', cellWidth: 20 },
      7: { cellWidth: 88 }
    },
    margin: { left: 10, right: 10 }
  });

  const signY = Math.min((doc as any).lastAutoTable.finalY + 10, doc.internal.pageSize.getHeight() - 32);
  const signX = pageWidth - 75;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`${school.reportPlace}, ${school.reportDate}`, signX, signY);
  doc.text('Kepala SMP Negeri 1 Rangsang,', signX, signY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.text(school.headmasterName, signX, signY + 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`NIP. ${school.headmasterNip}`, signX, signY + 24);

  doc.save(`Laporan_Kokurikuler_${school.name.replace(/\s+/g, '_')}_${academicYear.replace('/', '-')}_${semester}.pdf`);
};

export interface ElectiveTranscriptPDFOptions {
  school: SchoolProfile;
  student: Student;
  classroom?: Classroom;
  classrooms: Classroom[];
  subjects: Subject[];
  scores: AssessmentScore[];
  rows?: ElectiveHistoryRow[];
  preparedByName?: string;
  preparedByNip?: string;
}

export const buildElectiveTranscriptPDFDoc = (opts: ElectiveTranscriptPDFOptions): jsPDF => {
  const {
    school,
    student,
    classroom,
    classrooms,
    subjects,
    scores,
    preparedByName,
    preparedByNip
  } = opts;

  const historyRows =
    opts.rows ||
    getElectiveHistoryRows({
      student,
      subjects,
      scores,
      classrooms
    });

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Sekolah
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('PEMERINTAH KABUPATEN KEPULAUAN MERANTI', pageWidth / 2, 14, { align: 'center' });
  doc.setFontSize(9.5);
  doc.text('DINAS PENDIDIKAN DAN KEBUDAYAAN', pageWidth / 2, 19, { align: 'center' });
  doc.setFontSize(12);
  doc.text(school.name.toUpperCase(), pageWidth / 2, 25, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(
    `NPSN: ${school.npsn} • Alamat: ${school.address}, Kec. ${school.kecamatan}, Kab. ${school.kabupaten} - ${school.provinsi}`,
    pageWidth / 2,
    29.5,
    { align: 'center' }
  );

  doc.setDrawColor(20, 20, 20);
  doc.setLineWidth(0.6);
  doc.line(14, 32, pageWidth - 14, 32);

  // Document Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(ELECTIVE_TRANSCRIPT_TITLE, pageWidth / 2, 40, { align: 'center' });
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.text(
    ELECTIVE_TRANSCRIPT_SUBTITLE,
    pageWidth / 2,
    45,
    { align: 'center' }
  );

  // Identity
  const identityRows = [
    ['Nama Peserta Didik', ':', student.name, 'NIS / NISN', ':', `${student.nis || '-'} / ${student.nisn || '-'}`],
    ['Kelas Saat Ini', ':', classroom?.name || '-', 'Tempat, Tgl Lahir', ':', `${student.pob || '-'}, ${formatDisplayDate(student.dob)}`]
  ];

  autoTable(doc, {
    startY: 49,
    body: identityRows,
    theme: 'plain',
    styles: { fontSize: 8.5, cellPadding: 1.2, textColor: [20, 20, 20] },
    columnStyles: {
      0: { cellWidth: 34 },
      1: { cellWidth: 4, halign: 'center' },
      2: { cellWidth: 58, fontStyle: 'bold' },
      3: { cellWidth: 32 },
      4: { cellWidth: 4, halign: 'center' },
      5: { cellWidth: 50, fontStyle: 'bold' }
    },
    margin: { left: 14, right: 14 }
  });

  const tableStartY = (doc as any).lastAutoTable.finalY + 5;
  const tableBody = buildElectiveTranscriptTableRows(historyRows);

  autoTable(doc, {
    startY: tableStartY,
    head: [['No', 'Mata Pelajaran', 'Tahun Ajaran', 'Semester', 'Kelas', 'Nilai Akhir', 'Deskripsi Capaian Kompetensi']],
    body: tableBody,
    theme: 'plain',
    styles: {
      fontSize: 8,
      cellPadding: 2,
      lineColor: [110, 110, 110],
      lineWidth: 0.1,
      textColor: [20, 20, 20]
    },
    headStyles: {
      fillColor: [232, 244, 248],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center'
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { cellWidth: 34, fontStyle: 'bold' },
      2: { halign: 'center', cellWidth: 21 },
      3: { halign: 'center', cellWidth: 22 },
      4: { halign: 'center', cellWidth: 18 },
      5: { halign: 'center', cellWidth: 15, fontStyle: 'bold' },
      6: { cellWidth: 64 }
    },
    margin: { left: 14, right: 14 }
  });

  let noteY = (doc as any).lastAutoTable.finalY + 6;
  if (noteY > 235) {
    doc.addPage();
    noteY = 20;
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(180, 190, 205);
  doc.rect(14, noteY, pageWidth - 28, 16, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Catatan Penting:', 17, noteY + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(
    ELECTIVE_TRANSCRIPT_DISCLAIMER,
    17,
    noteY + 9.5,
    { maxWidth: pageWidth - 34 }
  );

  const signY = noteY + 24;
  doc.setFontSize(8.5);
  doc.text('Mengetahui,', 18, signY);
  doc.setFont('helvetica', 'bold');
  doc.text('Wali Kelas / Guru Pengampu,', 18, signY + 4.5);
  doc.text(preparedByName || '-', 18, signY + 24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  if (preparedByNip) {
    doc.text(`NIP. ${preparedByNip}`, 18, signY + 28);
  }

  const rightX = pageWidth - 72;
  doc.setFontSize(8.5);
  doc.text(`${school.reportPlace || 'Tanjung Samak'}, ${school.reportDate}`, rightX, signY);
  doc.setFont('helvetica', 'bold');
  doc.text(`Kepala ${school.name},`, rightX, signY + 4.5);
  doc.text(school.headmasterName, rightX, signY + 24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`NIP. ${school.headmasterNip}`, rightX, signY + 28);

  return doc;
};

export const generateElectiveTranscriptPDF = (opts: ElectiveTranscriptPDFOptions) => {
  const { student } = opts;
  const doc = buildElectiveTranscriptPDFDoc(opts);
  doc.save(`Riwayat_Mapel_Pilihan_${student.nisn || student.nis}_${student.name.replace(/\s+/g, '_')}.pdf`);
};

export interface PengolahanNilaiPDFOptions {
  school?: Partial<SchoolProfile>;
  classroom: Classroom;
  subject: Subject;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  subjectTeacherName: string;
  subjectTeacherNip?: string;
  homeroomTeacherName?: string;
  kkm: number;
  stats: {
    totalStudents: number;
    totalEntries: number;
    averageScore: number;
    maxScore: number;
    minScore: number;
    passedCount: number;
    remedialCount: number;
    passingRate: number;
    predA: number;
    predB: number;
    predC: number;
    predD: number;
  };
  rows: Array<{
    no: number;
    nisn: string;
    name: string;
    score?: number;
    predicate: string;
    statusLabel: string;
    isPassed?: boolean;
  }>;
}

export const buildPengolahanNilaiPDFDoc = (
  opts: PengolahanNilaiPDFOptions,
  logoBase64?: string
): jsPDF => {
  const {
    school,
    classroom,
    subject,
    academicYear,
    semester,
    subjectTeacherName,
    subjectTeacherNip,
    homeroomTeacherName,
    kkm,
    stats,
    rows
  } = opts;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const usableWidth = pageWidth - margin * 2; // 182mm

  const schoolName = school?.name || 'SMP Negeri 1 Rangsang';
  const schoolNpsn = school?.npsn || '10400880';
  const schoolAddress = school?.address || 'Jl. Pendidikan';
  const schoolKec = school?.kecamatan || 'Rangsang';
  const schoolKab = school?.kabupaten || 'Kepulauan Meranti';
  const reportPlace = school?.reportPlace || schoolKec || 'Tanjung Samak';
  const reportDate =
    school?.reportDate ||
    new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });

  // 1. Kop Sekolah
  if (logoBase64) {
    doc.addImage(logoBase64, 'PNG', margin, 10.5, 16.5, 16.5);
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`PEMERINTAH KABUPATEN ${schoolKab.toUpperCase()}`, pageWidth / 2, 14, { align: 'center' });
  doc.setFontSize(9.5);
  doc.text('DINAS PENDIDIKAN DAN KEBUDAYAAN', pageWidth / 2, 18.5, { align: 'center' });
  doc.setFontSize(12);
  doc.text(schoolName.toUpperCase(), pageWidth / 2, 24, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `NPSN: ${schoolNpsn} • ${schoolAddress}, Kec. ${schoolKec}, Kab. ${schoolKab}`,
    pageWidth / 2,
    28.5,
    { align: 'center' }
  );

  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.7);
  doc.line(margin, 31.5, pageWidth - margin, 31.5);
  doc.setLineWidth(0.2);
  doc.line(margin, 32.5, pageWidth - margin, 32.5);

  // 2. Judul Dokumen
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('PENGOLAHAN & ANALISIS HASIL PENILAIAN MATA PELAJARAN', pageWidth / 2, 39.5, {
    align: 'center'
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Tahun Pelajaran ${academicYear} • Semester ${semester}`, pageWidth / 2, 44.5, {
    align: 'center'
  });

  // 3. Blok Identitas Mapel, Kelas & Guru Mata Pelajaran
  const teacherDisplay = subjectTeacherNip
    ? `${subjectTeacherName} (NIP. ${subjectTeacherNip})`
    : subjectTeacherName;

  autoTable(doc, {
    startY: 48,
    body: [
      [
        'Mata Pelajaran',
        ':',
        `${subject.name} (${subject.code})`,
        'Kelas / Rombel',
        ':',
        classroom.name
      ],
      [
        'Guru Mata Pelajaran',
        ':',
        teacherDisplay || '-',
        'KKTP Satuan Pendidikan',
        ':',
        String(kkm)
      ],
      [
        'Wali Kelas',
        ':',
        homeroomTeacherName || '-',
        'Siswa Dinilai',
        ':',
        `${stats.totalEntries} dari ${stats.totalStudents} Siswa`
      ]
    ],
    theme: 'plain',
    styles: {
      fontSize: 8,
      cellPadding: 1.6,
      textColor: [30, 41, 59],
      fillColor: [248, 250, 252]
    },
    columnStyles: {
      0: { cellWidth: 32, fontStyle: 'bold', textColor: [71, 85, 105] },
      1: { cellWidth: 3, halign: 'center' },
      2: { cellWidth: 64, fontStyle: 'bold' },
      3: { cellWidth: 35, fontStyle: 'bold', textColor: [71, 85, 105] },
      4: { cellWidth: 3, halign: 'center' },
      5: { cellWidth: 45, fontStyle: 'bold' }
    },
    margin: { left: margin, right: margin },
    tableLineColor: [226, 232, 240],
    tableLineWidth: 0.2
  });

  // 4. Bagan Ringkasan Statistik (4 Kartu)
  const statSectionY = ((doc as any).lastAutoTable?.finalY || 68) + 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('A. RINGKASAN STATISTIK & KETUNTASAN BELAJAR', margin, statSectionY);

  const cardY = statSectionY + 2.5;
  const cardGap = 3;
  const cardWidth = (usableWidth - cardGap * 3) / 4; // 43.25mm
  const cardHeight = 19.5;

  const statCards: Array<{
    title: string;
    value: string;
    subtitle: string;
    fill: [number, number, number];
    border: [number, number, number];
    titleColor: [number, number, number];
    valueColor: [number, number, number];
  }> = [
    {
      title: 'Rata-Rata Kelas',
      value: String(stats.averageScore),
      subtitle: `Dari ${stats.totalEntries} nilai siswa`,
      fill: [239, 246, 255],
      border: [191, 219, 254],
      titleColor: [30, 64, 175],
      valueColor: [29, 78, 216]
    },
    {
      title: 'Tingkat Ketuntasan',
      value: `${stats.passingRate}%`,
      subtitle: `${stats.passedCount} Tuntas • ${stats.remedialCount} Remedial`,
      fill: [236, 253, 245],
      border: [167, 243, 208],
      titleColor: [6, 95, 70],
      valueColor: [5, 150, 105]
    },
    {
      title: 'Nilai Tertinggi',
      value: String(stats.maxScore),
      subtitle: 'Pencapaian Maksimal',
      fill: [238, 242, 255],
      border: [199, 210, 254],
      titleColor: [55, 48, 163],
      valueColor: [67, 56, 202]
    },
    {
      title: 'Nilai Terendah',
      value: String(stats.minScore),
      subtitle: 'Batas Bawah Kelas',
      fill: [255, 241, 242],
      border: [254, 205, 211],
      titleColor: [159, 18, 57],
      valueColor: [225, 29, 72]
    }
  ];

  statCards.forEach((card, i) => {
    const x = margin + i * (cardWidth + cardGap);
    doc.setFillColor(...card.fill);
    doc.setDrawColor(...card.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, cardY, cardWidth, cardHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...card.titleColor);
    doc.text(card.title, x + 3, cardY + 5);

    doc.setFontSize(14);
    doc.setTextColor(...card.valueColor);
    doc.text(card.value, x + 3, cardY + 12.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text(card.subtitle, x + 3, cardY + 16.8);
  });

  // 5. Bagan Distribusi Predikat (A, B, C, D) + Grafik Batang Proporsi
  const predSectionY = cardY + cardHeight + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('B. BAGAN DISTRIBUSI PREDIKAT CAPAIAN SISWA (A, B, C, D)', margin, predSectionY);

  const predBoxY = predSectionY + 2.5;
  const predBoxHeight = 46;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, predBoxY, usableWidth, predBoxHeight, 2, 2, 'FD');

  const denom = Math.max(1, stats.totalEntries);
  const toPct = (count: number) =>
    stats.totalEntries > 0 ? Math.round((count / denom) * 100) : 0;

  const predItems: Array<{
    label: string;
    shortLabel: string;
    desc: string;
    count: number;
    pct: number;
    fill: [number, number, number];
    border: [number, number, number];
    barColor: [number, number, number];
    textColor: [number, number, number];
  }> = [
    {
      label: 'Predikat A (>= 90)',
      shortLabel: 'A (>= 90)',
      desc: 'Sangat Baik',
      count: stats.predA,
      pct: toPct(stats.predA),
      fill: [239, 246, 255],
      border: [191, 219, 254],
      barColor: [37, 99, 235],
      textColor: [30, 64, 175]
    },
    {
      label: 'Predikat B (80 - 89)',
      shortLabel: 'B (80 - 89)',
      desc: 'Baik',
      count: stats.predB,
      pct: toPct(stats.predB),
      fill: [236, 253, 245],
      border: [167, 243, 208],
      barColor: [16, 185, 129],
      textColor: [6, 95, 70]
    },
    {
      label: `Predikat C (${kkm} - 79)`,
      shortLabel: `C (${kkm} - 79)`,
      desc: 'Cukup',
      count: stats.predC,
      pct: toPct(stats.predC),
      fill: [255, 251, 235],
      border: [253, 230, 138],
      barColor: [245, 158, 11],
      textColor: [146, 64, 14]
    },
    {
      label: `Predikat D (< ${kkm})`,
      shortLabel: `D (< ${kkm})`,
      desc: 'Perlu Bimbingan',
      count: stats.predD,
      pct: toPct(stats.predD),
      fill: [255, 241, 242],
      border: [254, 205, 211],
      barColor: [225, 29, 72],
      textColor: [159, 18, 57]
    }
  ];

  const innerPad = 3;
  const innerCardGap = 2.5;
  const innerCardW = (usableWidth - innerPad * 2 - innerCardGap * 3) / 4;
  const innerCardH = 16.5;
  const innerCardY = predBoxY + 3;

  predItems.forEach((p, i) => {
    const x = margin + innerPad + i * (innerCardW + innerCardGap);
    doc.setFillColor(...p.fill);
    doc.setDrawColor(...p.border);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, innerCardY, innerCardW, innerCardH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...p.textColor);
    doc.text(p.label, x + innerCardW / 2, innerCardY + 4.5, { align: 'center' });

    doc.setFontSize(12);
    doc.text(`${p.count}`, x + innerCardW / 2, innerCardY + 10.5, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.text(`${p.desc} (${p.pct}%)`, x + innerCardW / 2, innerCardY + 14.5, { align: 'center' });
  });

  // Horizontal bar chart inside box
  const chartStartY = innerCardY + innerCardH + 4;
  const labelX = margin + innerPad;
  const trackX = margin + innerPad + 26;
  const trackW = usableWidth - innerPad * 2 - 26 - 30; // ~120mm
  const valueX = trackX + trackW + 3;

  predItems.forEach((p, idx) => {
    const ry = chartStartY + idx * 5.2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);
    doc.text(p.shortLabel, labelX, ry + 2.8);

    // Track
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(trackX, ry, trackW, 3.4, 1, 1, 'F');

    // Fill
    const fillW = stats.totalEntries > 0 ? Math.max(p.count > 0 ? 2 : 0, (p.count / denom) * trackW) : 0;
    if (fillW > 0) {
      doc.setFillColor(...p.barColor);
      doc.roundedRect(trackX, ry, fillW, 3.4, 1, 1, 'F');
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(`${p.count} siswa (${p.pct}%)`, valueX, ry + 2.7);
  });

  // 6. Tabel Daftar Nilai & Ketuntasan Siswa
  const tableTitleY = predBoxY + predBoxHeight + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('C. DAFTAR NILAI AKHIR & STATUS KETERCAPAIAN PESERTA DIDIK', margin, tableTitleY);

  const tableBody = rows.map((r) => [
    String(r.no),
    r.nisn || '-',
    r.name,
    r.score !== undefined ? String(r.score) : '-',
    r.predicate || '-',
    r.statusLabel
  ]);

  autoTable(doc, {
    startY: tableTitleY + 2.5,
    head: [['No', 'NISN', 'Nama Peserta Didik', 'Nilai Akhir', 'Predikat', 'Status Ketercapaian']],
    body: tableBody,
    foot: [
      [
        '',
        '',
        'Rata-Rata & Ketuntasan Kelas',
        String(stats.averageScore),
        '-',
        `${stats.passingRate}% Tuntas (${stats.passedCount}/${stats.totalEntries})`
      ]
    ],
    theme: 'plain',
    styles: {
      fontSize: 7.8,
      cellPadding: 1.9,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
      textColor: [30, 41, 59]
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      halign: 'center'
    },
    footStyles: {
      fillColor: [239, 246, 255],
      textColor: [30, 64, 175],
      fontStyle: 'bold',
      halign: 'center'
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'center', cellWidth: 26 },
      2: { cellWidth: 64, fontStyle: 'bold' },
      3: { halign: 'center', cellWidth: 20, fontStyle: 'bold' },
      4: { halign: 'center', cellWidth: 18, fontStyle: 'bold' },
      5: { halign: 'center', cellWidth: 44 }
    },
    didParseCell: (data) => {
      if (data.section === 'foot' && data.column.index === 2) {
        data.cell.styles.halign = 'left';
      }
      if (data.section === 'body') {
        const rowData = rows[data.row.index];
        if (!rowData) return;
        if (rowData.score === undefined) {
          if (data.column.index >= 3) {
            data.cell.styles.textColor = [148, 163, 184];
          }
        } else if (rowData.isPassed === false) {
          if (data.column.index === 3 || data.column.index === 5) {
            data.cell.styles.textColor = [190, 18, 60];
            data.cell.styles.fillColor = [255, 241, 242];
            data.cell.styles.fontStyle = 'bold';
          }
        } else if (rowData.isPassed === true) {
          if (data.column.index === 3 || data.column.index === 5) {
            data.cell.styles.textColor = [4, 120, 87];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      }
    },
    margin: { left: margin, right: margin }
  });

  // 7. Blok Pengesahan & Tanda Tangan Guru Mapel
  let signY = ((doc as any).lastAutoTable?.finalY || 220) + 10;
  if (signY + 34 > pageHeight - 12) {
    doc.addPage();
    signY = 20;
  }

  const leftSignX = margin + 4;
  const rightSignX = pageWidth - margin - 62;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Mengetahui,', leftSignX, signY);
  doc.setFont('helvetica', 'bold');
  doc.text(`Kepala ${schoolName},`, leftSignX, signY + 4.5);
  doc.text(school?.headmasterName || '.........................', leftSignX, signY + 23);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`NIP. ${school?.headmasterNip || '-'}`, leftSignX, signY + 27);

  doc.setFontSize(8.5);
  doc.text(`${reportPlace}, ${reportDate}`, rightSignX, signY);
  doc.setFont('helvetica', 'bold');
  doc.text('Guru Mata Pelajaran,', rightSignX, signY + 4.5);
  doc.text(subjectTeacherName || '-', rightSignX, signY + 23);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(subjectTeacherNip ? `NIP. ${subjectTeacherNip}` : 'NIP. -', rightSignX, signY + 27);

  return doc;
};

export const generatePengolahanNilaiPDF = async (opts: PengolahanNilaiPDFOptions) => {
  let logoBase64 = '';
  try {
    logoBase64 = await getTutWuriHandayaniDataUrl();
  } catch {
    logoBase64 = '';
  }
  const doc = buildPengolahanNilaiPDFDoc(opts, logoBase64);
  const safeClass = opts.classroom.name.replace(/\s+/g, '_');
  const safeSubject = (opts.subject.code || opts.subject.name).replace(/\s+/g, '_');
  const safeYear = opts.academicYear.replace(/\//g, '-');
  doc.save(`Pengolahan_Nilai_${safeSubject}_${safeClass}_${safeYear}_${opts.semester}.pdf`);
};

export interface OfficialTranscriptPDFOptions {
  school: SchoolProfile;
  student: Student;
  classroom?: Classroom;
  classrooms: Classroom[];
  subjects: Subject[];
  scores: AssessmentScore[];
  orderIndex?: number;
  computationOverride?: StudentTranscriptComputation;
  graduationSnapshots?: GraduationSnapshot[];
}

const renderOfficialTranscriptPage = (
  doc: jsPDF,
  opts: OfficialTranscriptPDFOptions,
  merantiLogoBase64: string,
  tutWuriLogoBase64: string
) => {
  const {
    school: rawSchool,
    student: rawStudent,
    classrooms,
    subjects,
    scores,
    orderIndex = 1,
    computationOverride,
    graduationSnapshots
  } = opts;

  const docSource = resolveEffectiveGraduationDocSource({
    student: rawStudent,
    school: rawSchool,
    subjects,
    scores,
    classrooms,
    orderIndex,
    snapshots: graduationSnapshots
  });
  const school = docSource.effectiveSchool;
  const student = docSource.effectiveStudent || rawStudent;
  const computation = computationOverride || docSource.computation;

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;

  // Logos kiri (Meranti) & kanan (Tut Wuri Handayani)
  if (merantiLogoBase64) {
    try {
      doc.addImage(merantiLogoBase64, 'PNG', margin + 1, 9.5, 20, 22);
    } catch {
      // ignore invalid image
    }
  }
  if (tutWuriLogoBase64) {
    try {
      doc.addImage(tutWuriLogoBase64, 'PNG', pageWidth - margin - 22, 10, 21, 21);
    } catch {
      // ignore invalid image
    }
  }

  // Kop Surat Resmi (sesuai TN.png)
  const centerX = pageWidth / 2;
  doc.setTextColor(0, 0, 0);
  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.text('PEMERINTAH KABUPATEN KEPULAUAN MERANTI', centerX, 13.5, { align: 'center' });

  doc.setFontSize(12);
  doc.text('DINAS PENDIDIKAN DAN KEBUDAYAAN', centerX, 18.5, { align: 'center' });

  doc.setFontSize(14);
  doc.text((school.name || 'SMP NEGERI 1 RANGSANG').toUpperCase(), centerX, 24, { align: 'center' });

  doc.setFont('times', 'normal');
  doc.setFontSize(8.5);
  const addressText = (school.address || '').toLowerCase().includes('kecamatan')
    ? school.address
    : `${school.address || 'Jl. Pelajar Desa Tanjungsamak'} Kecamatan ${school.kecamatan || 'Rangsang'}`;
  doc.text(addressText, centerX, 28, { align: 'center' });
  doc.text(
    `Kabupaten ${school.kabupaten || 'Kepulauan Meranti'} Provinsi ${school.provinsi || 'Riau'}`,
    centerX,
    31.5,
    { align: 'center' }
  );

  const nssVal = school.nss || '20.1.09.12.03.001';
  const nisVal = school.nisCode || '20103001';
  const npsnVal = school.npsn || '10400880';
  const accVal = school.accreditation || 'A';
  doc.setFontSize(8);
  doc.text(
    `NSS : ${nssVal} – NIS ${nisVal} – NPSN : ${npsnVal} – Akreditasi ${accVal}`,
    centerX,
    35,
    { align: 'center' }
  );

  const phoneVal = school.phone || '081266012222';
  const emailVal = school.email || 'smpn1rangsang.ts@gmail.co.id';
  doc.text(
    `Nomor Telephone / Hand phone : ${phoneVal} E-Mail : ${emailVal}`,
    centerX,
    38.5,
    { align: 'center' }
  );

  // Garis Kop Ganda
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.8);
  doc.line(margin, 41, pageWidth - margin, 41);
  doc.setLineWidth(0.25);
  doc.line(margin, 42, pageWidth - margin, 42);

  // Judul & Nomor Surat
  doc.setFont('times', 'bold');
  doc.setFontSize(12);
  const titleText = 'TRANSKRIP NILAI';
  doc.text(titleText, centerX, 49, { align: 'center' });
  const titleWidth = doc.getTextWidth(titleText);
  doc.setLineWidth(0.4);
  doc.line(centerX - titleWidth / 2, 49.8, centerX + titleWidth / 2, 49.8);

  const docNumber = docSource.isLocked
    ? docSource.transcriptDocNumber
    : formatTranscriptDocumentNumber(
        school.transcriptNumberFormat,
        student,
        school,
        orderIndex
      );
  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Nomor : ${docNumber}`, centerX, 54.5, { align: 'center' });

  // Identitas Siswa (8 baris persis TN.png)
  const diplomaText = docSource.isLocked
    ? docSource.diplomaNumber
    : (student.diplomaNumber || '').trim() ||
      (school.diplomaNumberDefault || '').trim() ||
      '(Belum Terbit)';
  const gradDateText = formatIndonesianTitleDate(
    docSource.isLocked ? docSource.graduationDate : student.graduationDate || school.graduationDate,
    '2 Juni 2026'
  );
  const birthPlaceDate = formatTranscriptBirthPlaceDate(student.pob, student.dob);

  const identityData: Array<[string, string, string, boolean]> = [
    ['Satuan Pendidikan', ':', school.name || 'SMP Negeri 1 Rangsang', true],
    ['Nomor Pokok Sekolah Nasional', ':', school.npsn || '10400880', true],
    ['Nama Lengkap', ':', (student.name || '-').toUpperCase(), true],
    ['Tempat, Tanggal Lahir', ':', birthPlaceDate, true],
    ['Nomor Induk Siswa', ':', student.nis || '-', true],
    ['Nomor Induk Siswa Nasional', ':', student.nisn || '-', true],
    ['Nomor Ijazah', ':', diplomaText, true],
    ['Tanggal Kelulusan', ':', gradDateText, false]
  ];

  autoTable(doc, {
    startY: 58,
    body: identityData.map(([label, colon, val]) => [label, colon, val]),
    theme: 'plain',
    styles: {
      font: 'times',
      fontSize: 10,
      cellPadding: { top: 0.75, bottom: 0.75, left: 0.5, right: 0.5 },
      textColor: [0, 0, 0]
    },
    columnStyles: {
      0: { cellWidth: 54 },
      1: { cellWidth: 4, halign: 'center' },
      2: { cellWidth: 120 }
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 2) {
        const isBoldVal = identityData[data.row.index]?.[3];
        data.cell.styles.fontStyle = isBoldVal ? 'bold' : 'normal';
      }
    },
    margin: { left: margin + 2, right: margin }
  });

  // Tabel Nilai 11 Mata Pelajaran (Persis TN.png)
  const mlRow = computation.rows.find((r) => r.isMuatanLokalParent);
  const ml1Label = school.muatanLokal1Label?.trim() || 'Budaya Melayu Kab. Kepulauan Meranti';
  const ml2Label = school.muatanLokal2Label?.trim() || '.....................';
  const ml3Label = school.muatanLokal3Label?.trim() || '.....................';

  const tableBody: any[] = [];
  computation.rows
    .filter((r) => !r.isMuatanLokalParent)
    .forEach((row) => {
      tableBody.push([
        { content: `${row.no}.`, styles: { halign: 'center' } },
        { content: row.label, styles: { halign: 'left' } },
        {
          content: row.finalValue !== null ? formatTranscriptDecimal(row.finalValue) : '',
          styles: { halign: 'center', fontStyle: 'bold' }
        }
      ]);
    });

  // Baris 11: Muatan Lokal dengan rowSpan=4 pada kolom No.
  tableBody.push([
    { content: '11.', rowSpan: 4, styles: { halign: 'center', valign: 'top' } },
    { content: 'Muatan Lokal', styles: { halign: 'left', fontStyle: 'bold' } },
    { content: '', styles: { halign: 'center' } }
  ]);
  tableBody.push([
    { content: `   a. ${ml1Label}`, styles: { halign: 'left' } },
    {
      content: mlRow?.finalValue !== null && mlRow?.finalValue !== undefined
        ? formatTranscriptDecimal(mlRow.finalValue)
        : '',
      styles: { halign: 'center', fontStyle: 'bold' }
    }
  ]);
  tableBody.push([
    { content: `   b. ${ml2Label}`, styles: { halign: 'left' } },
    { content: '', styles: { halign: 'center' } }
  ]);
  tableBody.push([
    { content: `   c. ${ml3Label}`, styles: { halign: 'left' } },
    { content: '', styles: { halign: 'center' } }
  ]);

  // Footer Baris JUMLAH NILAI & RATA-RATA NILAI
  tableBody.push([
    {
      content: 'JUMLAH NILAI',
      colSpan: 2,
      styles: { halign: 'center', fontStyle: 'bold' }
    },
    {
      content: computation.totalScore !== null ? formatTranscriptDecimal(computation.totalScore) : '-',
      styles: { halign: 'center', fontStyle: 'bold' }
    }
  ]);
  tableBody.push([
    {
      content: 'RATA-RATA NILAI',
      colSpan: 2,
      styles: { halign: 'center', fontStyle: 'bold' }
    },
    {
      content: computation.averageScore !== null ? formatTranscriptDecimal(computation.averageScore) : '-',
      styles: { halign: 'center', fontStyle: 'bold' }
    }
  ]);

  const tableStartY = ((doc as any).lastAutoTable?.finalY || 100) + 3.5;

  autoTable(doc, {
    startY: tableStartY,
    head: [['No.', 'Mata Pelajaran', 'Nilai']],
    body: tableBody,
    theme: 'grid',
    styles: {
      font: 'times',
      fontSize: 10,
      cellPadding: { top: 1.55, bottom: 1.55, left: 2.5, right: 2.5 },
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      textColor: [0, 0, 0]
    },
    headStyles: {
      fillColor: [244, 244, 244],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
      lineColor: [0, 0, 0],
      lineWidth: 0.3
    },
    columnStyles: {
      0: { cellWidth: 14, halign: 'center' },
      1: { cellWidth: 132 },
      2: { cellWidth: 34, halign: 'center' }
    },
    margin: { left: margin, right: margin }
  });

  // Tanda Tangan Kepala Sekolah (kanan bawah, TANPA stempel)
  const finalTableY = (doc as any).lastAutoTable?.finalY || 240;
  const signY = Math.min(finalTableY + 8, 250);
  const signCenterX = pageWidth - margin - 34;

  const signPlace = school.transcriptSignPlace || school.reportPlace || 'Tanjungsamak';
  const headmasterName = school.transcriptHeadmasterName || school.headmasterName || 'KAMARUDDIN, S.Pd';
  const headmasterNip = school.transcriptHeadmasterNip || school.headmasterNip || '197104241997081001';
  const schoolShortTitle = school.name || 'SMP Negeri 1 Rangsang';

  doc.setFont('times', 'normal');
  doc.setFontSize(10);
  doc.text(`${signPlace}, ${gradDateText}`, signCenterX, signY, { align: 'center' });

  doc.setFont('times', 'bold');
  doc.text(`Kepala ${schoolShortTitle},`, signCenterX, signY + 4.8, { align: 'center' });

  const nameY = signY + 24;
  doc.setFont('times', 'bold');
  doc.text(headmasterName, signCenterX, nameY, { align: 'center' });
  const hmWidth = doc.getTextWidth(headmasterName);
  doc.setLineWidth(0.3);
  doc.line(signCenterX - hmWidth / 2, nameY + 0.8, signCenterX + hmWidth / 2, nameY + 0.8);

  doc.setFont('times', 'normal');
  doc.text(`NIP. ${headmasterNip}`, signCenterX, nameY + 4.8, { align: 'center' });
};

export const buildOfficialTranscriptPDFDoc = async (
  opts: OfficialTranscriptPDFOptions
): Promise<jsPDF> => {
  const [merantiLogoBase64, tutWuriLogoBase64] = await Promise.all([
    getMerantiLogoDataUrl(opts.school.schoolLogo).catch(() => ''),
    getTutWuriHandayaniDataUrl().catch(() => '')
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  renderOfficialTranscriptPage(doc, opts, merantiLogoBase64, tutWuriLogoBase64);
  return doc;
};

export const generateOfficialTranscriptPDF = async (opts: OfficialTranscriptPDFOptions) => {
  const doc = await buildOfficialTranscriptPDFDoc(opts);
  const safeName = (opts.student.name || 'Siswa').replace(/\s+/g, '_');
  const safeNisn = opts.student.nisn || opts.student.nis || 'TN';
  doc.save(`Transkrip_Nilai_${safeNisn}_${safeName}.pdf`);
};

export const generateBatchOfficialTranscriptPDF = async (
  students: Student[],
  opts: Omit<OfficialTranscriptPDFOptions, 'student' | 'orderIndex' | 'computationOverride'>
) => {
  if (students.length === 0) return;

  const [merantiLogoBase64, tutWuriLogoBase64] = await Promise.all([
    getMerantiLogoDataUrl(opts.school.schoolLogo).catch(() => ''),
    getTutWuriHandayaniDataUrl().catch(() => '')
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  students.forEach((student, idx) => {
    if (idx > 0) doc.addPage();
    renderOfficialTranscriptPage(
      doc,
      {
        ...opts,
        student,
        classroom: opts.classrooms.find((c) => c.id === student.classId) || opts.classroom,
        orderIndex: idx + 1
      },
      merantiLogoBase64,
      tutWuriLogoBase64
    );
  });

  const classLabel = (opts.classroom?.name || 'Semua_Kelas').replace(/\s+/g, '_');
  doc.save(`Transkrip_Nilai_Kolektif_${classLabel}.pdf`);
};

export interface PengolahanNilaiTabelPDFOptions {
  schoolName?: string;
  school?: Partial<SchoolProfile>;
  classroom: Classroom;
  subject: Subject;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  teacherName: string;
  teacherNip?: string;
  columns: Array<{ key: string; label: string; subLabel?: string; chapterId?: string }>;
  rows: Array<{
    no: number;
    nisn: string;
    name: string;
    chapterScores: Record<string, number | undefined>;
    columnScores?: Record<string, number | string | undefined>;
    sasScore?: number;
    finalScore?: number;
  }>;
}

export const buildPengolahanNilaiTabelPDFDoc = (
  opts: PengolahanNilaiTabelPDFOptions,
  logoBase64?: string
): jsPDF => {
  const {
    schoolName = 'SMP Negeri 1 Rangsang',
    school,
    classroom,
    subject,
    academicYear,
    semester,
    teacherName,
    teacherNip,
    columns,
    rows
  } = opts;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  const schoolNpsn = school?.npsn || '10400880';
  const schoolAddress = school?.address || 'Jl. Pelajar Desa Tanjungsamak';
  const schoolKec = school?.kecamatan || 'Rangsang';
  const schoolKab = school?.kabupaten || 'Kepulauan Meranti';
  const reportPlace = school?.reportPlace || schoolKec || 'Tanjungsamak';
  const reportDate =
    school?.reportDate ||
    new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

  if (logoBase64) {
    try {
      doc.addImage(logoBase64, 'PNG', margin, 9.5, 16.5, 16.5);
    } catch {}
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`PEMERINTAH KABUPATEN ${schoolKab.toUpperCase()}`, pageWidth / 2, 13, { align: 'center' });
  doc.text('DINAS PENDIDIKAN DAN KEBUDAYAAN', pageWidth / 2, 17.5, { align: 'center' });
  doc.setFontSize(13);
  doc.text(schoolName.toUpperCase(), pageWidth / 2, 23, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `NPSN: ${schoolNpsn} • ${schoolAddress}, Kec. ${schoolKec}, Kab. ${schoolKab}`,
    pageWidth / 2,
    27,
    { align: 'center' }
  );

  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.7);
  doc.line(margin, 29.5, pageWidth - margin, 29.5);
  doc.setLineWidth(0.2);
  doc.line(margin, 30.5, pageWidth - margin, 30.5);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('REKAPITULASI NILAI SEMUA BAB (SUMATIF MATERI), NILAI SAS & NILAI AKHIR RAPOR', pageWidth / 2, 36.5, {
    align: 'center'
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Tahun Pelajaran ${academicYear} • Semester ${semester}`, pageWidth / 2, 41, {
    align: 'center'
  });

  autoTable(doc, {
    startY: 44,
    body: [
      ['Mata Pelajaran', ':', `${subject.name} (${subject.code || '-'})`, 'Kelas / Rombel', ':', classroom.name],
      ['Guru Pengampu', ':', teacherNip ? `${teacherName} (NIP. ${teacherNip})` : teacherName, 'Jumlah Siswa', ':', `${rows.length} Peserta Didik`]
    ],
    theme: 'plain',
    styles: { fontSize: 8, cellPadding: 1.2, textColor: [30, 41, 59], fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 32, fontStyle: 'bold', textColor: [71, 85, 105] },
      1: { cellWidth: 3, halign: 'center' },
      2: { cellWidth: 98, fontStyle: 'bold' },
      3: { cellWidth: 32, fontStyle: 'bold', textColor: [71, 85, 105] },
      4: { cellWidth: 3, halign: 'center' },
      5: { cellWidth: 65, fontStyle: 'bold' }
    },
    margin: { left: margin, right: margin },
    tableLineColor: [226, 232, 240],
    tableLineWidth: 0.2
  });

  const headColumns = [
    'No',
    'NISN / NIS',
    'Nama Peserta Didik',
    ...columns.map((c) => c.label || 'BAB'),
    'Nilai SAS',
    'Nilai Akhir'
  ];

  const tableBody = rows.map((r) => {
    const chapterVals = columns.map((col) => {
      const val =
        r.columnScores?.[col.key] !== undefined && r.columnScores?.[col.key] !== null && r.columnScores?.[col.key] !== ''
          ? r.columnScores[col.key]
          : (col.chapterId ? r.chapterScores[col.chapterId] : undefined);
      return val !== undefined && val !== null && val !== '' && val !== '-' ? String(val) : '-';
    });
    return [
      String(r.no),
      r.nisn || '-',
      r.name,
      ...chapterVals,
      r.sasScore !== undefined && r.sasScore !== null ? String(r.sasScore) : '-',
      r.finalScore !== undefined && r.finalScore !== null ? String(r.finalScore) : '-'
    ];
  });

  const tableStartY = ((doc as any).lastAutoTable?.finalY || 58) + 4;

  autoTable(doc, {
    startY: tableStartY,
    head: [headColumns],
    body: tableBody,
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 1.5,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
      textColor: [30, 41, 59],
      valign: 'middle'
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      halign: 'center'
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'center', cellWidth: 26 },
      2: { cellWidth: 64, fontStyle: 'bold' }
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index >= 3) {
        data.cell.styles.halign = 'center';
        if (data.column.index === headColumns.length - 1) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor = [30, 64, 175];
          data.cell.styles.fillColor = [239, 246, 255];
        }
      }
    },
    margin: { left: margin, right: margin }
  });

  let signY = ((doc as any).lastAutoTable?.finalY || 140) + 8;
  if (signY + 28 > pageHeight - 10) {
    doc.addPage();
    signY = 15;
  }

  const rightSignX = pageWidth - margin - 62;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(`${reportPlace}, ${reportDate}`, rightSignX, signY);
  doc.setFont('helvetica', 'bold');
  doc.text('Guru Mata Pelajaran,', rightSignX, signY + 4.5);
  doc.text(teacherName || '-', rightSignX, signY + 22);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(teacherNip ? `NIP. ${teacherNip}` : 'NIP. -', rightSignX, signY + 26);

  return doc;
};

export const generatePengolahanNilaiTabelPDF = async (opts: PengolahanNilaiTabelPDFOptions) => {
  let logoBase64 = '';
  try {
    logoBase64 = await getTutWuriHandayaniDataUrl();
  } catch {
    logoBase64 = '';
  }
  const doc = buildPengolahanNilaiTabelPDFDoc(opts, logoBase64);
  const safeClass = opts.classroom.name.replace(/\s+/g, '_');
  const safeSubject = (opts.subject.code || opts.subject.name).replace(/\s+/g, '_');
  const safeYear = opts.academicYear.replace(/\//g, '-');
  doc.save(`Rekap_Nilai_Tabel_${safeSubject}_${safeClass}_${safeYear}_${opts.semester}.pdf`);
};

const renderOfficialSchoolKopSurat = (
  doc: jsPDF,
  school: SchoolProfile,
  merantiLogoBase64: string,
  tutWuriLogoBase64: string,
  margin = 15
) => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const centerX = pageWidth / 2;

  if (merantiLogoBase64) {
    try {
      doc.addImage(merantiLogoBase64, 'PNG', margin + 1, 9.5, 20, 22);
    } catch {
      // ignore invalid image
    }
  }
  if (tutWuriLogoBase64) {
    try {
      doc.addImage(tutWuriLogoBase64, 'PNG', pageWidth - margin - 22, 10, 21, 21);
    } catch {
      // ignore invalid image
    }
  }

  doc.setTextColor(0, 0, 0);
  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.text('PEMERINTAH KABUPATEN KEPULAUAN MERANTI', centerX, 13.5, { align: 'center' });

  doc.setFontSize(12);
  doc.text('DINAS PENDIDIKAN DAN KEBUDAYAAN', centerX, 18.5, { align: 'center' });

  doc.setFontSize(14);
  doc.text((school.name || 'SMP NEGERI 1 RANGSANG').toUpperCase(), centerX, 24, { align: 'center' });

  doc.setFont('times', 'normal');
  doc.setFontSize(8.5);
  const addressText = (school.address || '').toLowerCase().includes('kecamatan')
    ? school.address
    : `${school.address || 'Jl. Pelajar Desa Tanjungsamak'} Kecamatan ${school.kecamatan || 'Rangsang'}`;
  doc.text(addressText, centerX, 28, { align: 'center' });
  doc.text(
    `Kabupaten ${school.kabupaten || 'Kepulauan Meranti'} Provinsi ${school.provinsi || 'Riau'}`,
    centerX,
    31.5,
    { align: 'center' }
  );

  const nssVal = school.nss || '20.1.09.12.03.001';
  const nisVal = school.nisCode || '20103001';
  const npsnVal = school.npsn || '10400880';
  const accVal = school.accreditation || 'A';
  doc.setFontSize(8);
  doc.text(
    `NSS : ${nssVal} – NIS ${nisVal} – NPSN : ${npsnVal} – Akreditasi ${accVal}`,
    centerX,
    35,
    { align: 'center' }
  );

  const phoneVal = school.phone || '081266012222';
  const emailVal = school.email || 'smpn1rangsang.ts@gmail.co.id';
  doc.text(
    `Nomor Telephone / Hand phone : ${phoneVal} E-Mail : ${emailVal}`,
    centerX,
    38.5,
    { align: 'center' }
  );

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.8);
  doc.line(margin, 41, pageWidth - margin, 41);
  doc.setLineWidth(0.25);
  doc.line(margin, 42, pageWidth - margin, 42);
};

const renderOfficialHeadmasterSignBlock = (
  doc: jsPDF,
  school: SchoolProfile,
  dateDisplay: string,
  signY: number,
  margin = 15
) => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const signCenterX = pageWidth - margin - 34;

  const signPlace = school.transcriptSignPlace || school.reportPlace || 'Tanjungsamak';
  const headmasterName = school.transcriptHeadmasterName || school.headmasterName || 'KAMARUDDIN, S.Pd';
  const headmasterNip = school.transcriptHeadmasterNip || school.headmasterNip || '197104241997081001';
  const schoolShortTitle = school.name || 'SMP Negeri 1 Rangsang';

  doc.setTextColor(0, 0, 0);
  doc.setFont('times', 'normal');
  doc.setFontSize(10);
  doc.text(`${signPlace}, ${dateDisplay}`, signCenterX, signY, { align: 'center' });

  doc.setFont('times', 'bold');
  doc.text(`Kepala ${schoolShortTitle},`, signCenterX, signY + 4.8, { align: 'center' });

  const nameY = signY + 23;
  doc.setFont('times', 'bold');
  doc.text(headmasterName, signCenterX, nameY, { align: 'center' });
  const hmWidth = doc.getTextWidth(headmasterName);
  doc.setLineWidth(0.3);
  doc.line(signCenterX - hmWidth / 2, nameY + 0.8, signCenterX + hmWidth / 2, nameY + 0.8);

  doc.setFont('times', 'normal');
  doc.text(`NIP. ${headmasterNip}`, signCenterX, nameY + 4.8, { align: 'center' });
};

export interface CorrespondencePDFOptions {
  school: SchoolProfile;
  student: Student;
  classroom?: Classroom;
  classrooms: Classroom[];
  subjects: Subject[];
  scores: AssessmentScore[];
  orderIndex?: number;
  graduationSnapshots?: GraduationSnapshot[];
}

const renderSklPage = (
  doc: jsPDF,
  opts: CorrespondencePDFOptions,
  merantiLogoBase64: string,
  tutWuriLogoBase64: string
) => {
  const {
    school: rawSchool,
    student: rawStudent,
    classrooms,
    subjects,
    scores,
    orderIndex = 1,
    graduationSnapshots
  } = opts;
  const docSource = resolveEffectiveGraduationDocSource({
    student: rawStudent,
    school: rawSchool,
    subjects,
    scores,
    classrooms,
    orderIndex,
    snapshots: graduationSnapshots
  });
  const school = docSource.effectiveSchool;
  const student = docSource.effectiveStudent || rawStudent;
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  const centerX = pageWidth / 2;

  renderOfficialSchoolKopSurat(doc, school, merantiLogoBase64, tutWuriLogoBase64, margin);

  // Judul & Nomor SKL
  doc.setFont('times', 'bold');
  doc.setFontSize(12);
  const titleText = 'SURAT KETERANGAN LULUS';
  doc.text(titleText, centerX, 48.5, { align: 'center' });
  const titleWidth = doc.getTextWidth(titleText);
  doc.setLineWidth(0.4);
  doc.line(centerX - titleWidth / 2, 49.3, centerX + titleWidth / 2, 49.3);

  const docNumber = docSource.isLocked
    ? docSource.sklDocNumber
    : formatCorrespondenceDocumentNumber(
        school.sklNumberFormat,
        '400.3.5.1/SMPN1R/SKL/{TAHUN}/{URUT}',
        student,
        school,
        orderIndex
      );
  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Nomor: ${docNumber}`, centerX, 54, { align: 'center' });

  // Paragraf Pembuka
  const schoolNameTitle = school.name || 'SMP Negeri 1 Rangsang';
  const npsn = school.npsn || '10400880';
  const kab = school.kabupaten || 'Kepulauan Meranti';
  const prov = school.provinsi || 'Riau';
  const kec = school.kecamatan || 'Rangsang';

  doc.setFontSize(10);
  const openingText = `Yang Bertanda Tangan Di bawah ini, Kepala ${schoolNameTitle}, Nomor Pokok Sekolah Nasional ${npsn}, Kabupaten ${kab}, Provinsi ${prov} Menerangkan Bahwa :`;
  const openingLines = doc.splitTextToSize(openingText, pageWidth - margin * 2);
  doc.text(openingLines, margin, 61);

  const bioStartY = 61 + openingLines.length * 4.5 + 1.5;
  const birthPlaceDate = formatTranscriptBirthPlaceDate(student.pob, student.dob);

  autoTable(doc, {
    startY: bioStartY,
    body: [
      ['Nama Lengkap', ':', (student.name || '-').toUpperCase()],
      ['Tempat, Tanggal Lahir', ':', birthPlaceDate],
      ['Nomor Induk Siswa', ':', student.nis || '-'],
      ['Nomor Induk Siswa Nasional', ':', student.nisn || '-']
    ],
    theme: 'plain',
    styles: {
      font: 'times',
      fontSize: 10,
      cellPadding: { top: 0.7, bottom: 0.7, left: 0.5, right: 0.5 },
      textColor: [0, 0, 0]
    },
    columnStyles: {
      0: { cellWidth: 50 },
      1: { cellWidth: 4, halign: 'center' },
      2: { cellWidth: 120, fontStyle: 'bold' }
    },
    margin: { left: margin + 5, right: margin }
  });

  const afterBioY = ((doc as any).lastAutoTable?.finalY || bioStartY + 20) + 5;
  doc.setFont('times', 'bold');
  doc.setFontSize(11.5);
  doc.text('LULUS', centerX, afterBioY, { align: 'center' });

  const decisionNo = docSource.isLocked
    ? docSource.sklDecisionNumber
    : formatCorrespondenceDocumentNumber(
        school.sklDecisionNumber,
        '421.3/SK/SMPN1-R/VI/2026/088',
        student,
        school,
        orderIndex
      );
  const decisionDate = formatIndonesianTitleDate(
    docSource.isLocked ? docSource.sklDecisionDate : school.sklDecisionDate || school.graduationDate,
    '2 Juni 2026'
  );
  const gradDateText = formatIndonesianTitleDate(
    docSource.isLocked ? docSource.graduationDate : student.graduationDate || school.graduationDate,
    '2 Juni 2026'
  );

  doc.setFont('times', 'normal');
  doc.setFontSize(10);
  const decisionText = `Berdasarkan Keputusan Kepala ${schoolNameTitle} Kecamatan ${kec} Nomor ${decisionNo} Tanggal ${decisionDate}, dengan Nilai sebagai berikut:`;
  const decisionLines = doc.splitTextToSize(decisionText, pageWidth - margin * 2);
  doc.text(decisionLines, margin, afterBioY + 5.5);

  const computation = docSource.computation;

  const mlRow = computation.rows.find((r) => r.isMuatanLokalParent);
  const ml1Label = school.muatanLokal1Label?.trim() || 'Budaya Melayu Kab. Kepulauan Meranti';
  const ml2Label = school.muatanLokal2Label?.trim() || '.....................';
  const ml3Label = school.muatanLokal3Label?.trim() || '.....................';

  const tableBody: any[] = [];
  computation.rows
    .filter((r) => !r.isMuatanLokalParent)
    .forEach((row) => {
      tableBody.push([
        { content: `${row.no}.`, styles: { halign: 'center' } },
        { content: getSklSubjectLabel(row.no, row.label), styles: { halign: 'left' } },
        {
          content: row.finalValue !== null ? formatTranscriptDecimal(row.finalValue) : '',
          styles: { halign: 'center', fontStyle: 'bold' }
        }
      ]);
    });

  tableBody.push([
    { content: '11.', rowSpan: 4, styles: { halign: 'center', valign: 'top' } },
    { content: 'Muatan Lokal', styles: { halign: 'left', fontStyle: 'bold' } },
    { content: '', styles: { halign: 'center' } }
  ]);
  tableBody.push([
    { content: `   a. ${ml1Label}`, styles: { halign: 'left' } },
    {
      content:
        mlRow?.finalValue !== null && mlRow?.finalValue !== undefined
          ? formatTranscriptDecimal(mlRow.finalValue)
          : '',
      styles: { halign: 'center', fontStyle: 'bold' }
    }
  ]);
  tableBody.push([
    { content: `   b. ${ml2Label}`, styles: { halign: 'left' } },
    { content: '', styles: { halign: 'center' } }
  ]);
  tableBody.push([
    { content: `   c. ${ml3Label}`, styles: { halign: 'left' } },
    { content: '', styles: { halign: 'center' } }
  ]);

  tableBody.push([
    { content: 'JUMLAH NILAI', colSpan: 2, styles: { halign: 'center', fontStyle: 'bold' } },
    {
      content: computation.totalScore !== null ? formatTranscriptDecimal(computation.totalScore) : '-',
      styles: { halign: 'center', fontStyle: 'bold' }
    }
  ]);
  tableBody.push([
    { content: 'RATA-RATA NILAI', colSpan: 2, styles: { halign: 'center', fontStyle: 'bold' } },
    {
      content: computation.averageScore !== null ? formatTranscriptDecimal(computation.averageScore) : '-',
      styles: { halign: 'center', fontStyle: 'bold' }
    }
  ]);

  const tableStartY = afterBioY + 5.5 + decisionLines.length * 4.5 + 1.5;

  autoTable(doc, {
    startY: tableStartY,
    head: [['No.', 'Mata Pelajaran', 'Nilai']],
    body: tableBody,
    theme: 'grid',
    styles: {
      font: 'times',
      fontSize: 9.8,
      cellPadding: { top: 1.35, bottom: 1.35, left: 2.5, right: 2.5 },
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      textColor: [0, 0, 0]
    },
    headStyles: {
      fillColor: [244, 244, 244],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
      lineColor: [0, 0, 0],
      lineWidth: 0.3
    },
    columnStyles: {
      0: { cellWidth: 14, halign: 'center' },
      1: { cellWidth: 132 },
      2: { cellWidth: 34, halign: 'center' }
    },
    margin: { left: margin, right: margin }
  });

  const finalTableY = ((doc as any).lastAutoTable?.finalY || 235) + 4.5;
  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    'Surat keterangan lulus ini bersifat sementara sampai dengan diterimanya ijazah oleh peserta didik.',
    margin,
    finalTableY
  );

  const signY = Math.min(finalTableY + 6, 253);
  renderOfficialHeadmasterSignBlock(doc, school, gradDateText, signY, margin);
};

export const generateSKLPDF = async (opts: CorrespondencePDFOptions) => {
  const [merantiLogoBase64, tutWuriLogoBase64] = await Promise.all([
    getMerantiLogoDataUrl(opts.school.schoolLogo).catch(() => ''),
    getTutWuriHandayaniDataUrl().catch(() => '')
  ]);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  renderSklPage(doc, opts, merantiLogoBase64, tutWuriLogoBase64);
  const safeName = (opts.student.name || 'Siswa').replace(/\s+/g, '_');
  const safeNisn = opts.student.nisn || opts.student.nis || 'SKL';
  doc.save(`SKL_${safeNisn}_${safeName}.pdf`);
};

export const generateBatchSKLPDF = async (
  students: Student[],
  opts: Omit<CorrespondencePDFOptions, 'student' | 'orderIndex'>
) => {
  if (students.length === 0) return;
  const [merantiLogoBase64, tutWuriLogoBase64] = await Promise.all([
    getMerantiLogoDataUrl(opts.school.schoolLogo).catch(() => ''),
    getTutWuriHandayaniDataUrl().catch(() => '')
  ]);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  students.forEach((student, idx) => {
    if (idx > 0) doc.addPage();
    renderSklPage(
      doc,
      {
        ...opts,
        student,
        classroom: opts.classrooms.find((c) => c.id === student.classId) || opts.classroom,
        orderIndex: idx + 1
      },
      merantiLogoBase64,
      tutWuriLogoBase64
    );
  });

  const classLabel = (opts.classroom?.name || 'Semua_Kelas').replace(/\s+/g, '_');
  doc.save(`SKL_Kolektif_${classLabel}.pdf`);
};

const renderAverageReportLetterPage = (
  doc: jsPDF,
  opts: CorrespondencePDFOptions,
  merantiLogoBase64: string,
  tutWuriLogoBase64: string
) => {
  const { school, student, classroom, classrooms, subjects, scores, orderIndex = 1 } = opts;
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  const centerX = pageWidth / 2;

  renderOfficialSchoolKopSurat(doc, school, merantiLogoBase64, tutWuriLogoBase64, margin);

  // Judul & Nomor Surat
  doc.setFont('times', 'bold');
  doc.setFontSize(12);
  const titleText = 'SURAT KETERANGAN NILAI RATA-RATA RAPOR';
  doc.text(titleText, centerX, 49.5, { align: 'center' });
  const titleWidth = doc.getTextWidth(titleText);
  doc.setLineWidth(0.4);
  doc.line(centerX - titleWidth / 2, 50.3, centerX + titleWidth / 2, 50.3);

  const docNumber = formatCorrespondenceDocumentNumber(
    school.averageReportNumberFormat,
    '1.3/SK/SMPN1-R/VI/{TAHUN}/{URUT}',
    student,
    school,
    orderIndex
  );
  doc.setFont('times', 'normal');
  doc.setFontSize(10);
  doc.text(`Nomor: ${docNumber}`, centerX, 55.5, { align: 'center' });

  const schoolNameTitle = school.name || 'SMP Negeri 1 Rangsang';
  const npsn = school.npsn || '10400880';
  doc.text(`Kepala ${schoolNameTitle}, NPSN : ${npsn} dengan ini menyatakan bahwa :`, margin, 64);

  const studentClass = classroom || classrooms.find((c) => c.id === student.classId);
  const birthPlaceDate = formatTranscriptBirthPlaceDate(student.pob, student.dob);
  const parentName = (student.fatherName || student.motherName || student.guardianName || '-').toUpperCase();
  const classDisplay = formatStudentClassForSurat(studentClass?.name);

  autoTable(doc, {
    startY: 67.5,
    body: [
      ['Nama', ':', (student.name || '-').toUpperCase()],
      ['Tempat/Tanggal Lahir', ':', birthPlaceDate],
      ['Nama Orang Tua', ':', parentName],
      ['NIS', ':', student.nis || '-'],
      ['NISN', ':', student.nisn || '-'],
      ['KELAS', ':', classDisplay]
    ],
    theme: 'plain',
    styles: {
      font: 'times',
      fontSize: 10.5,
      cellPadding: { top: 0.9, bottom: 0.9, left: 0.5, right: 0.5 },
      textColor: [0, 0, 0]
    },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: 'bold' },
      1: { cellWidth: 5, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 120, fontStyle: 'bold' }
    },
    margin: { left: margin + 6, right: margin }
  });

  const afterBioY = ((doc as any).lastAutoTable?.finalY || 100) + 5;
  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  const introText = `Siswa tersebut di atas adalah benar siswa ${schoolNameTitle} Tahun Pelajaran ${school.activeAcademicYear || '2026/2027'} dengan nilai rata-rata rapor dari semester I s.d V ( selama 5 semester ) sebagai berikut:`;
  const introLines = doc.splitTextToSize(introText, pageWidth - margin * 2);
  doc.text(introLines, margin, afterBioY);

  const semAverages = computeStudentFiveSemesterAverages({
    student,
    school,
    subjects,
    scores,
    classrooms
  });

  const tableStartY = afterBioY + introLines.length * 4.8 + 2;
  const colW = (pageWidth - margin * 2) / 5;

  autoTable(doc, {
    startY: tableStartY,
    head: [
      [{ content: 'RATA-RATA NILAI RAPOR SEMESTER', colSpan: 5, styles: { halign: 'center', fontStyle: 'bold' } }],
      [
        { content: 'I', styles: { halign: 'center', fontStyle: 'bold' } },
        { content: 'II', styles: { halign: 'center', fontStyle: 'bold' } },
        { content: 'III', styles: { halign: 'center', fontStyle: 'bold' } },
        { content: 'IV', styles: { halign: 'center', fontStyle: 'bold' } },
        { content: 'V', styles: { halign: 'center', fontStyle: 'bold' } }
      ]
    ],
    body: [
      semAverages.map((avg) => ({
        content: avg !== null ? formatTranscriptDecimal(avg) : '-',
        styles: { halign: 'center', fontStyle: 'bold' }
      }))
    ],
    theme: 'grid',
    styles: {
      font: 'times',
      fontSize: 10.5,
      cellPadding: { top: 2.2, bottom: 2.2, left: 2, right: 2 },
      lineColor: [0, 0, 0],
      lineWidth: 0.3,
      textColor: [0, 0, 0]
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      lineColor: [0, 0, 0],
      lineWidth: 0.3
    },
    columnStyles: {
      0: { cellWidth: colW, halign: 'center' },
      1: { cellWidth: colW, halign: 'center' },
      2: { cellWidth: colW, halign: 'center' },
      3: { cellWidth: colW, halign: 'center' },
      4: { cellWidth: colW, halign: 'center' }
    },
    margin: { left: margin, right: margin }
  });

  const afterTableY = ((doc as any).lastAutoTable?.finalY || tableStartY + 25) + 7;
  const snpdbYear = extractSnpdbYear(school, student);
  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  const closingText = `Apabila dikemudian hari data yang di input tidak sesuai dengan data yang sebenarnya, maka kelulusan siswa pada pelaksanaan Seleksi Nasional Peserta Didik Baru (SNPDB) SMA/SMK/MAN/Sekolah Sederajat tahun ${snpdbYear} dapat diperbaiki. Demikian Surat Keterangan Nilai Rata-rata ini dibuat untuk dapat dipergunakan dengan sebagaimana mestinya.`;
  const closingLines = doc.splitTextToSize(closingText, pageWidth - margin * 2);
  doc.text(closingLines, margin, afterTableY);

  const gradDateText = formatIndonesianTitleDate(
    school.averageReportDate || student.graduationDate || school.graduationDate,
    '2 Juni 2027'
  );
  const signY = afterTableY + closingLines.length * 4.8 + 8;
  renderOfficialHeadmasterSignBlock(doc, school, gradDateText, signY, margin);
};

export const generateAverageReportLetterPDF = async (opts: CorrespondencePDFOptions) => {
  const [merantiLogoBase64, tutWuriLogoBase64] = await Promise.all([
    getMerantiLogoDataUrl(opts.school.schoolLogo).catch(() => ''),
    getTutWuriHandayaniDataUrl().catch(() => '')
  ]);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  renderAverageReportLetterPage(doc, opts, merantiLogoBase64, tutWuriLogoBase64);
  const safeName = (opts.student.name || 'Siswa').replace(/\s+/g, '_');
  const safeNisn = opts.student.nisn || opts.student.nis || 'NR';
  doc.save(`Surat_Rata_Rata_Rapor_5Sem_${safeNisn}_${safeName}.pdf`);
};

export const generateBatchAverageReportLetterPDF = async (
  students: Student[],
  opts: Omit<CorrespondencePDFOptions, 'student' | 'orderIndex'>
) => {
  if (students.length === 0) return;
  const [merantiLogoBase64, tutWuriLogoBase64] = await Promise.all([
    getMerantiLogoDataUrl(opts.school.schoolLogo).catch(() => ''),
    getTutWuriHandayaniDataUrl().catch(() => '')
  ]);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  students.forEach((student, idx) => {
    if (idx > 0) doc.addPage();
    renderAverageReportLetterPage(
      doc,
      {
        ...opts,
        student,
        classroom: opts.classrooms.find((c) => c.id === student.classId) || opts.classroom,
        orderIndex: idx + 1
      },
      merantiLogoBase64,
      tutWuriLogoBase64
    );
  });

  const classLabel = (opts.classroom?.name || 'Semua_Kelas').replace(/\s+/g, '_');
  doc.save(`Surat_Rata_Rata_Rapor_Kolektif_${classLabel}.pdf`);
};

// ============================================================================
// BUKU INDUK SISWA PDF GENERATOR (PORTRAIT A4 / F4 — EXACTLY 2 PAGES / STUDENT)
// ============================================================================

export type BukuIndukPaperSize = 'a4' | 'f4';

export interface BukuIndukPDFOptions {
  school: SchoolProfile;
  student: Student;
  classrooms: Classroom[];
  subjects: Subject[];
  scores: AssessmentScore[];
  attendanceList: Attendance[];
  extracurriculars: Extracurricular[];
  studentExtracurriculars: StudentExtracurricular[];
  homeroomNotes: HomeroomNote[];
  studentMutations?: StudentMutation[];
  studentAchievements?: StudentAchievement[];
  paperSize?: BukuIndukPaperSize;
}

const getBukuIndukPageFormat = (paperSize: BukuIndukPaperSize = 'a4'): 'a4' | [number, number] => {
  // F4 / Folio Indonesia = 215 x 330 mm
  return paperSize === 'f4' ? [215, 330] : 'a4';
};

const drawBukuIndukSectionBar = (
  doc: jsPDF,
  title: string,
  x: number,
  y: number,
  width: number
): number => {
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.2);
  doc.rect(x, y, width, 6, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(title, x + 2.5, y + 4.1);
  return y + 7.2;
};

const drawStudentPhotoBox = (
  doc: jsPDF,
  student: Student,
  x: number,
  y: number,
  width: number,
  height: number
) => {
  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.3);
  doc.setFillColor(248, 250, 252);
  doc.rect(x, y, width, height, 'FD');

  const photo = (student.photoUrl || '').trim();
  if (photo && (photo.startsWith('data:image/jpeg') || photo.startsWith('data:image/png') || photo.startsWith('data:image/jpg'))) {
    try {
      const fmt = photo.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      doc.addImage(photo, fmt, x + 0.4, y + 0.4, width - 0.8, height - 0.8);
      return;
    } catch {
      // Fallback to placeholder below
    }
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('PAS FOTO', x + width / 2, y + height / 2 - 2, { align: 'center' });
  doc.text('3 × 4 cm', x + width / 2, y + height / 2 + 2.5, { align: 'center' });
  doc.setTextColor(0, 0, 0);
};

const renderBukuIndukStudentPages = (
  doc: jsPDF,
  opts: BukuIndukPDFOptions,
  merantiLogoBase64: string,
  tutWuriLogoBase64: string,
  isFirstStudent: boolean
) => {
  const {
    school,
    student,
    classrooms,
    subjects,
    scores,
    attendanceList,
    extracurriculars,
    studentExtracurriculars,
    homeroomNotes,
    studentMutations = [],
    studentAchievements = []
  } = opts;

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  const centerX = pageWidth / 2;

  const studentClass = classrooms.find((c) => c.id === student.classId);
  const entryYear = resolveStudentEntryYear(student, studentClass, school);
  const acceptedClass = resolveStudentAcceptedClass(student, studentClass);
  const acceptedDate = resolveStudentAcceptedDate(student, studentClass, school);
  const diplomaNumber = resolveStudentDiplomaNumber(student, school) || DEFAULT_DIPLOMA_NUMBER;
  const graduationDate = resolveStudentGraduationDate(student, school);
  const studentMutation = studentMutations.find((m) => m.studentId === student.id);
  const exitDate = resolveStudentExitDate(student, studentMutation, school);
  const ageLabel = formatStudentAge(student.dob);
  const bbLabel = formatPhysicalMeasure(student.bodyWeight, 'kg');
  const tbLabel = formatPhysicalMeasure(student.bodyHeight, 'cm');

  const safeVal = (v?: string | number | null): string => {
    if (v === null || v === undefined) return '-';
    const s = String(v).trim();
    return s ? s : '-';
  };

  // =========================================================================
  // HALAMAN 1: IDENTITAS, KELUARGA, RIWAYAT & KEHADIRAN / CATATAN
  // =========================================================================
  if (!isFirstStudent) {
    doc.addPage();
  }

  // Kop Surat Resmi
  if (merantiLogoBase64) {
    try {
      doc.addImage(merantiLogoBase64, 'PNG', margin, 8.5, 16, 18);
    } catch {}
  }
  if (tutWuriLogoBase64) {
    try {
      doc.addImage(tutWuriLogoBase64, 'PNG', pageWidth - margin - 17, 9, 17, 17);
    } catch {}
  }

  doc.setTextColor(0, 0, 0);
  doc.setFont('times', 'bold');
  doc.setFontSize(9.5);
  doc.text('PEMERINTAH KABUPATEN KEPULAUAN MERANTI', centerX, 12, { align: 'center' });
  doc.setFontSize(10.5);
  doc.text('DINAS PENDIDIKAN DAN KEBUDAYAAN', centerX, 16.5, { align: 'center' });
  doc.setFontSize(13);
  doc.text((school.name || 'SMP NEGERI 1 RANGSANG').toUpperCase(), centerX, 21.8, { align: 'center' });

  doc.setFont('times', 'normal');
  doc.setFontSize(7.5);
  const addrLine = `${school.address || 'Jl. Pelajar Desa Tanjungsamak'}, Kec. ${school.kecamatan || 'Rangsang'}, Kab. ${school.kabupaten || 'Kepulauan Meranti'} - ${school.provinsi || 'Riau'}`;
  doc.text(addrLine, centerX, 25.5, { align: 'center' });
  doc.text(
    `NSS: ${school.nss || '20.1.09.12.03.001'} · NIS: ${school.nisCode || '20103001'} · NPSN: ${school.npsn || '10400880'} · Akreditasi: ${school.accreditation || 'A'}`,
    centerX,
    28.8,
    { align: 'center' }
  );

  // Double Rule
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.7);
  doc.line(margin, 31.2, pageWidth - margin, 31.2);
  doc.setLineWidth(0.2);
  doc.line(margin, 32.1, pageWidth - margin, 32.1);

  // Judul Dokumen
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('BUKU INDUK REGISTER PESERTA DIDIK', centerX, 37.8, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const classDisplayLabel =
    studentClass?.name || (isStudentUnplotted(student) ? UNPLOTTED_CLASS_LABEL : '-');
  doc.text(
    `NIS: ${safeVal(student.nis)}  ·  NISN: ${safeVal(student.nisn)}  ·  Kelas: ${classDisplayLabel}  ·  Angkatan: ${entryYear}`,
    centerX,
    41.8,
    { align: 'center' }
  );
  doc.setTextColor(0, 0, 0);

  // Section A + Pas Foto 3x4 cm
  let curY = drawBukuIndukSectionBar(doc, 'A. KETERANGAN TENTANG DIRI PESERTA DIDIK', margin, 45.2, contentWidth);
  const photoW = 24;
  const photoH = 32;
  const photoX = pageWidth - margin - photoW;
  const bioWidth = contentWidth - photoW - 4;
  drawStudentPhotoBox(doc, student, photoX, curY + 0.5, photoW, photoH);

  const dobDisplay = formatDisplayDate(student.dob);
  const identityRows: [string, string, string][] = [
    ['1. Nama Lengkap', ':', (student.name || '-').toUpperCase()],
    ['2. NIS / NISN', ':', `${safeVal(student.nis)} / ${safeVal(student.nisn)}`],
    ['3. NIK', ':', safeVal(student.nik)],
    ['4. Jenis Kelamin', ':', student.gender === 'P' ? 'Perempuan' : 'Laki-laki'],
    ['5. Tempat, Tanggal Lahir', ':', `${safeVal(student.pob)}, ${dobDisplay}`],
    ['6. Umur (Otomatis)', ':', ageLabel],
    ['7. Agama', ':', safeVal(student.religion)],
    ['8. Berat / Tinggi Badan', ':', `BB: ${bbLabel}   ·   TB: ${tbLabel}`],
    ['9. Status dalam Keluarga', ':', safeVal(student.familyStatus)],
    ['10. Anak Ke-', ':', safeVal(student.childOrder)],
    ['11. Alamat Tempat Tinggal', ':', safeVal(student.address)],
    ['12. No. Telepon Rumah', ':', safeVal(student.homePhone)]
  ];

  autoTable(doc, {
    startY: curY,
    body: identityRows,
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 8.1,
      cellPadding: { top: 0.95, bottom: 0.95, left: 1.2, right: 1 },
      textColor: [15, 23, 42]
    },
    columnStyles: {
      0: { cellWidth: 42, textColor: [71, 85, 105] },
      1: { cellWidth: 3.5, halign: 'center' },
      2: { cellWidth: bioWidth - 45.5, fontStyle: 'bold' }
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 2) {
        if (data.row.index >= 2 && data.row.index !== 7) {
          data.cell.styles.fontStyle = 'normal';
        }
      }
      if (data.section === 'body') {
        data.cell.styles.lineWidth = { bottom: 0.12 };
        data.cell.styles.lineColor = [226, 232, 240];
      }
    },
    margin: { left: margin, right: margin + photoW + 4 }
  });

  curY = Math.max(((doc as any).lastAutoTable?.finalY || curY + 40) + 4, curY + photoH + 5);

  // Section B: Data Orang Tua & Wali
  curY = drawBukuIndukSectionBar(doc, 'B. KETERANGAN ORANG TUA / WALI PESERTA DIDIK', margin, curY, contentWidth);

  const parentRows: [string, string, string, string, string, string][] = [
    ['Nama Ayah', ':', safeVal(student.fatherName), 'Pekerjaan Ayah', ':', safeVal(student.fatherJob)],
    ['Nama Ibu', ':', safeVal(student.motherName), 'Pekerjaan Ibu', ':', safeVal(student.motherJob)],
    ['No. HP Orang Tua', ':', safeVal(student.parentPhone), 'Alamat Orang Tua', ':', safeVal(student.parentAddress || student.address)],
    ['Nama Wali', ':', safeVal(student.guardianName), 'Pekerjaan Wali', ':', safeVal(student.guardianJob)],
    ['No. HP Wali', ':', safeVal(student.guardianPhone), 'Alamat Wali', ':', safeVal(student.guardianAddress)]
  ];

  autoTable(doc, {
    startY: curY,
    body: parentRows,
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: { top: 1.15, bottom: 1.15, left: 1.2, right: 1 },
      textColor: [15, 23, 42]
    },
    columnStyles: {
      0: { cellWidth: 30, textColor: [71, 85, 105] },
      1: { cellWidth: 3, halign: 'center' },
      2: { cellWidth: contentWidth / 2 - 35, fontStyle: 'bold' },
      3: { cellWidth: 30, textColor: [71, 85, 105] },
      4: { cellWidth: 3, halign: 'center' },
      5: { cellWidth: contentWidth / 2 - 31 }
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        data.cell.styles.lineWidth = { bottom: 0.12 };
        data.cell.styles.lineColor = [226, 232, 240];
      }
    },
    margin: { left: margin, right: margin }
  });

  curY = ((doc as any).lastAutoTable?.finalY || curY + 25) + 1;
  if (student.notes && student.notes.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(71, 85, 105);
    const noteLines = doc.splitTextToSize(`Catatan / Keterangan: ${student.notes.trim()}`, contentWidth - 2);
    doc.text(noteLines, margin + 1.2, curY + 3.2);
    curY += noteLines.length * 3.5 + 2.5;
    doc.setTextColor(0, 0, 0);
  } else {
    curY += 3;
  }

  // Section C: Riwayat Masuk, Mutasi & Kelulusan
  curY = drawBukuIndukSectionBar(doc, 'C. RIWAYAT MASUK, MUTASI & KELULUSAN', margin, curY, contentWidth);

  const historyRows: [string, string, string, string, string, string][] = [
    ['Asal Sekolah (SD/MI)', ':', safeVal(student.previousSchool), 'Kelas Awal Masuk', ':', safeVal(acceptedClass)],
    ['Tanggal Diterima', ':', safeVal(acceptedDate), 'Angkatan / Th. Masuk', ':', entryYear],
    ['Status Peserta Didik', ':', safeVal(student.status), 'Tgl. Keluar / Mutasi', ':', exitDate],
    ['Nomor Ijazah', ':', diplomaNumber, 'Tanggal Kelulusan', ':', graduationDate]
  ];

  autoTable(doc, {
    startY: curY,
    body: historyRows,
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: { top: 1.15, bottom: 1.15, left: 1.2, right: 1 },
      textColor: [15, 23, 42]
    },
    columnStyles: {
      0: { cellWidth: 33, textColor: [71, 85, 105] },
      1: { cellWidth: 3, halign: 'center' },
      2: { cellWidth: contentWidth / 2 - 38, fontStyle: 'bold' },
      3: { cellWidth: 33, textColor: [71, 85, 105] },
      4: { cellWidth: 3, halign: 'center' },
      5: { cellWidth: contentWidth / 2 - 34, fontStyle: 'bold' }
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        data.cell.styles.lineWidth = { bottom: 0.12 };
        data.cell.styles.lineColor = [226, 232, 240];
      }
    },
    margin: { left: margin, right: margin }
  });

  curY = ((doc as any).lastAutoTable?.finalY || curY + 25) + 4;

  // Section D: Rekap Kehadiran & Catatan
  const studentAtt = attendanceList.filter((a) => a.studentId === student.id);
  const studentNotes = homeroomNotes.filter((n) => n.studentId === student.id);
  const studentEks = studentExtracurriculars.filter((se) => se.studentId === student.id);
  const studentAchs = studentAchievements.filter((sa) => sa.studentId === student.id);

  curY = drawBukuIndukSectionBar(doc, 'D. REKAPITULASI KEHADIRAN PESERTA DIDIK', margin, curY, contentWidth);

  const attBody =
    studentAtt.length > 0
      ? studentAtt.slice(0, 6).map((a) => [
          `${a.academicYear} (${a.semester})`,
          `${a.sakit ?? 0} hari`,
          `${a.izin ?? 0} hari`,
          `${a.alpa ?? 0} hari`,
          `${(a.sakit ?? 0) + (a.izin ?? 0) + (a.alpa ?? 0)} hari`
        ])
      : [['Belum ada catatan ketidakhadiran (Nihil).', '-', '-', '-', '-']];

  autoTable(doc, {
    startY: curY,
    head: [['Tahun Pelajaran / Semester', 'Sakit', 'Izin', 'Tanpa Keterangan', 'Total']],
    body: attBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.7,
      cellPadding: { top: 1.3, bottom: 1.3, left: 2, right: 2 },
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42]
    },
    headStyles: {
      fillColor: [248, 250, 252],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      halign: 'center'
    },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.44 },
      1: { cellWidth: contentWidth * 0.14, halign: 'center' },
      2: { cellWidth: contentWidth * 0.14, halign: 'center' },
      3: { cellWidth: contentWidth * 0.16, halign: 'center' },
      4: { cellWidth: contentWidth * 0.12, halign: 'center', fontStyle: 'bold' }
    },
    margin: { left: margin, right: margin }
  });

  curY = ((doc as any).lastAutoTable?.finalY || curY + 20) + 4;

  // Section E: Ekstrakurikuler, Prestasi & Catatan Perkembangan / Mutasi
  curY = drawBukuIndukSectionBar(doc, 'E. EKSTRAKURIKULER, PRESTASI & CATATAN KEPUTUSAN', margin, curY, contentWidth);

  const remarksRows: [string, string][] = [];
  if (studentMutation) {
    remarksRows.push([
      'Riwayat Mutasi',
      `${studentMutation.type === 'masuk' ? 'Pindah Masuk' : 'Pindah Keluar'} (${formatDisplayDate(studentMutation.date)}) — ${studentMutation.reason || '-'}`
    ]);
  }
  studentNotes.slice(0, 4).forEach((n) => {
    remarksRows.push([
      `Keputusan ${n.academicYear} (${n.semester})`,
      `${n.promotionDecision || 'Naik Kelas'}${n.growthNote ? ` · ${n.growthNote}` : ''}`
    ]);
  });
  studentEks.slice(0, 4).forEach((se) => {
    const ek = extracurriculars.find((e) => e.id === se.extracurricularId);
    remarksRows.push([
      `Ekstrakurikuler (${se.semester})`,
      `${ek?.name || 'Kegiatan'} — Predikat: ${se.predicate}`
    ]);
  });
  studentAchs.slice(0, 3).forEach((ach) => {
    remarksRows.push([
      `Prestasi (${ach.year})`,
      `${ach.title} — ${ach.rank} (Tingkat ${ach.level})`
    ]);
  });
  if (remarksRows.length === 0) {
    remarksRows.push(['Catatan', 'Belum ada catatan ekstrakurikuler, prestasi, atau mutasi khusus.']);
  }

  autoTable(doc, {
    startY: curY,
    body: remarksRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.7,
      cellPadding: { top: 1.35, bottom: 1.35, left: 2.2, right: 2.2 },
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42]
    },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: 'bold', fillColor: [248, 250, 252] },
      1: { cellWidth: contentWidth - 46 }
    },
    margin: { left: margin, right: margin }
  });

  // Footer Halaman 1
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.line(margin, pageHeight - 11.5, pageWidth - margin, pageHeight - 11.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`Buku Induk Peserta Didik · ${school.name || 'SMP Negeri 1 Rangsang'}`, margin, pageHeight - 7.8);
  doc.text(`Halaman 1 dari 2 · NISN ${safeVal(student.nisn)}`, pageWidth - margin, pageHeight - 7.8, { align: 'right' });

  // =========================================================================
  // HALAMAN 2: MATRIKS NILAI S1–S6 & PENGESAHAN
  // =========================================================================
  doc.addPage();

  // Compact Kop Ringkas
  doc.setTextColor(15, 23, 42);
  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.text((school.name || 'SMP NEGERI 1 RANGSANG').toUpperCase(), margin, 14);
  doc.setFont('times', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `NPSN ${school.npsn || '10400880'} · Buku Induk Register Peserta Didik — Matriks Capaian Nilai S1–S6`,
    margin,
    18
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(`ANGKATAN ${entryYear}`, pageWidth - margin, 14, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Lembar 2 / 2`, pageWidth - margin, 18, { align: 'right' });

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.line(margin, 20.5, pageWidth - margin, 20.5);
  doc.setLineWidth(0.2);
  doc.line(margin, 21.3, pageWidth - margin, 21.3);

  // Brief Student Identity Bar
  autoTable(doc, {
    startY: 24,
    body: [
      ['Nama Lengkap', ':', (student.name || '-').toUpperCase(), 'Kelas', ':', classDisplayLabel],
      ['NIS / NISN', ':', `${safeVal(student.nis)} / ${safeVal(student.nisn)}`, 'Angkatan', ':', entryYear]
    ],
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: { top: 1.4, bottom: 1.4, left: 2, right: 1.5 },
      textColor: [15, 23, 42],
      fillColor: [248, 250, 252]
    },
    columnStyles: {
      0: { cellWidth: 26, textColor: [71, 85, 105] },
      1: { cellWidth: 3, halign: 'center' },
      2: { cellWidth: contentWidth - 78, fontStyle: 'bold' },
      3: { cellWidth: 18, textColor: [71, 85, 105] },
      4: { cellWidth: 3, halign: 'center' },
      5: { cellWidth: 28, fontStyle: 'bold' }
    },
    margin: { left: margin, right: margin }
  });

  const matrixTitleY = ((doc as any).lastAutoTable?.finalY || 36) + 5;
  const afterBarY = drawBukuIndukSectionBar(
    doc,
    'F. MATRIKS NILAI RAPOR SEMESTER 1 s.d. SEMESTER 6 (11 MATA PELAJARAN)',
    margin,
    matrixTitleY,
    contentWidth
  );

  // Compute exact 11 official subjects
  const computation = computeStudentTranscript({
    student,
    school,
    subjects,
    scores,
    classrooms
  });

  const mlRow = computation.rows.find((r) => r.isMuatanLokalParent);
  const ml1Label = school.muatanLokal1Label?.trim() || 'Budaya Melayu Kab. Kepulauan Meranti';
  const ml2Label = school.muatanLokal2Label?.trim() || '.....................';
  const ml3Label = school.muatanLokal3Label?.trim() || '.....................';

  const matrixBody: any[] = [];
  computation.rows
    .filter((r) => !r.isMuatanLokalParent)
    .forEach((row) => {
      matrixBody.push([
        { content: `${row.no}.`, styles: { halign: 'center' } },
        { content: row.label, styles: { halign: 'left' } },
        ...row.semScores.map((s) => ({
          content: s !== null && s !== undefined ? formatTranscriptDecimal(s) : '-',
          styles: { halign: 'center' }
        })),
        {
          content: row.s16Average !== null ? formatTranscriptDecimal(row.s16Average) : '-',
          styles: { halign: 'center', fontStyle: 'bold', fillColor: [248, 250, 252] }
        }
      ]);
    });

  // Row 11: Muatan Lokal (rowSpan = 4)
  matrixBody.push([
    { content: '11.', rowSpan: 4, styles: { halign: 'center', valign: 'top' } },
    { content: 'Muatan Lokal', styles: { halign: 'left', fontStyle: 'bold' } },
    { content: '', styles: { halign: 'center' } },
    { content: '', styles: { halign: 'center' } },
    { content: '', styles: { halign: 'center' } },
    { content: '', styles: { halign: 'center' } },
    { content: '', styles: { halign: 'center' } },
    { content: '', styles: { halign: 'center' } },
    { content: '', styles: { halign: 'center', fillColor: [248, 250, 252] } }
  ]);
  matrixBody.push([
    { content: `   a. ${ml1Label}`, styles: { halign: 'left' } },
    ...(mlRow?.semScores || [null, null, null, null, null, null]).map((s) => ({
      content: s !== null && s !== undefined ? formatTranscriptDecimal(s) : '-',
      styles: { halign: 'center' }
    })),
    {
      content: mlRow?.s16Average !== null && mlRow?.s16Average !== undefined
        ? formatTranscriptDecimal(mlRow.s16Average)
        : '-',
      styles: { halign: 'center', fontStyle: 'bold', fillColor: [248, 250, 252] }
    }
  ]);
  matrixBody.push([
    { content: `   b. ${ml2Label}`, styles: { halign: 'left' } },
    ...Array.from({ length: 6 }, () => ({ content: '-', styles: { halign: 'center', textColor: [148, 163, 184] } })),
    { content: '-', styles: { halign: 'center', textColor: [148, 163, 184], fillColor: [248, 250, 252] } }
  ]);
  matrixBody.push([
    { content: `   c. ${ml3Label}`, styles: { halign: 'left' } },
    ...Array.from({ length: 6 }, () => ({ content: '-', styles: { halign: 'center', textColor: [148, 163, 184] } })),
    { content: '-', styles: { halign: 'center', textColor: [148, 163, 184], fillColor: [248, 250, 252] } }
  ]);

  // Footer totals per semester & overall 2-decimal average
  const semSums = [0, 1, 2, 3, 4, 5].map((semIdx) => {
    const vals = computation.rows
      .map((r) => r.semScores[semIdx])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
    return vals.length > 0 ? vals.reduce((acc, n) => acc + n, 0) : null;
  });
  const semAvgs = semSums.map((sum) => (sum !== null ? sum / 11 : null));
  const avgColValues = computation.rows
    .map((r) => r.s16Average)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
  const avgColSum = avgColValues.length > 0 ? avgColValues.reduce((acc, n) => acc + n, 0) : null;
  const avgColMean = avgColSum !== null ? avgColSum / 11 : null;

  matrixBody.push([
    {
      content: 'JUMLAH NILAI',
      colSpan: 2,
      styles: { halign: 'center', fontStyle: 'bold', fillColor: [241, 245, 249] }
    },
    ...semSums.map((sum) => ({
      content: sum !== null ? formatTranscriptDecimal(sum) : '-',
      styles: { halign: 'center', fontStyle: 'bold', fillColor: [241, 245, 249] }
    })),
    {
      content: avgColSum !== null ? formatTranscriptDecimal(avgColSum) : '-',
      styles: { halign: 'center', fontStyle: 'bold', fillColor: [226, 232, 240] }
    }
  ]);
  matrixBody.push([
    {
      content: 'RATA-RATA NILAI',
      colSpan: 2,
      styles: { halign: 'center', fontStyle: 'bold', fillColor: [241, 245, 249] }
    },
    ...semAvgs.map((avg) => ({
      content: avg !== null ? formatTranscriptDecimal(avg) : '-',
      styles: { halign: 'center', fontStyle: 'bold', fillColor: [241, 245, 249] }
    })),
    {
      content: avgColMean !== null ? formatTranscriptDecimal(avgColMean) : '-',
      styles: { halign: 'center', fontStyle: 'bold', fillColor: [226, 232, 240] }
    }
  ]);

  const semColW = 14.5;
  const avgColW = 18;
  const noColW = 10;
  const mapelColW = contentWidth - noColW - semColW * 6 - avgColW;

  autoTable(doc, {
    startY: afterBarY,
    head: [
      [
        { content: 'No.', styles: { halign: 'center', valign: 'middle' } },
        { content: 'Mata Pelajaran', styles: { halign: 'left', valign: 'middle' } },
        { content: 'Sm 1\n(VII/1)', styles: { halign: 'center', valign: 'middle' } },
        { content: 'Sm 2\n(VII/2)', styles: { halign: 'center', valign: 'middle' } },
        { content: 'Sm 3\n(VIII/1)', styles: { halign: 'center', valign: 'middle' } },
        { content: 'Sm 4\n(VIII/2)', styles: { halign: 'center', valign: 'middle' } },
        { content: 'Sm 5\n(IX/1)', styles: { halign: 'center', valign: 'middle' } },
        { content: 'Sm 6\n(IX/2)', styles: { halign: 'center', valign: 'middle' } },
        { content: 'Rata-\nRata', styles: { halign: 'center', valign: 'middle' } }
      ]
    ],
    body: matrixBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.3,
      cellPadding: { top: 2.3, bottom: 2.3, left: 2, right: 2 },
      lineColor: [71, 85, 105],
      lineWidth: 0.22,
      textColor: [15, 23, 42]
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.7,
      lineColor: [71, 85, 105],
      lineWidth: 0.28
    },
    columnStyles: {
      0: { cellWidth: noColW },
      1: { cellWidth: mapelColW },
      2: { cellWidth: semColW },
      3: { cellWidth: semColW },
      4: { cellWidth: semColW },
      5: { cellWidth: semColW },
      6: { cellWidth: semColW },
      7: { cellWidth: semColW },
      8: { cellWidth: avgColW }
    },
    margin: { left: margin, right: margin }
  });

  let p2Y = ((doc as any).lastAutoTable?.finalY || 195) + 4;

  // Optional elective history table (kept separate from the 11 official subjects)
  const electiveRows = getElectiveHistoryRows({ student, subjects, scores, classrooms });
  if (electiveRows.length > 0 && p2Y < pageHeight - 78) {
    p2Y = drawBukuIndukSectionBar(
      doc,
      'MATA PELAJARAN PILIHAN (TAMBAHAN SEKOLAH — DI LUAR RATA-RATA 11 MAPEL)',
      margin,
      p2Y,
      contentWidth
    );
    autoTable(doc, {
      startY: p2Y,
      head: [['Mata Pelajaran', 'Tahun Pelajaran', 'Semester', 'Kelas', 'Nilai Akhir']],
      body: electiveRows.slice(0, 6).map((r) => [
        r.subjectName,
        r.academicYear,
        r.semester,
        r.className,
        formatTranscriptDecimal(r.finalScore)
      ]),
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: { top: 1.3, bottom: 1.3, left: 2, right: 2 },
        lineColor: [148, 163, 184],
        lineWidth: 0.2,
        textColor: [15, 23, 42]
      },
      headStyles: {
        fillColor: [248, 250, 252],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        halign: 'center'
      },
      columnStyles: {
        0: { cellWidth: contentWidth * 0.42 },
        1: { cellWidth: contentWidth * 0.18, halign: 'center' },
        2: { cellWidth: contentWidth * 0.15, halign: 'center' },
        3: { cellWidth: contentWidth * 0.13, halign: 'center' },
        4: { cellWidth: contentWidth * 0.12, halign: 'center', fontStyle: 'bold' }
      },
      margin: { left: margin, right: margin }
    });
    p2Y = ((doc as any).lastAutoTable?.finalY || p2Y + 18) + 4;
  }

  // Note under table
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.4);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Catatan: Rata-rata Nilai dihitung dari Jumlah Nilai dibagi 11 mata pelajaran (format 2 desimal).',
    margin,
    p2Y + 2
  );
  doc.setTextColor(0, 0, 0);

  // Right-bottom Signature Block
  const signPlace = school.transcriptSignPlace || school.reportPlace || 'Tanjungsamak';
  const signDate = formatIndonesianTitleDate(
    student.graduationDate || school.graduationDate || school.reportDate,
    '2 Juni 2026'
  );
  const headmasterName = school.transcriptHeadmasterName || school.headmasterName || 'KAMARUDDIN, S.Pd';
  const headmasterNip = school.transcriptHeadmasterNip || school.headmasterNip || '197104241997081001';

  const signY = Math.min(Math.max(p2Y + 14, pageHeight - 58), pageHeight - 46);
  const signCenterX = pageWidth - margin - 36;

  doc.setFont('times', 'normal');
  doc.setFontSize(10);
  doc.text(`${signPlace}, ${signDate}`, signCenterX, signY, { align: 'center' });
  doc.setFont('times', 'bold');
  doc.text(`Kepala ${school.name || 'SMP Negeri 1 Rangsang'},`, signCenterX, signY + 5, { align: 'center' });

  const hmNameY = signY + 24;
  doc.setFont('times', 'bold');
  doc.text(headmasterName, signCenterX, hmNameY, { align: 'center' });
  const hmW = doc.getTextWidth(headmasterName);
  doc.setLineWidth(0.3);
  doc.line(signCenterX - hmW / 2, hmNameY + 0.8, signCenterX + hmW / 2, hmNameY + 0.8);

  doc.setFont('times', 'normal');
  doc.text(`NIP. ${headmasterNip}`, signCenterX, hmNameY + 5, { align: 'center' });

  // Footer Halaman 2
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.line(margin, pageHeight - 11.5, pageWidth - margin, pageHeight - 11.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`Buku Induk Peserta Didik · ${school.name || 'SMP Negeri 1 Rangsang'}`, margin, pageHeight - 7.8);
  doc.text(`Halaman 2 dari 2 · NISN ${safeVal(student.nisn)}`, pageWidth - margin, pageHeight - 7.8, { align: 'right' });
};

export const generateBukuIndukPDF = async (opts: BukuIndukPDFOptions) => {
  const [merantiLogoBase64, tutWuriLogoBase64] = await Promise.all([
    getMerantiLogoDataUrl(opts.school.schoolLogo).catch(() => ''),
    getTutWuriHandayaniDataUrl().catch(() => '')
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: getBukuIndukPageFormat(opts.paperSize)
  });

  renderBukuIndukStudentPages(doc, opts, merantiLogoBase64, tutWuriLogoBase64, true);

  const safeName = (opts.student.name || 'Siswa').replace(/\s+/g, '_');
  const safeNisn = opts.student.nisn || opts.student.nis || 'BI';
  const sizeLabel = (opts.paperSize || 'a4').toUpperCase();
  doc.save(`Buku_Induk_${safeNisn}_${safeName}_${sizeLabel}.pdf`);
};

export const generateBatchBukuIndukPDF = async (
  students: Student[],
  opts: Omit<BukuIndukPDFOptions, 'student'> & { label?: string }
) => {
  if (students.length === 0) return;

  const [merantiLogoBase64, tutWuriLogoBase64] = await Promise.all([
    getMerantiLogoDataUrl(opts.school.schoolLogo).catch(() => ''),
    getTutWuriHandayaniDataUrl().catch(() => '')
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: getBukuIndukPageFormat(opts.paperSize)
  });

  students.forEach((student, idx) => {
    renderBukuIndukStudentPages(
      doc,
      { ...opts, student },
      merantiLogoBase64,
      tutWuriLogoBase64,
      idx === 0
    );
  });

  const safeLabel = (opts.label || 'Kolektif').replace(/\s+/g, '_');
  const sizeLabel = (opts.paperSize || 'a4').toUpperCase();
  doc.save(`Buku_Induk_Kolektif_${safeLabel}_${sizeLabel}.pdf`);
};






