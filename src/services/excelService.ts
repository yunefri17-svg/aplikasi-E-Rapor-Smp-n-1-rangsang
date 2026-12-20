import * as XLSX from 'xlsx';
import {
  Student,
  Teacher,
  Classroom,
  Subject,
  AssessmentScore,
  KokurikulerAchievementLevel,
  KokurikulerGroup,
  KokurikulerActivity,
  KokurikulerDimensionMaster,
  KokurikulerScore,
  KokurikulerDescription
} from '../types/erapor';
import { sortSubjects } from '../utils/subjectSort';
import {
  buildKokurikulerScoreId,
  getSubdimensionMap,
  mapLevelToNumericCode,
  mapNumericCodeToLevel
} from '../utils/kokurikulerHelper';
import { formatDisplayDate, normalizeDateToIso } from '../utils/dateFormat';
import {
  calculateStudentAge,
  DEFAULT_DIPLOMA_NUMBER,
  resolveStudentEntryYear
} from '../utils/studentAdmissionHelper';
import {
  formatGrade7ShortLabel,
  isStudentUnplotted,
  resolveGrade7TargetClassrooms,
  SPMB_DEFAULT_ENTRY_YEAR,
  UNPLOTTED_CLASS_LABEL
} from '../utils/studentPlacementHelper';
import {
  hasEnteredNumericScore,
  normalizeAcademicYearValue,
  normalizeSemesterValue
} from '../utils/electiveSubjectHelper';
import {
  OFFICIAL_TRANSCRIPT_SUBJECT_DEFS,
  getSemesterIndexForAssessmentScore,
  resolveSubjectForTranscriptDef,
  roundToTwoDecimals
} from '../utils/transcriptHelper';
import { normalizeNikInput } from '../utils/dataValidationHelper';

// 1. Export Students to Excel
export const exportStudentsToExcel = (
  students: Student[],
  classrooms: Classroom[],
  filename: string = 'Dapodik_Data_Siswa_SMPN1Rangsang.xlsx'
) => {
  const classMap = new Map(classrooms.map((c) => [c.id, c.name]));

  const data = students.map((s, idx) => {
    const cls = classrooms.find((c) => c.id === s.classId);
    const age = calculateStudentAge(s.dob);
    return {
      NO: idx + 1,
      NIS: s.nis,
      NISN: s.nisn,
      NIK: s.nik || '',
      NAMA_LENGKAP: s.name,
      JK: s.gender,
      TEMPAT_LAHIR: s.pob,
      TANGGAL_LAHIR: formatDisplayDate(s.dob),
      UMUR: age !== null ? age : '',
      BB_KG: s.bodyWeight ?? '',
      TB_CM: s.bodyHeight ?? '',
      AGAMA: s.religion,
      STATUS_KELUARGA: s.familyStatus || '',
      ANAK_KE: s.childOrder ?? '',
      ALAMAT_TINGGAL: s.address,
      TELP_RUMAH: s.homePhone || '',
      NAMA_AYAH: s.fatherName,
      PEKERJAAN_AYAH: s.fatherJob,
      NAMA_IBU: s.motherName,
      PEKERJAAN_IBU: s.motherJob,
      ALAMAT_ORANGTUA: s.parentAddress || '',
      NO_HP_ORANGTUA: s.parentPhone,
      NAMA_WALI: s.guardianName || '',
      PEKERJAAN_WALI: s.guardianJob || '',
      NO_HP_WALI: s.guardianPhone || '',
      ALAMAT_WALI: s.guardianAddress || '',
      ASAL_SEKOLAH: s.previousSchool || '',
      KELAS_AWAL: s.acceptedClass || '',
      TANGGAL_DITERIMA: s.acceptedDate || '',
      ANGKATAN: resolveStudentEntryYear(s, cls),
      TANGGAL_KELUAR: s.exitDate || '',
      NOMOR_IJAZAH: s.diplomaNumber || DEFAULT_DIPLOMA_NUMBER,
      TANGGAL_KELULUSAN: s.graduationDate || '',
      KETERANGAN: s.notes || '',
      TINGKAT: s.gradeLevel || cls?.gradeLevel || '',
      NILAI_MASUK: typeof s.admissionScore === 'number' && Number.isFinite(s.admissionScore) ? s.admissionScore : '',
      ROMBEL: isStudentUnplotted(s) ? UNPLOTTED_CLASS_LABEL : classMap.get(s.classId) || s.classId,
      STATUS: s.status
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Peserta_Didik');
  XLSX.writeFile(workbook, filename);
};

// 2. Download Student Import Template
export const downloadStudentImportTemplate = () => {
  const template = [
    {
      NIS: '24710',
      NISN: '0112345678',
      NIK: '1410011505110001',
      NAMA_LENGKAP: 'Budi Santoso',
      JK: 'L',
      TEMPAT_LAHIR: 'Tanjung Samak',
      TANGGAL_LAHIR: '15-05-2011',
      BB_KG: '45',
      TB_CM: '152',
      AGAMA: 'Islam',
      STATUS_KELUARGA: 'Anak Kandung',
      ANAK_KE: '1',
      ALAMAT: 'Jl. Bahari No. 10 Tanjung Samak',
      TELP_RUMAH: '',
      NAMA_AYAH: 'Samsuri',
      PEKERJAAN_AYAH: 'Nelayan',
      NAMA_IBU: 'Halimah',
      PEKERJAAN_IBU: 'Ibu Rumah Tangga',
      ALAMAT_ORANGTUA: 'Jl. Bahari No. 10 Tanjung Samak',
      NO_HP: '0812-7000-1122',
      NAMA_WALI: '',
      PEKERJAAN_WALI: '',
      NO_HP_WALI: '',
      ALAMAT_WALI: '',
      ASAL_SEKOLAH: 'SD Negeri 01 Tanjung Samak',
      KELAS_AWAL: 'VII',
      TANGGAL_DITERIMA: '16 Juni 2026',
      ANGKATAN: '2026',
      TANGGAL_KELUAR: '',
      NOMOR_IJAZAH: '(Belum Terbit)',
      TANGGAL_KELULUSAN: '',
      KETERANGAN: '',
      KELAS: 'Kelas VII.1',
      STATUS: 'Aktif'
    },
    {
      NIS: '24711',
      NISN: '0119876543',
      NIK: '1410016009110002',
      NAMA_LENGKAP: 'Nurul Hidayah',
      JK: 'P',
      TEMPAT_LAHIR: 'Selatpanjang',
      TANGGAL_LAHIR: '20-09-2011',
      BB_KG: '42',
      TB_CM: '149',
      AGAMA: 'Islam',
      STATUS_KELUARGA: 'Anak Kandung',
      ANAK_KE: '2',
      ALAMAT: 'Jl. Merdeka No. 45',
      TELP_RUMAH: '',
      NAMA_AYAH: 'Herman',
      PEKERJAAN_AYAH: 'Wiraswasta',
      NAMA_IBU: 'Rosnani',
      PEKERJAAN_IBU: 'Pedagang',
      ALAMAT_ORANGTUA: 'Jl. Merdeka No. 45',
      NO_HP: '0813-7000-3344',
      NAMA_WALI: '',
      PEKERJAAN_WALI: '',
      NO_HP_WALI: '',
      ALAMAT_WALI: '',
      ASAL_SEKOLAH: 'SD Negeri 02 Rangsang',
      KELAS_AWAL: 'VII',
      TANGGAL_DITERIMA: '16 Juni 2026',
      ANGKATAN: '2026',
      TANGGAL_KELUAR: '',
      NOMOR_IJAZAH: '(Belum Terbit)',
      TANGGAL_KELULUSAN: '',
      KETERANGAN: '',
      KELAS: 'Kelas VII.1',
      STATUS: 'Aktif'
    }
  ];

  const worksheet = XLSX.utils.json_to_sheet(template);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Template_Siswa_Dapodik');
  XLSX.writeFile(workbook, 'Template_Import_Siswa_Dapodik_SMPN1Rangsang.xlsx');
};

// 3. Parse Student Excel File
export interface ParseStudentResult {
  validStudents: Partial<Student>[];
  errors: string[];
  warnings?: string[];
  totalRows: number;
}

export interface ParseStudentOptions {
  mode?: 'add' | 'update';
}

const pickRowText = (row: Record<string, any>, keys: string[]): string => {
  for (const key of keys) {
    const val = row[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
};

const pickRowRaw = (row: Record<string, any>, keys: string[]): unknown => {
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') {
      return row[key];
    }
  }
  return undefined;
};

export const parseStudentExcelFile = async (
  file: File,
  classrooms: Classroom[],
  options?: ParseStudentOptions
): Promise<ParseStudentResult> => {
  const mode = options?.mode || 'add';

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const buffer = e.target?.result;
        const workbook = XLSX.read(buffer, { type: 'binary' });
        const firstSheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[firstSheetName];
        const rows: any[] = XLSX.utils.sheet_to_json(sheet);

        const classNameToIdMap = new Map<string, string>();
        classrooms.forEach((c) => {
          const name = c.name.toLowerCase().trim();
          classNameToIdMap.set(name, c.id);
          classNameToIdMap.set(c.id.toLowerCase().trim(), c.id);
          
          // Also map short names like "vii.1" if full name is "Kelas VII.1"
          const shortName = name.replace('kelas', '').trim();
          if (shortName) classNameToIdMap.set(shortName, c.id);

          // Map grade + index like "7.1"
          const numericName = `${c.gradeLevel}.${name.split('.').pop() || ''}`;
          classNameToIdMap.set(numericName, c.id);
        });

        const validStudents: Partial<Student>[] = [];
        const errors: string[] = [];
        const warnings: string[] = [];
        const seenNisnInFile = new Map<string, { name: string; rowNum: number }>();

        rows.forEach((row, idx) => {
          const rowNum = idx + 2; // header is row 1
          const nisn = pickRowText(row, ['NISN', 'nisn']).replace(/^'+/, '').replace(/\s+/g, '');
          const name = pickRowText(row, ['NAMA_LENGKAP', 'NAMA', 'nama', 'Nama']);
          const rawJk = pickRowText(row, ['JK', 'jk', 'Jenis_Kelamin', 'JENIS_KELAMIN']).toUpperCase();
          const rawClassInput = pickRowText(row, ['KELAS', 'kelas', 'Rombel', 'ROMBEL']).toLowerCase();

          if (mode === 'add' && !name) {
            errors.push(`Baris ${rowNum}: Nama siswa kosong.`);
            return;
          }

          const rowLabel = name || `NISN ${nisn || '-'}`;

          if (!nisn || !/^\d{8,12}$/.test(nisn)) {
            errors.push(`Baris ${rowNum} (${rowLabel}): Format NISN '${nisn}' tidak valid (harus angka 10 digit).`);
            return;
          }

          if (nisn.length !== 10) {
            warnings.push(`Baris ${rowNum} (${rowLabel}): Panjang NISN '${nisn}' bukan 10 digit (${nisn.length} digit).`);
          }

          const dupInFile = seenNisnInFile.get(nisn);
          if (dupInFile) {
            errors.push(
              `Baris ${rowNum} (${rowLabel}): NISN ganda '${nisn}' di dalam file Excel (sama dengan baris ${dupInFile.rowNum} - ${dupInFile.name}).`
            );
            return;
          }
          seenNisnInFile.set(nisn, { name: rowLabel, rowNum });

          const rawNik = pickRowRaw(row, ['NIK', 'nik', 'Nik', 'NO_NIK', 'no_nik']);
          const nikResult = normalizeNikInput(rawNik);
          if (nikResult.warning) {
            warnings.push(`Baris ${rowNum} (${rowLabel}): ${nikResult.warning}`);
          }

          const rawDobInput =
            row.TANGGAL_LAHIR ??
            row.tanggal_lahir ??
            row['Tanggal Lahir'] ??
            row.TGL_LAHIR ??
            row.tgl_lahir;
          const normalizedDob = normalizeDateToIso(rawDobInput);
          const rawDobText = rawDobInput !== undefined && rawDobInput !== null ? String(rawDobInput).trim() : '';

          if (mode === 'update') {
            // Update mode: ONLY attach non-empty real values — never inject parser fallbacks
            if (rawDobText && !normalizedDob) {
              warnings.push(
                `Baris ${rowNum} (${rowLabel}): Tanggal lahir '${rawDobText}' tidak sesuai format tgl-bln-thn (kolom tanggal lahir dilewati).`
              );
            }

            const partial: Partial<Student> = { nisn };
            if (nikResult.value) partial.nik = nikResult.value;
            const nisVal = pickRowText(row, ['NIS', 'nis']);
            if (nisVal) partial.nis = nisVal;
            if (name) partial.name = name;
            if (rawJk === 'L' || rawJk === 'P' || rawJk.startsWith('LAKI') || rawJk.startsWith('PEREMP')) {
              partial.gender = rawJk.startsWith('P') ? 'P' : 'L';
            }
            const pobVal = pickRowText(row, ['TEMPAT_LAHIR', 'tempat_lahir', 'Tempat Lahir']);
            if (pobVal) partial.pob = pobVal;
            if (normalizedDob) partial.dob = normalizedDob;
            const relVal = pickRowText(row, ['AGAMA', 'agama', 'Agama']);
            if (relVal) partial.religion = relVal as Student['religion'];
            const addrVal = pickRowText(row, ['ALAMAT_TINGGAL', 'ALAMAT', 'alamat', 'Alamat']);
            if (addrVal) partial.address = addrVal;
            const homePhone = pickRowText(row, ['TELP_RUMAH', 'NO_TELP_RUMAH', 'telp_rumah']);
            if (homePhone) partial.homePhone = homePhone;
            const familyStatus = pickRowText(row, ['STATUS_KELUARGA', 'STATUS_DLM_KELUARGA', 'status_keluarga']);
            if (familyStatus) partial.familyStatus = familyStatus;
            const childOrder = pickRowText(row, ['ANAK_KE', 'anak_ke', 'Anak Ke-']);
            if (childOrder) partial.childOrder = childOrder;
            const bbVal = pickRowText(row, ['BB_KG', 'BB', 'BERAT_BADAN', 'Berat Badan', 'berat_badan']);
            if (bbVal) partial.bodyWeight = bbVal;
            const tbVal = pickRowText(row, ['TB_CM', 'TB', 'TINGGI_BADAN', 'Tinggi Badan', 'tinggi_badan']);
            if (tbVal) partial.bodyHeight = tbVal;
            const fatherName = pickRowText(row, ['NAMA_AYAH', 'ayah', 'Nama Ayah']);
            if (fatherName && fatherName !== '-') partial.fatherName = fatherName;
            const motherName = pickRowText(row, ['NAMA_IBU', 'ibu', 'Nama Ibu']);
            if (motherName && motherName !== '-') partial.motherName = motherName;
            const fatherJob = pickRowText(row, ['PEKERJAAN_AYAH', 'pekerjaan_ayah', 'Pekerjaan Ayah']);
            if (fatherJob && fatherJob !== '-') partial.fatherJob = fatherJob;
            const motherJob = pickRowText(row, ['PEKERJAAN_IBU', 'pekerjaan_ibu', 'Pekerjaan Ibu']);
            if (motherJob && motherJob !== '-') partial.motherJob = motherJob;
            const parentAddress = pickRowText(row, ['ALAMAT_ORANGTUA', 'alamat_orangtua']);
            if (parentAddress && parentAddress !== '-') partial.parentAddress = parentAddress;
            const parentPhone = pickRowText(row, ['NO_HP_ORANGTUA', 'NO_HP', 'no_hp', 'No HP']);
            if (parentPhone && parentPhone !== '-') partial.parentPhone = parentPhone;
            const guardianName = pickRowText(row, ['NAMA_WALI', 'nama_wali', 'Nama Wali']);
            if (guardianName && guardianName !== '-') partial.guardianName = guardianName;
            const guardianJob = pickRowText(row, ['PEKERJAAN_WALI', 'pekerjaan_wali', 'Pekerjaan Wali']);
            if (guardianJob && guardianJob !== '-') partial.guardianJob = guardianJob;
            const guardianPhone = pickRowText(row, ['NO_HP_WALI', 'no_hp_wali', 'No HP Wali']);
            if (guardianPhone && guardianPhone !== '-') partial.guardianPhone = guardianPhone;
            const guardianAddress = pickRowText(row, ['ALAMAT_WALI', 'alamat_wali', 'Alamat Wali']);
            if (guardianAddress && guardianAddress !== '-') partial.guardianAddress = guardianAddress;
            const prevSchool = pickRowText(row, ['ASAL_SEKOLAH', 'SEKOLAH_ASAL', 'asal_sekolah', 'Asal Sekolah']);
            if (prevSchool && prevSchool !== '-') partial.previousSchool = prevSchool;
            const acceptedClass = pickRowText(row, ['KELAS_AWAL', 'DITERIMA_DI_KELAS', 'kelas_awal']);
            if (acceptedClass && acceptedClass !== '-') partial.acceptedClass = acceptedClass;
            const acceptedDate = pickRowText(row, ['TANGGAL_DITERIMA', 'TGL_DITERIMA', 'TANGGAL_MASUK', 'TGL_MASUK', 'Tanggal Diterima']);
            if (acceptedDate && acceptedDate !== '-') partial.acceptedDate = acceptedDate;
            const entryYear = pickRowText(row, ['ANGKATAN', 'TAHUN_MASUK', 'angkatan']);
            if (entryYear && entryYear !== '-') partial.entryYear = entryYear;
            const rawG = pickRowText(row, ['TINGKAT', 'tingkat', 'JENJANG']).toUpperCase();
            if (rawG === 'VII' || rawG === '7') partial.gradeLevel = 'VII';
            else if (rawG === 'VIII' || rawG === '8') partial.gradeLevel = 'VIII';
            else if (rawG === 'IX' || rawG === '9') partial.gradeLevel = 'IX';
            const rawSc = pickRowText(row, ['NILAI_MASUK', 'nilai_masuk', 'NILAI_SELEKSI', 'SKOR_SPMB']);
            if (rawSc) {
              const num = parseFloat(rawSc.replace(',', '.'));
              if (Number.isFinite(num)) partial.admissionScore = num;
            }
            const exitDate = pickRowText(row, ['TANGGAL_KELUAR', 'TGL_KELUAR', 'TANGGAL_MUTASI', 'Tanggal Keluar']);
            if (exitDate && exitDate !== '-') partial.exitDate = exitDate;
            const diplomaNumber = pickRowText(row, ['NOMOR_IJAZAH', 'NO_IJAZAH', 'nomor_ijazah']);
            if (diplomaNumber && diplomaNumber !== '-') partial.diplomaNumber = diplomaNumber;
            const graduationDate = pickRowText(row, ['TANGGAL_KELULUSAN', 'TGL_LULUS', 'TGL_KELULUSAN', 'Tanggal Kelulusan']);
            if (graduationDate && graduationDate !== '-') partial.graduationDate = graduationDate;
            const notes = pickRowText(row, ['KETERANGAN', 'CATATAN', 'keterangan']);
            if (notes && notes !== '-') partial.notes = notes;
            if (rawClassInput && rawClassInput !== 'belum diplot' && rawClassInput !== 'belum-diplot' && rawClassInput !== 'unassigned') {
              let matched = classNameToIdMap.get(rawClassInput);
              if (!matched) matched = classNameToIdMap.get(rawClassInput.replace('kelas', '').trim());
              if (matched) partial.classId = matched;
            }
            const rawStatus = pickRowText(row, ['STATUS', 'status']);
            if (rawStatus === 'Aktif' || rawStatus === 'Mutasi' || rawStatus === 'Lulus' || rawStatus === 'Keluar') {
              partial.status = rawStatus;
            }

            validStudents.push(partial);
            return;
          }

          // Add mode (original behavior)
          const jk = rawJk || 'L';

          // Robust matching: support explicit "Belum Diplot", exact name, without "kelas", then fallback
          let matchedClassId: string | undefined;
          if (rawClassInput === 'belum diplot' || rawClassInput === 'belum-diplot' || rawClassInput === 'unassigned') {
            matchedClassId = '';
          } else {
            matchedClassId = classNameToIdMap.get(rawClassInput);
            if (!matchedClassId) {
              const cleanRaw = rawClassInput.replace('kelas', '').trim();
              matchedClassId = classNameToIdMap.get(cleanRaw);
            }
            if (!matchedClassId) {
              matchedClassId = classrooms[0]?.id || 'cls-vii-1';
            }
          }

          const rawStatus = pickRowText(row, ['STATUS', 'status']);
          const normalizedStatus: Student['status'] =
            rawStatus === 'Mutasi' || rawStatus === 'Lulus' || rawStatus === 'Keluar'
              ? rawStatus
              : 'Aktif';

          if (!normalizedDob) {
            warnings.push(
              rawDobText
                ? `Baris ${rowNum} (${name}): Tanggal lahir '${rawDobText}' tidak sesuai format tgl-bln-thn.`
                : `Baris ${rowNum} (${name}): Tanggal lahir belum diisi (format tgl-bln-thn).`
            );
          }

          const fatherName = pickRowText(row, ['NAMA_AYAH', 'ayah', 'Nama Ayah']);
          const motherName = pickRowText(row, ['NAMA_IBU', 'ibu', 'Nama Ibu']);
          const guardianName = pickRowText(row, ['NAMA_WALI', 'nama_wali', 'Nama Wali']);
          const hasParentOrGuardian =
            (fatherName && fatherName !== '-') ||
            (motherName && motherName !== '-') ||
            (guardianName && guardianName !== '-');
          if (!hasParentOrGuardian) {
            warnings.push(
              `Baris ${rowNum} (${name}): Nama Orang Tua / Wali kosong (diperlukan untuk Buku Induk & Surat Rata-Rata Rapor).`
            );
          }

          const bbVal = pickRowText(row, ['BB_KG', 'BB', 'BERAT_BADAN', 'Berat Badan', 'berat_badan']);
          const tbVal = pickRowText(row, ['TB_CM', 'TB', 'TINGGI_BADAN', 'Tinggi Badan', 'tinggi_badan']);
          const rawAcceptedDate = pickRowText(row, ['TANGGAL_DITERIMA', 'TGL_DITERIMA', 'TANGGAL_MASUK', 'TGL_MASUK', 'Tanggal Diterima']);
          const rawExitDate = pickRowText(row, ['TANGGAL_KELUAR', 'TGL_KELUAR', 'TANGGAL_MUTASI', 'Tanggal Keluar']);
          const rawGradDate = pickRowText(row, ['TANGGAL_KELULUSAN', 'TGL_LULUS', 'TGL_KELULUSAN', 'Tanggal Kelulusan']);

          validStudents.push({
            id: `std-imp-${Date.now()}-${idx}`,
            nis: pickRowText(row, ['NIS', 'nis']) || String(Math.floor(10000 + Math.random() * 90000)),
            nisn: nisn,
            nik: nikResult.value,
            name: name,
            gender: jk.startsWith('P') ? 'P' : 'L',
            pob: pickRowText(row, ['TEMPAT_LAHIR', 'tempat_lahir', 'Tempat Lahir']) || 'Tanjung Samak',
            dob: normalizedDob || rawDobText || '',
            religion: (pickRowText(row, ['AGAMA', 'agama', 'Agama']) || 'Islam') as Student['religion'],
            address: pickRowText(row, ['ALAMAT_TINGGAL', 'ALAMAT', 'alamat', 'Alamat']) || 'Kecamatan Rangsang',
            homePhone: pickRowText(row, ['TELP_RUMAH', 'NO_TELP_RUMAH', 'telp_rumah']),
            familyStatus: pickRowText(row, ['STATUS_KELUARGA', 'STATUS_DLM_KELUARGA', 'status_keluarga']),
            childOrder: pickRowText(row, ['ANAK_KE', 'anak_ke', 'Anak Ke-']),
            bodyWeight: bbVal,
            bodyHeight: tbVal,
            fatherName: fatherName || '-',
            motherName: motherName || '-',
            fatherJob: pickRowText(row, ['PEKERJAAN_AYAH', 'pekerjaan_ayah', 'Pekerjaan Ayah']) || '-',
            motherJob: pickRowText(row, ['PEKERJAAN_IBU', 'pekerjaan_ibu', 'Pekerjaan Ibu']) || '-',
            parentAddress: pickRowText(row, ['ALAMAT_ORANGTUA', 'alamat_orangtua']),
            parentPhone: pickRowText(row, ['NO_HP_ORANGTUA', 'NO_HP', 'no_hp', 'No HP']) || '-',
            guardianName,
            guardianJob: pickRowText(row, ['PEKERJAAN_WALI', 'pekerjaan_wali', 'Pekerjaan Wali']),
            guardianPhone: pickRowText(row, ['NO_HP_WALI', 'no_hp_wali', 'No HP Wali']),
            guardianAddress: pickRowText(row, ['ALAMAT_WALI', 'alamat_wali', 'Alamat Wali']),
            previousSchool: pickRowText(row, ['ASAL_SEKOLAH', 'SEKOLAH_ASAL', 'asal_sekolah', 'Asal Sekolah']),
            acceptedClass: pickRowText(row, ['KELAS_AWAL', 'DITERIMA_DI_KELAS', 'kelas_awal']),
            acceptedDate: rawAcceptedDate,
            entryYear: pickRowText(row, ['ANGKATAN', 'TAHUN_MASUK', 'angkatan']),
            gradeLevel: (() => {
              const rawG = pickRowText(row, ['TINGKAT', 'tingkat', 'JENJANG']).toUpperCase();
              if (rawG === 'VII' || rawG === '7') return 'VII';
              if (rawG === 'VIII' || rawG === '8') return 'VIII';
              if (rawG === 'IX' || rawG === '9') return 'IX';
              return undefined;
            })(),
            admissionScore: (() => {
              const rawSc = pickRowText(row, ['NILAI_MASUK', 'nilai_masuk', 'NILAI_SELEKSI', 'SKOR_SPMB']);
              if (!rawSc) return undefined;
              const num = parseFloat(rawSc.replace(',', '.'));
              return Number.isFinite(num) ? num : undefined;
            })(),
            exitDate: rawExitDate,
            diplomaNumber: pickRowText(row, ['NOMOR_IJAZAH', 'NO_IJAZAH', 'nomor_ijazah']) || DEFAULT_DIPLOMA_NUMBER,
            graduationDate: rawGradDate,
            notes: pickRowText(row, ['KETERANGAN', 'CATATAN', 'keterangan']),
            classId: matchedClassId,
            status: normalizedStatus
          });
        });

        resolve({
          validStudents,
          errors,
          warnings,
          totalRows: rows.length
        });
      } catch (err: any) {
        reject(new Error(`Gagal membaca file Excel: ${err.message}`));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membuka file.'));
    reader.readAsBinaryString(file);
  });
};

// 4. Export Leger Nilai to Excel
export const exportLegerToExcel = (
  classroom: Classroom,
  students: Student[],
  subjects: Subject[],
  scores: AssessmentScore[],
  academicYear: string,
  semester: string,
  homeroomTeacher?: Teacher,
  schoolName: string = 'SMP Negeri 1 Rangsang'
) => {
  // Build a 2D lookup: studentId -> subjectId -> finalScore (aligned with Cetak Rapor)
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
        if (!scoreMap.has(sc.studentId)) {
          scoreMap.set(sc.studentId, new Map());
        }
        scoreMap.get(sc.studentId)!.set(sc.subjectId, resolvedVal);
      }
    }
  });

  const sortedSubjects = sortSubjects(subjects);

  // Calculate student totals & ranking
  const studentRows = students.map((std, idx) => {
    const sMap = scoreMap.get(std.id) || new Map();
    let totalScore = 0;
    let gradedCount = 0;

    const subjectCells = sortedSubjects.map((sb) => {
      const score = sMap.get(sb.id);
      if (typeof score === 'number') {
        totalScore += score;
        gradedCount += 1;
        return score;
      }
      return '-';
    });

    const average = gradedCount > 0 ? Number((totalScore / gradedCount).toFixed(1)) : 0;

    return {
      no: idx + 1,
      nis: std.nis || '-',
      nisn: std.nisn || '-',
      name: std.name,
      gender: std.gender,
      subjectCells,
      totalScore,
      average,
      gradedCount
    };
  });

  // Sort by average to determine rank
  const sorted = [...studentRows].sort((a, b) => b.average - a.average);
  const rankMap = new Map<any, number>();
  sorted.forEach((item, rIdx) => {
    rankMap.set(item, rIdx + 1);
  });

  const headerRow = [
    'NO',
    'NIS',
    'NISN',
    'NAMA SISWA',
    'JK',
    ...sortedSubjects.map((s) => s.code),
    'JUMLAH NILAI',
    'RATA-RATA',
    'PERINGKAT'
  ];

  const waliLabel = homeroomTeacher?.name
    ? `${homeroomTeacher.name}${homeroomTeacher.nip ? ` (NIP. ${homeroomTeacher.nip})` : ''}`
    : '-';

  const aoa: any[][] = [
    [`LEGER NILAI HASIL BELAJAR PESERTA DIDIK — ${schoolName.toUpperCase()}`],
    [`Kelas: ${classroom.name} | Tahun Pelajaran: ${academicYear} | Semester: ${semester}`],
    [`Wali Kelas: ${waliLabel}`],
    [],
    headerRow
  ];

  studentRows.forEach((item) => {
    aoa.push([
      item.no,
      item.nis,
      item.nisn,
      item.name,
      item.gender,
      ...item.subjectCells,
      item.gradedCount > 0 ? item.totalScore : '-',
      item.gradedCount > 0 ? item.average : '-',
      rankMap.get(item) || 1
    ]);
  });

  aoa.push([]);
  aoa.push(['', '', '', `Wali Kelas ${classroom.name}:`, waliLabel]);

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  worksheet['!cols'] = [
    { wch: 5 },
    { wch: 11 },
    { wch: 14 },
    { wch: 30 },
    { wch: 5 },
    ...sortedSubjects.map(() => ({ wch: 8 })),
    { wch: 14 },
    { wch: 12 },
    { wch: 11 }
  ];

  const lastColIdx = headerRow.length - 1;
  worksheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastColIdx } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastColIdx } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: lastColIdx } }
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, `Leger_${classroom.name.replace(/\s+/g, '_')}`);

  XLSX.writeFile(
    workbook,
    `Leger_Nilai_${classroom.name.replace(/\s+/g, '_')}_${academicYear.replace('/', '-')}_${semester}.xlsx`
  );
};

// ============================================================================
// 5. KOKURIKULER EXCEL TEMPLATE, VALIDATOR & REPORT EXPORTER
// ============================================================================

export const downloadKokurikulerTemplate = (
  schoolName: string,
  group: KokurikulerGroup,
  activity: KokurikulerActivity,
  students: Student[],
  classrooms: Classroom[],
  dimensions: KokurikulerDimensionMaster[],
  existingScores: KokurikulerScore[] = []
) => {
  const classMap = new Map(classrooms.map((c) => [c.id, c.name]));
  const subMap = getSubdimensionMap(dimensions);

  const targetSubs = (activity.subdimensionIds || [])
    .map((id) => subMap.get(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const groupStudentSet = new Set(group.studentIds || []);
  const enrolledStudents = students
    .filter((s) => groupStudentSet.has(s.id))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Build existing score lookup: scoreId -> KokurikulerScore
  const scoreMap = new Map(existingScores.map((sc) => [sc.id, sc]));

  // Sheet 1: Input Nilai Kokurikuler
  const aoa: any[][] = [
    [`FORMAT IMPORT NILAI KOKURIKULER - ${schoolName.toUpperCase()}`],
    ['PETUNJUK', 'Isi kolom subdimensi HANYA dengan kode angka: 1 = Berkembang, 2 = Cakap, 3 = Mahir. Kosongkan sel jika belum dinilai (jangan diisi 0).'],
    ['KODE_KELOMPOK', group.code, 'NAMA_KELOMPOK', group.name],
    ['ID_KEGIATAN', activity.id, 'NAMA_KEGIATAN', activity.name],
    ['TAHUN_PELAJARAN', group.academicYear, 'SEMESTER', group.semester],
    ['TEMA', activity.theme, 'FASE', activity.phase],
    [], // Blank separator row (Row 7)
    [
      'NO',
      'NIS',
      'NISN',
      'NAMA_SISWA',
      'ROMBEL',
      ...targetSubs.map((item) => `[${item.sub.code}] ${item.sub.name}`)
    ]
  ];

  enrolledStudents.forEach((std, idx) => {
    const subValues = targetSubs.map((item) => {
      const scoreId = buildKokurikulerScoreId(
        group.academicYear,
        group.semester,
        group.id,
        activity.id,
        std.id,
        item.sub.id
      );
      const found = scoreMap.get(scoreId);
      return found ? mapLevelToNumericCode(found.level) : '';
    });

    aoa.push([
      idx + 1,
      std.nis || '',
      std.nisn || '',
      std.name,
      classMap.get(std.classId) || '-',
      ...subValues
    ]);
  });

  const wsInput = XLSX.utils.aoa_to_sheet(aoa);
  wsInput['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 14 },
    { wch: 30 },
    { wch: 14 },
    ...targetSubs.map(() => ({ wch: 24 }))
  ];

  // Sheet 2: Referensi Kode & Rubrik BSKAP 058/H/KR/2025
  const rubricAoa: any[][] = [
    ['REFERENSI KODE PENILAIAN KOKURIKULER (BSKAP NO. 058/H/KR/2025 - SMP FASE D)'],
    [],
    ['KODE ANGKA', 'TINGKATAN CAPAIAN', 'KETERANGAN'],
    [1, 'Berkembang', 'Mulai menunjukkan pemahaman/perilaku sesuai subdimensi dengan arahan/bimbingan pendidik.'],
    [2, 'Cakap', 'Standar kelulusan SMP: konsisten memahami dan mengamalkan subdimensi secara mandiri.'],
    [3, 'Mahir', 'Melampaui standar: menjadi teladan, menginisiasi, dan menginspirasi komunitas sekolah.'],
    ['(Kosong)', 'Belum Dinilai', 'Sel kosong tidak akan dipaksa menjadi angka 1 dan akan dilewati saat import.'],
    [],
    ['KODE SUBDIMENSI', 'DIMENSI PROFIL LULUSAN', 'NAMA SUBDIMENSI', '1 = BERKEMBANG', '2 = CAKAP', '3 = MAHIR']
  ];

  targetSubs.forEach(({ sub, dim }) => {
    rubricAoa.push([
      sub.code,
      dim.name,
      sub.name,
      sub.levelDescriptions.Berkembang,
      sub.levelDescriptions.Cakap,
      sub.levelDescriptions.Mahir
    ]);
  });

  const wsRef = XLSX.utils.aoa_to_sheet(rubricAoa);
  wsRef['!cols'] = [
    { wch: 16 },
    { wch: 28 },
    { wch: 28 },
    { wch: 42 },
    { wch: 42 },
    { wch: 42 }
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsInput, 'Input_Nilai_Kokurikuler');
  XLSX.utils.book_append_sheet(wb, wsRef, 'Referensi_Kode_dan_Rubrik');

  const safeGroup = group.code.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeAct = activity.name.slice(0, 24).replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(
    wb,
    `Format_Kokurikuler_${safeGroup}_${safeAct}_${group.academicYear.replace('/', '-')}_${group.semester}.xlsx`
  );
};

export interface ParsedKokurikulerEntry {
  rowNumber: number;
  studentId: string;
  studentName: string;
  nis: string;
  nisn: string;
  rombelId: string;
  dimensionId: string;
  subdimensionId: string;
  subdimensionCode: string;
  subdimensionName: string;
  numericCode: 1 | 2 | 3;
  level: KokurikulerAchievementLevel;
  scoreId: string;
  hasExisting: boolean;
  existingLevel?: KokurikulerAchievementLevel;
}

export interface ParseKokurikulerResult {
  validEntries: ParsedKokurikulerEntry[];
  skippedEmptyCount: number;
  duplicateStudentErrors: string[];
  rowErrors: string[];
  metadataErrors: string[];
  existingConflicts: number;
  totalRowsProcessed: number;
}

export const parseAndValidateKokurikulerExcel = async (
  file: File,
  group: KokurikulerGroup,
  activity: KokurikulerActivity,
  groupStudents: Student[],
  existingScores: KokurikulerScore[],
  dimensions: KokurikulerDimensionMaster[]
): Promise<ParseKokurikulerResult> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
          reject(new Error('File Excel kosong atau tidak memiliki sheet yang valid.'));
          return;
        }

        const sheetName = workbook.SheetNames.includes('Input_Nilai_Kokurikuler')
          ? 'Input_Nilai_Kokurikuler'
          : workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const matrix = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' });

        const metadataErrors: string[] = [];
        const duplicateStudentErrors: string[] = [];
        const rowErrors: string[] = [];
        const validEntries: ParsedKokurikulerEntry[] = [];
        let skippedEmptyCount = 0;

        // Validate optional metadata lines in first 8 rows
        for (let r = 0; r < Math.min(8, matrix.length); r++) {
          const row = matrix[r] || [];
          const key = String(row[0] || '').trim().toUpperCase();
          if (key === 'KODE_KELOMPOK' && String(row[1] || '').trim() && String(row[1] || '').trim() !== group.code) {
            metadataErrors.push(
              `Kode Kelompok di file (${row[1]}) tidak cocok dengan kelompok terpilih (${group.code}).`
            );
          }
          if (key === 'ID_KEGIATAN' && String(row[1] || '').trim() && String(row[1] || '').trim() !== activity.id) {
            metadataErrors.push(
              `ID Kegiatan di file (${row[1]}) tidak cocok dengan kegiatan terpilih (${activity.name}).`
            );
          }
          if (key === 'TAHUN_PELAJARAN') {
            const fileYear = String(row[1] || '').trim();
            const fileSem = String(row[3] || '').trim();
            if (fileYear && fileYear !== group.academicYear) {
              metadataErrors.push(`Tahun pelajaran file (${fileYear}) berbeda dengan kelompok (${group.academicYear}).`);
            }
            if (fileSem && fileSem !== group.semester) {
              metadataErrors.push(`Semester file (${fileSem}) berbeda dengan kelompok (${group.semester}).`);
            }
          }
        }

        // Locate header row containing NAMA_SISWA or NISN
        let headerRowIdx = -1;
        for (let r = 0; r < Math.min(15, matrix.length); r++) {
          const cells = (matrix[r] || []).map((c) => String(c || '').trim().toUpperCase());
          if (cells.includes('NAMA_SISWA') && (cells.includes('NISN') || cells.includes('NIS'))) {
            headerRowIdx = r;
            break;
          }
        }

        if (headerRowIdx === -1) {
          reject(
            new Error(
              'Format kolom tidak dikenali. Gunakan tombol "Download Format Kelompok Ini" untuk mendapatkan struktur kolom resmi.'
            )
          );
          return;
        }

        const headers = (matrix[headerRowIdx] || []).map((c) => String(c || '').trim());
        const nisColIdx = headers.findIndex((h) => h.toUpperCase() === 'NIS');
        const nisnColIdx = headers.findIndex((h) => h.toUpperCase() === 'NISN');
        const nameColIdx = headers.findIndex((h) => h.toUpperCase() === 'NAMA_SISWA');

        const subMap = getSubdimensionMap(dimensions);
        const targetSubs = (activity.subdimensionIds || [])
          .map((id) => subMap.get(id))
          .filter((item): item is NonNullable<typeof item> => Boolean(item));

        // Map Excel column index -> { sub, dim }
        const colToSub = new Map<number, { subId: string; subCode: string; subName: string; dimId: string }>();
        headers.forEach((h, cIdx) => {
          if (cIdx <= Math.max(nisColIdx, nisnColIdx, nameColIdx, 4)) return;
          const codeMatch = h.match(/^\[([^\]]+)\]/);
          const extractedCode = codeMatch ? codeMatch[1].trim() : '';
          const found = targetSubs.find(
            ({ sub }) =>
              (extractedCode && sub.code.toLowerCase() === extractedCode.toLowerCase()) ||
              sub.name.toLowerCase() === h.toLowerCase() ||
              `[${sub.code}] ${sub.name}`.toLowerCase() === h.toLowerCase()
          );
          if (found) {
            colToSub.set(cIdx, {
              subId: found.sub.id,
              subCode: found.sub.code,
              subName: found.sub.name,
              dimId: found.dim.id
            });
          }
        });

        if (colToSub.size === 0) {
          reject(
            new Error(
              'Tidak ada kolom subdimensi pada file yang cocok dengan target Profil Lulusan kegiatan ini.'
            )
          );
          return;
        }

        // Student lookups scoped strictly to registered groupStudents
        const byNisn = new Map<string, Student>();
        const byNis = new Map<string, Student>();
        const byName = new Map<string, Student>();
        groupStudents.forEach((s) => {
          if (s.nisn) byNisn.set(s.nisn.trim(), s);
          if (s.nis) byNis.set(s.nis.trim(), s);
          byName.set(s.name.trim().toLowerCase(), s);
        });

        const existingMap = new Map(existingScores.map((sc) => [sc.id, sc]));
        const seenStudentIds = new Set<string>();
        let totalRowsProcessed = 0;

        for (let r = headerRowIdx + 1; r < matrix.length; r++) {
          const row = matrix[r] || [];
          const excelRowNum = r + 1;
          const rawNis = nisColIdx >= 0 ? String(row[nisColIdx] || '').trim() : '';
          const rawNisn = nisnColIdx >= 0 ? String(row[nisnColIdx] || '').trim() : '';
          const rawName = nameColIdx >= 0 ? String(row[nameColIdx] || '').trim() : '';

          // Skip completely empty trailing rows
          if (!rawNis && !rawNisn && !rawName) continue;
          totalRowsProcessed += 1;

          const matchedStudent =
            (rawNisn && byNisn.get(rawNisn)) ||
            (rawNis && byNis.get(rawNis)) ||
            (rawName && byName.get(rawName.toLowerCase()));

          if (!matchedStudent) {
            rowErrors.push(
              `Baris ${excelRowNum} (${rawName || rawNisn || rawNis}): Siswa tidak terdaftar sebagai anggota kelompok "${group.name}".`
            );
            continue;
          }

          if (seenStudentIds.has(matchedStudent.id)) {
            duplicateStudentErrors.push(
              `Baris ${excelRowNum}: Siswa ganda terdeteksi (${matchedStudent.name} / NISN ${matchedStudent.nisn}). Baris duplikat dilewati.`
            );
            continue;
          }
          seenStudentIds.add(matchedStudent.id);

          colToSub.forEach((subInfo, colIdx) => {
            const rawVal = row[colIdx];
            const mapped = mapNumericCodeToLevel(rawVal);
            if (!mapped.valid) {
              rowErrors.push(
                `Baris ${excelRowNum} (${matchedStudent.name}) kolom [${subInfo.subCode}]: Nilai "${rawVal}" ditolak. Hanya diperbolehkan kode 1, 2, 3, atau kosong.`
              );
              return;
            }
            if (mapped.empty || !mapped.level) {
              skippedEmptyCount += 1;
              return;
            }

            const scoreId = buildKokurikulerScoreId(
              group.academicYear,
              group.semester,
              group.id,
              activity.id,
              matchedStudent.id,
              subInfo.subId
            );
            const existing = existingMap.get(scoreId);

            validEntries.push({
              rowNumber: excelRowNum,
              studentId: matchedStudent.id,
              studentName: matchedStudent.name,
              nis: matchedStudent.nis,
              nisn: matchedStudent.nisn,
              rombelId: matchedStudent.classId,
              dimensionId: subInfo.dimId,
              subdimensionId: subInfo.subId,
              subdimensionCode: subInfo.subCode,
              subdimensionName: subInfo.subName,
              numericCode: Number(String(rawVal).trim()) as 1 | 2 | 3,
              level: mapped.level,
              scoreId,
              hasExisting: Boolean(existing),
              existingLevel: existing?.level
            });
          });
        }

        const existingConflicts = validEntries.filter((v) => v.hasExisting).length;

        resolve({
          validEntries,
          skippedEmptyCount,
          duplicateStudentErrors,
          rowErrors,
          metadataErrors,
          existingConflicts,
          totalRowsProcessed
        });
      } catch (err: any) {
        reject(new Error(`Gagal membaca file Excel Kokurikuler: ${err?.message || err}`));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membuka berkas Excel.'));
    reader.readAsBinaryString(file);
  });
};

export const exportKokurikulerReportToExcel = (
  schoolName: string,
  academicYear: string,
  semester: string,
  groups: KokurikulerGroup[],
  activities: KokurikulerActivity[],
  scores: KokurikulerScore[],
  descriptions: KokurikulerDescription[],
  students: Student[],
  classrooms: Classroom[],
  dimensions: KokurikulerDimensionMaster[]
) => {
  const classMap = new Map(classrooms.map((c) => [c.id, c.name]));
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const actMap = new Map(activities.map((a) => [a.id, a]));
  const subMap = getSubdimensionMap(dimensions);

  // Sheet 1: Rekap Peserta & Deskripsi
  const summaryRows: any[] = [];
  activities.forEach((act) => {
    const grp = groupMap.get(act.groupId);
    if (!grp) return;
    (grp.studentIds || []).forEach((sid) => {
      const std = studentMap.get(sid);
      if (!std) return;
      const desc = descriptions.find(
        (d) =>
          d.studentId === sid &&
          d.activityId === act.id &&
          d.groupId === grp.id &&
          d.academicYear === academicYear &&
          d.semester === semester
      );
      const stdScores = scores.filter(
        (sc) =>
          sc.studentId === sid &&
          sc.activityId === act.id &&
          sc.groupId === grp.id &&
          sc.academicYear === academicYear &&
          sc.semester === semester
      );
      const countBerkembang = stdScores.filter((s) => s.level === 'Berkembang').length;
      const countCakap = stdScores.filter((s) => s.level === 'Cakap').length;
      const countMahir = stdScores.filter((s) => s.level === 'Mahir').length;

      summaryRows.push({
        TAHUN_PELAJARAN: academicYear,
        SEMESTER: semester,
        KODE_KELOMPOK: grp.code,
        NAMA_KELOMPOK: grp.name,
        KEGIATAN: act.name,
        TEMA: act.theme,
        NIS: std.nis,
        NISN: std.nisn,
        NAMA_SISWA: std.name,
        ROMBEL: classMap.get(std.classId) || '-',
        SUBDIMENSI_TERISI: `${stdScores.length}/${act.subdimensionIds.length}`,
        BERKEMBANG: countBerkembang,
        CAKAP: countCakap,
        MAHIR: countMahir,
        STATUS_DESKRIPSI: desc?.status || 'Belum diisi',
        DESKRIPSI_RAPOR: desc?.description || '-'
      });
    });
  });

  // Sheet 2: Detail Capaian Subdimensi
  const detailRows = scores
    .filter((sc) => sc.academicYear === academicYear && sc.semester === semester)
    .map((sc, idx) => {
      const std = studentMap.get(sc.studentId);
      const grp = groupMap.get(sc.groupId);
      const act = actMap.get(sc.activityId);
      const meta = subMap.get(sc.subdimensionId);
      return {
        NO: idx + 1,
        KODE_KELOMPOK: grp?.code || '-',
        NAMA_KELOMPOK: grp?.name || '-',
        KEGIATAN: act?.name || '-',
        NISN: std?.nisn || '-',
        NAMA_SISWA: std?.name || '-',
        ROMBEL: classMap.get(sc.rombelId) || '-',
        DIMENSI: meta?.dim.name || sc.dimensionId,
        KODE_SUB: meta?.sub.code || sc.subdimensionId,
        SUBDIMENSI: meta?.sub.name || sc.subdimensionId,
        CAPAIAN: sc.level,
        STATUS: sc.status
      };
    });

  // Sheet 3: Ringkasan Kelompok
  const groupRows = groups.map((g, idx) => {
    const grpActs = activities.filter((a) => a.groupId === g.id);
    const grpScores = scores.filter((sc) => sc.groupId === g.id);
    return {
      NO: idx + 1,
      KODE: g.code,
      NAMA_KELOMPOK: g.name,
      TAHUN_PELAJARAN: g.academicYear,
      SEMESTER: g.semester,
      TEMA: g.theme,
      FASE: g.phase,
      JUMLAH_SISWA: g.studentIds.length,
      JUMLAH_KEGIATAN: grpActs.length,
      CAPAIAN_TERINPUT: grpScores.length,
      STATUS_KELOMPOK: g.status,
      KUNCI_PENILAIAN: g.isAssessmentLocked ? 'Terkunci' : 'Terbuka'
    };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows.length ? summaryRows : [{ INFO: 'Belum ada data rekap kokurikuler.' }]), 'Rekap_Peserta_Deskripsi');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows.length ? detailRows : [{ INFO: 'Belum ada detail capaian subdimensi.' }]), 'Detail_Subdimensi');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(groupRows.length ? groupRows : [{ INFO: 'Belum ada kelompok kokurikuler.' }]), 'Ringkasan_Kelompok');

  XLSX.writeFile(
    wb,
    `Laporan_Kokurikuler_${schoolName.replace(/\s+/g, '_')}_${academicYear.replace('/', '-')}_${semester}.xlsx`
  );
};

// ---------------------------------------------------------------------------
// Pengolahan Nilai Akademik (S1-S6) & Nilai Ujian Sekolah (US) Excel Helpers
// ---------------------------------------------------------------------------

const parseDecimalInput = (raw: unknown): { empty: boolean; valid: boolean; value?: number } => {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { empty: true, valid: true };
  }
  const normalized = String(raw).trim().replace(',', '.');
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    return { empty: false, valid: false };
  }
  return { empty: false, valid: true, value: roundToTwoDecimals(num) };
};

export const exportUsScoresToExcel = (
  students: Student[],
  classroom: Classroom | undefined,
  subjects: Subject[],
  schoolName: string = 'SMP_Negeri_1_Rangsang'
) => {
  const mappedDefs = OFFICIAL_TRANSCRIPT_SUBJECT_DEFS.map((def) => {
    const matched = resolveSubjectForTranscriptDef(def, subjects);
    return {
      def,
      subjectId: matched?.id || def.subjectId,
      code: matched?.code || `MAPEL${def.no}`,
      headerLabel:
        def.isMuatanLokalParent
          ? `[${matched?.code || 'BMR'}] Budaya Melayu (Muatan Lokal)`
          : `[${matched?.code || `M${def.no}`}] ${def.label}`
    };
  });

  const rows: any[][] = [
    ['FORMAT INPUT NILAI UJIAN SEKOLAH (US) - TRANSKRIP NILAI'],
    ['SEKOLAH', schoolName, 'ROMBEL', classroom?.name || 'Semua Rombel'],
    ['PETUNJUK', 'Isi nilai angka 0 - 100 (mendukung desimal, misal 84.50). Jangan ubah kolom NISN/NAMA_SISWA.'],
    [],
    ['NO', 'NIS', 'NISN', 'NAMA_SISWA', 'ROMBEL', ...mappedDefs.map((m) => m.headerLabel)]
  ];

  students.forEach((std, idx) => {
    const row: any[] = [
      idx + 1,
      std.nis || '-',
      std.nisn || '-',
      std.name,
      classroom?.name || '-'
    ];
    mappedDefs.forEach((m) => {
      const val = std.usScores?.[m.subjectId] ?? std.usScores?.[m.def.subjectId];
      row.push(typeof val === 'number' && Number.isFinite(val) ? val : '');
    });
    rows.push(row);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 15 },
    { wch: 30 },
    { wch: 14 },
    ...mappedDefs.map(() => ({ wch: 24 }))
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Input_Nilai_US');
  const classTag = (classroom?.name || 'Semua_Kelas').replace(/\s+/g, '_');
  XLSX.writeFile(wb, `Template_Nilai_US_${classTag}.xlsx`);
};

export interface ParseUsScoresResult {
  updates: Record<string, Record<string, number>>;
  matchedStudentCount: number;
  updatedCellCount: number;
  errors: string[];
}

export const parseUsScoresExcelFile = async (
  file: File,
  students: Student[],
  subjects: Subject[]
): Promise<ParseUsScoresResult> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        const sheetName = workbook.SheetNames.includes('Input_Nilai_US')
          ? 'Input_Nilai_US'
          : workbook.SheetNames[0];
        if (!sheetName) {
          reject(new Error('File Excel kosong.'));
          return;
        }
        const matrix = XLSX.utils.sheet_to_json<any[]>(workbook.Sheets[sheetName], {
          header: 1,
          defval: ''
        });

        let headerRowIdx = -1;
        for (let r = 0; r < Math.min(15, matrix.length); r++) {
          const cells = (matrix[r] || []).map((c) => String(c || '').trim().toUpperCase());
          if (cells.includes('NAMA_SISWA') || cells.includes('NISN')) {
            headerRowIdx = r;
            break;
          }
        }
        if (headerRowIdx === -1) {
          reject(new Error('Kolom header NAMA_SISWA / NISN tidak ditemukan. Gunakan template resmi Excel Nilai US.'));
          return;
        }

        const headers = (matrix[headerRowIdx] || []).map((c) => String(c || '').trim());
        const nisIdx = headers.findIndex((h) => h.toUpperCase() === 'NIS');
        const nisnIdx = headers.findIndex((h) => h.toUpperCase() === 'NISN');
        const nameIdx = headers.findIndex((h) => h.toUpperCase() === 'NAMA_SISWA');

        const mappedDefs = OFFICIAL_TRANSCRIPT_SUBJECT_DEFS.map((def) => {
          const matched = resolveSubjectForTranscriptDef(def, subjects);
          return {
            def,
            subjectId: matched?.id || def.subjectId,
            code: (matched?.code || '').toLowerCase()
          };
        });

        const colToSubjectId = new Map<number, string>();
        headers.forEach((h, cIdx) => {
          if ([nisIdx, nisnIdx, nameIdx].includes(cIdx)) return;
          const upper = h.toUpperCase();
          if (upper === 'NO' || upper === 'ROMBEL' || upper === 'KELAS') return;
          const codeMatch = h.match(/^\[([^\]]+)\]/);
          const extractedCode = codeMatch ? codeMatch[1].trim().toLowerCase() : '';
          const lower = h.toLowerCase();

          const found = mappedDefs.find((m) => {
            if (extractedCode && m.code && m.code === extractedCode) return true;
            if (lower.includes(m.def.label.toLowerCase())) return true;
            return m.def.matchKeywords.some((kw) => lower.includes(kw));
          });
          if (found) {
            colToSubjectId.set(cIdx, found.subjectId);
          }
        });

        if (colToSubjectId.size === 0) {
          reject(new Error('Tidak ada kolom mata pelajaran yang dikenali pada file Excel.'));
          return;
        }

        const byNisn = new Map<string, Student>();
        const byNis = new Map<string, Student>();
        const byName = new Map<string, Student>();
        students.forEach((s) => {
          if (s.nisn) byNisn.set(s.nisn.trim(), s);
          if (s.nis) byNis.set(s.nis.trim(), s);
          byName.set(s.name.trim().toLowerCase(), s);
        });

        const updates: Record<string, Record<string, number>> = {};
        const errors: string[] = [];
        let matchedStudentCount = 0;
        let updatedCellCount = 0;

        for (let r = headerRowIdx + 1; r < matrix.length; r++) {
          const row = matrix[r] || [];
          const rawNisn = nisnIdx >= 0 ? String(row[nisnIdx] || '').trim() : '';
          const rawNis = nisIdx >= 0 ? String(row[nisIdx] || '').trim() : '';
          const rawName = nameIdx >= 0 ? String(row[nameIdx] || '').trim() : '';
          if (!rawNisn && !rawNis && !rawName) continue;

          const std =
            (rawNisn && byNisn.get(rawNisn)) ||
            (rawNis && byNis.get(rawNis)) ||
            (rawName && byName.get(rawName.toLowerCase()));

          if (!std) {
            errors.push(`Baris ${r + 1}: Siswa "${rawName || rawNisn || rawNis}" tidak ditemukan.`);
            continue;
          }

          matchedStudentCount += 1;
          const studentPatch: Record<string, number> = {};

          colToSubjectId.forEach((subjectId, colIdx) => {
            const parsed = parseDecimalInput(row[colIdx]);
            if (!parsed.valid) {
              errors.push(`Baris ${r + 1} (${std.name}): Nilai "${row[colIdx]}" tidak valid (harus 0-100).`);
              return;
            }
            if (!parsed.empty && parsed.value !== undefined) {
              studentPatch[subjectId] = parsed.value;
              updatedCellCount += 1;
            }
          });

          if (Object.keys(studentPatch).length > 0) {
            updates[std.id] = studentPatch;
          }
        }

        resolve({ updates, matchedStudentCount, updatedCellCount, errors });
      } catch (err: any) {
        reject(new Error(`Gagal membaca Excel Nilai US: ${err?.message || err}`));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas Excel.'));
    reader.readAsBinaryString(file);
  });
};

export const exportSemester1to6Excel = (
  students: Student[],
  classroom: Classroom | undefined,
  subject: Subject,
  scores: AssessmentScore[],
  classrooms: Classroom[],
  activeAcademicYear: string
) => {
  const rows: any[][] = [
    ['FORMAT INPUT NILAI SEMESTER 1 S/D 6 (BUKU INDUK & TRANSKRIP)'],
    ['MATA_PELAJARAN', subject.name, 'KODE_MAPEL', subject.code],
    ['ROMBEL', classroom?.name || 'Semua Rombel', 'TAHUN_AKTIF', activeAcademicYear],
    ['PETUNJUK', 'Isi nilai angka 0 - 100 pada kolom SM_1 sampai SM_6. Jangan ubah NISN atau NAMA_SISWA.'],
    [],
    [
      'NO',
      'NIS',
      'NISN',
      'NAMA_SISWA',
      'SM_1_VII_GANJIL',
      'SM_2_VII_GENAP',
      'SM_3_VIII_GANJIL',
      'SM_4_VIII_GENAP',
      'SM_5_IX_GANJIL',
      'SM_6_IX_GENAP',
      'RERATA_S1_S6'
    ]
  ];

  students.forEach((std, idx) => {
    const stdClass = classrooms.find((c) => c.id === std.classId);
    const semArr: (number | null)[] = [null, null, null, null, null, null];
    scores
      .filter((sc) => sc.studentId === std.id && sc.subjectId === subject.id && hasEnteredNumericScore(sc))
      .forEach((sc) => {
        const sIdx = getSemesterIndexForAssessmentScore(sc, classrooms, stdClass, activeAcademicYear);
        const val = sc.manualFinalScore ?? sc.finalScore;
        if (sIdx !== null && sIdx >= 0 && sIdx < 6 && typeof val === 'number') {
          semArr[sIdx] = val;
        }
      });

    const valid = semArr.filter((v): v is number => v !== null && v > 0);
    const avg = valid.length > 0 ? roundToTwoDecimals(valid.reduce((a, b) => a + b, 0) / valid.length) : '';

    rows.push([
      idx + 1,
      std.nis || '-',
      std.nisn || '-',
      std.name,
      ...semArr.map((v) => (v !== null ? v : '')),
      avg
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  const range1 = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  for (let r = 1; r <= range1.e.r; r++) {
    for (let c = 4; c <= 10; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (ws[addr] && ws[addr].t === 'n') {
        ws[addr].z = '0.00';
      }
    }
  }
  ws['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 15 },
    { wch: 30 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 }
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Input_Nilai_S1_S6');
  const classTag = (classroom?.name || 'Semua').replace(/\s+/g, '_');
  const subTag = (subject.code || subject.name).replace(/\s+/g, '_');
  XLSX.writeFile(wb, `Nilai_S1_S6_${subTag}_${classTag}.xlsx`);
};

export interface ParseSemester1to6Result {
  updates: Record<string, (number | null)[]>;
  matchedStudentCount: number;
  updatedCellCount: number;
  errors: string[];
}

export const parseSemester1to6ExcelFile = async (
  file: File,
  students: Student[]
): Promise<ParseSemester1to6Result> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        const sheetName = workbook.SheetNames.includes('Input_Nilai_S1_S6')
          ? 'Input_Nilai_S1_S6'
          : workbook.SheetNames[0];
        if (!sheetName) {
          reject(new Error('File Excel kosong.'));
          return;
        }
        const matrix = XLSX.utils.sheet_to_json<any[]>(workbook.Sheets[sheetName], {
          header: 1,
          defval: ''
        });

        let headerRowIdx = -1;
        for (let r = 0; r < Math.min(15, matrix.length); r++) {
          const cells = (matrix[r] || []).map((c) => String(c || '').trim().toUpperCase());
          if (cells.includes('NAMA_SISWA') || cells.includes('NISN')) {
            headerRowIdx = r;
            break;
          }
        }
        if (headerRowIdx === -1) {
          reject(new Error('Header NAMA_SISWA / NISN tidak ditemukan pada berkas Excel.'));
          return;
        }

        const headers = (matrix[headerRowIdx] || []).map((c) => String(c || '').trim().toUpperCase());
        const nisIdx = headers.findIndex((h) => h === 'NIS');
        const nisnIdx = headers.findIndex((h) => h === 'NISN');
        const nameIdx = headers.findIndex((h) => h === 'NAMA_SISWA');

        const semColIndices: (number | null)[] = [1, 2, 3, 4, 5, 6].map((num) => {
          const idx = headers.findIndex(
            (h) =>
              h.startsWith(`SM_${num}`) ||
              h.startsWith(`SM ${num}`) ||
              h === `S${num}` ||
              h.includes(`SEMESTER ${num}`) ||
              h.includes(`SEMESTER_${num}`)
          );
          return idx >= 0 ? idx : null;
        });

        if (semColIndices.every((i) => i === null)) {
          reject(new Error('Kolom SM_1 s/d SM_6 tidak ditemukan pada file Excel.'));
          return;
        }

        const byNisn = new Map<string, Student>();
        const byNis = new Map<string, Student>();
        const byName = new Map<string, Student>();
        students.forEach((s) => {
          if (s.nisn) byNisn.set(s.nisn.trim(), s);
          if (s.nis) byNis.set(s.nis.trim(), s);
          byName.set(s.name.trim().toLowerCase(), s);
        });

        const updates: Record<string, (number | null)[]> = {};
        const errors: string[] = [];
        let matchedStudentCount = 0;
        let updatedCellCount = 0;

        for (let r = headerRowIdx + 1; r < matrix.length; r++) {
          const row = matrix[r] || [];
          const rawNisn = nisnIdx >= 0 ? String(row[nisnIdx] || '').trim() : '';
          const rawNis = nisIdx >= 0 ? String(row[nisIdx] || '').trim() : '';
          const rawName = nameIdx >= 0 ? String(row[nameIdx] || '').trim() : '';
          if (!rawNisn && !rawNis && !rawName) continue;

          const std =
            (rawNisn && byNisn.get(rawNisn)) ||
            (rawNis && byNis.get(rawNis)) ||
            (rawName && byName.get(rawName.toLowerCase()));

          if (!std) {
            errors.push(`Baris ${r + 1}: Siswa "${rawName || rawNisn || rawNis}" tidak ditemukan.`);
            continue;
          }

          matchedStudentCount += 1;
          const semArr: (number | null)[] = [null, null, null, null, null, null];
          let hasAny = false;

          semColIndices.forEach((colIdx, sIdx) => {
            if (colIdx === null) return;
            const parsed = parseDecimalInput(row[colIdx]);
            if (!parsed.valid) {
              errors.push(`Baris ${r + 1} (${std.name}) Sm ${sIdx + 1}: Nilai "${row[colIdx]}" harus 0-100.`);
              return;
            }
            if (!parsed.empty && parsed.value !== undefined) {
              semArr[sIdx] = parsed.value;
              updatedCellCount += 1;
              hasAny = true;
            }
          });

          if (hasAny) {
            updates[std.id] = semArr;
          }
        }

        resolve({ updates, matchedStudentCount, updatedCellCount, errors });
      } catch (err: any) {
        reject(new Error(`Gagal membaca Excel Nilai S1-S6: ${err?.message || err}`));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membuka berkas Excel.'));
    reader.readAsBinaryString(file);
  });
};

const SEMESTER_EXCEL_LABELS = [
  'Semester 1 (Kelas VII Ganjil)',
  'Semester 2 (Kelas VII Genap)',
  'Semester 3 (Kelas VIII Ganjil)',
  'Semester 4 (Kelas VIII Genap)',
  'Semester 5 (Kelas IX Ganjil)',
  'Semester 6 (Kelas IX Genap)'
];

export const exportSemesterMatrixExcel = (params: {
  students: Student[];
  classroom: Classroom | undefined;
  subjects: Subject[];
  scores: AssessmentScore[];
  classrooms: Classroom[];
  activeAcademicYear: string;
  semesterIdx: number;
  schoolName?: string;
}) => {
  const {
    students,
    classroom,
    subjects,
    scores,
    classrooms,
    activeAcademicYear,
    semesterIdx,
    schoolName = 'SMP Negeri 1 Rangsang'
  } = params;

  const semNum = semesterIdx + 1;
  const semLabel = SEMESTER_EXCEL_LABELS[semesterIdx] || `Semester ${semNum}`;

  const mappedDefs = OFFICIAL_TRANSCRIPT_SUBJECT_DEFS.map((def) => {
    const matched = resolveSubjectForTranscriptDef(def, subjects);
    return {
      def,
      subjectId: matched?.id || def.subjectId,
      code: matched?.code || `M${def.no}`,
      headerLabel: def.isMuatanLokalParent
        ? `[${matched?.code || 'BMR'}] Budaya Melayu (Muatan Lokal)`
        : `[${matched?.code || `M${def.no}`}] ${def.label}`
    };
  });

  const rows: any[][] = [
    [`FORMAT INPUT NILAI ${semLabel.toUpperCase()} - BUKU INDUK & TRANSKRIP`],
    ['SEKOLAH', schoolName, 'ROMBEL', classroom?.name || 'Semua Rombel', 'SEMESTER', semLabel],
    ['PETUNJUK', 'Isi nilai angka 0 - 100 (mendukung desimal, misal 84.50). Jangan ubah kolom NISN / NAMA_SISWA.'],
    [],
    ['NO', 'NIS', 'NISN', 'NAMA_SISWA', 'ROMBEL', ...mappedDefs.map((m) => m.headerLabel), `RERATA_SM_${semNum}`]
  ];

  students.forEach((std, idx) => {
    const stdClass = classrooms.find((c) => c.id === std.classId);
    const stdScores = scores.filter((sc) => sc.studentId === std.id && hasEnteredNumericScore(sc));

    const subjVals: (number | '')[] = mappedDefs.map((m) => {
      const matchedScores = stdScores
        .filter((sc) => sc.subjectId === m.subjectId || sc.subjectId === m.def.subjectId)
        .filter(
          (sc) =>
            getSemesterIndexForAssessmentScore(sc, classrooms, stdClass, activeAcademicYear) === semesterIdx
        )
        .sort((a, b) => String(a.updatedAt || '').localeCompare(String(b.updatedAt || '')));
      const latest = matchedScores[matchedScores.length - 1];
      const val = latest ? latest.manualFinalScore ?? latest.finalScore : undefined;
      return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : '';
    });

    const validNums = subjVals.filter((v): v is number => typeof v === 'number' && v > 0);
    const avg =
      validNums.length > 0
        ? roundToTwoDecimals(validNums.reduce((sum, v) => sum + v, 0) / validNums.length)
        : '';

    rows.push([
      idx + 1,
      std.nis || '-',
      std.nisn || '-',
      std.name,
      stdClass?.name || classroom?.name || '-',
      ...subjVals,
      avg
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  const range2 = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  for (let r = 1; r <= range2.e.r; r++) {
    for (let c = 5; c <= 5 + mappedDefs.length; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (ws[addr] && ws[addr].t === 'n') {
        ws[addr].z = '0.00';
      }
    }
  }
  ws['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 15 },
    { wch: 30 },
    { wch: 14 },
    ...mappedDefs.map(() => ({ wch: 24 })),
    { wch: 14 }
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `Input_Nilai_Sm_${semNum}`);
  const classTag = (classroom?.name || 'Semua_Kelas').replace(/\s+/g, '_');
  XLSX.writeFile(wb, `Nilai_Semester_${semNum}_${classTag}.xlsx`);
};

export const parseSemesterMatrixExcelFile = async (
  file: File,
  students: Student[],
  subjects: Subject[]
): Promise<ParseUsScoresResult> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        const sheetName =
          workbook.SheetNames.find((n) => n.toLowerCase().includes('input_nilai')) ||
          workbook.SheetNames[0];
        if (!sheetName) {
          reject(new Error('File Excel kosong.'));
          return;
        }
        const matrix = XLSX.utils.sheet_to_json<any[]>(workbook.Sheets[sheetName], {
          header: 1,
          defval: ''
        });

        let headerRowIdx = -1;
        for (let r = 0; r < Math.min(15, matrix.length); r++) {
          const cells = (matrix[r] || []).map((c) => String(c || '').trim().toUpperCase());
          if (cells.includes('NAMA_SISWA') || cells.includes('NISN')) {
            headerRowIdx = r;
            break;
          }
        }
        if (headerRowIdx === -1) {
          reject(new Error('Kolom header NAMA_SISWA / NISN tidak ditemukan. Gunakan template resmi Ekspor Excel.'));
          return;
        }

        const headers = (matrix[headerRowIdx] || []).map((c) => String(c || '').trim());
        const nisIdx = headers.findIndex((h) => h.toUpperCase() === 'NIS');
        const nisnIdx = headers.findIndex((h) => h.toUpperCase() === 'NISN');
        const nameIdx = headers.findIndex((h) => h.toUpperCase() === 'NAMA_SISWA');

        const mappedDefs = OFFICIAL_TRANSCRIPT_SUBJECT_DEFS.map((def) => {
          const matched = resolveSubjectForTranscriptDef(def, subjects);
          return {
            def,
            subjectId: matched?.id || def.subjectId,
            code: (matched?.code || '').toLowerCase()
          };
        });

        const colToSubjectId = new Map<number, string>();
        headers.forEach((h, cIdx) => {
          if ([nisIdx, nisnIdx, nameIdx].includes(cIdx)) return;
          const upper = h.toUpperCase();
          if (upper === 'NO' || upper === 'ROMBEL' || upper === 'KELAS' || upper.startsWith('RERATA')) return;
          const codeMatch = h.match(/^\[([^\]]+)\]/);
          const extractedCode = codeMatch ? codeMatch[1].trim().toLowerCase() : '';
          const lower = h.toLowerCase();

          const found = mappedDefs.find((m) => {
            if (extractedCode && m.code && m.code === extractedCode) return true;
            if (m.code && lower === m.code) return true;
            if (lower.includes(m.def.label.toLowerCase())) return true;
            return m.def.matchKeywords.some((kw) => lower.includes(kw));
          });
          if (found) {
            colToSubjectId.set(cIdx, found.subjectId);
          }
        });

        if (colToSubjectId.size === 0) {
          reject(new Error('Tidak ada kolom mata pelajaran yang dikenali pada file Excel.'));
          return;
        }

        const byNisn = new Map<string, Student>();
        const byNis = new Map<string, Student>();
        const byName = new Map<string, Student>();
        students.forEach((s) => {
          if (s.nisn) byNisn.set(s.nisn.trim(), s);
          if (s.nis) byNis.set(s.nis.trim(), s);
          byName.set(s.name.trim().toLowerCase(), s);
        });

        const updates: Record<string, Record<string, number>> = {};
        const errors: string[] = [];
        let matchedStudentCount = 0;
        let updatedCellCount = 0;

        for (let r = headerRowIdx + 1; r < matrix.length; r++) {
          const row = matrix[r] || [];
          const rawNisn = nisnIdx >= 0 ? String(row[nisnIdx] || '').trim() : '';
          const rawNis = nisIdx >= 0 ? String(row[nisIdx] || '').trim() : '';
          const rawName = nameIdx >= 0 ? String(row[nameIdx] || '').trim() : '';
          if (!rawNisn && !rawNis && !rawName) continue;

          const std =
            (rawNisn && byNisn.get(rawNisn)) ||
            (rawNis && byNis.get(rawNis)) ||
            (rawName && byName.get(rawName.toLowerCase()));

          if (!std) {
            errors.push(`Baris ${r + 1}: Siswa "${rawName || rawNisn || rawNis}" tidak ditemukan.`);
            continue;
          }

          matchedStudentCount += 1;
          const studentPatch: Record<string, number> = {};

          colToSubjectId.forEach((subjectId, colIdx) => {
            const parsed = parseDecimalInput(row[colIdx]);
            if (!parsed.valid) {
              errors.push(`Baris ${r + 1} (${std.name}): Nilai "${row[colIdx]}" tidak valid (harus 0-100).`);
              return;
            }
            if (!parsed.empty && parsed.value !== undefined) {
              studentPatch[subjectId] = parsed.value;
              updatedCellCount += 1;
            }
          });

          if (Object.keys(studentPatch).length > 0) {
            updates[std.id] = studentPatch;
          }
        }

        resolve({ updates, matchedStudentCount, updatedCellCount, errors });
      } catch (err: any) {
        reject(new Error(`Gagal membaca Excel Nilai Semester: ${err?.message || err}`));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas Excel.'));
    reader.readAsBinaryString(file);
  });
};

// ============================================================================
// 8. SPMB (PENERIMAAN SISWA BARU) EXCEL TEMPLATE, EXPORT & IMPORT
// ============================================================================

const SPMB_TEXT_COLUMN_KEYS = new Set([
  'NISN',
  'NIS',
  'NIK',
  'TANGGAL_LAHIR',
  'TELP_RUMAH',
  'NO_HP_ORANGTUA',
  'NO_HP_WALI',
  'TANGGAL_DITERIMA',
  'ANGKATAN'
]);

const forceWorksheetTextColumns = (
  worksheet: XLSX.WorkSheet,
  headerKeys: string[],
  textKeys: Set<string>
) => {
  const ref = worksheet['!ref'];
  if (!ref) return;
  const range = XLSX.utils.decode_range(ref);
  const targetColIndices = new Set<number>();
  headerKeys.forEach((key, cIdx) => {
    if (textKeys.has(key)) targetColIndices.add(cIdx);
  });
  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    targetColIndices.forEach((c) => {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = worksheet[addr];
      if (cell && cell.v !== undefined && cell.v !== null && String(cell.v) !== '') {
        cell.t = 's';
        cell.v = String(cell.v);
        cell.z = '@';
      }
    });
  }
};

export const exportSpmbStudentsToExcel = (
  students: Student[],
  classrooms: Classroom[],
  entryYear: string = SPMB_DEFAULT_ENTRY_YEAR,
  filename?: string
) => {
  const classObjMap = new Map(classrooms.map((c) => [c.id, c]));

  const rows = students.map((s, idx) => {
    const cls = classObjMap.get(s.classId);
    const rombelLabel = isStudentUnplotted(s)
      ? UNPLOTTED_CLASS_LABEL
      : cls
      ? formatGrade7ShortLabel(cls)
      : s.classId;

    return {
      NO: idx + 1,
      NISN: s.nisn || '',
      NIS: s.nis || '',
      NIK: s.nik || '',
      NAMA_LENGKAP: s.name || '',
      JK: s.gender || 'L',
      TEMPAT_LAHIR: s.pob || '',
      TANGGAL_LAHIR: formatDisplayDate(s.dob),
      BB_KG: s.bodyWeight ?? '',
      TB_CM: s.bodyHeight ?? '',
      AGAMA: s.religion || 'Islam',
      STATUS_KELUARGA: s.familyStatus || '',
      ANAK_KE: s.childOrder ?? '',
      ALAMAT_TINGGAL: s.address || '',
      TELP_RUMAH: s.homePhone || '',
      NAMA_AYAH: s.fatherName === '-' ? '' : s.fatherName || '',
      PEKERJAAN_AYAH: s.fatherJob === '-' ? '' : s.fatherJob || '',
      NAMA_IBU: s.motherName === '-' ? '' : s.motherName || '',
      PEKERJAAN_IBU: s.motherJob === '-' ? '' : s.motherJob || '',
      ALAMAT_ORANGTUA: s.parentAddress || '',
      NO_HP_ORANGTUA: s.parentPhone === '-' ? '' : s.parentPhone || '',
      NAMA_WALI: s.guardianName || '',
      PEKERJAAN_WALI: s.guardianJob || '',
      NO_HP_WALI: s.guardianPhone || '',
      ALAMAT_WALI: s.guardianAddress || '',
      ASAL_SEKOLAH: s.previousSchool || '',
      NILAI_MASUK:
        typeof s.admissionScore === 'number' && Number.isFinite(s.admissionScore) ? s.admissionScore : '',
      TANGGAL_DITERIMA: s.acceptedDate || '',
      ANGKATAN: s.entryYear || entryYear,
      ROMBEL: rombelLabel,
      KETERANGAN: s.notes || ''
    };
  });

  const headers = [
    'NO',
    'NISN',
    'NIS',
    'NIK',
    'NAMA_LENGKAP',
    'JK',
    'TEMPAT_LAHIR',
    'TANGGAL_LAHIR',
    'BB_KG',
    'TB_CM',
    'AGAMA',
    'STATUS_KELUARGA',
    'ANAK_KE',
    'ALAMAT_TINGGAL',
    'TELP_RUMAH',
    'NAMA_AYAH',
    'PEKERJAAN_AYAH',
    'NAMA_IBU',
    'PEKERJAAN_IBU',
    'ALAMAT_ORANGTUA',
    'NO_HP_ORANGTUA',
    'NAMA_WALI',
    'PEKERJAAN_WALI',
    'NO_HP_WALI',
    'ALAMAT_WALI',
    'ASAL_SEKOLAH',
    'NILAI_MASUK',
    'TANGGAL_DITERIMA',
    'ANGKATAN',
    'ROMBEL',
    'KETERANGAN'
  ];

  const worksheet = XLSX.utils.json_to_sheet(rows, { header: headers });
  forceWorksheetTextColumns(worksheet, headers, SPMB_TEXT_COLUMN_KEYS);
  worksheet['!cols'] = [
    { wch: 5 },
    { wch: 14 },
    { wch: 10 },
    { wch: 19 },
    { wch: 28 },
    { wch: 5 },
    { wch: 18 },
    { wch: 14 },
    { wch: 8 },
    { wch: 8 },
    { wch: 10 },
    { wch: 16 },
    { wch: 9 },
    { wch: 32 },
    { wch: 14 },
    { wch: 22 },
    { wch: 18 },
    { wch: 22 },
    { wch: 18 },
    { wch: 28 },
    { wch: 16 },
    { wch: 20 },
    { wch: 16 },
    { wch: 16 },
    { wch: 26 },
    { wch: 28 },
    { wch: 12 },
    { wch: 16 },
    { wch: 10 },
    { wch: 14 },
    { wch: 24 }
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, `Data_SPMB_${entryYear}`);
  XLSX.writeFile(
    workbook,
    filename || `Data_Pendaftar_SPMB_${entryYear}_SMPN1Rangsang.xlsx`
  );
};

export const downloadSpmbImportTemplate = (
  classrooms: Classroom[] = [],
  entryYear: string = SPMB_DEFAULT_ENTRY_YEAR
) => {
  const targetRooms = resolveGrade7TargetClassrooms(classrooms);
  const roomHint =
    targetRooms.length > 0
      ? targetRooms.map((c) => formatGrade7ShortLabel(c)).join(' / ')
      : 'VII-1 / VII-2 / VII-3';

  const headers = [
    'NISN',
    'NIS',
    'NIK',
    'NAMA_LENGKAP',
    'JK',
    'TEMPAT_LAHIR',
    'TANGGAL_LAHIR',
    'BB_KG',
    'TB_CM',
    'AGAMA',
    'STATUS_KELUARGA',
    'ANAK_KE',
    'ALAMAT_TINGGAL',
    'TELP_RUMAH',
    'NAMA_AYAH',
    'PEKERJAAN_AYAH',
    'NAMA_IBU',
    'PEKERJAAN_IBU',
    'ALAMAT_ORANGTUA',
    'NO_HP_ORANGTUA',
    'NAMA_WALI',
    'PEKERJAAN_WALI',
    'NO_HP_WALI',
    'ALAMAT_WALI',
    'ASAL_SEKOLAH',
    'NILAI_MASUK',
    'TANGGAL_DITERIMA',
    'ANGKATAN',
    'ROMBEL',
    'KETERANGAN'
  ];

  const sampleRows = [
    {
      NISN: '0145678901',
      NIS: '27001',
      NIK: '1410011507140001',
      NAMA_LENGKAP: 'AHMAD FAUZI',
      JK: 'L',
      TEMPAT_LAHIR: 'Tanjung Samak',
      TANGGAL_LAHIR: '15-07-2014',
      BB_KG: '40',
      TB_CM: '146',
      AGAMA: 'Islam',
      STATUS_KELUARGA: 'Anak Kandung',
      ANAK_KE: '1',
      ALAMAT_TINGGAL: 'Jl. Pelabuhan RT 01 RW 02, Tanjung Samak',
      TELP_RUMAH: '',
      NAMA_AYAH: 'Baharudin',
      PEKERJAAN_AYAH: 'Nelayan',
      NAMA_IBU: 'Siti Rahmah',
      PEKERJAAN_IBU: 'Ibu Rumah Tangga',
      ALAMAT_ORANGTUA: 'Jl. Pelabuhan RT 01 RW 02, Tanjung Samak',
      NO_HP_ORANGTUA: '081277001122',
      NAMA_WALI: '',
      PEKERJAAN_WALI: '',
      NO_HP_WALI: '',
      ALAMAT_WALI: '',
      ASAL_SEKOLAH: 'SD Negeri 01 Tanjung Samak',
      NILAI_MASUK: 86.5,
      TANGGAL_DITERIMA: `12 Juli ${entryYear}`,
      ANGKATAN: entryYear,
      ROMBEL: UNPLOTTED_CLASS_LABEL,
      KETERANGAN: 'Jalur Zonasi'
    },
    {
      NISN: '0145678902',
      NIS: '27002',
      NIK: '1410015208140002',
      NAMA_LENGKAP: 'SITI AISYAH',
      JK: 'P',
      TEMPAT_LAHIR: 'Tanjung Samak',
      TANGGAL_LAHIR: '12-08-2014',
      BB_KG: '38',
      TB_CM: '144',
      AGAMA: 'Islam',
      STATUS_KELUARGA: 'Anak Kandung',
      ANAK_KE: '2',
      ALAMAT_TINGGAL: 'Jl. Merdeka, Kec. Rangsang',
      TELP_RUMAH: '',
      NAMA_AYAH: 'Zulkifli',
      PEKERJAAN_AYAH: 'Wiraswasta',
      NAMA_IBU: 'Aminah',
      PEKERJAAN_IBU: 'Pedagang',
      ALAMAT_ORANGTUA: 'Jl. Merdeka, Kec. Rangsang',
      NO_HP_ORANGTUA: '081377003344',
      NAMA_WALI: '',
      PEKERJAAN_WALI: '',
      NO_HP_WALI: '',
      ALAMAT_WALI: '',
      ASAL_SEKOLAH: 'MI Muhammadiyah Rangsang',
      NILAI_MASUK: 89.25,
      TANGGAL_DITERIMA: `12 Juli ${entryYear}`,
      ANGKATAN: entryYear,
      ROMBEL: UNPLOTTED_CLASS_LABEL,
      KETERANGAN: 'Jalur Prestasi'
    }
  ];

  const wsTemplate = XLSX.utils.json_to_sheet(sampleRows, { header: headers });
  forceWorksheetTextColumns(wsTemplate, headers, SPMB_TEXT_COLUMN_KEYS);
  wsTemplate['!cols'] = [
    { wch: 14 },
    { wch: 10 },
    { wch: 19 },
    { wch: 28 },
    { wch: 5 },
    { wch: 18 },
    { wch: 14 },
    { wch: 8 },
    { wch: 8 },
    { wch: 10 },
    { wch: 16 },
    { wch: 9 },
    { wch: 32 },
    { wch: 14 },
    { wch: 22 },
    { wch: 18 },
    { wch: 22 },
    { wch: 18 },
    { wch: 28 },
    { wch: 16 },
    { wch: 20 },
    { wch: 16 },
    { wch: 16 },
    { wch: 26 },
    { wch: 28 },
    { wch: 12 },
    { wch: 16 },
    { wch: 10 },
    { wch: 14 },
    { wch: 24 }
  ];

  const guideAoa: any[][] = [
    [`PETUNJUK PENGISIAN TEMPLATE EXCEL PENDAFTAR SPMB ${entryYear}`],
    [],
    ['KOLOM', 'WAJIB?', 'FORMAT / CONTOH & PENJELASAN'],
    ['NISN', 'Wajib', '10 digit angka (contoh: 0145678901). Format sel sudah Text agar angka 0 di depan tidak hilang.'],
    ['NIS', 'Opsional', 'NIS lokal sekolah. Jika dikosongkan, otomatis diisi 5 digit terakhir NISN.'],
    ['NIK', 'Opsional', '16 digit angka sesuai KK/Akta. Pastikan format sel tetap Text (jangan sampai berubah menjadi E+15).'],
    ['NAMA_LENGKAP', 'Wajib', 'Nama lengkap calon siswa (otomatis disimpan huruf kapital sesuai Buku Induk).'],
    ['JK', 'Wajib', 'Isi L (Laki-laki) atau P (Perempuan). Default jika kosong: L.'],
    ['TANGGAL_LAHIR', 'Disarankan', 'Format DD-MM-YYYY (contoh: 15-07-2014).'],
    ['AGAMA', 'Opsional', 'Islam / Kristen / Katolik / Hindu / Buddha / Konghucu (default: Islam).'],
    ['ASAL_SEKOLAH', 'Disarankan', 'Nama SD / MI asal (contoh: SD Negeri 01 Tanjung Samak).'],
    ['NILAI_MASUK', 'Opsional', 'Angka nilai seleksi/zonasi (0-100, contoh: 86.5). Dipakai bila membagi kelas berdasarkan nilai.'],
    ['ANGKATAN', 'Opsional', `Tahun masuk siswa baru (default otomatis: ${entryYear}).`],
    ['ROMBEL', 'Opsional', `Kosongkan atau isi "${UNPLOTTED_CLASS_LABEL}" agar bisa dibagi rata otomatis di aplikasi, atau isi langsung: ${roomHint}.`]
  ];
  const wsGuide = XLSX.utils.aoa_to_sheet(guideAoa);
  wsGuide['!cols'] = [{ wch: 20 }, { wch: 12 }, { wch: 82 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, wsTemplate, `Template_SPMB_${entryYear}`);
  XLSX.utils.book_append_sheet(workbook, wsGuide, 'Petunjuk_Pengisian');
  XLSX.writeFile(workbook, `Template_SPMB_${entryYear}_SMPN1Rangsang.xlsx`);
};

export interface ParsedSpmbStudentEntry {
  rowNum: number;
  student: Student;
  updatePatch: Partial<Student>;
}

export interface ParseSpmbResult {
  entries: ParsedSpmbStudentEntry[];
  errors: string[];
  warnings: string[];
  totalRows: number;
}

const normalizeExcelRowKeys = (rawRow: Record<string, any>): Record<string, any> => {
  const normalized: Record<string, any> = {};
  Object.entries(rawRow || {}).forEach(([k, v]) => {
    const cleanKey = String(k || '').trim();
    if (!cleanKey) return;
    normalized[cleanKey] = v;
    const upperUnderscore = cleanKey.toUpperCase().replace(/\s+/g, '_');
    if (!(upperUnderscore in normalized)) {
      normalized[upperUnderscore] = v;
    }
  });
  return normalized;
};

const VALID_RELIGIONS: Student['religion'][] = [
  'Islam',
  'Kristen',
  'Katolik',
  'Hindu',
  'Buddha',
  'Konghucu'
];

const normalizeReligionValue = (raw: string): { value: Student['religion']; valid: boolean } => {
  const clean = raw.trim().toLowerCase();
  if (!clean) return { value: 'Islam', valid: true };
  const exact = VALID_RELIGIONS.find((r) => r.toLowerCase() === clean);
  if (exact) return { value: exact, valid: true };
  if (clean.includes('kristen') || clean.includes('protestan')) return { value: 'Kristen', valid: true };
  if (clean.includes('katolik')) return { value: 'Katolik', valid: true };
  if (clean.includes('budha') || clean.includes('buddha')) return { value: 'Buddha', valid: true };
  if (clean.includes('konghu')) return { value: 'Konghucu', valid: true };
  if (clean.includes('hindu')) return { value: 'Hindu', valid: true };
  if (clean.includes('islam')) return { value: 'Islam', valid: true };
  return { value: 'Islam', valid: false };
};

export const parseSpmbStudentRows = (
  rawRows: Record<string, any>[],
  classrooms: Classroom[],
  defaultEntryYear: string = SPMB_DEFAULT_ENTRY_YEAR
): ParseSpmbResult => {
  const classNameToIdMap = new Map<string, string>();
  classrooms.forEach((c) => {
    const lowerName = c.name.toLowerCase().trim();
    classNameToIdMap.set(lowerName, c.id);
    classNameToIdMap.set(c.id.toLowerCase().trim(), c.id);

    const shortNoPrefix = lowerName.replace('kelas', '').trim();
    if (shortNoPrefix) {
      classNameToIdMap.set(shortNoPrefix, c.id);
      classNameToIdMap.set(shortNoPrefix.replace('.', '-'), c.id);
      classNameToIdMap.set(shortNoPrefix.replace('-', '.'), c.id);
    }

    const gradeShort = formatGrade7ShortLabel(c).toLowerCase().trim();
    if (gradeShort) {
      classNameToIdMap.set(gradeShort, c.id);
      classNameToIdMap.set(gradeShort.replace('-', '.'), c.id);
    }

    const sectionPart = lowerName.split(/[.\-]/).pop()?.trim();
    if (sectionPart) {
      classNameToIdMap.set(`${c.gradeLevel}.${sectionPart}`, c.id);
      classNameToIdMap.set(`${c.gradeLevel}-${sectionPart}`, c.id);
    }
  });

  const entries: ParsedSpmbStudentEntry[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const seenNisnInFile = new Map<string, { name: string; rowNum: number }>();
  let totalRows = 0;

  rawRows.forEach((rawRow, idx) => {
    const row = normalizeExcelRowKeys(rawRow);
    const hasAnyValue = Object.entries(row).some(([k, v]) => {
      if (k.toUpperCase() === 'NO') return false;
      return v !== undefined && v !== null && String(v).trim() !== '';
    });
    if (!hasAnyValue) return;

    totalRows += 1;
    const rowNum = idx + 2; // header at row 1
    const nisn = pickRowText(row, ['NISN', 'nisn']).replace(/^'+/, '').replace(/\s+/g, '');
    const rawName = pickRowText(row, ['NAMA_LENGKAP', 'NAMA_SISWA', 'NAMA', 'nama', 'Nama']);

    if (!rawName) {
      errors.push(`Baris ${rowNum}: Nama lengkap calon siswa kosong.`);
      return;
    }

    const upperName = rawName.toUpperCase();
    const rowLabel = upperName;

    if (!nisn || !/^\d{8,12}$/.test(nisn)) {
      errors.push(`Baris ${rowNum} (${rowLabel}): Format NISN "${nisn}" tidak valid (harus 10 digit angka).`);
      return;
    }

    if (nisn.length !== 10) {
      warnings.push(`Baris ${rowNum} (${rowLabel}): Panjang NISN "${nisn}" bukan 10 digit (${nisn.length} digit).`);
    }

    const dupInFile = seenNisnInFile.get(nisn);
    if (dupInFile) {
      errors.push(
        `Baris ${rowNum} (${rowLabel}): NISN ganda "${nisn}" di dalam file Excel (sama dengan baris ${dupInFile.rowNum} - ${dupInFile.name}).`
      );
      return;
    }
    seenNisnInFile.set(nisn, { name: rowLabel, rowNum });

    const rawNik = pickRowRaw(row, ['NIK', 'nik', 'NO_NIK']);
    const nikResult = normalizeNikInput(rawNik);
    if (nikResult.warning) {
      warnings.push(`Baris ${rowNum} (${rowLabel}): ${nikResult.warning}`);
    }

    const rawDobInput =
      row.TANGGAL_LAHIR ??
      row.tanggal_lahir ??
      row['Tanggal Lahir'] ??
      row.TGL_LAHIR ??
      row.tgl_lahir;
    const normalizedDob = normalizeDateToIso(rawDobInput);
    const rawDobText = rawDobInput !== undefined && rawDobInput !== null ? String(rawDobInput).trim() : '';

    if (!normalizedDob) {
      warnings.push(
        rawDobText
          ? `Baris ${rowNum} (${rowLabel}): Tanggal lahir "${rawDobText}" tidak sesuai format DD-MM-YYYY.`
          : `Baris ${rowNum} (${rowLabel}): Tanggal lahir belum diisi (format DD-MM-YYYY).`
      );
    }

    const rawJk = pickRowText(row, ['JK', 'jk', 'JENIS_KELAMIN', 'Jenis Kelamin']).toUpperCase();
    const gender: 'L' | 'P' = rawJk.startsWith('P') ? 'P' : 'L';

    const rawReligion = pickRowText(row, ['AGAMA', 'agama', 'Agama']);
    const relRes = normalizeReligionValue(rawReligion);
    if (rawReligion && !relRes.valid) {
      warnings.push(`Baris ${rowNum} (${rowLabel}): Agama "${rawReligion}" tidak dikenal, diset default ke Islam.`);
    }

    const rawClassInput = pickRowText(row, ['ROMBEL', 'KELAS', 'rombel', 'kelas', 'PENEMPATAN_ROMBEL']);
    const lowerClass = rawClassInput.toLowerCase().trim();
    let matchedClassId = '';
    if (
      lowerClass &&
      lowerClass !== 'belum diplot' &&
      lowerClass !== 'belum-diplot' &&
      lowerClass !== 'unassigned' &&
      lowerClass !== '-'
    ) {
      const foundId =
        classNameToIdMap.get(lowerClass) ||
        classNameToIdMap.get(lowerClass.replace('kelas', '').trim());
      if (foundId) {
        matchedClassId = foundId;
      } else {
        warnings.push(
          `Baris ${rowNum} (${rowLabel}): Rombel "${rawClassInput}" tidak dikenali, diset ke ${UNPLOTTED_CLASS_LABEL}.`
        );
      }
    }

    const rawAdmissionScore = pickRowText(row, ['NILAI_MASUK', 'nilai_masuk', 'NILAI_SELEKSI', 'SKOR_SPMB']);
    let admissionScore: number | undefined;
    if (rawAdmissionScore) {
      const parsedScore = parseFloat(rawAdmissionScore.replace(',', '.'));
      if (Number.isFinite(parsedScore)) {
        admissionScore = parsedScore;
      } else {
        warnings.push(
          `Baris ${rowNum} (${rowLabel}): Nilai masuk "${rawAdmissionScore}" bukan angka valid dan dilewati.`
        );
      }
    }

    const rawNis = pickRowText(row, ['NIS', 'nis']).replace(/^'+/, '');
    const rawPob = pickRowText(row, ['TEMPAT_LAHIR', 'tempat_lahir', 'Tempat Lahir']);
    const rawBodyWeight = pickRowText(row, ['BB_KG', 'BB', 'BERAT_BADAN', 'berat_badan']);
    const rawBodyHeight = pickRowText(row, ['TB_CM', 'TB', 'TINGGI_BADAN', 'tinggi_badan']);
    const rawFamilyStatus = pickRowText(row, ['STATUS_KELUARGA', 'STATUS_DLM_KELUARGA', 'status_keluarga']);
    const rawChildOrder = pickRowText(row, ['ANAK_KE', 'anak_ke', 'Anak Ke-']);
    const rawAddress = pickRowText(row, ['ALAMAT_TINGGAL', 'ALAMAT', 'alamat', 'Alamat']);
    const rawHomePhone = pickRowText(row, ['TELP_RUMAH', 'NO_TELP_RUMAH', 'telp_rumah']).replace(/^'+/, '');
    const rawFatherName = pickRowText(row, ['NAMA_AYAH', 'ayah', 'Nama Ayah']);
    const rawFatherJob = pickRowText(row, ['PEKERJAAN_AYAH', 'pekerjaan_ayah', 'Pekerjaan Ayah']);
    const rawMotherName = pickRowText(row, ['NAMA_IBU', 'ibu', 'Nama Ibu']);
    const rawMotherJob = pickRowText(row, ['PEKERJAAN_IBU', 'pekerjaan_ibu', 'Pekerjaan Ibu']);
    const rawParentAddress = pickRowText(row, ['ALAMAT_ORANGTUA', 'alamat_orangtua']);
    const rawParentPhone = pickRowText(row, ['NO_HP_ORANGTUA', 'NO_HP', 'no_hp', 'No HP']).replace(/^'+/, '');
    const rawGuardianName = pickRowText(row, ['NAMA_WALI', 'nama_wali', 'Nama Wali']);
    const rawGuardianJob = pickRowText(row, ['PEKERJAAN_WALI', 'pekerjaan_wali', 'Pekerjaan Wali']);
    const rawGuardianPhone = pickRowText(row, ['NO_HP_WALI', 'no_hp_wali', 'No HP Wali']).replace(/^'+/, '');
    const rawGuardianAddress = pickRowText(row, ['ALAMAT_WALI', 'alamat_wali', 'Alamat Wali']);
    const rawPreviousSchool = pickRowText(row, ['ASAL_SEKOLAH', 'SEKOLAH_ASAL', 'asal_sekolah', 'Asal Sekolah']);
    const rawAcceptedDate = pickRowText(row, ['TANGGAL_DITERIMA', 'TGL_DITERIMA', 'TANGGAL_MASUK', 'Tanggal Diterima']);
    const rawEntryYear = pickRowText(row, ['ANGKATAN', 'TAHUN_MASUK', 'angkatan']).replace(/^'+/, '');
    const rawNotes = pickRowText(row, ['KETERANGAN', 'CATATAN', 'keterangan']);

    const student: Student = {
      id: `std-spmb-${Date.now()}-${idx}`,
      nisn,
      nis: rawNis || nisn.slice(-5),
      nik: nikResult.value,
      name: upperName,
      gender,
      pob: rawPob || 'Tanjung Samak',
      dob: normalizedDob || rawDobText || '',
      religion: relRes.value,
      bodyWeight: rawBodyWeight,
      bodyHeight: rawBodyHeight,
      familyStatus: rawFamilyStatus || 'Anak Kandung',
      childOrder: rawChildOrder,
      homePhone: rawHomePhone,
      address: rawAddress || 'Kec. Rangsang, Kab. Kepulauan Meranti',
      fatherName: rawFatherName || '-',
      fatherJob: rawFatherJob || '-',
      motherName: rawMotherName || '-',
      motherJob: rawMotherJob || '-',
      parentPhone: rawParentPhone || '-',
      parentAddress: rawParentAddress,
      guardianName: rawGuardianName,
      guardianJob: rawGuardianJob,
      guardianPhone: rawGuardianPhone,
      guardianAddress: rawGuardianAddress,
      previousSchool: rawPreviousSchool,
      acceptedClass: 'VII',
      acceptedDate: rawAcceptedDate,
      entryYear: rawEntryYear || defaultEntryYear,
      gradeLevel: 'VII',
      admissionScore,
      diplomaNumber: DEFAULT_DIPLOMA_NUMBER,
      notes: rawNotes,
      classId: matchedClassId,
      status: 'Aktif'
    };

    // Only include explicitly provided non-empty fields in updatePatch so existing data is never overwritten by defaults
    const updatePatch: Partial<Student> = {
      nisn,
      name: upperName
    };
    if (rawNis) updatePatch.nis = rawNis;
    if (nikResult.value) updatePatch.nik = nikResult.value;
    if (rawJk) updatePatch.gender = gender;
    if (rawPob) updatePatch.pob = rawPob;
    if (normalizedDob) updatePatch.dob = normalizedDob;
    if (rawReligion && relRes.valid) updatePatch.religion = relRes.value;
    if (rawBodyWeight) updatePatch.bodyWeight = rawBodyWeight;
    if (rawBodyHeight) updatePatch.bodyHeight = rawBodyHeight;
    if (rawFamilyStatus) updatePatch.familyStatus = rawFamilyStatus;
    if (rawChildOrder) updatePatch.childOrder = rawChildOrder;
    if (rawHomePhone) updatePatch.homePhone = rawHomePhone;
    if (rawAddress) updatePatch.address = rawAddress;
    if (rawFatherName && rawFatherName !== '-') updatePatch.fatherName = rawFatherName;
    if (rawFatherJob && rawFatherJob !== '-') updatePatch.fatherJob = rawFatherJob;
    if (rawMotherName && rawMotherName !== '-') updatePatch.motherName = rawMotherName;
    if (rawMotherJob && rawMotherJob !== '-') updatePatch.motherJob = rawMotherJob;
    if (rawParentPhone && rawParentPhone !== '-') updatePatch.parentPhone = rawParentPhone;
    if (rawParentAddress && rawParentAddress !== '-') updatePatch.parentAddress = rawParentAddress;
    if (rawGuardianName && rawGuardianName !== '-') updatePatch.guardianName = rawGuardianName;
    if (rawGuardianJob && rawGuardianJob !== '-') updatePatch.guardianJob = rawGuardianJob;
    if (rawGuardianPhone && rawGuardianPhone !== '-') updatePatch.guardianPhone = rawGuardianPhone;
    if (rawGuardianAddress && rawGuardianAddress !== '-') updatePatch.guardianAddress = rawGuardianAddress;
    if (rawPreviousSchool && rawPreviousSchool !== '-') updatePatch.previousSchool = rawPreviousSchool;
    if (rawAcceptedDate && rawAcceptedDate !== '-') updatePatch.acceptedDate = rawAcceptedDate;
    if (rawEntryYear) updatePatch.entryYear = rawEntryYear;
    if (admissionScore !== undefined) updatePatch.admissionScore = admissionScore;
    if (rawNotes && rawNotes !== '-') updatePatch.notes = rawNotes;
    if (matchedClassId) updatePatch.classId = matchedClassId;

    entries.push({ rowNum, student, updatePatch });
  });

  return {
    entries,
    errors,
    warnings,
    totalRows
  };
};

export const parseSpmbStudentExcelFile = async (
  file: File,
  classrooms: Classroom[],
  defaultEntryYear: string = SPMB_DEFAULT_ENTRY_YEAR
): Promise<ParseSpmbResult> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const buffer = e.target?.result;
        const workbook = XLSX.read(buffer, { type: 'binary' });
        if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
          reject(new Error('File Excel kosong atau tidak memiliki sheet yang valid.'));
          return;
        }
        const preferredSheetName =
          workbook.SheetNames.find(
            (name) =>
              name.toLowerCase().startsWith('template_spmb') ||
              name.toLowerCase().startsWith('data_spmb')
          ) ||
          workbook.SheetNames.find((name) => name.toLowerCase() !== 'petunjuk_pengisian') ||
          workbook.SheetNames[0];

        const sheet = workbook.Sheets[preferredSheetName];
        const rows: Record<string, any>[] = XLSX.utils.sheet_to_json(sheet);
        resolve(parseSpmbStudentRows(rows, classrooms, defaultEntryYear));
      } catch (err: any) {
        reject(new Error(`Gagal membaca file Excel SPMB: ${err?.message || err}`));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membuka file Excel.'));
    reader.readAsBinaryString(file);
  });
};




