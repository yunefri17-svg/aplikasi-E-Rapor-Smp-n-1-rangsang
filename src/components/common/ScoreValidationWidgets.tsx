import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Printer,
  ShieldCheck,
  Unlock,
  X
} from 'lucide-react';
import {
  AssessmentScore,
  Classroom,
  GraduationSnapshot,
  SchoolProfile,
  Student,
  Subject,
  User
} from '../../types/erapor';
import { StudentScoreCompletenessResult } from '../../utils/dataValidationHelper';
import {
  buildGraduationSnapshot,
  GraduationCohortSummary,
  listAvailableGraduationCohorts
} from '../../utils/graduationSnapshotHelper';

interface ScoreCompletenessBadgeProps {
  result: StudentScoreCompletenessResult;
  compact?: boolean;
  darkSurface?: boolean;
}

export const ScoreCompletenessBadge: React.FC<ScoreCompletenessBadgeProps> = ({
  result,
  compact = false,
  darkSurface = false
}) => {
  const toneClass =
    result.status === 'complete'
      ? darkSurface
        ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/80'
        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : result.status === 'missing_us'
      ? darkSurface
        ? 'bg-orange-950/80 text-orange-300 border-orange-700/80'
        : 'bg-orange-50 text-orange-800 border-orange-200'
      : darkSurface
      ? 'bg-amber-950/80 text-amber-300 border-amber-700/80'
      : 'bg-amber-50 text-amber-800 border-amber-300';

  const Icon =
    result.status === 'complete'
      ? CheckCircle2
      : result.status === 'missing_us'
      ? Clock
      : AlertTriangle;

  return (
    <div className="inline-flex flex-col items-start gap-0.5 max-w-[230px]">
      <span
        title={result.missingSubjectSummary}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap tabular-nums ${toneClass}`}
      >
        <Icon className="w-3 h-3 shrink-0" />
        <span>{result.badgeLabel}</span>
        {!compact && result.status !== 'complete' && (
          <span className="opacity-80 font-mono">
            ({result.status === 'missing_us' ? `${result.usFilledCount}/${result.usTotalCount} US` : `${result.filledCells}/${result.totalCells}`})
          </span>
        )}
      </span>
      {!compact && result.status !== 'complete' && result.missingSubjectSummary && (
        <span
          className={`text-[10px] leading-tight line-clamp-2 ${
            darkSurface ? 'text-slate-400' : 'text-slate-500'
          }`}
          title={result.missingSubjectSummary}
        >
          {result.missingSubjectSummary}
        </span>
      )}
    </div>
  );
};

export interface IncompleteStudentWarningItem {
  student: Student;
  classLabel: string;
  completeness: StudentScoreCompletenessResult;
}

interface BulkPrintWarningModalProps {
  open: boolean;
  documentLabel: string;
  totalStudents: number;
  incompleteItems: IncompleteStudentWarningItem[];
  onCancel: () => void;
  onProceed: () => void;
}

export const BulkPrintWarningModal: React.FC<BulkPrintWarningModalProps> = ({
  open,
  documentLabel,
  totalStudents,
  incompleteItems,
  onCancel,
  onProceed
}) => {
  if (!open) return null;
  const missingS16Count = incompleteItems.filter((i) => i.completeness.status === 'missing').length;
  const missingUsCount = incompleteItems.filter((i) => i.completeness.status === 'missing_us').length;
  const previewItems = incompleteItems.slice(0, 8);

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-4 print:hidden">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-slate-800">
        <div className="px-5 py-4 bg-amber-50 border-b border-amber-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-amber-950">
                Peringatan Nilai Belum Lengkap
              </h3>
              <p className="text-xs text-amber-800 mt-0.5">
                Ditemukan <strong className="tabular-nums">{incompleteItems.length}</strong> dari{' '}
                <strong className="tabular-nums">{totalStudents}</strong> siswa dengan nilai belum lengkap sebelum mencetak <strong>{documentLabel}</strong>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded-lg text-amber-700 hover:bg-amber-100 transition"
            aria-label="Tutup peringatan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs">
          <div className="flex flex-wrap gap-3 text-[11px] font-semibold">
            {missingS16Count > 0 && (
              <span className="text-amber-800 tabular-nums">
                • Ada Nilai Kosong (S1–S6): <strong>{missingS16Count} siswa</strong>
              </span>
            )}
            {missingUsCount > 0 && (
              <span className="text-orange-800 tabular-nums">
                • Belum Ada US: <strong>{missingUsCount} siswa</strong>
              </span>
            )}
          </div>

          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-56 overflow-y-auto">
            {previewItems.map((item) => (
              <div key={item.student.id} className="px-3 py-2 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 truncate">{item.student.name}</div>
                  <div className="text-[10px] text-slate-500">
                    {item.classLabel} • NISN {item.student.nisn || '-'}
                  </div>
                </div>
                <div className="text-right text-[10px] text-amber-800 max-w-[230px] shrink-0">
                  {item.completeness.missingSubjectSummary}
                </div>
              </div>
            ))}
            {incompleteItems.length > previewItems.length && (
              <div className="px-3 py-2 text-[11px] text-slate-500 bg-slate-50 text-center">
                ...dan {incompleteItems.length - previewItems.length} siswa lainnya.
              </div>
            )}
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Anda tetap dapat melanjutkan pencetakan sekarang, atau membatalkan untuk melengkapi nilai di menu <strong>Pengolahan Nilai S1–S6 &amp; US</strong>.
          </p>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs transition"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onProceed}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1.5 transition"
          >
            <Printer className="w-3.5 h-3.5" />
            Lanjutkan Cetak
          </button>
        </div>
      </div>
    </div>
  );
};

interface GraduationSnapshotPanelProps {
  school: SchoolProfile;
  students: Student[];
  classrooms: Classroom[];
  subjects: Subject[];
  scores: AssessmentScore[];
  snapshots: GraduationSnapshot[];
  currentUser?: User;
  darkSurface?: boolean;
  onLockSnapshot?: (snapshot: GraduationSnapshot) => void;
  onUnlockSnapshot?: (snapshotId: string) => void;
}

export const GraduationSnapshotPanel: React.FC<GraduationSnapshotPanelProps> = ({
  school,
  students,
  classrooms,
  subjects,
  scores,
  snapshots,
  currentUser,
  darkSurface = false,
  onLockSnapshot,
  onUnlockSnapshot
}) => {
  const isAdmin = !currentUser || currentUser.role === 'admin';
  const cohorts = useMemo(
    () => listAvailableGraduationCohorts(students, classrooms, school, snapshots),
    [students, classrooms, school, snapshots]
  );

  const [pendingLockCohort, setPendingLockCohort] = useState<GraduationCohortSummary | null>(null);
  const [pendingUnlockId, setPendingUnlockId] = useState<string | null>(null);

  const formatTimestamp = (iso?: string) => {
    if (!iso) return '-';
    try {
      return new Date(iso).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return iso;
    }
  };

  const handleConfirmLock = () => {
    if (!pendingLockCohort || !onLockSnapshot) return;
    const snap = buildGraduationSnapshot({
      cohort: pendingLockCohort,
      school,
      classrooms,
      subjects,
      scores,
      lockedBy: currentUser?.name || 'Administrator'
    });
    onLockSnapshot(snap);
    setPendingLockCohort(null);
  };

  const handleConfirmUnlock = () => {
    if (!pendingUnlockId || !onUnlockSnapshot) return;
    onUnlockSnapshot(pendingUnlockId);
    setPendingUnlockId(null);
  };

  const cardBase = darkSurface
    ? 'bg-slate-900 border-slate-700 text-slate-100'
    : 'bg-white border-slate-200 text-slate-800';
  const mutedText = darkSurface ? 'text-slate-400' : 'text-slate-500';
  const rowBorder = darkSurface ? 'border-slate-800' : 'border-slate-200';

  return (
    <div className={`rounded-xl border p-4 space-y-3 text-xs ${cardBase}`}>
      <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-dashed border-slate-300/40">
        <div>
          <h4 className="font-bold text-sm flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            Snapshot / Kunci Arsip Kelulusan per Angkatan
          </h4>
          <p className={`text-[11px] mt-0.5 ${mutedText}`}>
            Mengunci nilai akhir tiap mapel, jumlah/rata-rata, SK kelulusan, tanggal kelulusan, nomor surat SKL/Transkrip, dan nomor ijazah agar tidak berubah meski rumus atau pengaturan tahun ajaran diubah. Ikut tersimpan dalam Backup/Restore .json.
          </p>
        </div>
      </div>

      {cohorts.length === 0 ? (
        <div className={`py-4 text-center italic ${mutedText}`}>
          Belum ada angkatan Kelas IX atau alumni yang terdeteksi untuk dikunci.
        </div>
      ) : (
        <div className={`divide-y ${rowBorder}`}>
          {cohorts.map((cohort) => {
            const existingSnap = snapshots.find(
              (s) => s.cohortKey === cohort.cohortKey || s.id === `grad_snapshot_${cohort.cohortKey}`
            );
            const isLocked = Boolean(existingSnap?.isLocked);

            return (
              <div
                key={cohort.cohortKey}
                className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{cohort.label}</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                        isLocked
                          ? darkSurface
                            ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : darkSurface
                          ? 'bg-slate-800 text-slate-300 border-slate-700'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      {isLocked ? 'Terkunci (Read-Only)' : 'Belum Dikunci'}
                    </span>
                    <span className={`text-[11px] tabular-nums ${mutedText}`}>
                      {isLocked ? existingSnap?.studentCount : cohort.students.length} siswa
                    </span>
                  </div>

                  {existingSnap && (
                    <div className={`text-[11px] leading-relaxed ${mutedText}`}>
                      <span>
                        SK: <strong className={darkSurface ? 'text-slate-200' : 'text-slate-700'}>{existingSnap.sklDecisionNumber}</strong> •{' '}
                        Tgl Lulus: <strong className={darkSurface ? 'text-slate-200' : 'text-slate-700'}>{existingSnap.graduationDate}</strong> •{' '}
                        Rumus:{' '}
                        <strong>
                          {existingSnap.transcriptFormulaMode === 's1_to_s6_plus_us'
                            ? `S1–S6 (${existingSnap.transcriptS16WeightPercent}%) + US (${existingSnap.transcriptUsWeightPercent}%)`
                            : 'S1–S6 (100%)'}
                        </strong>
                      </span>
                      <div className="text-[10px]">
                        {isLocked
                          ? `Dikunci oleh ${existingSnap.lockedBy} pada ${formatTimestamp(existingSnap.lockedAt)}`
                          : `Terakhir dibuka oleh ${existingSnap.unlockedBy || 'Admin'} pada ${formatTimestamp(existingSnap.unlockedAt)}`}
                      </div>
                    </div>
                  )}
                </div>

                {isAdmin && onLockSnapshot && onUnlockSnapshot && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isLocked ? (
                      <button
                        type="button"
                        onClick={() => setPendingUnlockId(existingSnap!.id)}
                        className={`px-3 py-1.5 rounded-lg border font-bold text-[11px] flex items-center gap-1.5 transition ${
                          darkSurface
                            ? 'border-amber-600/80 text-amber-300 bg-amber-950/60 hover:bg-amber-900/70'
                            : 'border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100'
                        }`}
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        Buka Kunci Arsip
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPendingLockCohort(cohort)}
                        disabled={cohort.students.length === 0}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-[11px] flex items-center gap-1.5 transition"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Kunci &amp; Simpan Snapshot Kelulusan
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Inline Lock Confirmation */}
      {pendingLockCohort && (
        <div
          className={`p-3.5 rounded-xl border space-y-2.5 ${
            darkSurface
              ? 'bg-emerald-950/50 border-emerald-700 text-emerald-100'
              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
          }`}
        >
          <div className="font-bold text-xs">
            Konfirmasi Kunci Arsip: {pendingLockCohort.label} ({pendingLockCohort.students.length} siswa)
          </div>
          <p className="text-[11px] leading-relaxed opacity-90">
            Setelah dikunci, dokumen SKL dan Transkrip Nilai alumni angkatan ini akan selalu memakai nilai, rumus, nomor SK, dan nomor surat yang tersimpan saat ini. Jika suatu hari ada koreksi nilai, Administrator tetap dapat membuka kembali kuncinya.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingLockCohort(null)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold text-[11px] hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleConfirmLock}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1"
            >
              <Lock className="w-3 h-3" />
              Ya, Kunci &amp; Simpan Permanen
            </button>
          </div>
        </div>
      )}

      {/* Inline Unlock Confirmation */}
      {pendingUnlockId && (
        <div
          className={`p-3.5 rounded-xl border space-y-2.5 ${
            darkSurface
              ? 'bg-amber-950/60 border-amber-700 text-amber-100'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="font-bold text-xs">Buka Kunci Snapshot Kelulusan?</div>
          <p className="text-[11px] leading-relaxed opacity-90">
            Saat kunci dibuka, SKL dan Transkrip angkatan ini akan kembali membaca nilai &amp; pengaturan aktif secara langsung. Setelah revisi selesai, silakan klik &ldquo;Kunci &amp; Simpan Snapshot Kelulusan&rdquo; kembali.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingUnlockId(null)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold text-[11px] hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleConfirmUnlock}
              className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] flex items-center gap-1"
            >
              <Unlock className="w-3 h-3" />
              Ya, Buka Kunci
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
