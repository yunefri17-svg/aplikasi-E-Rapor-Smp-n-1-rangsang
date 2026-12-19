import React, { useMemo, useRef, useState } from 'react';
import { Student, Teacher, Classroom, Subject, AssessmentScore, User } from '../types/erapor';
import {
  ArrowUpDown,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Check,
  RefreshCw,
  Info,
  UserPlus,
  UserCheck
} from 'lucide-react';
import {
  downloadStudentImportTemplate,
  parseStudentExcelFile,
  exportStudentsToExcel,
  ParseStudentResult
} from '../services/excelService';
import {
  findDuplicateNisnStudent,
  mergeStudentUpdateFromImport,
  StudentFieldChange,
  StudentImportUpdateScope
} from '../utils/dataValidationHelper';
import { isStudentUnplotted, UNPLOTTED_CLASS_LABEL } from '../utils/studentPlacementHelper';

type ImportMode = 'add' | 'update';

interface UpdatePreviewRow {
  existing: Student;
  classLabel: string;
  updated: Student;
  changes: StudentFieldChange[];
  warnings: string[];
}

interface ImporEksporDapodikViewProps {
  students: Student[];
  teachers: Teacher[];
  classrooms: Classroom[];
  subjects: Subject[];
  scores: AssessmentScore[];
  onImportStudents: (newStudents: Student[]) => void;
  onUpdateExistingStudents?: (updatedStudents: Student[], scopeLabel?: string) => void;
  currentUser: User;
}

export const ImporEksporDapodikView: React.FC<ImporEksporDapodikViewProps> = ({
  students,
  teachers,
  classrooms,
  subjects,
  scores,
  onImportStudents,
  onUpdateExistingStudents,
  currentUser
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>('add');
  const [updateScope, setUpdateScope] = useState<StudentImportUpdateScope>('nik_only');
  const [rawUpdateParse, setRawUpdateParse] = useState<ParseStudentResult | null>(null);
  const [parseResult, setParseResult] = useState<ParseStudentResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [importSuccessText, setImportSuccessText] = useState<string | null>(null);
  const [inlineNotice, setInlineNotice] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [skippedDuplicateMessages, setSkippedDuplicateMessages] = useState<string[]>([]);

  const classMap = useMemo(() => new Map(classrooms.map((c) => [c.id, c.name])), [classrooms]);

  const studentByNisn = useMemo(() => {
    const map = new Map<string, Student>();
    students.forEach((s) => {
      const clean = String(s.nisn || '').replace(/\s+/g, '').trim();
      if (clean) map.set(clean, s);
    });
    return map;
  }, [students]);

  const updatePreview = useMemo(() => {
    if (importMode !== 'update' || !rawUpdateParse) return null;
    const toUpdate: UpdatePreviewRow[] = [];
    const unchangedCountRef = { count: 0 };
    const unmatchedMessages: string[] = [];
    const mergeWarnings: string[] = [];

    rawUpdateParse.validStudents.forEach((partial) => {
      const cleanNisn = String(partial.nisn || '').replace(/\s+/g, '').trim();
      const existing = studentByNisn.get(cleanNisn);
      if (!existing) {
        unmatchedMessages.push(
          `NISN ${cleanNisn}${partial.name ? ` (${partial.name})` : ''} tidak ditemukan di Data Siswa — dilewati.`
        );
        return;
      }

      const merged = mergeStudentUpdateFromImport(existing, partial, updateScope);
      if (merged.warnings.length > 0) {
        merged.warnings.forEach((w) => mergeWarnings.push(`${existing.name} (${cleanNisn}): ${w}`));
      }

      if (merged.changes.length === 0) {
        unchangedCountRef.count += 1;
        return;
      }

      toUpdate.push({
        existing,
        classLabel: isStudentUnplotted(existing)
          ? UNPLOTTED_CLASS_LABEL
          : classMap.get(existing.classId) || existing.classId || '-',
        updated: merged.updated,
        changes: merged.changes,
        warnings: merged.warnings
      });
    });

    return {
      toUpdate,
      unchangedCount: unchangedCountRef.count,
      unmatchedMessages,
      mergeWarnings
    };
  }, [importMode, rawUpdateParse, studentByNisn, updateScope, classMap]);

  const resetUploadState = () => {
    setParseResult(null);
    setRawUpdateParse(null);
    setImportSuccessText(null);
    setInlineNotice(null);
    setSkippedDuplicateMessages([]);
    setFileName('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleModeChange = (nextMode: ImportMode) => {
    if (nextMode === importMode) return;
    setImportMode(nextMode);
    resetUploadState();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setIsProcessing(true);
    setParseResult(null);
    setRawUpdateParse(null);
    setImportSuccessText(null);
    setInlineNotice(null);
    setSkippedDuplicateMessages([]);

    try {
      const result = await parseStudentExcelFile(file, classrooms, { mode: importMode });

      if (importMode === 'update') {
        setRawUpdateParse(result);
        return;
      }

      const dupMessages: string[] = [];
      const nonDuplicateStudents: Partial<Student>[] = [];

      result.validStudents.forEach((partial) => {
        const dup = findDuplicateNisnStudent(partial.nisn, students, classrooms);
        if (dup) {
          dupMessages.push(
            `NISN ${partial.nisn} (${partial.name}) sudah terdaftar atas nama ${dup.student.name} (${dup.classLabel}) — dilewati.`
          );
          return;
        }
        nonDuplicateStudents.push(partial);
      });

      setSkippedDuplicateMessages(dupMessages);
      setParseResult({
        ...result,
        validStudents: nonDuplicateStudents
      });
    } catch (err: any) {
      setInlineNotice({
        type: 'error',
        text: `Gagal memproses file: ${err?.message || err}`
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApplyImport = () => {
    if (!parseResult || parseResult.validStudents.length === 0) return;

    const finalNewStudents: Student[] = [];
    const runtimeDups: string[] = [];

    parseResult.validStudents.forEach((partial) => {
      const dup = findDuplicateNisnStudent(partial.nisn, students, classrooms);
      if (dup) {
        runtimeDups.push(
          `NISN ${partial.nisn} (${partial.name}) sudah terdaftar atas nama ${dup.student.name} (${dup.classLabel}).`
        );
        return;
      }
      finalNewStudents.push(partial as Student);
    });

    if (finalNewStudents.length > 0) {
      onImportStudents(finalNewStudents);
    }
    setSkippedDuplicateMessages(runtimeDups);
    setImportSuccessText(`Berhasil mengimpor ${finalNewStudents.length} siswa baru ke database e-Rapor!`);
    setParseResult(null);
  };

  const handleApplyUpdate = () => {
    if (!updatePreview || updatePreview.toUpdate.length === 0) return;
    if (!onUpdateExistingStudents) {
      setInlineNotice({
        type: 'error',
        text: 'Fungsi pembaruan massal belum tersedia.'
      });
      return;
    }

    const updatedList = updatePreview.toUpdate.map((r) => r.updated);
    const scopeLabel = updateScope === 'nik_only' ? 'NIK Siswa' : 'Biodata Siswa';
    onUpdateExistingStudents(updatedList, scopeLabel);

    setImportSuccessText(
      `Berhasil memperbarui ${updatedList.length} siswa (${scopeLabel}) tanpa membuat data ganda! ${
        updatePreview.unchangedCount > 0 ? `${updatePreview.unchangedCount} siswa tanpa perubahan dilewati.` : ''
      }`
    );
    setRawUpdateParse(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const allUpdateWarnings = useMemo(() => {
    if (!rawUpdateParse || !updatePreview) return [];
    // Filter out generic add-mode DOB/parent warnings? Update mode parser doesn't emit them anyway.
    return [...(rawUpdateParse.warnings || []), ...updatePreview.mergeWarnings];
  }, [rawUpdateParse, updatePreview]);

  return (
    <div className="space-y-6 max-w-5xl mx-auto animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <ArrowUpDown className="w-5 h-5 text-blue-600" />
            Integrasi Pertukaran Data Format Dapodik
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Impor dan ekspor data peserta didik, PTK, dan nilai menggunakan format berkas spreadsheet resmi Dapodik Kemendikbud.
          </p>
        </div>
      </div>

      {/* Info notice about Dapodik official offline sync */}
      <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong className="block font-bold text-blue-950">Mekanisme Sinkronisasi Format Dapodik:</strong>
          Untuk mengisi atau memperbarui <strong>NIK</strong> massal dari file hasil ekspor, pilih mode{' '}
          <strong>Perbarui Data Siswa yang Sudah Ada</strong>. Sistem mencocokkan berdasarkan NISN, tidak membuat data ganda, dan tidak menimpa kolom lama yang sudah terisi dengan sel kosong.
        </div>
      </div>

      {/* Action Grid: Impor vs Ekspor */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Card 1: Impor / Perbarui Data Siswa */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <Upload className="w-5 h-5 text-blue-600" />
              Impor Peserta Didik (Excel)
            </div>
            <button
              onClick={downloadStudentImportTemplate}
              className="text-blue-600 hover:text-blue-800 text-xs font-semibold flex items-center gap-1 hover:underline"
              title="Unduh contoh template excel"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Template
            </button>
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => handleModeChange('add')}
              className={`px-3 py-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition ${
                importMode === 'add'
                  ? 'bg-white text-blue-700 shadow-xs border border-blue-200'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>Tambah Siswa Baru</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('update')}
              className={`px-3 py-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition ${
                importMode === 'update'
                  ? 'bg-white text-emerald-700 shadow-xs border border-emerald-200'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Perbarui Data Siswa</span>
            </button>
          </div>

          {importMode === 'update' ? (
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
              <div className="text-[11px] font-bold text-emerald-900">
                Mode: Perbarui Data Siswa yang Sudah Ada (Anti Duplikat)
              </div>
              <p className="text-[11px] text-emerald-800 leading-relaxed">
                Cocokkan berdasarkan <strong>NISN</strong>. Siswa baru tidak akan ditambahkan, dan baris yang tidak berubah dilewati untuk menghemat kuota penyimpanan.
              </p>
              <div className="space-y-1.5 pt-1">
                <label className="flex items-start gap-2 text-[11px] text-slate-800 cursor-pointer">
                  <input
                    type="radio"
                    name="updateScope"
                    checked={updateScope === 'nik_only'}
                    onChange={() => setUpdateScope('nik_only')}
                    className="mt-0.5 accent-emerald-600"
                  />
                  <span>
                    <strong className="font-bold">Perbarui NIK saja</strong> (Disarankan — paling aman untuk pengisian NIK massal dari hasil ekspor)
                  </span>
                </label>
                <label className="flex items-start gap-2 text-[11px] text-slate-800 cursor-pointer">
                  <input
                    type="radio"
                    name="updateScope"
                    checked={updateScope === 'filled_fields'}
                    onChange={() => setUpdateScope('filled_fields')}
                    className="mt-0.5 accent-emerald-600"
                  />
                  <span>
                    <strong className="font-bold">Perbarui semua kolom terisi</strong> (Kolom kosong / "-" tidak akan menghapus data lama)
                  </span>
                </label>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-600 leading-relaxed">
              Unggah file Excel hasil ekspor Dapodik atau gunakan template format resmi. Siswa dengan NISN yang sudah terdaftar otomatis dilewati.
            </p>
          )}

          <div
            className={`border-2 border-dashed rounded-xl p-6 text-center transition ${
              importMode === 'update'
                ? 'border-emerald-300 hover:border-emerald-500 bg-emerald-50/20'
                : 'border-slate-300 hover:border-blue-400 bg-slate-50/50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx, .xls"
              onChange={handleFileChange}
              className="hidden"
              id="studentExcelInput"
            />
            <label
              htmlFor="studentExcelInput"
              className="cursor-pointer flex flex-col items-center justify-center gap-2"
            >
              <FileSpreadsheet
                className={`w-8 h-8 ${importMode === 'update' ? 'text-emerald-600' : 'text-blue-600'}`}
              />
              <span className="text-xs font-bold text-slate-800">
                {fileName ||
                  (importMode === 'update'
                    ? 'Pilih File Excel untuk Pembaruan (.xlsx)'
                    : 'Pilih Berkas Excel (.xlsx)')}
              </span>
              <span className="text-[11px] text-slate-400">
                {importMode === 'update'
                  ? 'Tip: Format kolom NIK sebagai Text di Excel agar 16 digit tidak rusak'
                  : 'Klik untuk menjelajah file dari komputer Anda'}
              </span>
            </label>
          </div>

          {isProcessing && (
            <div className="text-xs text-center text-blue-600 font-semibold flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" />
              {importMode === 'update'
                ? 'Mencocokkan NISN dan menghitung perubahan data...'
                : 'Memvalidasi data dan format NISN...'}
            </div>
          )}

          {inlineNotice && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 font-medium ${
                inlineNotice.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-blue-50 border-blue-200 text-blue-800'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{inlineNotice.text}</span>
            </div>
          )}

          {importSuccessText && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{importSuccessText}</span>
            </div>
          )}

          {/* ADD MODE PREVIEW */}
          {importMode === 'add' && skippedDuplicateMessages.length > 0 && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl max-h-36 overflow-y-auto text-[11px] text-rose-800 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                Deteksi Duplikasi NISN ({skippedDuplicateMessages.length} baris dicegah):
              </div>
              {skippedDuplicateMessages.map((msg, i) => (
                <div key={i}>&bull; {msg}</div>
              ))}
            </div>
          )}

          {importMode === 'add' && parseResult && (
            <div className="space-y-3 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                <span className="text-emerald-700">Siap Impor: {parseResult.validStudents.length} baris</span>
                <span className="text-rose-600">
                  Gagal/Duplikat: {parseResult.errors.length + skippedDuplicateMessages.length} baris
                </span>
              </div>

              {parseResult.errors.length > 0 && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl max-h-32 overflow-y-auto text-[11px] text-rose-800 space-y-1">
                  <div className="font-bold">Laporan Kesalahan Baris:</div>
                  {parseResult.errors.map((err, i) => (
                    <div key={i}>&bull; {err}</div>
                  ))}
                </div>
              )}

              {parseResult.warnings && parseResult.warnings.length > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl max-h-36 overflow-y-auto text-[11px] text-amber-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    Peringatan Konsistensi Identitas ({parseResult.warnings.length}):
                  </div>
                  {parseResult.warnings.map((w, i) => (
                    <div key={i}>&bull; {w}</div>
                  ))}
                </div>
              )}

              {parseResult.validStudents.length > 0 && (
                <button
                  onClick={handleApplyImport}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition"
                >
                  <Check className="w-4 h-4" />
                  Simpan {parseResult.validStudents.length} Siswa ke Database
                </button>
              )}
            </div>
          )}

          {/* UPDATE MODE PREVIEW */}
          {importMode === 'update' && rawUpdateParse && updatePreview && (
            <div className="space-y-3 pt-2">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200">
                  <div className="text-sm font-bold text-emerald-700">{updatePreview.toUpdate.length}</div>
                  <div className="text-[10px] font-semibold text-emerald-800">Akan Diperbarui</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-sm font-bold text-slate-700">{updatePreview.unchangedCount}</div>
                  <div className="text-[10px] font-semibold text-slate-600">Tidak Berubah</div>
                </div>
                <div className="p-2 rounded-lg bg-amber-50 border border-amber-200">
                  <div className="text-sm font-bold text-amber-700">
                    {updatePreview.unmatchedMessages.length + rawUpdateParse.errors.length}
                  </div>
                  <div className="text-[10px] font-semibold text-amber-800">Dilewati / Gagal</div>
                </div>
              </div>

              {rawUpdateParse.errors.length > 0 && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl max-h-28 overflow-y-auto text-[11px] text-rose-800 space-y-1">
                  <div className="font-bold">Laporan Kesalahan Baris:</div>
                  {rawUpdateParse.errors.map((err, i) => (
                    <div key={i}>&bull; {err}</div>
                  ))}
                </div>
              )}

              {allUpdateWarnings.length > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl max-h-32 overflow-y-auto text-[11px] text-amber-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    Peringatan Validasi ({allUpdateWarnings.length}):
                  </div>
                  {allUpdateWarnings.map((w, i) => (
                    <div key={i}>&bull; {w}</div>
                  ))}
                </div>
              )}

              {updatePreview.unmatchedMessages.length > 0 && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl max-h-28 overflow-y-auto text-[11px] text-slate-700 space-y-1">
                  <div className="font-bold">
                    NISN Tidak Ditemukan ({updatePreview.unmatchedMessages.length} baris dilewati, tidak ditambah):
                  </div>
                  {updatePreview.unmatchedMessages.map((msg, i) => (
                    <div key={i}>&bull; {msg}</div>
                  ))}
                </div>
              )}

              {updatePreview.toUpdate.length > 0 ? (
                <>
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="bg-slate-50 px-3 py-1.5 text-[10px] font-bold text-slate-600 border-b border-slate-200">
                      Pratinjau Perubahan (menampilkan maks. 15 dari {updatePreview.toUpdate.length} siswa)
                    </div>
                    <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                      {updatePreview.toUpdate.slice(0, 15).map((row) => (
                        <div key={row.existing.id} className="px-3 py-2 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-800 truncate">{row.existing.name}</span>
                            <span className="text-[10px] text-slate-500 shrink-0">{row.classLabel}</span>
                          </div>
                          <div className="text-[10px] text-slate-500">NISN: {row.existing.nisn}</div>
                          <div className="mt-1 space-y-0.5">
                            {row.changes.slice(0, 3).map((ch) => (
                              <div key={ch.field} className="text-[10px] text-emerald-800">
                                <span className="font-semibold">{ch.label}:</span>{' '}
                                <span className="text-slate-500 line-through">{ch.oldValue}</span> &rarr;{' '}
                                <span className="font-bold">{ch.newValue}</span>
                              </div>
                            ))}
                            {row.changes.length > 3 && (
                              <div className="text-[10px] text-slate-500 italic">
                                +{row.changes.length - 3} kolom lainnya
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={handleApplyUpdate}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition"
                  >
                    <Check className="w-4 h-4" />
                    Terapkan Pembaruan ({updatePreview.toUpdate.length} Siswa)
                  </button>
                </>
              ) : (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 text-center">
                  Tidak ada perubahan data baru untuk diterapkan dari file ini.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Card 2: Ekspor Data Master */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <Download className="w-5 h-5 text-emerald-600" />
            Ekspor Data Sekolah & Nilai
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Unduh seluruh berkas data dalam format spreadsheet kompatibel Dapodik untuk pelaporan dan arsip digital.
          </p>

          <div className="space-y-2.5 pt-2">
            <button
              onClick={() => exportStudentsToExcel(students, classrooms)}
              className="w-full p-3 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 text-left transition flex items-center justify-between text-xs"
            >
              <div>
                <span className="font-bold text-slate-800 block">Ekspor Seluruh Siswa ({students.length})</span>
                <span className="text-[11px] text-slate-500">Biodata lengkap, NISN, NIK, orang tua, dan rombel</span>
              </div>
              <Download className="w-4 h-4 text-emerald-600" />
            </button>

            <button
              onClick={() => {
                setInlineNotice({
                  type: 'info',
                  text: `Data ${teachers.length} Guru & GTK siap diekspor dari menu Manajemen PTK.`
                });
              }}
              className="w-full p-3 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 text-left transition flex items-center justify-between text-xs"
            >
              <div>
                <span className="font-bold text-slate-800 block">Ekspor Data Guru & GTK ({teachers.length})</span>
                <span className="text-[11px] text-slate-500">NIP, NUPTK, tugas mengajar, dan status kepegawaian</span>
              </div>
              <Download className="w-4 h-4 text-emerald-600" />
            </button>

            <button
              onClick={() => {
                setInlineNotice({
                  type: 'info',
                  text: `Data ${scores.length} Riwayat Nilai Akhir siap diekspor dari menu Pengolahan Nilai.`
                });
              }}
              className="w-full p-3 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 text-left transition flex items-center justify-between text-xs"
            >
              <div>
                <span className="font-bold text-slate-800 block">Ekspor Nilai Rapor Seluruh Siswa</span>
                <span className="text-[11px] text-slate-500">Nilai formatif, sumatif materi, SAS, dan predikat</span>
              </div>
              <Download className="w-4 h-4 text-emerald-600" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
