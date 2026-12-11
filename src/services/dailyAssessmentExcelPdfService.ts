import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Classroom,
  DailyAssessmentColumn,
  SchoolProfile,
  Student,
  Subject
} from '../types/erapor';
import { parseDailyScoreInput } from '../utils/dailyAssessmentHelper';
import { normalizeAcademicYearValue, normalizeSemesterValue } from '../utils/electiveSubjectHelper';

const JsPdfCtor: typeof jsPDF = ((jsPDF as any)?.jsPDF || jsPDF) as typeof jsPDF;
const autoTableFn: typeof autoTable = ((autoTable as any)?.default || autoTable) as typeof autoTable;

export interface DailyBlankoTemplateParams {
  school: Pick<
    SchoolProfile,
    'name' | 'npsn' | 'address' | 'kecamatan' | 'kabupaten' | 'reportPlace' | 'reportDate'
  >;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  subject: Subject;
  classroom: Classroom;
  teacherName: string;
  teacherNip?: string;
  students: Student[];
  columns: DailyAssessmentColumn[];
}

export const formatDailyColumnExcelHeader = (col: DailyAssessmentColumn): string => {
  const code = (col.code || 'PH').trim();
  const name = (col.name || '').trim();
  if (!name || name.toUpperCase() === code.toUpperCase()) return code;
  return `[${code}] ${name}`;
};

/**
 * A. EKSPOR BLANKO EXCEL PENILAIAN HARIAN
 * Berisi identitas sekolah, tahun ajaran, semester, mapel, kelas, nama guru,
 * ID siswa stabil (ID_SISWA), daftar siswa, dan kolom PH 1..N kosong siap diisi.
 */
export function buildDailyBlankoExcelWorkbook(params: DailyBlankoTemplateParams): XLSX.WorkBook {
  const {
    school,
    academicYear,
    semester,
    subject,
    classroom,
    teacherName,
    teacherNip,
    students,
    columns
  } = params;

  const sortedStudents = [...students].sort((a, b) => a.name.localeCompare(b.name));
  const sortedCols = [...columns].sort((a, b) => a.orderIndex - b.orderIndex);
  const colHeaders = sortedCols.map(formatDailyColumnExcelHeader);

  const aoa: any[][] = [
    [`BLANKO PENILAIAN HARIAN - ${(school.name || 'SMP NEGERI 1 RANGSANG').toUpperCase()}`],
    [
      'PETUNJUK',
      'Isi nilai skala 0-100. Kosongkan sel jika siswa belum dinilai (sel kosong tidak dianggap 0). Nilai 0 yang sengaja ditulis tetap sah. Jangan mengubah kolom ID_SISWA.'
    ],
    ['SEKOLAH', school.name || 'SMP Negeri 1 Rangsang', 'NPSN', school.npsn || '-'],
    ['TAHUN_AJARAN', academicYear, 'SEMESTER', semester],
    ['ID_MAPEL', subject.id, 'NAMA_MAPEL', subject.name],
    ['ID_ROMBEL', classroom.id, 'NAMA_ROMBEL', classroom.name],
    ['GURU_MAPEL', teacherName || '-', 'NIP', teacherNip || '-'],
    [],
    ['NO', 'ID_SISWA', 'NIS', 'NISN', 'NAMA_SISWA', ...colHeaders]
  ];

  sortedStudents.forEach((std, idx) => {
    aoa.push([
      idx + 1,
      std.id,
      std.nis || '',
      std.nisn || '',
      std.name,
      ...sortedCols.map(() => '')
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 24 },
    { wch: 12 },
    { wch: 14 },
    { wch: 34 },
    ...sortedCols.map(() => ({ wch: 18 }))
  ];

  const infoAoa: any[][] = [
    ['KODE_PH', 'ID_KOLOM', 'NAMA_PENILAIAN'],
    ...sortedCols.map((c) => [c.code, c.id, c.name])
  ];
  const wsInfo = XLSX.utils.aoa_to_sheet(infoAoa);
  wsInfo['!cols'] = [{ wch: 12 }, { wch: 20 }, { wch: 36 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Blanko_Penilaian_Harian');
  XLSX.utils.book_append_sheet(wb, wsInfo, 'Referensi_Kolom_PH');
  return wb;
}

export function exportDailyBlankoExcel(params: DailyBlankoTemplateParams): string {
  const wb = buildDailyBlankoExcelWorkbook(params);
  const safeSubject = params.subject.name.replace(/[^a-zA-Z0-9]/g, '_');
  const safeClass = params.classroom.name.replace(/[^a-zA-Z0-9]/g, '_');
  const safeYear = params.academicYear.replace(/[^a-zA-Z0-9]/g, '-');
  const fileName = `Blanko_Penilaian_Harian_${safeSubject}_${safeClass}_${safeYear}_${params.semester}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

export interface DailyExcelPreviewRow {
  rowNumber: number;
  studentId: string;
  studentName: string;
  nis?: string;
  nisn?: string;
  matchedBy: 'id' | 'nisn' | 'nis' | 'name' | 'none';
  importedScores: Record<string, number>;
  overwritesExistingCols: string[];
  cellErrors: { colLabel: string; raw: string; message: string }[];
  isDuplicateInFile?: boolean;
}

export interface DailyExcelImportValidationResult {
  canImport: boolean;
  hasOverwriteConflicts: boolean;
  overwriteCellCount: number;
  sheetName: string;
  metadataErrors: string[];
  metadataWarnings: string[];
  generalErrors: string[];
  generalWarnings: string[];
  mappedColumns: { colId: string; code: string; name: string; fileHeader: string; excelColIdx: number }[];
  unmatchedFileRows: { rowNumber: number; rawId?: string; rawName: string; reason: string }[];
  duplicateFileRows: { rowNumber: number; studentId: string; studentName: string }[];
  invalidCells: { rowNumber: number; studentName: string; colLabel: string; raw: string; error: string }[];
  previewRows: DailyExcelPreviewRow[];
  validStudentsCount: number;
  validScoreCellCount: number;
}

const normalizeHeaderText = (val: unknown): string =>
  String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const normalizePersonName = (val: unknown): string =>
  String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ');

/**
 * B. IMPOR EXCEL PENILAIAN HARIAN
 * Memeriksa identitas tahun ajaran, semester, mapel, kelas, ID siswa, duplikasi, serta rentang 0-100.
 */
export function parseDailyBlankoExcelBuffer(
  buffer: ArrayBuffer | Uint8Array,
  context: {
    academicYear: string;
    semester: 'Ganjil' | 'Genap';
    subject: Subject;
    classroom: Classroom;
    students: Student[];
    columns: DailyAssessmentColumn[];
    existingScoresByStudent?: Record<string, Record<string, number>>;
  }
): DailyExcelImportValidationResult {
  const wb = XLSX.read(buffer, { type: 'array' });
  return parseDailyBlankoExcelWorkbook(wb, context);
}

export function parseDailyBlankoExcelWorkbook(
  wb: XLSX.WorkBook,
  context: {
    academicYear: string;
    semester: 'Ganjil' | 'Genap';
    subject: Subject;
    classroom: Classroom;
    students: Student[];
    columns: DailyAssessmentColumn[];
    existingScoresByStudent?: Record<string, Record<string, number>>;
  }
): DailyExcelImportValidationResult {
  const {
    academicYear,
    semester,
    subject,
    classroom,
    students,
    columns,
    existingScoresByStudent = {}
  } = context;

  const sheetName =
    wb.SheetNames.find((n) => n.toLowerCase().includes('blanko')) ||
    wb.SheetNames[0] ||
    'Sheet1';
  const ws = wb.Sheets[sheetName];
  if (!ws) {
    return {
      canImport: false,
      hasOverwriteConflicts: false,
      overwriteCellCount: 0,
      sheetName,
      metadataErrors: ['Berkas Excel tidak memiliki lembar kerja yang dapat dibaca.'],
      metadataWarnings: [],
      generalErrors: ['Berkas Excel kosong atau rusak.'],
      generalWarnings: [],
      mappedColumns: [],
      unmatchedFileRows: [],
      duplicateFileRows: [],
      invalidCells: [],
      previewRows: [],
      validStudentsCount: 0,
      validScoreCellCount: 0
    };
  }

  const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }) as any[][];
  const metadataErrors: string[] = [];
  const metadataWarnings: string[] = [];
  const generalErrors: string[] = [];
  const generalWarnings: string[] = [];

  // 1. Validate metadata rows above table header
  const metaKv = new Map<string, string>();
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length - 1; c++) {
      const key = String(row[c] ?? '').trim().toUpperCase();
      const val = String(row[c + 1] ?? '').trim();
      if (
        [
          'TAHUN_AJARAN',
          'SEMESTER',
          'ID_MAPEL',
          'NAMA_MAPEL',
          'ID_ROMBEL',
          'NAMA_ROMBEL',
          'GURU_MAPEL'
        ].includes(key)
      ) {
        metaKv.set(key, val);
      }
    }
  }

  const fileYear = metaKv.get('TAHUN_AJARAN');
  const fileSem = metaKv.get('SEMESTER');
  const fileSubId = metaKv.get('ID_MAPEL');
  const fileSubName = metaKv.get('NAMA_MAPEL');
  const fileClsId = metaKv.get('ID_ROMBEL');
  const fileClsName = metaKv.get('NAMA_ROMBEL');

  if (fileYear && normalizeAcademicYearValue(fileYear) !== normalizeAcademicYearValue(academicYear)) {
    metadataErrors.push(
      `Tahun Ajaran pada file ("${fileYear}") tidak cocok dengan konteks aktif ("${academicYear}").`
    );
  }
  if (fileSem && normalizeSemesterValue(fileSem) !== normalizeSemesterValue(semester)) {
    metadataErrors.push(
      `Semester pada file ("${fileSem}") tidak cocok dengan semester aktif ("${semester}").`
    );
  }
  if (fileSubId && fileSubId !== subject.id) {
    metadataErrors.push(
      `Mata Pelajaran pada file ("${fileSubName || fileSubId}") tidak cocok dengan "${subject.name}".`
    );
  } else if (!fileSubId && fileSubName && fileSubName.toLowerCase() !== subject.name.toLowerCase()) {
    metadataErrors.push(
      `Nama Mata Pelajaran pada file ("${fileSubName}") tidak cocok dengan "${subject.name}".`
    );
  }
  if (fileClsId && fileClsId !== classroom.id) {
    metadataErrors.push(
      `Kelas/Rombel pada file ("${fileClsName || fileClsId}") tidak cocok dengan "${classroom.name}".`
    );
  } else if (!fileClsId && fileClsName && fileClsName.toLowerCase() !== classroom.name.toLowerCase()) {
    metadataErrors.push(
      `Nama Kelas pada file ("${fileClsName}") tidak cocok dengan "${classroom.name}".`
    );
  }

  if (!fileYear && !fileSubId && !fileClsId) {
    metadataWarnings.push(
      'Metadata identitas konteks (Tahun Ajaran/Mapel/Kelas) tidak ditemukan lengkap di header file; pastikan Anda memilih file blanko yang benar.'
    );
  }

  // 2. Locate table header row (must have NAMA_SISWA or ID_SISWA)
  let headerRowIdx = -1;
  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const normalizedCells = (rows[r] || []).map(normalizeHeaderText);
    if (
      normalizedCells.some((c) => c === 'nama_siswa' || c === 'nama siswa' || c === 'nama peserta didik') ||
      normalizedCells.includes('id_siswa')
    ) {
      headerRowIdx = r;
      break;
    }
  }

  if (headerRowIdx < 0) {
    return {
      canImport: false,
      hasOverwriteConflicts: false,
      overwriteCellCount: 0,
      sheetName,
      metadataErrors,
      metadataWarnings,
      generalErrors: ['Header tabel (NAMA_SISWA / ID_SISWA) tidak ditemukan pada berkas Excel.'],
      generalWarnings,
      mappedColumns: [],
      unmatchedFileRows: [],
      duplicateFileRows: [],
      invalidCells: [],
      previewRows: [],
      validStudentsCount: 0,
      validScoreCellCount: 0
    };
  }

  const headerCells = rows[headerRowIdx] || [];
  const normHeaders = headerCells.map(normalizeHeaderText);

  const idColIdx = normHeaders.findIndex((h) => h === 'id_siswa' || h === 'id siswa');
  const nisColIdx = normHeaders.findIndex((h) => h === 'nis');
  const nisnColIdx = normHeaders.findIndex((h) => h === 'nisn');
  const nameColIdx = normHeaders.findIndex(
    (h) => h === 'nama_siswa' || h === 'nama siswa' || h === 'nama peserta didik'
  );

  // Map PH columns from header
  const mappedColumns: DailyExcelImportValidationResult['mappedColumns'] = [];
  const sortedCols = [...columns].sort((a, b) => a.orderIndex - b.orderIndex);

  normHeaders.forEach((normH, excelColIdx) => {
    if (!normH) return;
    if ([idColIdx, nisColIdx, nisnColIdx, nameColIdx].includes(excelColIdx)) return;
    if (normH === 'no' || normH === 'nomor') return;

    const rawHeader = String(headerCells[excelColIdx] ?? '').trim();
    const matchedCol = sortedCols.find((col) => {
      const codeLow = col.code.toLowerCase();
      const nameLow = col.name.toLowerCase();
      const bracketed = `[${codeLow}]`;
      return (
        normH === codeLow ||
        normH === nameLow ||
        normH === formatDailyColumnExcelHeader(col).toLowerCase() ||
        normH.startsWith(bracketed) ||
        normH === col.id.toLowerCase()
      );
    });

    if (matchedCol && !mappedColumns.some((mc) => mc.colId === matchedCol.id)) {
      mappedColumns.push({
        colId: matchedCol.id,
        code: matchedCol.code,
        name: matchedCol.name,
        fileHeader: rawHeader,
        excelColIdx
      });
    }
  });

  if (mappedColumns.length === 0) {
    generalErrors.push(
      'Tidak ada kolom Penilaian Harian (PH 1, PH 2, dst.) yang cocok dengan kolom aktif di aplikasi.'
    );
  }

  // Student lookup maps
  const studentById = new Map(students.map((s) => [s.id, s]));
  const studentByNisn = new Map(
    students.filter((s) => s.nisn && s.nisn.trim()).map((s) => [s.nisn!.trim(), s])
  );
  const studentByNis = new Map(
    students.filter((s) => s.nis && s.nis.trim()).map((s) => [s.nis!.trim(), s])
  );
  const studentByName = new Map(students.map((s) => [normalizePersonName(s.name), s]));

  const seenStudentIds = new Set<string>();
  const unmatchedFileRows: DailyExcelImportValidationResult['unmatchedFileRows'] = [];
  const duplicateFileRows: DailyExcelImportValidationResult['duplicateFileRows'] = [];
  const invalidCells: DailyExcelImportValidationResult['invalidCells'] = [];
  const previewRows: DailyExcelPreviewRow[] = [];

  let validScoreCellCount = 0;
  let overwriteCellCount = 0;

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const excelRowNum = r + 1;

    const rawId = idColIdx >= 0 ? String(row[idColIdx] ?? '').trim() : '';
    const rawNis = nisColIdx >= 0 ? String(row[nisColIdx] ?? '').trim() : '';
    const rawNisn = nisnColIdx >= 0 ? String(row[nisnColIdx] ?? '').trim() : '';
    const rawName = nameColIdx >= 0 ? String(row[nameColIdx] ?? '').trim() : '';

    // Skip trailing blank rows
    const hasAnyScoreVal = mappedColumns.some((mc) => String(row[mc.excelColIdx] ?? '').trim() !== '');
    if (!rawId && !rawName && !rawNis && !rawNisn && !hasAnyScoreVal) {
      continue;
    }

    let matchedStudent: Student | undefined;
    let matchedBy: DailyExcelPreviewRow['matchedBy'] = 'none';

    if (rawId && studentById.has(rawId)) {
      matchedStudent = studentById.get(rawId);
      matchedBy = 'id';
      // Also warn if student's name in file was tampered and disagrees noticeably
      if (
        matchedStudent &&
        rawName &&
        normalizePersonName(rawName) !== normalizePersonName(matchedStudent.name)
      ) {
        generalWarnings.push(
          `Baris ${excelRowNum}: ID_SISWA cocok (${matchedStudent.name}), tetapi nama di Excel tertulis "${rawName}".`
        );
      }
    } else if (rawId) {
      unmatchedFileRows.push({
        rowNumber: excelRowNum,
        rawId,
        rawName: rawName || '-',
        reason: `ID_SISWA "${rawId}" tidak terdaftar pada ${classroom.name}.`
      });
      continue;
    } else if (rawNisn && studentByNisn.has(rawNisn)) {
      matchedStudent = studentByNisn.get(rawNisn);
      matchedBy = 'nisn';
    } else if (rawNis && studentByNis.has(rawNis)) {
      matchedStudent = studentByNis.get(rawNis);
      matchedBy = 'nis';
    } else if (rawName && studentByName.has(normalizePersonName(rawName))) {
      matchedStudent = studentByName.get(normalizePersonName(rawName));
      matchedBy = 'name';
    }

    if (!matchedStudent) {
      unmatchedFileRows.push({
        rowNumber: excelRowNum,
        rawId: rawId || undefined,
        rawName: rawName || '(Tanpa Nama)',
        reason: `Siswa "${rawName || '-'}" tidak cocok dengan daftar siswa di ${classroom.name}.`
      });
      continue;
    }

    if (seenStudentIds.has(matchedStudent.id)) {
      duplicateFileRows.push({
        rowNumber: excelRowNum,
        studentId: matchedStudent.id,
        studentName: matchedStudent.name
      });
      continue;
    }
    seenStudentIds.add(matchedStudent.id);

    const importedScores: Record<string, number> = {};
    const overwritesExistingCols: string[] = [];
    const cellErrors: DailyExcelPreviewRow['cellErrors'] = [];
    const existingStudentMap = existingScoresByStudent[matchedStudent.id] || {};

    mappedColumns.forEach((mc) => {
      const rawCell = row[mc.excelColIdx];
      const parsed = parseDailyScoreInput(rawCell);
      if (parsed.error) {
        const label = mc.name && mc.name !== mc.code ? `${mc.code} (${mc.name})` : mc.code;
        cellErrors.push({
          colLabel: label,
          raw: String(rawCell ?? ''),
          message: parsed.error
        });
        invalidCells.push({
          rowNumber: excelRowNum,
          studentName: matchedStudent!.name,
          colLabel: label,
          raw: String(rawCell ?? ''),
          error: parsed.error
        });
        return;
      }

      if (!parsed.isEmpty && parsed.value !== undefined) {
        importedScores[mc.colId] = parsed.value;
        validScoreCellCount++;
        const prevVal = existingStudentMap[mc.colId];
        if (typeof prevVal === 'number' && Number.isFinite(prevVal) && prevVal !== parsed.value) {
          overwritesExistingCols.push(mc.code);
          overwriteCellCount++;
        }
      }
    });

    previewRows.push({
      rowNumber: excelRowNum,
      studentId: matchedStudent.id,
      studentName: matchedStudent.name,
      nis: matchedStudent.nis,
      nisn: matchedStudent.nisn,
      matchedBy,
      importedScores,
      overwritesExistingCols,
      cellErrors
    });
  }

  if (unmatchedFileRows.length > 0) {
    generalWarnings.push(
      `${unmatchedFileRows.length} baris siswa di Excel tidak cocok dengan kelas ini dan akan ditolak.`
    );
  }
  if (duplicateFileRows.length > 0) {
    generalErrors.push(
      `Ditemukan ${duplicateFileRows.length} data siswa ganda di berkas Excel (${duplicateFileRows
        .map((d) => d.studentName)
        .slice(0, 3)
        .join(', ')}). Hapus baris ganda sebelum mengimpor.`
    );
  }
  if (invalidCells.length > 0) {
    generalErrors.push(
      `Ditemukan ${invalidCells.length} sel nilai tidak valid atau di luar skala 0–100.`
    );
  }

  const canImport =
    metadataErrors.length === 0 &&
    generalErrors.length === 0 &&
    duplicateFileRows.length === 0 &&
    invalidCells.length === 0 &&
    mappedColumns.length > 0 &&
    previewRows.length > 0 &&
    validScoreCellCount > 0;

  return {
    canImport,
    hasOverwriteConflicts: overwriteCellCount > 0,
    overwriteCellCount,
    sheetName,
    metadataErrors,
    metadataWarnings,
    generalErrors,
    generalWarnings,
    mappedColumns,
    unmatchedFileRows,
    duplicateFileRows,
    invalidCells,
    previewRows,
    validStudentsCount: previewRows.length,
    validScoreCellCount
  };
}

/**
 * C. EKSPOR BLANKO PDF PENILAIAN HARIAN (A4 LANDSCAPE)
 * Berisi identitas sekolah, tabel nama siswa dengan kolom PH kosong, dan ruang tanda tangan guru.
 */
export function buildDailyBlankoPdfDoc(params: DailyBlankoTemplateParams): jsPDF {
  const {
    school,
    academicYear,
    semester,
    subject,
    classroom,
    teacherName,
    teacherNip,
    students,
    columns
  } = params;

  const doc = new JsPdfCtor({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
  const marginX = 14;
  const sortedStudents = [...students].sort((a, b) => a.name.localeCompare(b.name));
  const sortedCols = [...columns].sort((a, b) => a.orderIndex - b.orderIndex);

  // School Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(
    `BLANKO DAFTAR NILAI PENILAIAN HARIAN`,
    pageWidth / 2,
    14,
    { align: 'center' }
  );
  doc.setFontSize(11);
  doc.text(
    (school.name || 'SMP NEGERI 1 RANGSANG').toUpperCase(),
    pageWidth / 2,
    20,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const addressLine = [
    school.npsn ? `NPSN: ${school.npsn}` : '',
    school.address || '',
    school.kecamatan ? `Kec. ${school.kecamatan}` : '',
    school.kabupaten ? `Kab. ${school.kabupaten}` : ''
  ]
    .filter(Boolean)
    .join(' • ');
  if (addressLine) {
    doc.text(addressLine, pageWidth / 2, 25, { align: 'center' });
  }

  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.5);
  doc.line(marginX, 28, pageWidth - marginX, 28);

  // Context Metadata Grid (Left & Right)
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('Mata Pelajaran', marginX, 34);
  doc.text('Kelas / Rombel', marginX, 39);
  doc.text('Guru Pengampu', marginX, 44);

  doc.setFont('helvetica', 'normal');
  doc.text(`: ${subject.name} (${subject.code})`, marginX + 30, 34);
  doc.text(`: ${classroom.name}`, marginX + 30, 39);
  doc.text(`: ${teacherName || '-'}`, marginX + 30, 44);

  const rightColX = pageWidth - marginX - 95;
  doc.setFont('helvetica', 'bold');
  doc.text('Tahun Ajaran', rightColX, 34);
  doc.text('Semester', rightColX, 39);
  doc.text('Jumlah Siswa', rightColX, 44);

  doc.setFont('helvetica', 'normal');
  doc.text(`: ${academicYear}`, rightColX + 28, 34);
  doc.text(`: ${semester}`, rightColX + 28, 39);
  doc.text(`: ${sortedStudents.length} Peserta Didik`, rightColX + 28, 44);

  // Table Headers & Empty PH Columns
  const phHeaderLabels = sortedCols.map((col) =>
    col.name && col.name !== col.code ? `${col.code}\n(${col.name})` : col.code
  );
  const head = [['No', 'NIS / NISN', 'Nama Peserta Didik', ...phHeaderLabels, 'Ket.']];

  const body = sortedStudents.map((std, idx) => [
    String(idx + 1),
    std.nisn || std.nis || '-',
    std.name.toUpperCase(),
    ...sortedCols.map(() => ''),
    ''
  ]);

  const tableAvailableWidth = pageWidth - marginX * 2;
  const fixedWidths = 10 + 26 + 64 + 18; // No + NISN + Name + Ket
  const availableForPh = Math.max(80, tableAvailableWidth - fixedWidths);
  const perPhWidth = Math.max(
    14,
    Math.min(28, Math.floor((availableForPh / Math.max(1, sortedCols.length)) * 10) / 10)
  );

  const columnStyles: Record<number, any> = {
    0: { halign: 'center', cellWidth: 10 },
    1: { halign: 'center', cellWidth: 26 },
    2: { halign: 'left', cellWidth: 64 }
  };
  sortedCols.forEach((_, idx) => {
    columnStyles[3 + idx] = { halign: 'center', cellWidth: perPhWidth };
  });
  columnStyles[3 + sortedCols.length] = { halign: 'center', cellWidth: 18 };

  autoTableFn(doc, {
    startY: 48,
    tableWidth: tableAvailableWidth,
    margin: { left: marginX, right: marginX },
    head,
    body,
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2,
      lineColor: [100, 116, 139],
      lineWidth: 0.25,
      textColor: [15, 23, 42]
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle'
    },
    columnStyles
  });

  // Teacher Signature Block
  const finalY = (doc as any).lastAutoTable?.finalY || 140;
  const pageHeight = doc.internal.pageSize.getHeight();
  let signY = finalY + 10;
  if (signY + 34 > pageHeight - 10) {
    doc.addPage();
    signY = 24;
  }

  const signX = pageWidth - marginX - 75;
  const place = school.reportPlace || school.kecamatan || 'Rangsang';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${place}, ........................................`, signX, signY);
  doc.text('Guru Mata Pelajaran,', signX, signY + 5);
  doc.setFont('helvetica', 'bold');
  doc.text(teacherName || '........................................', signX, signY + 23);
  doc.setFont('helvetica', 'normal');
  doc.text(`NIP. ${teacherNip || '-'}`, signX, signY + 28);

  return doc;
}

export function exportDailyBlankoPdf(params: DailyBlankoTemplateParams): string {
  const doc = buildDailyBlankoPdfDoc(params);
  const safeSubject = params.subject.name.replace(/[^a-zA-Z0-9]/g, '_');
  const safeClass = params.classroom.name.replace(/[^a-zA-Z0-9]/g, '_');
  const safeYear = params.academicYear.replace(/[^a-zA-Z0-9]/g, '-');
  const fileName = `Blanko_PH_${safeSubject}_${safeClass}_${safeYear}_${params.semester}.pdf`;
  doc.save(fileName);
  return fileName;
}
