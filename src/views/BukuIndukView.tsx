import React, { useState, useMemo } from 'react';
import {
  Student,
  Classroom,
  Subject,
  AssessmentScore,
  Attendance,
  Extracurricular,
  StudentExtracurricular,
  HomeroomNote,
  SchoolProfile,
  User,
  StudentMutation,
  StudentAchievement,
  KokurikulerProject
} from '../types/erapor';
import {
  BookOpen,
  Search,
  Printer,
  Download,
  Users,
  ChevronRight,
  Loader2,
  FileText
} from 'lucide-react';
import { sortClassrooms } from '../utils/classroomSort';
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
import { getElectiveHistoryRows } from '../utils/electiveSubjectHelper';
import {
  computeStudentTranscript,
  formatIndonesianTitleDate,
  formatTranscriptDecimal
} from '../utils/transcriptHelper';
import { MerantiLogo } from '../components/common/MerantiLogo';
import { TutWuriHandayaniLogo } from '../components/common/TutWuriHandayaniLogo';
import {
  BukuIndukPaperSize,
  generateBatchBukuIndukPDF,
  generateBukuIndukPDF
} from '../services/pdfService';

interface BukuIndukViewProps {
  school: SchoolProfile;
  students: Student[];
  classrooms: Classroom[];
  subjects: Subject[];
  scores: AssessmentScore[];
  attendanceList: Attendance[];
  extracurriculars: Extracurricular[];
  studentExtracurriculars: StudentExtracurricular[];
  homeroomNotes: HomeroomNote[];
  studentMutations?: StudentMutation[];
  studentAchievements?: StudentAchievement[];
  kokurikulerProjects?: KokurikulerProject[];
  currentUser: User;
}

const safeVal = (v?: string | number | null): string => {
  if (v === null || v === undefined) return '-';
  const s = String(v).trim();
  return s ? s : '-';
};

interface BukuIndukSheetPairProps {
  student: Student;
  school: SchoolProfile;
  classrooms: Classroom[];
  subjects: Subject[];
  scores: AssessmentScore[];
  attendanceList: Attendance[];
  extracurriculars: Extracurricular[];
  studentExtracurriculars: StudentExtracurricular[];
  homeroomNotes: HomeroomNote[];
  studentMutations: StudentMutation[];
  studentAchievements: StudentAchievement[];
  paperSize: BukuIndukPaperSize;
  isLastStudent: boolean;
}

const BukuIndukSheetPair: React.FC<BukuIndukSheetPairProps> = ({
  student,
  school,
  classrooms,
  subjects,
  scores,
  attendanceList,
  extracurriculars,
  studentExtracurriculars,
  homeroomNotes,
  studentMutations,
  studentAchievements,
  paperSize,
  isLastStudent
}) => {
  const studentClass = classrooms.find((c) => c.id === student.classId);
  const entryYear = resolveStudentEntryYear(student, studentClass, school);
  const acceptedClass = resolveStudentAcceptedClass(student, studentClass);
  const acceptedDate = resolveStudentAcceptedDate(student, studentClass, school);
  const diplomaNumber = resolveStudentDiplomaNumber(student, school) || DEFAULT_DIPLOMA_NUMBER;
  const graduationDate = resolveStudentGraduationDate(student, school);
  const mutation = studentMutations.find((m) => m.studentId === student.id);
  const exitDate = resolveStudentExitDate(student, mutation, school);
  const ageLabel = formatStudentAge(student.dob);
  const bbLabel = formatPhysicalMeasure(student.bodyWeight, 'kg');
  const tbLabel = formatPhysicalMeasure(student.bodyHeight, 'cm');

  const studentAtt = attendanceList.filter((a) => a.studentId === student.id);
  const studentNotes = homeroomNotes.filter((n) => n.studentId === student.id);
  const studentEks = studentExtracurriculars.filter((se) => se.studentId === student.id);
  const studentAchs = studentAchievements.filter((sa) => sa.studentId === student.id);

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

  const electiveRows = getElectiveHistoryRows({ student, subjects, scores, classrooms });

  const signPlace = school.transcriptSignPlace || school.reportPlace || 'Tanjungsamak';
  const signDate = formatIndonesianTitleDate(
    student.graduationDate || school.graduationDate || school.reportDate,
    '2 Juni 2026'
  );
  const headmasterName =
    school.transcriptHeadmasterName || school.headmasterName || 'KAMARUDDIN, S.Pd';
  const headmasterNip =
    school.transcriptHeadmasterNip || school.headmasterNip || '197104241997081001';

  const sheetWidthClass = paperSize === 'f4' ? 'max-w-[812px]' : 'max-w-[794px]';

  return (
    <div className="space-y-6 print:space-y-0">
      {/* ==================== HALAMAN 1: IDENTITAS, KELUARGA & RIWAYAT ==================== */}
      <article
        className={`buku-induk-paper-light buku-induk-sheet buku-induk-page-break mx-auto ${sheetWidthClass} bg-white text-slate-900 border border-slate-300 shadow-sm rounded-sm px-8 py-8 sm:px-10 sm:py-9 space-y-5 flex flex-col justify-between print:px-0 print:py-0`}
        style={{ minHeight: paperSize === 'f4' ? '1060px' : '980px' }}
      >
        <div className="space-y-4">
          {/* Kop Surat Resmi */}
          <div className="flex items-center justify-between gap-3 pb-3 border-b-[3px] border-double border-slate-900">
            <div className="w-16 h-16 shrink-0 flex items-center justify-center">
              <MerantiLogo customSrc={school.schoolLogo} className="w-14 h-16" />
            </div>
            <div className="flex-1 text-center leading-tight">
              <div className="text-[11px] font-bold tracking-wide text-slate-800 font-serif uppercase">
                Pemerintah Kabupaten Kepulauan Meranti
              </div>
              <div className="text-xs font-bold text-slate-900 font-serif uppercase mt-0.5">
                Dinas Pendidikan dan Kebudayaan
              </div>
              <div className="text-lg font-black text-black font-serif uppercase tracking-tight mt-0.5">
                {school.name || 'SMP NEGERI 1 RANGSANG'}
              </div>
              <div className="text-[10px] text-slate-700 font-serif mt-1">
                {school.address || 'Jl. Pelajar Desa Tanjungsamak'}, Kec. {school.kecamatan || 'Rangsang'}, Kab. {school.kabupaten || 'Kepulauan Meranti'} – {school.provinsi || 'Riau'}
              </div>
              <div className="text-[9.5px] text-slate-600 font-serif tabular-nums">
                NSS: {school.nss || '20.1.09.12.03.001'} · NIS: {school.nisCode || '20103001'} · NPSN: {school.npsn || '10400880'} · Akreditasi: {school.accreditation || 'A'}
              </div>
            </div>
            <div className="w-16 h-16 shrink-0 flex items-center justify-center">
              <TutWuriHandayaniLogo className="w-14 h-14" />
            </div>
          </div>

          {/* Judul Dokumen */}
          <div className="text-center pt-1 pb-1">
            <h2 className="text-[15px] font-bold tracking-wide text-black uppercase border-b border-slate-900 inline-block pb-0.5">
              Buku Induk Register Peserta Didik
            </h2>
            <div className="text-[11px] text-slate-600 mt-1.5 tabular-nums flex flex-wrap items-center justify-center gap-x-2">
              <span>NIS: <strong className="text-black font-mono">{safeVal(student.nis)}</strong></span>
              <span aria-hidden="true">·</span>
              <span>NISN: <strong className="text-black font-mono">{safeVal(student.nisn)}</strong></span>
              <span aria-hidden="true">·</span>
              <span>
                Kelas:{' '}
                <strong className="text-black">
                  {studentClass?.name || (isStudentUnplotted(student) ? `${UNPLOTTED_CLASS_LABEL}${student.gradeLevel ? ` (${student.gradeLevel})` : ''}` : '-')}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>Angkatan: <strong className="text-black">{entryYear}</strong></span>
            </div>
          </div>

          {/* Section A: Identitas Peserta Didik + Pas Foto 3x4 */}
          <section className="space-y-2">
            <div className="bg-slate-100 border border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-900 tracking-wide uppercase">
              A. Keterangan Tentang Diri Peserta Didik
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-5 items-start">
              <div className="flex-1 w-full text-[11.5px]">
                <table className="w-full border-collapse">
                  <tbody>
                    {[
                      ['1. Nama Lengkap', (student.name || '-').toUpperCase(), true],
                      ['2. NIS / NISN', `${safeVal(student.nis)} / ${safeVal(student.nisn)}`, true],
                      ['3. NIK', safeVal(student.nik), false],
                      ['4. Jenis Kelamin', student.gender === 'P' ? 'Perempuan' : 'Laki-laki', false],
                      ['5. Tempat, Tanggal Lahir', `${safeVal(student.pob)}, ${formatDisplayDate(student.dob)}`, false],
                      ['6. Umur (Otomatis)', ageLabel, false],
                      ['7. Agama', safeVal(student.religion), false],
                      ['8. Berat / Tinggi Badan', `BB: ${bbLabel}  ·  TB: ${tbLabel}`, false],
                      ['9. Status dalam Keluarga', safeVal(student.familyStatus), false],
                      ['10. Anak Ke-', safeVal(student.childOrder), false],
                      ['11. Alamat Tempat Tinggal', safeVal(student.address), false],
                      ['12. No. Telepon Rumah', safeVal(student.homePhone), false]
                    ].map(([label, value, isBold]) => (
                      <tr key={label as string} className="border-b border-slate-200">
                        <td className="py-1.5 pr-2 text-slate-600 w-[170px] align-top">{label as string}</td>
                        <td className="py-1.5 px-1.5 text-slate-500 w-3 align-top">:</td>
                        <td className={`py-1.5 text-black align-top tabular-nums ${isBold ? 'font-bold' : 'font-medium'}`}>
                          {value as string}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pas Foto 3x4 */}
              <div className="w-[96px] h-[128px] border border-slate-500 bg-slate-50 shrink-0 flex items-center justify-center overflow-hidden self-center sm:self-start mt-1">
                {student.photoUrl ? (
                  <img
                    src={student.photoUrl}
                    alt={`Pas foto ${student.name}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center text-[10px] text-slate-500 leading-snug px-2">
                    <div className="font-semibold">Pas Foto</div>
                    <div>3 × 4 cm</div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Section B: Keterangan Orang Tua / Wali */}
          <section className="space-y-2">
            <div className="bg-slate-100 border border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-900 tracking-wide uppercase">
              B. Keterangan Orang Tua / Wali Peserta Didik
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 text-[11.5px]">
              {[
                ['Nama Ayah', safeVal(student.fatherName), true],
                ['Pekerjaan Ayah', safeVal(student.fatherJob), false],
                ['Nama Ibu', safeVal(student.motherName), true],
                ['Pekerjaan Ibu', safeVal(student.motherJob), false],
                ['No. HP Orang Tua', safeVal(student.parentPhone), false],
                ['Alamat Orang Tua', safeVal(student.parentAddress || student.address), false],
                ['Nama Wali', safeVal(student.guardianName), false],
                ['Pekerjaan Wali', safeVal(student.guardianJob), false],
                ['No. HP Wali', safeVal(student.guardianPhone), false],
                ['Alamat Wali', safeVal(student.guardianAddress), false]
              ].map(([label, value, isBold]) => (
                <div key={label as string} className="flex border-b border-slate-200 py-1.5 gap-1.5">
                  <span className="text-slate-600 w-[112px] shrink-0">{label as string}</span>
                  <span className="text-slate-500">:</span>
                  <span className={`text-black flex-1 break-words tabular-nums ${isBold ? 'font-bold' : 'font-medium'}`}>
                    {value as string}
                  </span>
                </div>
              ))}
            </div>
            {student.notes && student.notes.trim() && (
              <div className="pt-1 text-[11px] text-slate-700">
                <span className="font-semibold text-slate-800">Keterangan Singkat:</span> {student.notes.trim()}
              </div>
            )}
          </section>

          {/* Section C: Riwayat Masuk, Mutasi & Kelulusan */}
          <section className="space-y-2">
            <div className="bg-slate-100 border border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-900 tracking-wide uppercase">
              C. Riwayat Masuk, Mutasi &amp; Kelulusan
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 text-[11.5px]">
              {[
                ['Asal Sekolah', safeVal(student.previousSchool)],
                ['Kelas Awal Masuk', safeVal(acceptedClass)],
                ['Tanggal Diterima', safeVal(acceptedDate)],
                ['Angkatan / Th. Masuk', entryYear],
                ['Status Peserta Didik', safeVal(student.status)],
                ['Tgl. Keluar / Mutasi', exitDate],
                ['Nomor Ijazah', diplomaNumber],
                ['Tanggal Kelulusan', graduationDate]
              ].map(([label, value]) => (
                <div key={label} className="flex border-b border-slate-200 py-1.5 gap-1.5">
                  <span className="text-slate-600 w-[124px] shrink-0">{label}</span>
                  <span className="text-slate-500">:</span>
                  <span className="text-black font-semibold flex-1 break-words tabular-nums">
                    {value}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Section D: Rekap Kehadiran */}
          <section className="space-y-2">
            <div className="bg-slate-100 border border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-900 tracking-wide uppercase">
              D. Rekapitulasi Kehadiran Peserta Didik
            </div>
            <table className="w-full text-[11px] border-collapse border border-slate-300">
              <thead className="bg-slate-50 text-slate-900">
                <tr>
                  <th className="border border-slate-300 px-2.5 py-1.5 text-left font-bold">Tahun Pelajaran / Semester</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-center font-bold w-20">Sakit</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-center font-bold w-20">Izin</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-center font-bold w-24">Tanpa Ket.</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-center font-bold w-20">Total</th>
                </tr>
              </thead>
              <tbody>
                {studentAtt.length > 0 ? (
                  studentAtt.slice(0, 6).map((att) => (
                    <tr key={att.id}>
                      <td className="border border-slate-300 px-2.5 py-1 text-slate-900">
                        {att.academicYear} ({att.semester})
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">{att.sakit ?? 0} hari</td>
                      <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">{att.izin ?? 0} hari</td>
                      <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">{att.alpa ?? 0} hari</td>
                      <td className="border border-slate-300 px-2 py-1 text-center font-bold tabular-nums">
                        {(att.sakit ?? 0) + (att.izin ?? 0) + (att.alpa ?? 0)} hari
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="border border-slate-300 px-2.5 py-2 text-slate-500 italic text-center">
                      Belum ada catatan ketidakhadiran (Nihil).
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>

          {/* Section E: Ekstrakurikuler, Prestasi & Catatan */}
          <section className="space-y-2">
            <div className="bg-slate-100 border border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-900 tracking-wide uppercase">
              E. Ekstrakurikuler, Prestasi &amp; Catatan Keputusan
            </div>
            <div className="border border-slate-300 divide-y divide-slate-200 text-[11px]">
              {mutation && (
                <div className="px-3 py-1.5 flex flex-col sm:flex-row sm:gap-3">
                  <span className="font-bold text-slate-800 sm:w-44 shrink-0">Riwayat Mutasi</span>
                  <span className="text-black">
                    {mutation.type === 'masuk' ? 'Pindah Masuk' : 'Pindah Keluar'} ({formatDisplayDate(mutation.date)}) — {mutation.reason || '-'}
                  </span>
                </div>
              )}
              {studentNotes.slice(0, 4).map((n) => (
                <div key={n.id} className="px-3 py-1.5 flex flex-col sm:flex-row sm:gap-3">
                  <span className="font-bold text-slate-800 sm:w-44 shrink-0">
                    Keputusan {n.academicYear} ({n.semester})
                  </span>
                  <span className="text-black">
                    {n.promotionDecision || 'Naik Kelas'}
                    {n.growthNote ? ` · ${n.growthNote}` : ''}
                  </span>
                </div>
              ))}
              {studentEks.slice(0, 4).map((se) => {
                const ek = extracurriculars.find((e) => e.id === se.extracurricularId);
                return (
                  <div key={se.id} className="px-3 py-1.5 flex flex-col sm:flex-row sm:gap-3">
                    <span className="font-bold text-slate-800 sm:w-44 shrink-0">
                      Ekstrakurikuler ({se.semester})
                    </span>
                    <span className="text-black">
                      {ek?.name || 'Kegiatan Ekstrakurikuler'} — Predikat: <strong>{se.predicate}</strong>
                    </span>
                  </div>
                );
              })}
              {studentAchs.slice(0, 3).map((ach) => (
                <div key={ach.id} className="px-3 py-1.5 flex flex-col sm:flex-row sm:gap-3">
                  <span className="font-bold text-slate-800 sm:w-44 shrink-0">
                    Prestasi ({ach.year})
                  </span>
                  <span className="text-black">
                    {ach.title} — {ach.rank} (Tingkat {ach.level})
                  </span>
                </div>
              ))}
              {!mutation && studentNotes.length === 0 && studentEks.length === 0 && studentAchs.length === 0 && (
                <div className="px-3 py-2 text-slate-500 italic text-center">
                  Belum ada catatan ekstrakurikuler, prestasi, atau mutasi khusus.
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Footer Halaman 1 */}
        <div className="pt-3 mt-4 border-t border-slate-300 flex items-center justify-between text-[10px] text-slate-600 tabular-nums">
          <span>Buku Induk Peserta Didik · {school.name || 'SMP Negeri 1 Rangsang'}</span>
          <span>Halaman 1 dari 2 · NISN {safeVal(student.nisn)}</span>
        </div>
      </article>

      {/* ==================== HALAMAN 2: MATRIKS NILAI S1–S6 & PENGESAHAN ==================== */}
      <article
        className={`buku-induk-paper-light buku-induk-sheet ${!isLastStudent ? 'buku-induk-page-break' : ''} mx-auto ${sheetWidthClass} bg-white text-slate-900 border border-slate-300 shadow-sm rounded-sm px-8 py-8 sm:px-10 sm:py-9 space-y-5 flex flex-col justify-between print:px-0 print:py-0`}
        style={{ minHeight: paperSize === 'f4' ? '1060px' : '980px' }}
      >
        <div className="space-y-4">
          {/* Kop Ringkas */}
          <div className="flex items-end justify-between pb-2.5 border-b-[3px] border-double border-slate-900 gap-4">
            <div>
              <div className="text-sm font-black uppercase text-black font-serif tracking-tight">
                {school.name || 'SMP NEGERI 1 RANGSANG'}
              </div>
              <div className="text-[10.5px] text-slate-600 font-serif">
                NPSN {school.npsn || '10400880'} · Buku Induk Register Peserta Didik — Matriks Capaian Nilai S1–S6
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[11px] font-bold text-black tabular-nums">Angkatan {entryYear}</div>
              <div className="text-[10px] text-slate-600">Lembar 2 / 2</div>
            </div>
          </div>

          {/* Identitas Singkat Siswa */}
          <div className="bg-slate-50 border border-slate-200 px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
            <div className="flex gap-1.5">
              <span className="text-slate-600 w-28 shrink-0">Nama Lengkap</span>
              <span className="text-slate-500">:</span>
              <span className="font-bold uppercase text-black">{student.name || '-'}</span>
            </div>
            <div className="flex gap-1.5">
              <span className="text-slate-600 w-24 shrink-0">Kelas</span>
              <span className="text-slate-500">:</span>
              <span className="font-bold text-black">
                {studentClass?.name || (isStudentUnplotted(student) ? UNPLOTTED_CLASS_LABEL : '-')}
              </span>
            </div>
            <div className="flex gap-1.5">
              <span className="text-slate-600 w-28 shrink-0">NIS / NISN</span>
              <span className="text-slate-500">:</span>
              <span className="font-bold font-mono tabular-nums text-black">
                {safeVal(student.nis)} / {safeVal(student.nisn)}
              </span>
            </div>
            <div className="flex gap-1.5">
              <span className="text-slate-600 w-24 shrink-0">Angkatan</span>
              <span className="text-slate-500">:</span>
              <span className="font-bold tabular-nums text-black">{entryYear}</span>
            </div>
          </div>

          {/* Matriks Nilai 11 Mata Pelajaran */}
          <section className="space-y-2">
            <div className="bg-slate-100 border border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-900 tracking-wide uppercase">
              F. Matriks Nilai Rapor Semester 1 s.d. Semester 6 (11 Mata Pelajaran)
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[11.5px] border-collapse border border-slate-700 text-black">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-700 px-2 py-2 text-center font-bold w-9">No.</th>
                    <th className="border border-slate-700 px-2.5 py-2 text-left font-bold">Mata Pelajaran</th>
                    <th className="border border-slate-700 px-1.5 py-2 text-center font-bold w-12 leading-tight">
                      Sm 1<div className="text-[9px] font-normal text-slate-600">(VII/1)</div>
                    </th>
                    <th className="border border-slate-700 px-1.5 py-2 text-center font-bold w-12 leading-tight">
                      Sm 2<div className="text-[9px] font-normal text-slate-600">(VII/2)</div>
                    </th>
                    <th className="border border-slate-700 px-1.5 py-2 text-center font-bold w-12 leading-tight">
                      Sm 3<div className="text-[9px] font-normal text-slate-600">(VIII/1)</div>
                    </th>
                    <th className="border border-slate-700 px-1.5 py-2 text-center font-bold w-12 leading-tight">
                      Sm 4<div className="text-[9px] font-normal text-slate-600">(VIII/2)</div>
                    </th>
                    <th className="border border-slate-700 px-1.5 py-2 text-center font-bold w-12 leading-tight">
                      Sm 5<div className="text-[9px] font-normal text-slate-600">(IX/1)</div>
                    </th>
                    <th className="border border-slate-700 px-1.5 py-2 text-center font-bold w-12 leading-tight">
                      Sm 6<div className="text-[9px] font-normal text-slate-600">(IX/2)</div>
                    </th>
                    <th className="border border-slate-700 px-2 py-2 text-center font-bold w-16 bg-slate-200/70 leading-tight">
                      Rata-Rata
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {computation.rows
                    .filter((r) => !r.isMuatanLokalParent)
                    .map((row) => (
                      <tr key={row.no}>
                        <td className="border border-slate-700 px-2 py-2 text-center tabular-nums">{row.no}.</td>
                        <td className="border border-slate-700 px-2.5 py-2">{row.label}</td>
                        {row.semScores.map((val, idx) => (
                          <td key={idx} className="border border-slate-700 px-1.5 py-2 text-center tabular-nums">
                            {val !== null && val !== undefined ? formatTranscriptDecimal(val) : '-'}
                          </td>
                        ))}
                        <td className="border border-slate-700 px-2 py-2 text-center font-bold bg-slate-50 tabular-nums">
                          {row.s16Average !== null ? formatTranscriptDecimal(row.s16Average) : '-'}
                        </td>
                      </tr>
                    ))}

                  {/* Baris 11: Muatan Lokal */}
                  <tr>
                    <td rowSpan={4} className="border border-slate-700 px-2 py-2 text-center align-top tabular-nums">
                      11.
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5 font-bold">Muatan Lokal</td>
                    <td className="border border-slate-700 px-1.5 py-1.5 text-center" />
                    <td className="border border-slate-700 px-1.5 py-1.5 text-center" />
                    <td className="border border-slate-700 px-1.5 py-1.5 text-center" />
                    <td className="border border-slate-700 px-1.5 py-1.5 text-center" />
                    <td className="border border-slate-700 px-1.5 py-1.5 text-center" />
                    <td className="border border-slate-700 px-1.5 py-1.5 text-center" />
                    <td className="border border-slate-700 px-2 py-1.5 text-center bg-slate-50" />
                  </tr>
                  <tr>
                    <td className="border border-slate-700 px-2.5 py-1.5 pl-5">a. {ml1Label}</td>
                    {(mlRow?.semScores || [null, null, null, null, null, null]).map((val, idx) => (
                      <td key={idx} className="border border-slate-700 px-1.5 py-1.5 text-center tabular-nums">
                        {val !== null && val !== undefined ? formatTranscriptDecimal(val) : '-'}
                      </td>
                    ))}
                    <td className="border border-slate-700 px-2 py-1.5 text-center font-bold bg-slate-50 tabular-nums">
                      {mlRow?.s16Average !== null && mlRow?.s16Average !== undefined
                        ? formatTranscriptDecimal(mlRow.s16Average)
                        : '-'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 px-2.5 py-1.5 pl-5 text-slate-600">b. {ml2Label}</td>
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <td key={idx} className="border border-slate-700 px-1.5 py-1.5 text-center text-slate-400">-</td>
                    ))}
                    <td className="border border-slate-700 px-2 py-1.5 text-center text-slate-400 bg-slate-50">-</td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 px-2.5 py-1.5 pl-5 text-slate-600">c. {ml3Label}</td>
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <td key={idx} className="border border-slate-700 px-1.5 py-1.5 text-center text-slate-400">-</td>
                    ))}
                    <td className="border border-slate-700 px-2 py-1.5 text-center text-slate-400 bg-slate-50">-</td>
                  </tr>

                  {/* Summary Totals */}
                  <tr className="bg-slate-100 font-bold">
                    <td colSpan={2} className="border border-slate-700 px-2.5 py-2 text-center tracking-wide">
                      JUMLAH NILAI
                    </td>
                    {semSums.map((sum, idx) => (
                      <td key={idx} className="border border-slate-700 px-1.5 py-2 text-center tabular-nums">
                        {sum !== null ? formatTranscriptDecimal(sum) : '-'}
                      </td>
                    ))}
                    <td className="border border-slate-700 px-2 py-2 text-center bg-slate-200 tabular-nums">
                      {avgColSum !== null ? formatTranscriptDecimal(avgColSum) : '-'}
                    </td>
                  </tr>
                  <tr className="bg-slate-100 font-bold">
                    <td colSpan={2} className="border border-slate-700 px-2.5 py-2 text-center tracking-wide">
                      RATA-RATA NILAI
                    </td>
                    {semAvgs.map((avg, idx) => (
                      <td key={idx} className="border border-slate-700 px-1.5 py-2 text-center tabular-nums">
                        {avg !== null ? formatTranscriptDecimal(avg) : '-'}
                      </td>
                    ))}
                    <td className="border border-slate-700 px-2 py-2 text-center bg-slate-200 tabular-nums">
                      {avgColMean !== null ? formatTranscriptDecimal(avgColMean) : '-'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <p className="text-[10.5px] text-slate-600 italic">
              Catatan: Rata-rata Nilai dihitung dari Jumlah Nilai dibagi 11 mata pelajaran (format 2 desimal).
            </p>
          </section>

          {/* Optional Elective Subjects */}
          {electiveRows.length > 0 && (
            <section className="space-y-1.5 pt-1">
              <div className="bg-slate-50 border border-slate-300 px-3 py-1 text-[10.5px] font-bold text-slate-800 uppercase">
                Mata Pelajaran Pilihan (Tambahan Sekolah · Di luar rata-rata 11 mapel)
              </div>
              <table className="w-full text-[10.5px] border-collapse border border-slate-300 text-black">
                <thead className="bg-slate-50 font-bold">
                  <tr>
                    <th className="border border-slate-300 px-2.5 py-1 text-left">Mata Pelajaran</th>
                    <th className="border border-slate-300 px-2 py-1 text-center w-28">Tahun Pelajaran</th>
                    <th className="border border-slate-300 px-2 py-1 text-center w-20">Semester</th>
                    <th className="border border-slate-300 px-2 py-1 text-center w-20">Kelas</th>
                    <th className="border border-slate-300 px-2 py-1 text-center w-20">Nilai Akhir</th>
                  </tr>
                </thead>
                <tbody>
                  {electiveRows.map((row) => (
                    <tr key={row.scoreId}>
                      <td className="border border-slate-300 px-2.5 py-1 font-medium">{row.subjectName}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">{row.academicYear}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center">{row.semester}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center">{row.className}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center font-bold tabular-nums">
                        {formatTranscriptDecimal(row.finalScore)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>

        {/* Bottom signature block + footer */}
        <div className="space-y-6 pt-8">
          <div className="flex justify-end pr-4">
            <div className="w-64 text-center text-xs text-black font-serif leading-relaxed">
              <div>{signPlace}, {signDate}</div>
              <div className="font-bold">Kepala {school.name || 'SMP Negeri 1 Rangsang'},</div>
              <div className="h-20" />
              <div className="font-bold underline text-[13px]">{headmasterName}</div>
              <div className="text-[11px] tabular-nums">NIP. {headmasterNip}</div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-300 flex items-center justify-between text-[10px] text-slate-600 tabular-nums">
            <span>Buku Induk Peserta Didik · {school.name || 'SMP Negeri 1 Rangsang'}</span>
            <span>Halaman 2 dari 2 · NISN {safeVal(student.nisn)}</span>
          </div>
        </div>
      </article>
    </div>
  );
};

export const BukuIndukView: React.FC<BukuIndukViewProps> = ({
  school,
  students,
  classrooms,
  subjects,
  scores,
  attendanceList,
  extracurriculars,
  studentExtracurriculars,
  homeroomNotes,
  studentMutations = [],
  studentAchievements = []
}) => {
  const [search, setSearch] = useState('');
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedYearJoined, setSelectedYearJoined] = useState<string>('all');
  const [paperSize, setPaperSize] = useState<BukuIndukPaperSize>('a4');
  const [activeStudentId, setActiveStudentId] = useState<string | null>(() => students[0]?.id || null);
  const [isBatchPrintMode, setIsBatchPrintMode] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const sortedClassrooms = useMemo(() => sortClassrooms(classrooms), [classrooms]);
  const classroomMap = useMemo(() => new Map(classrooms.map((c) => [c.id, c])), [classrooms]);

  const availableYearsJoined = useMemo(() => {
    const setYears = new Set<string>();
    students.forEach((s) => {
      const cls = classroomMap.get(s.classId);
      setYears.add(resolveStudentEntryYear(s, cls, school));
    });
    return Array.from(setYears).sort().reverse();
  }, [students, classroomMap, school]);

  const filteredStudents = useMemo(() => {
    return sortStudentsAlphabetically(
      students.filter((std) => {
        const q = search.toLowerCase();
        const matchesSearch =
          std.name.toLowerCase().includes(q) ||
          std.nisn.includes(search) ||
          std.nis.includes(search);

        const matchesClass =
          selectedClass === 'all'
            ? true
            : selectedClass === '__unplotted__'
            ? isStudentUnplotted(std)
            : std.classId === selectedClass;
        const matchesStatus = selectedStatus === 'all' || std.status === selectedStatus;
        const joinYear = resolveStudentEntryYear(std, classroomMap.get(std.classId), school);
        const matchesYear = selectedYearJoined === 'all' || joinYear === selectedYearJoined;
        return matchesSearch && matchesClass && matchesStatus && matchesYear;
      })
    );
  }, [students, search, selectedClass, selectedStatus, selectedYearJoined, classroomMap, school]);

  const activeStudent = useMemo(() => {
    return students.find((s) => s.id === activeStudentId) || null;
  }, [students, activeStudentId]);

  const handleDownloadSinglePdf = async () => {
    if (!activeStudent || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await generateBukuIndukPDF({
        school,
        student: activeStudent,
        classrooms,
        subjects,
        scores,
        attendanceList,
        extracurriculars,
        studentExtracurriculars,
        homeroomNotes,
        studentMutations,
        studentAchievements,
        paperSize
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadBatchPdf = async () => {
    if (filteredStudents.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const clsName =
        selectedClass !== 'all' ? classroomMap.get(selectedClass)?.name || selectedClass : 'Semua_Rombel';
      await generateBatchBukuIndukPDF(filteredStudents, {
        school,
        classrooms,
        subjects,
        scores,
        attendanceList,
        extracurriculars,
        studentExtracurriculars,
        homeroomNotes,
        studentMutations,
        studentAchievements,
        paperSize,
        label: clsName
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const printPageSizeCss = paperSize === 'f4' ? '215mm 330mm' : 'A4 portrait';

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Dynamic @page size matching A4 / F4 toggle */}
      <style>{`@media print { @page { size: ${printPageSizeCss}; margin: 12mm; } }`}</style>

      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200 print:hidden">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-blue-600" />
            Buku Induk Register Peserta Didik
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Format arsip resmi 2 halaman portrait per siswa (Halaman 1: Identitas &amp; Riwayat · Halaman 2: Matriks Nilai S1–S6 &amp; Pengesahan).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Paper size segmented control */}
          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200"
            role="group"
            aria-label="Ukuran Kertas"
          >
            <button
              type="button"
              onClick={() => setPaperSize('a4')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                paperSize === 'a4'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              A4
            </button>
            <button
              type="button"
              onClick={() => setPaperSize('f4')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                paperSize === 'f4'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              F4 / Folio
            </button>
          </div>

          {!isBatchPrintMode && activeStudent && (
            <>
              <button
                type="button"
                onClick={handleDownloadSinglePdf}
                disabled={isExportingPdf}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isExportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                Unduh PDF (2 Hal)
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Cetak
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              const next = !isBatchPrintMode;
              setIsBatchPrintMode(next);
              if (!next && !activeStudentId && filteredStudents[0]) {
                setActiveStudentId(filteredStudents[0].id);
              }
            }}
            className={`px-3.5 py-2 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer border ${
              isBatchPrintMode
                ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Users className="w-4 h-4" />
            {isBatchPrintMode ? 'Mode Satuan' : 'Mode Kolektif'}
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap gap-3 items-center justify-between print:hidden">
        <div className="flex flex-wrap items-center gap-3 text-xs flex-1">
          <div className="relative min-w-[220px] flex-1 sm:flex-none">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, NISN, atau NIS..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Rombel:</span>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-medium bg-white text-slate-800"
            >
              <option value="all">Semua ({students.length})</option>
              <option value="__unplotted__">{UNPLOTTED_CLASS_LABEL}</option>
              {sortedClassrooms.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Status:</span>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-medium bg-white text-slate-800"
            >
              <option value="all">Semua</option>
              <option value="Aktif">Aktif</option>
              <option value="Lulus">Lulus</option>
              <option value="Mutasi">Mutasi</option>
              <option value="Keluar">Keluar</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Angkatan:</span>
            <select
              value={selectedYearJoined}
              onChange={(e) => setSelectedYearJoined(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-medium bg-white text-slate-800"
            >
              <option value="all">Semua</option>
              {availableYearsJoined.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="text-xs text-slate-500 font-medium tabular-nums">
          {filteredStudents.length} siswa
        </div>
      </div>

      {/* Main Content */}
      {!isBatchPrintMode ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start print:block">
          {/* Left Student List */}
          <aside className="xl:col-span-4 bg-white rounded-xl border border-slate-200 overflow-hidden print:hidden xl:sticky xl:top-20">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Daftar Peserta Didik</span>
              <span className="text-[11px] text-slate-500">Pilih untuk pratinjau</span>
            </div>

            <div className="max-h-[calc(100vh-240px)] overflow-y-auto divide-y divide-slate-100">
              {filteredStudents.map((std, idx) => {
                const cls = classroomMap.get(std.classId);
                const isSelected = activeStudentId === std.id;
                const entryYear = resolveStudentEntryYear(std, cls, school);

                return (
                  <button
                    type="button"
                    key={std.id}
                    onClick={() => setActiveStudentId(std.id)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-2 transition cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50 text-slate-900'
                        : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                          isSelected
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{std.name}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums truncate">
                          {cls?.name || (isStudentUnplotted(std) ? UNPLOTTED_CLASS_LABEL : '-')} · {std.nisn} · Angk. {entryYear} · {std.status}
                        </div>
                      </div>
                    </div>

                    <ChevronRight
                      className={`w-4 h-4 shrink-0 ${
                        isSelected ? 'text-blue-600' : 'text-slate-300'
                      }`}
                    />
                  </button>
                );
              })}

              {filteredStudents.length === 0 && (
                <div className="p-8 text-center text-slate-400 text-xs">
                  Tidak ada peserta didik yang cocok dengan filter.
                </div>
              )}
            </div>
          </aside>

          {/* Right Paper Preview Workspace (Forced Light Mode) */}
          <div className="xl:col-span-8 print:w-full">
            {activeStudent ? (
              <div className="buku-induk-print-root bg-slate-100 border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4 print:bg-transparent print:border-none print:p-0 print:rounded-none">
                <div className="flex items-center justify-between text-xs text-slate-600 px-1 print:hidden">
                  <div className="flex items-center gap-1.5 font-medium">
                    <FileText className="w-3.5 h-3.5 text-slate-500" />
                    <span>Pratinjau 2 Halaman Portrait ({paperSize.toUpperCase()}) · Mode Kertas Terang</span>
                  </div>
                  <span className="tabular-nums text-slate-500">
                    {activeStudent.name}
                  </span>
                </div>

                <BukuIndukSheetPair
                  student={activeStudent}
                  school={school}
                  classrooms={classrooms}
                  subjects={subjects}
                  scores={scores}
                  attendanceList={attendanceList}
                  extracurriculars={extracurriculars}
                  studentExtracurriculars={studentExtracurriculars}
                  homeroomNotes={homeroomNotes}
                  studentMutations={studentMutations}
                  studentAchievements={studentAchievements}
                  paperSize={paperSize}
                  isLastStudent={true}
                />
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 p-14 text-center space-y-3">
                <div className="w-14 h-14 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                  <BookOpen className="w-7 h-7" />
                </div>
                <h3 className="text-base font-bold text-slate-800">Pilih Peserta Didik</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                  Pilih salah satu siswa dari daftar di sebelah kiri untuk menampilkan 2 halaman Buku Induk siap cetak dan unduh PDF.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Mode Kolektif Rombel / Angkatan */
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs print:hidden">
            <div className="text-slate-700">
              <strong className="text-slate-900">Mode Cetak Kolektif:</strong>{' '}
              <span className="tabular-nums">{filteredStudents.length} siswa</span> × 2 halaman portrait ({filteredStudents.length * 2} halaman total, ukuran {paperSize.toUpperCase()}).
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadBatchPdf}
                disabled={isExportingPdf || filteredStudents.length === 0}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                {isExportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                Unduh PDF Kolektif ({filteredStudents.length})
              </button>
              <button
                type="button"
                onClick={handlePrint}
                disabled={filteredStudents.length === 0}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Cetak Semua
              </button>
            </div>
          </div>

          <div className="buku-induk-print-root bg-slate-100 border border-slate-200 rounded-xl p-4 sm:p-6 space-y-10 print:bg-transparent print:border-none print:p-0 print:space-y-0">
            {filteredStudents.map((std, idx) => (
              <BukuIndukSheetPair
                key={std.id}
                student={std}
                school={school}
                classrooms={classrooms}
                subjects={subjects}
                scores={scores}
                attendanceList={attendanceList}
                extracurriculars={extracurriculars}
                studentExtracurriculars={studentExtracurriculars}
                homeroomNotes={homeroomNotes}
                studentMutations={studentMutations}
                studentAchievements={studentAchievements}
                paperSize={paperSize}
                isLastStudent={idx === filteredStudents.length - 1}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
