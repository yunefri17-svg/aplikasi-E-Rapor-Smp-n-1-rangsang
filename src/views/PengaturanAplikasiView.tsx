import React, { useState, useEffect } from 'react';
import { SchoolProfile, AuditLog, User, AssessmentPolicyConfig } from '../types/erapor';
import { PengaturanBobotNilaiView } from './PengaturanBobotNilaiView';
import { AppDatabase, PurgeScoresOptions } from '../services/storage';
import {
  testFirestoreConnection,
  syncAllToFirestore,
  fetchFromFirestoreDetailed
} from '../services/firebaseSync';
import { uploadSchoolAsset } from '../services/firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  getAvailableAcademicYears,
  getCurrentSystemAcademicYear,
  getDefaultReportDate
} from '../utils/academicYear';
import {
  Settings,
  Database,
  Calendar,
  Save,
  Check,
  RotateCcw,
  Download,
  Upload,
  History,
  ShieldCheck,
  Cloud,
  CloudCheck,
  RefreshCw,
  Server,
  Lock,
  Layers,
  FileText,
  AlertCircle,
  ExternalLink,
  Trash2,
  Key,
  Copy,
  Eye,
  EyeOff,
  Eraser,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';

interface PengaturanAplikasiViewProps {
  school: SchoolProfile;
  auditLogs: AuditLog[];
  onUpdateSchoolSettings: (updated: Partial<SchoolProfile>) => void;
  onBackupDatabase: () => void;
  onRestoreDatabase: (jsonContent: string) => void;
  onResetDatabase: () => void;
  onPurgeMasterData: () => void;
  onPurgeScoresOnly?: (
    options: PurgeScoresOptions
  ) => Promise<{ success: boolean; deletedCount: number; message: string }>;
  currentUser: User;
  db?: AppDatabase;
  onApplyRemoteData?: (data: Partial<AppDatabase>) => void;
  assessmentPolicy?: AssessmentPolicyConfig;
  onSaveAssessmentPolicy?: (policy: AssessmentPolicyConfig) => void;
}

export const PengaturanAplikasiView: React.FC<PengaturanAplikasiViewProps> = ({
  school,
  auditLogs,
  onUpdateSchoolSettings,
  onBackupDatabase,
  onRestoreDatabase,
  onResetDatabase,
  onPurgeMasterData,
  onPurgeScoresOnly,
  currentUser,
  db,
  onApplyRemoteData,
  assessmentPolicy,
  onSaveAssessmentPolicy
}) => {
  const [academicYear, setAcademicYear] = useState(school.activeAcademicYear);
  const [semester, setSemester] = useState(school.activeSemester);
  const [reportDate, setReportDate] = useState(school.reportDate);
  const [reportPlace, setReportPlace] = useState(school.reportPlace);
  const [acceptedDateGrade7, setAcceptedDateGrade7] = useState(
    school.acceptedDateGrade7 || '16 Juni 2026'
  );
  const [autoAcademicYear, setAutoAcademicYear] = useState<boolean>(school.autoAcademicYear ?? true);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Persuratan, Transkrip Nilai & Rumus Kelulusan State
  const [nssCode, setNssCode] = useState(school.nss || '20.1.09.12.03.001');
  const [nisCode, setNisCode] = useState(school.nisCode || '20103001');
  const [accreditation, setAccreditation] = useState(school.accreditation || 'A');
  const [schoolPhone, setSchoolPhone] = useState(school.phone || '081266012222');
  const [schoolEmail, setSchoolEmail] = useState(school.email || 'smpn1rangsang.ts@gmail.co.id');
  const [transcriptNumberFormat, setTranscriptNumberFormat] = useState(
    school.transcriptNumberFormat || '400.3.5.1/SMPN1R/TN/{TAHUN}/{URUT}'
  );
  const [sklNumberFormat, setSklNumberFormat] = useState(
    school.sklNumberFormat || '400.3.5.1/SMPN1R/SKL/{TAHUN}/{URUT}'
  );
  const [sklDecisionNumber, setSklDecisionNumber] = useState(
    school.sklDecisionNumber || '421.3/SK/SMPN1-R/VI/2026/088'
  );
  const [sklDecisionDate, setSklDecisionDate] = useState(
    school.sklDecisionDate || school.graduationDate || '2 Juni 2026'
  );
  const [averageReportNumberFormat, setAverageReportNumberFormat] = useState(
    school.averageReportNumberFormat || '1.3/SK/SMPN1-R/VI/{TAHUN}/{URUT}'
  );
  const [diplomaNumberDefault, setDiplomaNumberDefault] = useState(
    school.diplomaNumberDefault || '(Belum Terbit)'
  );
  const [graduationDate, setGraduationDate] = useState(school.graduationDate || '2 Juni 2026');
  const [transcriptSignPlace, setTranscriptSignPlace] = useState(
    school.transcriptSignPlace || 'Tanjungsamak'
  );
  const [transcriptHeadmasterName, setTranscriptHeadmasterName] = useState(
    school.transcriptHeadmasterName || school.headmasterName || 'KAMARUDDIN, S.Pd'
  );
  const [transcriptHeadmasterNip, setTranscriptHeadmasterNip] = useState(
    school.transcriptHeadmasterNip || school.headmasterNip || '197104241997081001'
  );
  const [muatanLokal1Label, setMuatanLokal1Label] = useState(
    school.muatanLokal1Label || 'Budaya Melayu Kab. Kepulauan Meranti'
  );
  const [muatanLokal2Label, setMuatanLokal2Label] = useState(
    school.muatanLokal2Label || '.....................'
  );
  const [muatanLokal3Label, setMuatanLokal3Label] = useState(
    school.muatanLokal3Label || '.....................'
  );
  const [transcriptFormulaMode, setTranscriptFormulaMode] = useState<'s1_to_s6_only' | 's1_to_s6_plus_us'>(
    school.transcriptFormulaMode === 's1_to_s6_plus_us' ? 's1_to_s6_plus_us' : 's1_to_s6_only'
  );
  const [transcriptS16Weight, setTranscriptS16Weight] = useState<number>(
    typeof school.transcriptS16WeightPercent === 'number' ? school.transcriptS16WeightPercent : 60
  );
  const [transcriptSaveToast, setTranscriptSaveToast] = useState(false);

  useEffect(() => {
    setAcademicYear(school.activeAcademicYear);
    setSemester(school.activeSemester);
    setReportDate(school.reportDate);
    setReportPlace(school.reportPlace);
    setAcceptedDateGrade7(school.acceptedDateGrade7 || '16 Juni 2026');
    setAutoAcademicYear(school.autoAcademicYear ?? true);
    setNssCode(school.nss || '20.1.09.12.03.001');
    setNisCode(school.nisCode || '20103001');
    setAccreditation(school.accreditation || 'A');
    setSchoolPhone(school.phone || '081266012222');
    setSchoolEmail(school.email || 'smpn1rangsang.ts@gmail.co.id');
    setTranscriptNumberFormat(
      school.transcriptNumberFormat || '400.3.5.1/SMPN1R/TN/{TAHUN}/{URUT}'
    );
    setSklNumberFormat(school.sklNumberFormat || '400.3.5.1/SMPN1R/SKL/{TAHUN}/{URUT}');
    setSklDecisionNumber(school.sklDecisionNumber || '421.3/SK/SMPN1-R/VI/2026/088');
    setSklDecisionDate(school.sklDecisionDate || school.graduationDate || '2 Juni 2026');
    setAverageReportNumberFormat(
      school.averageReportNumberFormat || '1.3/SK/SMPN1-R/VI/{TAHUN}/{URUT}'
    );
    setDiplomaNumberDefault(school.diplomaNumberDefault || '(Belum Terbit)');
    setGraduationDate(school.graduationDate || '2 Juni 2026');
    setTranscriptSignPlace(school.transcriptSignPlace || 'Tanjungsamak');
    setTranscriptHeadmasterName(
      school.transcriptHeadmasterName || school.headmasterName || 'KAMARUDDIN, S.Pd'
    );
    setTranscriptHeadmasterNip(
      school.transcriptHeadmasterNip || school.headmasterNip || '197104241997081001'
    );
    setMuatanLokal1Label(school.muatanLokal1Label || 'Budaya Melayu Kab. Kepulauan Meranti');
    setMuatanLokal2Label(school.muatanLokal2Label || '.....................');
    setMuatanLokal3Label(school.muatanLokal3Label || '.....................');
    setTranscriptFormulaMode(
      school.transcriptFormulaMode === 's1_to_s6_plus_us' ? 's1_to_s6_plus_us' : 's1_to_s6_only'
    );
    setTranscriptS16Weight(
      typeof school.transcriptS16WeightPercent === 'number' ? school.transcriptS16WeightPercent : 60
    );
  }, [school]);

  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreSuccess, setRestoreSuccess] = useState(false);
  const [showPurgeConfirm, setShowPurgeConfirm] = useState(false);

  // Clean Scores Only state
  const [showClearScoresConfirm, setShowClearScoresConfirm] = useState(false);
  const [isClearingScores, setIsClearingScores] = useState(false);
  const [clearIntracurricular, setClearIntracurricular] = useState(true);
  const [clearChaptersPlans, setClearChaptersPlans] = useState(true);
  const [clearHomeroomAttendance, setClearHomeroomAttendance] = useState(true);
  const [clearKokurikulerScores, setClearKokurikulerScores] = useState(true);
  const [clearScoresResult, setClearScoresResult] = useState<{
    show: boolean;
    success: boolean;
    message: string;
  }>({ show: false, success: false, message: '' });

  // Firebase Cloud State
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionResult, setConnectionResult] = useState<{
    tested: boolean;
    success: boolean;
    quotaExceeded?: boolean;
    message: string;
    latencyMs?: number;
  }>({
    tested: false,
    success: false,
    message: ''
  });

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<string>('');
  const [syncSummary, setSyncSummary] = useState<{
    show: boolean;
    success: boolean;
    count: number;
    message: string;
  }>({
    show: false,
    success: false,
    count: 0,
    message: ''
  });

  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [logoUploadSuccess, setLogoUploadSuccess] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [copiedApiKey, setCopiedApiKey] = useState(false);

  const handleCopyApiKey = () => {
    if (firebaseConfig.apiKey) {
      navigator.clipboard.writeText(firebaseConfig.apiKey);
      setCopiedApiKey(true);
      setTimeout(() => setCopiedApiKey(false), 2000);
    }
  };

  // Test connection on mount once
  useEffect(() => {
    handleTestConnection();
  }, []);

  const handleTestConnection = async (forceCheck: boolean = false) => {
    setTestingConnection(true);
    const res = await testFirestoreConnection(forceCheck);
    setConnectionResult({
      tested: true,
      success: res.success,
      quotaExceeded: Boolean(res.quotaExceeded || res.readQuotaExceeded),
      message: res.message,
      latencyMs: res.latencyMs
    });
    setTestingConnection(false);
  };

  const handleSyncToFirestore = async () => {
    if (!db) {
      alert('Data lokal tidak dapat diakses untuk sinkronisasi.');
      return;
    }

    setIsSyncing(true);
    setSyncProgress('Memulai persiapan paket data untuk sinkronisasi cloud...');
    setSyncSummary({ show: false, success: false, count: 0, message: '' });

    const res = await syncAllToFirestore(db, currentUser, (progress) => {
      setSyncProgress(progress);
    });

    setIsSyncing(false);
    if (res.quotaExceeded) {
      setSyncSummary({
        show: true,
        success: true,
        count: 0,
        message: 'Batas kuota harian Cloud Firebase (Spark: 20.000 unit tulis/hari) telah tercapai hari ini. Seluruh data sekolah & nilai Anda tetap tersimpan 100% aman di penyimpanan peramban lokal (LocalStorage) dan akan disinkronkan saat kuota direset besok hari.'
      });
    } else if (res.success) {
      setSyncSummary({
        show: true,
        success: true,
        count: res.count,
        message: `Berhasil mencadangkan & menyinkronkan ${res.count} dokumen ke 19 koleksi Cloud Firestore.`
      });
    } else {
      setSyncSummary({
        show: true,
        success: false,
        count: 0,
        message: `Gagal menyinkronkan data: ${res.error || 'Terjadi kesalahan sistem'}`
      });
    }
  };

  const handleFetchFromFirestore = async () => {
    if (!onApplyRemoteData) return;
    setIsSyncing(true);
    setSyncProgress('Menarik data & nilai terbaru dari Cloud Firestore...');
    const res = await fetchFromFirestoreDetailed(true);
    setIsSyncing(false);

    if (res.status === 'success' && res.data) {
      onApplyRemoteData(res.data);
      const scoreCount = res.data.scores?.length ?? 0;
      alert(
        res.fromCache
          ? `Berhasil memulihkan ${scoreCount} catatan nilai dari cache Cloud lokal!`
          : `Berhasil memperbarui data aplikasi & ${scoreCount} catatan nilai dari Cloud Firestore!`
      );
    } else if (res.status === 'empty') {
      alert('Database Cloud Firestore belum memiliki data nilai yang tersimpan.');
    } else {
      alert(res.message || 'Gagal mengambil data dari Cloud Firestore. Pastikan koneksi internet stabil.');
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsUploadingLogo(true);
      const url = await uploadSchoolAsset('school_logos', `logo_${Date.now()}_${file.name}`, file, file.type);
      onUpdateSchoolSettings({ schoolLogo: url });
      setLogoUploadSuccess(true);
      setTimeout(() => setLogoUploadSuccess(false), 4000);
    } catch (err: any) {
      alert(`Gagal mengunggah logo ke Cloud Storage: ${err?.message || err}`);
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleSaveAcademic = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSchoolSettings({
      activeAcademicYear: academicYear,
      activeSemester: semester,
      reportDate,
      reportPlace,
      acceptedDateGrade7: acceptedDateGrade7.trim() || '16 Juni 2026',
      autoAcademicYear
    });
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  const handleSaveTranscriptSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanS16 = Math.min(100, Math.max(0, Math.round(Number(transcriptS16Weight) || 0)));
    const cleanUs = 100 - cleanS16;

    onUpdateSchoolSettings({
      nss: nssCode.trim() || '20.1.09.12.03.001',
      nisCode: nisCode.trim() || '20103001',
      accreditation: accreditation.trim() || 'A',
      phone: schoolPhone.trim() || '081266012222',
      email: schoolEmail.trim() || 'smpn1rangsang.ts@gmail.co.id',
      transcriptNumberFormat:
        transcriptNumberFormat.trim() || '400.3.5.1/SMPN1R/TN/{TAHUN}/{URUT}',
      sklNumberFormat:
        sklNumberFormat.trim() || '400.3.5.1/SMPN1R/SKL/{TAHUN}/{URUT}',
      sklDecisionNumber:
        sklDecisionNumber.trim() || '421.3/SK/SMPN1-R/VI/2026/088',
      sklDecisionDate:
        sklDecisionDate.trim() || graduationDate.trim() || '2 Juni 2026',
      averageReportNumberFormat:
        averageReportNumberFormat
          .trim()
          .replace(/^(?:nomor|no\.?)\s*:?\s*/i, '') || '1.3/SK/SMPN1-R/VI/{TAHUN}/{URUT}',
      diplomaNumberDefault: diplomaNumberDefault.trim() || '(Belum Terbit)',
      graduationDate: graduationDate.trim() || '2 Juni 2026',
      transcriptSignPlace: transcriptSignPlace.trim() || 'Tanjungsamak',
      transcriptHeadmasterName: transcriptHeadmasterName.trim() || 'KAMARUDDIN, S.Pd',
      transcriptHeadmasterNip: transcriptHeadmasterNip.trim() || '197104241997081001',
      muatanLokal1Label: muatanLokal1Label.trim() || 'Budaya Melayu Kab. Kepulauan Meranti',
      muatanLokal2Label: muatanLokal2Label.trim() || '.....................',
      muatanLokal3Label: muatanLokal3Label.trim() || '.....................',
      transcriptFormulaMode,
      transcriptS16WeightPercent: cleanS16,
      transcriptUsWeightPercent: cleanUs
    });

    setTranscriptSaveToast(true);
    setSaveSuccess(true);
    setTimeout(() => {
      setTranscriptSaveToast(false);
      setSaveSuccess(false);
    }, 3500);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        JSON.parse(text); // validate
        onRestoreDatabase(text);
        setRestoreSuccess(true);
        setRestoreError(null);
        setTimeout(() => setRestoreSuccess(false), 3000);
      } catch (err: any) {
        setRestoreError(`Format berkas backup tidak valid: ${err.message}`);
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmClearScores = async () => {
    if (!onPurgeScoresOnly || isClearingScores) return;
    if (!clearIntracurricular && !clearChaptersPlans && !clearHomeroomAttendance && !clearKokurikulerScores) {
      setClearScoresResult({
        show: true,
        success: false,
        message: 'Pilih minimal satu kelompok data nilai yang ingin dibersihkan.'
      });
      return;
    }

    setIsClearingScores(true);
    setClearScoresResult({ show: false, success: false, message: '' });
    try {
      const res = await onPurgeScoresOnly({
        clearIntracurricularScores: clearIntracurricular,
        clearChaptersAndPlans: clearChaptersPlans,
        clearHomeroomAndAttendance: clearHomeroomAttendance,
        clearKokurikulerScores
      });
      setClearScoresResult({
        show: true,
        success: res.success,
        message: res.message
      });
      setShowClearScoresConfirm(false);
    } catch (err: any) {
      setClearScoresResult({
        show: true,
        success: false,
        message: `Gagal membersihkan nilai lama: ${err?.message || String(err)}`
      });
    } finally {
      setIsClearingScores(false);
    }
  };

  const isAdminUser = currentUser.role === 'admin';
  const intraScoresCount =
    (db?.scores?.length ?? 0) +
    (db?.formativeAssessments?.length ?? 0) +
    (db?.summativeAssessments?.length ?? 0) +
    (db?.finalScoreConfigs?.length ?? 0);
  const chaptersPlansCount =
    (db?.learningChapters?.length ?? 0) + (db?.summativePlans?.length ?? 0);
  const homeroomAttCount =
    (db?.attendance?.length ?? 0) +
    (db?.homeroomNotes?.length ?? 0) +
    (db?.studentExtracurriculars?.length ?? 0);
  const kokScoresCount =
    (db?.kokurikulerScores?.length ?? 0) + (db?.kokurikulerDescriptions?.length ?? 0);
  const totalOldScoreRecords =
    intraScoresCount + chaptersPlansCount + homeroomAttCount + kokScoresCount;

  return (
    <div className="space-y-6 max-w-5xl mx-auto animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Settings className="w-5 h-5 text-blue-600" />
            Pengaturan Aplikasi & Keamanan Cloud Firebase
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Konfigurasi cloud database Firestore, Firebase Authentication, Firebase Storage, hak akses berbasis kelas (RBAC), serta pemulihan data.
          </p>
        </div>

        {saveSuccess && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold animate-in fade-in">
            <Check className="w-4 h-4" />
            Pengaturan Berhasil Diperbarui!
          </div>
        )}
      </div>

      {/* CLOUD FIREBASE INTEGRATION CARD */}
      <div className="bg-linear-to-br from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white shadow-xl border border-indigo-800/40 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-indigo-800/60 pb-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center text-amber-400 shadow-inner">
              <Cloud className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white tracking-wide">
                  Firebase Cloud Storage & Firestore
                </h2>
                <span
                  className={`px-2 py-0.5 text-[10px] font-bold rounded-full border flex items-center gap-1 ${
                    !connectionResult.tested || connectionResult.success
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/20 text-amber-200 border-amber-500/30'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      !connectionResult.tested || connectionResult.success
                        ? 'bg-emerald-400 animate-pulse'
                        : 'bg-amber-400'
                    }`}
                  ></span>
                  {!connectionResult.tested
                    ? 'Memeriksa...'
                    : connectionResult.success
                    ? 'Terhubung & Aktif'
                    : connectionResult.quotaExceeded
                    ? 'Mode Lokal (Kuota Harian Tercapai)'
                    : 'Mode Lokal (Server Belum Merespons)'}
                </span>
              </div>
              <p className="text-xs text-indigo-200/80 mt-0.5 font-medium">
                Sistem database cloud terenkripsi resmi e-Rapor SMP Negeri 1 Rangsang
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://console.firebase.google.com/project/reverberant-tangent-vt3g1/firestore/databases/ai-studio-eraporsmpn1rangs-ef6a47b0-810d-45e3-82b2-295552400b20/data?openUpgradeDialog=true"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 transition"
              title="Buka Firebase Console Google Cloud untuk melihat metrik dan kuota"
            >
              <ExternalLink className="w-3.5 h-3.5 text-amber-300" />
              <span>Firebase Console</span>
            </a>
            <a
              href="https://firebase.google.com/pricing#cloud-firestore"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 transition"
              title="Pelajari batas kuota Spark plan di bagian Enterprise edition panduan harga"
            >
              <ExternalLink className="w-3.5 h-3.5 text-blue-300" />
              <span>Tarif & Kuota</span>
            </a>
            <button
              onClick={() => handleTestConnection(true)}
              disabled={testingConnection}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white flex items-center gap-2 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingConnection ? 'animate-spin' : ''}`} />
              {testingConnection ? 'Memeriksa...' : 'Uji Koneksi Cloud'}
            </button>
          </div>
        </div>

        {/* Cloud Parameters Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
          {/* API Key Box */}
          <div className="bg-white/5 rounded-xl p-3 border border-white/10 relative group">
            <div className="flex items-center justify-between">
              <span className="text-amber-300 text-[10px] font-medium block uppercase tracking-wider flex items-center gap-1">
                <Key className="w-3 h-3 text-amber-400" />
                Firebase API Key
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="p-1 rounded text-slate-400 hover:text-white transition"
                  title={showApiKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
                >
                  {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleCopyApiKey}
                  className="p-1 rounded text-slate-400 hover:text-emerald-400 transition"
                  title="Salin API Key"
                >
                  {copiedApiKey ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
            <div className="font-mono font-bold text-slate-100 truncate block mt-1 text-[11px]">
              {showApiKey ? (
                firebaseConfig.apiKey
              ) : (
                <span>{firebaseConfig.apiKey.slice(0, 8)}•••••••••••••••••••••{firebaseConfig.apiKey.slice(-4)}</span>
              )}
            </div>
            {copiedApiKey && (
              <span className="absolute top-2 right-14 text-[9px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded border border-emerald-500/30">
                Tersalin!
              </span>
            )}
          </div>

          <div className="bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="text-indigo-300 text-[10px] font-medium block uppercase tracking-wider">Project ID</span>
            <span className="font-mono font-bold text-slate-100 truncate block mt-0.5 text-[11px]">
              {firebaseConfig.projectId}
            </span>
          </div>

          <div className="bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="text-indigo-300 text-[10px] font-medium block uppercase tracking-wider">Database ID</span>
            <span className="font-mono font-bold text-slate-100 truncate block mt-0.5 text-[11px]" title={firebaseConfig.firestoreDatabaseId}>
              {firebaseConfig.firestoreDatabaseId ? firebaseConfig.firestoreDatabaseId : '(default)'}
            </span>
          </div>

          <div className="bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="text-indigo-300 text-[10px] font-medium block uppercase tracking-wider">App ID</span>
            <span className="font-mono font-bold text-slate-100 truncate block mt-0.5 text-[11px]" title={firebaseConfig.appId}>
              {firebaseConfig.appId}
            </span>
          </div>

          <div className="bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="text-indigo-300 text-[10px] font-medium block uppercase tracking-wider">Storage Bucket</span>
            <span className="font-mono font-bold text-slate-100 truncate block mt-0.5 text-[11px]" title={firebaseConfig.storageBucket}>
              {firebaseConfig.storageBucket}
            </span>
          </div>

          <div className="bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="text-indigo-300 text-[10px] font-medium block uppercase tracking-wider">Security Rules</span>
            <span className="font-bold text-emerald-400 flex items-center gap-1 mt-0.5 text-[11px]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Zero-Trust RBAC Deployed
            </span>
          </div>
        </div>

        {/* Live Latency & Status Banner */}
        {connectionResult.tested && (
          <div className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
            connectionResult.success
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
          }`}>
            <div className="flex items-center gap-2">
              {connectionResult.success ? (
                <CloudCheck className="w-4 h-4 text-emerald-400" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400" />
              )}
              <span>{connectionResult.message}</span>
            </div>
            {connectionResult.latencyMs !== undefined && (
              <span className="font-mono px-2 py-0.5 rounded bg-black/40 text-[10px] text-slate-300">
                Ping: {connectionResult.latencyMs} ms
              </span>
            )}
          </div>
        )}

        {/* Action Controls for Cloud Sync */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-indigo-800/40">
          <div className="text-xs text-indigo-200/90 flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-400" />
            <span>Mendukung 19 koleksi data: Siswa, Nilai, Guru, Rombel VII.1-IX.3, dan Log Audit.</span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={handleSyncToFirestore}
              disabled={isSyncing}
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 shadow-lg transition disabled:opacity-50"
            >
              <CloudCheck className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Database ke Cloud Firestore'}
            </button>
          </div>
        </div>

        {/* Progress or Summary message */}
        {isSyncing && (
          <div className="p-3 rounded-xl bg-blue-900/50 border border-blue-400/30 text-blue-200 text-xs flex items-center gap-2 animate-pulse">
            <RefreshCw className="w-4 h-4 animate-spin text-blue-300" />
            <span>{syncProgress}</span>
          </div>
        )}

        {syncSummary.show && (
          <div className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 animate-in fade-in ${
            syncSummary.success
              ? 'bg-emerald-900/60 border-emerald-400/40 text-emerald-200'
              : 'bg-rose-900/60 border-rose-400/40 text-rose-200'
          }`}>
            <Check className="w-4 h-4 shrink-0" />
            <span>{syncSummary.message}</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Card 1: Periode Penilaian Aktif */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <Calendar className="w-5 h-5 text-blue-600" />
              Periode Penilaian & Kalender Akademik
            </div>
            <button
              type="button"
              onClick={() => {
                const cur = getCurrentSystemAcademicYear();
                setAcademicYear(cur.academicYear);
                setSemester(cur.semester);
                setReportDate(getDefaultReportDate(cur.academicYear, cur.semester));
              }}
              className="text-[11px] font-bold text-blue-600 hover:text-blue-800 hover:underline"
            >
              Set ke Tahun Sekarang ({getCurrentSystemAcademicYear().academicYear})
            </button>
          </div>

          <form onSubmit={handleSaveAcademic} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tahun Pelajaran Aktif</label>
              <select
                value={academicYear}
                onChange={(e) => {
                  const val = e.target.value;
                  setAcademicYear(val);
                  setReportDate(getDefaultReportDate(val, semester));
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 bg-white"
              >
                {getAvailableAcademicYears(2023, 10).map((yr) => (
                  <option key={yr} value={yr}>
                    Tahun Pelajaran {yr} {yr === '2026/2027' ? '(Tahun Berjalan Saat Ini)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Semester Aktif</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSemester('Ganjil');
                    setReportDate(getDefaultReportDate(academicYear, 'Ganjil'));
                  }}
                  className={`py-2 px-3 rounded-lg border font-bold text-xs transition ${
                    semester === 'Ganjil'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Semester Ganjil
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSemester('Genap');
                    setReportDate(getDefaultReportDate(academicYear, 'Genap'));
                  }}
                  className={`py-2 px-3 rounded-lg border font-bold text-xs transition ${
                    semester === 'Genap'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Semester Genap
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-blue-50/60 border border-blue-200/80">
              <input
                type="checkbox"
                id="autoAcademicToggle"
                checked={autoAcademicYear}
                onChange={(e) => setAutoAcademicYear(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
              />
              <label htmlFor="autoAcademicToggle" className="text-[11px] font-medium text-slate-700 cursor-pointer">
                <strong className="text-blue-900 block font-bold">Otomatis Perbarui Tahun Pelajaran</strong>
                Sistem otomatis mendeteksi tahun ajaran baru setiap bulan Juli dan semester baru setiap Januari.
              </label>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tempat Penerbitan Rapor</label>
              <input
                type="text"
                value={reportPlace}
                onChange={(e) => setReportPlace(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500 font-medium"
                placeholder="Contoh: Tanjung Samak"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tanggal Penerbitan / Pembagian Rapor</label>
              <input
                type="text"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500 font-medium"
                placeholder="Contoh: 19 Desember 2026"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Tanggal Diterima Siswa Kelas VII (Identitas Rapor)
              </label>
              <input
                type="text"
                value={acceptedDateGrade7}
                onChange={(e) => setAcceptedDateGrade7(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500 font-medium"
                placeholder="Contoh: 16 Juni 2026"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Otomatis diterapkan ke seluruh peserta didik Kelas VII pada lembar identitas rapor.
              </p>
            </div>

            {/* Data Safety Box */}
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] leading-relaxed flex items-start gap-2">
              <span className="text-sm">🛡️</span>
              <div>
                <span className="font-bold block">Proteksi Riwayat Nilai:</span>
                Semua nilai dan absensi disimpan dengan penanda tahun pelajaran spesifik. Pergantian tahun ajaran tidak akan pernah menimpa atau menghapus data siswa tahun sebelumnya.
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition"
            >
              <Save className="w-4 h-4" />
              Simpan Periode & Tanggal Rapor
            </button>
          </form>
        </div>

        {/* Card 2: Backup & Pemulihan Database */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <Database className="w-5 h-5 text-indigo-600" />
            Cadangan & Pemulihan Database (Backup / Restore)
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Amankan seluruh data sekolah, guru, siswa, capaian pembelajaran, dan riwayat nilai dalam satu berkas cadangan terenkripsi JSON.
          </p>

          <div className="space-y-3 pt-1">
            <button
              onClick={onBackupDatabase}
              className="w-full p-3 rounded-xl border border-blue-200 bg-blue-50/50 hover:bg-blue-100/70 text-blue-900 font-bold text-xs flex items-center justify-between transition"
            >
              <span className="flex items-center gap-2">
                <Download className="w-4 h-4 text-blue-700" />
                Unduh Cadangan Database Lengkap (.json)
              </span>
              <span className="text-[10px] bg-blue-200 text-blue-800 px-2 py-0.5 rounded font-mono">
                Lengkap
              </span>
            </button>

            <div className="relative">
              <input
                type="file"
                accept=".json"
                onChange={handleFileUpload}
                id="restoreFileInput"
                className="hidden"
              />
              <label
                htmlFor="restoreFileInput"
                className="w-full p-3 rounded-xl border border-slate-300 hover:border-slate-400 text-slate-700 font-bold text-xs flex items-center justify-between cursor-pointer transition"
              >
                <span className="flex items-center gap-2">
                  <Upload className="w-4 h-4 text-slate-600" />
                  Pulihkan dari Berkas Cadangan (.json)
                </span>
                <span className="text-[10px] text-slate-400">Pilih File</span>
              </label>
            </div>

            {restoreSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                <Check className="w-4 h-4" />
                Database berhasil dipulihkan secara penuh!
              </div>
            )}

            {restoreError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                {restoreError}
              </div>
            )}

            {/* Cloud Logo Storage Upload */}
            <div className="pt-2 border-t border-slate-100">
              <label className="block font-semibold text-slate-700 mb-1 text-xs">
                Unggah Logo Sekolah ke Firebase Storage
              </label>
              <div className="relative">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  id="logoUploadInput"
                  disabled={isUploadingLogo}
                  className="hidden"
                />
                <label
                  htmlFor="logoUploadInput"
                  className={`w-full p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 hover:bg-indigo-100/60 text-indigo-900 font-bold text-xs flex items-center justify-between cursor-pointer transition ${
                    isUploadingLogo ? 'opacity-50 pointer-events-none' : ''
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Cloud className="w-4 h-4 text-indigo-600" />
                    {isUploadingLogo ? 'Mengunggah ke Cloud Storage...' : 'Pilih Logo Sekolah (PNG/JPG)'}
                  </span>
                  <span className="text-[10px] bg-indigo-200 text-indigo-800 px-2 py-0.5 rounded font-mono">
                    Storage
                  </span>
                </label>
              </div>
              {logoUploadSuccess && (
                <p className="text-[11px] text-emerald-700 font-semibold mt-1 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  Logo berhasil disimpan di Firebase Storage dan dipasang pada profil!
                </p>
              )}
            </div>

            {/* User Requested: Partial Purge for fresh start */}
            <div className="pt-3 border-t border-slate-100">
              <div className="p-3 mb-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 leading-relaxed">
                <strong className="block text-amber-950 mb-0.5">Pembersihan Data Master:</strong>
                Fasilitas ini akan menghapus seluruh data Siswa, Guru (GTK), Nilai, Absensi, dan Akun Wali Kelas/Guru. Akun Admin dan konfigurasi sekolah tetap aman.
              </div>
              
              {showPurgeConfirm ? (
                <div className="space-y-2 animate-in slide-in-from-bottom-2">
                  <p className="text-[10px] font-bold text-rose-600 text-center uppercase">Konfirmasi Penghapusan Permanen?</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPurgeConfirm(false)}
                      className="py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onPurgeMasterData();
                        setShowPurgeConfirm(false);
                        setSaveSuccess(true);
                        setTimeout(() => setSaveSuccess(false), 3000);
                      }}
                      className="py-2 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 shadow-sm"
                    >
                      Ya, Hapus Data
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowPurgeConfirm(true)}
                  className="w-full p-2.5 rounded-xl border border-amber-300 bg-amber-50/30 text-amber-700 hover:bg-amber-100/50 text-xs font-bold flex items-center justify-center gap-2 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Kosongkan Data Siswa, Guru & Hak Akses
                </button>
              )}
            </div>

            {/* Danger Zone: Reset to default SMPN 1 Rangsang */}
            <div className="pt-3 border-t border-slate-100">
              <button
                onClick={() => {
                  if (
                    confirm(
                      'Peringatan: Reset database akan mengembalikan seluruh data ke data awal resmi SMP Negeri 1 Rangsang (Kelas VII.1 - IX.3). Lanjutkan?'
                    )
                  ) {
                    onResetDatabase();
                  }
                }}
                className="w-full p-2.5 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold flex items-center justify-center gap-2 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset ke Data Bawaan Sistem
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Card 3: Bersihkan Semua Nilai Lama (Mulai dari Awal, Data Master Aman) */}
      <div className="bg-white rounded-2xl p-6 border-2 border-emerald-200 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-emerald-100">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Eraser className="w-5 h-5 text-emerald-600" />
              Kosongkan / Bersihkan Semua Nilai Lama (Mulai dari Awal)
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Gunakan fitur ini sebelum guru mulai mengisi nilai resmi dari nol. Seluruh data master (Siswa, Guru, Rombel, Mapel, Penugasan Mengajar, TP/CP, dan Akun Login) <strong>tetap aman dan tidak dihapus</strong>.
            </p>
          </div>
          <span className={`px-3 py-1 rounded-full text-[11px] font-bold shrink-0 ${
            totalOldScoreRecords === 0
              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
              : 'bg-amber-100 text-amber-800 border border-amber-300'
          }`}>
            {totalOldScoreRecords === 0
              ? 'Semua Nilai Sudah Bersih (0 data)'
              : `${totalOldScoreRecords} Data Nilai / Asesmen Terdeteksi`}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          {/* Left: Selectable score scopes to clear */}
          <div className="rounded-xl bg-rose-50/50 border border-rose-200 p-4 space-y-2.5">
            <div className="font-bold text-rose-900 flex items-center gap-1.5">
              <Trash2 className="w-4 h-4 text-rose-600" />
              Data Nilai Lama yang Akan Dikosongkan (Cloud + Lokal):
            </div>

            <label className="flex items-start gap-2.5 p-2 rounded-lg bg-white border border-rose-100 cursor-pointer hover:border-rose-300">
              <input
                type="checkbox"
                checked={clearIntracurricular}
                onChange={(e) => setClearIntracurricular(e.target.checked)}
                disabled={isClearingScores}
                className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
              <div className="flex-1">
                <div className="font-bold text-slate-800 flex items-center justify-between gap-2">
                  <span>Nilai Intrakurikuler, Formatif, Sumatif &amp; Deskripsi</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                    {intraScoresCount} data
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Menghapus nilai akhir rapor, SAS, nilai TP, KKTP 0/1 formatif, sumatif, dan notifikasi kirim nilai.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2 rounded-lg bg-white border border-rose-100 cursor-pointer hover:border-rose-300">
              <input
                type="checkbox"
                checked={clearChaptersPlans}
                onChange={(e) => setClearChaptersPlans(e.target.checked)}
                disabled={isClearingScores}
                className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
              <div className="flex-1">
                <div className="font-bold text-slate-800 flex items-center justify-between gap-2">
                  <span>Daftar BAB Materi &amp; Rencana Sumatif Lama</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                    {chaptersPlansCount} data
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Menghapus BAB uji coba di Menu 14 &amp; kolom BAB lama di Menu 15 agar guru membuat BAB baru yang rapi.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2 rounded-lg bg-white border border-rose-100 cursor-pointer hover:border-rose-300">
              <input
                type="checkbox"
                checked={clearHomeroomAttendance}
                onChange={(e) => setClearHomeroomAttendance(e.target.checked)}
                disabled={isClearingScores}
                className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
              <div className="flex-1">
                <div className="font-bold text-slate-800 flex items-center justify-between gap-2">
                  <span>Absensi, Catatan Wali Kelas &amp; Nilai Ekskul Siswa</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                    {homeroomAttCount} data
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Mengosongkan data Sakit/Izin/Alpa, catatan perkembangan wali kelas, dan predikat ekskul siswa lama.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2 rounded-lg bg-white border border-rose-100 cursor-pointer hover:border-rose-300">
              <input
                type="checkbox"
                checked={clearKokurikulerScores}
                onChange={(e) => setClearKokurikulerScores(e.target.checked)}
                disabled={isClearingScores}
                className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
              <div className="flex-1">
                <div className="font-bold text-slate-800 flex items-center justify-between gap-2">
                  <span>Nilai &amp; Deskripsi Kokurikuler</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                    {kokScoresCount} data
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Menghapus capaian dan deskripsi kokurikuler siswa (kelompok &amp; kegiatan kokurikuler tetap aman).
                </p>
              </div>
            </label>
          </div>

          {/* Right: Master Data Guarantee + Action */}
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Data Master yang TETAP AMAN (Tidak Dihapus):
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="bg-white rounded-lg px-2.5 py-2 border border-emerald-100 flex items-center justify-between">
                  <span className="text-slate-600">Data Siswa</span>
                  <span className="font-bold text-emerald-800">{db?.students?.length ?? 0}</span>
                </div>
                <div className="bg-white rounded-lg px-2.5 py-2 border border-emerald-100 flex items-center justify-between">
                  <span className="text-slate-600">Data Guru (GTK)</span>
                  <span className="font-bold text-emerald-800">{db?.teachers?.length ?? 0}</span>
                </div>
                <div className="bg-white rounded-lg px-2.5 py-2 border border-emerald-100 flex items-center justify-between">
                  <span className="text-slate-600">Rombel (Kelas)</span>
                  <span className="font-bold text-emerald-800">{db?.classrooms?.length ?? 0}</span>
                </div>
                <div className="bg-white rounded-lg px-2.5 py-2 border border-emerald-100 flex items-center justify-between">
                  <span className="text-slate-600">Mata Pelajaran</span>
                  <span className="font-bold text-emerald-800">{db?.subjects?.length ?? 0}</span>
                </div>
                <div className="bg-white rounded-lg px-2.5 py-2 border border-emerald-100 flex items-center justify-between">
                  <span className="text-slate-600">Penugasan Guru</span>
                  <span className="font-bold text-emerald-800">{db?.teachingAssignments?.length ?? 0}</span>
                </div>
                <div className="bg-white rounded-lg px-2.5 py-2 border border-emerald-100 flex items-center justify-between">
                  <span className="text-slate-600">Daftar TP / CP</span>
                  <span className="font-bold text-emerald-800">{db?.learningObjectives?.length ?? 0}</span>
                </div>
                <div className="bg-white rounded-lg px-2.5 py-2 border border-emerald-100 flex items-center justify-between col-span-2">
                  <span className="text-slate-600">Akun Pengguna &amp; Profil Sekolah</span>
                  <span className="font-bold text-emerald-800">{db?.users?.length ?? 0} akun + Profil</span>
                </div>
              </div>

              {assessmentPolicy?.scoresClearedAt && (
                <div className="p-2.5 rounded-lg bg-white border border-emerald-200 text-[11px] text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Terakhir dibersihkan: <strong>{new Date(assessmentPolicy.scoresClearedAt).toLocaleString('id-ID')}</strong>
                    {assessmentPolicy.scoresClearedBy ? ` oleh ${assessmentPolicy.scoresClearedBy}` : ''}.
                  </span>
                </div>
              )}
            </div>

            {clearScoresResult.show && (
              <div className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
                clearScoresResult.success
                  ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                  : 'bg-rose-100 border-rose-300 text-rose-900'
              }`}>
                {clearScoresResult.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                )}
                <span>{clearScoresResult.message}</span>
              </div>
            )}

            {!isAdminUser ? (
              <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-[11px] flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                Hanya Administrator yang dapat mengosongkan seluruh nilai lama.
              </div>
            ) : showClearScoresConfirm ? (
              <div className="p-3.5 rounded-xl bg-white border-2 border-rose-300 space-y-2.5 shadow-xs">
                <div className="flex items-start gap-2 text-rose-800 text-[11px]">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block text-rose-950">Konfirmasi Pembersihan Nilai Lama</strong>
                    Seluruh nilai yang dicentang akan dihapus permanen dari browser ini dan Cloud Firestore. Disarankan mengunduh backup JSON terlebih dahulu.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onBackupDatabase}
                    disabled={isClearingScores}
                    className="px-3 py-1.5 rounded-lg border border-blue-300 bg-blue-50 text-blue-800 font-bold text-[11px] flex items-center gap-1.5 hover:bg-blue-100"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh Backup (.json) Dulu
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowClearScoresConfirm(false)}
                    disabled={isClearingScores}
                    className="py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 disabled:opacity-50"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmClearScores}
                    disabled={isClearingScores}
                    className="py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    <Eraser className={`w-3.5 h-3.5 ${isClearingScores ? 'animate-spin' : ''}`} />
                    {isClearingScores ? 'Membersihkan...' : 'Ya, Kosongkan Sekarang'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowClearScoresConfirm(true)}
                disabled={!onPurgeScoresOnly || isClearingScores}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-50"
              >
                <Eraser className="w-4 h-4" />
                Kosongkan Semua Nilai Lama (Mulai dari Awal)
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Card 4: Pengaturan Persuratan, Transkrip Nilai & Rumus Kelulusan (SKL) */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <FileText className="w-5 h-5 text-blue-600" />
              Pengaturan Persuratan, Transkrip Nilai &amp; Kelulusan (SKL)
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur nomor surat Transkrip Nilai/SKL, kop surat resmi, tanggal kelulusan, serta rumus perhitungan nilai akhir Transkrip (2 desimal).
            </p>
          </div>
          {transcriptSaveToast && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
              <Check className="w-4 h-4" />
              Persuratan &amp; Rumus Transkrip Disimpan!
            </span>
          )}
        </div>

        <form onSubmit={handleSaveTranscriptSettings} className="space-y-5 text-xs">
          {/* Kop & Identitas Surat */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">NSS Sekolah</label>
              <input
                type="text"
                value={nssCode}
                onChange={(e) => setNssCode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
                placeholder="20.1.09.12.03.001"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">NIS Sekolah</label>
              <input
                type="text"
                value={nisCode}
                onChange={(e) => setNisCode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
                placeholder="20103001"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Akreditasi Sekolah</label>
              <input
                type="text"
                value={accreditation}
                onChange={(e) => setAccreditation(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold"
                placeholder="A"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nomor Telepon / HP (Kop)</label>
              <input
                type="text"
                value={schoolPhone}
                onChange={(e) => setSchoolPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
                placeholder="081266012222"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">E-Mail Resmi Sekolah (Kop)</label>
              <input
                type="text"
                value={schoolEmail}
                onChange={(e) => setSchoolEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
                placeholder="smpn1rangsang.ts@gmail.co.id"
              />
            </div>
          </div>

          {/* Penomoran Surat & Kelulusan */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Format Nomor Surat Transkrip Nilai
              </label>
              <input
                type="text"
                value={transcriptNumberFormat}
                onChange={(e) => setTranscriptNumberFormat(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
                placeholder="400.3.5.1/SMPN1R/TN/{TAHUN}/{URUT}"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Placeholder: <code>{'{URUT}'}</code>, <code>{'{TAHUN}'}</code>, <code>{'{NIS}'}</code>, <code>{'{NISN}'}</code>, <code>{'{NPSN}'}</code>
              </p>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Format Nomor Surat Kelulusan (SKL)
              </label>
              <input
                type="text"
                value={sklNumberFormat}
                onChange={(e) => setSklNumberFormat(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
                placeholder="400.3.5.1/SMPN1R/SKL/{TAHUN}/{URUT}"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Nomor SK Kelulusan Kepala Sekolah (SKL)
              </label>
              <input
                type="text"
                value={sklDecisionNumber}
                onChange={(e) => setSklDecisionNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
                placeholder="421.3/SK/SMPN1-R/VI/2026/088"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Tanggal SK Kelulusan Kepala Sekolah (SKL)
              </label>
              <input
                type="text"
                value={sklDecisionDate}
                onChange={(e) => setSklDecisionDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
                placeholder="2 Juni 2026"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Format Nomor Surat Keterangan Nilai Rata-Rata Rapor (5 Semester)
              </label>
              <input
                type="text"
                value={averageReportNumberFormat}
                onChange={(e) => setAverageReportNumberFormat(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
                placeholder="1.3/SK/SMPN1-R/VI/{TAHUN}/{URUT}"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Tulis nomor surat tanpa awalan kata &ldquo;Nomor:&rdquo; agar tidak tercetak ganda.
              </p>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Default Nomor Ijazah (jika data siswa kosong)
              </label>
              <input
                type="text"
                value={diplomaNumberDefault}
                onChange={(e) => setDiplomaNumberDefault(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold"
                placeholder="(Belum Terbit)"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Tanggal Kelulusan (Transkrip &amp; Tanda Tangan)
              </label>
              <input
                type="text"
                value={graduationDate}
                onChange={(e) => setGraduationDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
                placeholder="2 Juni 2026"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tempat Tanda Tangan</label>
              <input
                type="text"
                value={transcriptSignPlace}
                onChange={(e) => setTranscriptSignPlace(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
                placeholder="Tanjungsamak"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Kepala Sekolah</label>
                <input
                  type="text"
                  value={transcriptHeadmasterName}
                  onChange={(e) => setTranscriptHeadmasterName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold"
                  placeholder="KAMARUDDIN, S.Pd"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">NIP Kepala Sekolah</label>
                <input
                  type="text"
                  value={transcriptHeadmasterNip}
                  onChange={(e) => setTranscriptHeadmasterNip(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
                  placeholder="197104241997081001"
                />
              </div>
            </div>
          </div>

          {/* Sub-baris Muatan Lokal */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Muatan Lokal (a.)</label>
              <input
                type="text"
                value={muatanLokal1Label}
                onChange={(e) => setMuatanLokal1Label(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Muatan Lokal (b.)</label>
              <input
                type="text"
                value={muatanLokal2Label}
                onChange={(e) => setMuatanLokal2Label(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Muatan Lokal (c.)</label>
              <input
                type="text"
                value={muatanLokal3Label}
                onChange={(e) => setMuatanLokal3Label(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
            </div>
          </div>

          {/* Rumus Perhitungan Nilai Akhir Transkrip & SKL */}
          <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-3">
            <div className="font-bold text-blue-950 text-xs">
              Rumus Perhitungan Nilai Akhir Transkrip Nilai &amp; SKL
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label
                className={`p-3 rounded-xl border-2 cursor-pointer transition flex items-start gap-2.5 ${
                  transcriptFormulaMode === 's1_to_s6_only'
                    ? 'border-blue-600 bg-white shadow-xs'
                    : 'border-slate-200 bg-white/70 hover:border-blue-300'
                }`}
              >
                <input
                  type="radio"
                  name="transcriptFormulaMode"
                  checked={transcriptFormulaMode === 's1_to_s6_only'}
                  onChange={() => setTranscriptFormulaMode('s1_to_s6_only')}
                  className="mt-0.5 text-blue-600"
                />
                <div>
                  <div className="font-bold text-slate-900">
                    (a) Rata-rata Nilai Semester 1 – 6 Saja
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Nilai tiap mapel diambil 100% dari rata-rata rapor Semester 1 s/d 6 (format 2 desimal).
                  </div>
                </div>
              </label>

              <label
                className={`p-3 rounded-xl border-2 cursor-pointer transition flex items-start gap-2.5 ${
                  transcriptFormulaMode === 's1_to_s6_plus_us'
                    ? 'border-blue-600 bg-white shadow-xs'
                    : 'border-slate-200 bg-white/70 hover:border-blue-300'
                }`}
              >
                <input
                  type="radio"
                  name="transcriptFormulaMode"
                  checked={transcriptFormulaMode === 's1_to_s6_plus_us'}
                  onChange={() => setTranscriptFormulaMode('s1_to_s6_plus_us')}
                  className="mt-0.5 text-blue-600"
                />
                <div>
                  <div className="font-bold text-slate-900">
                    (b) Kombinasi Rata-rata S1–S6 + Nilai Ujian Sekolah (US)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Menggabungkan rata-rata S1–S6 dan nilai Ujian Sekolah (US) sesuai persentase bobot.
                  </div>
                </div>
              </label>
            </div>

            {transcriptFormulaMode === 's1_to_s6_plus_us' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-white border border-blue-200 items-center">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Bobot Rata-rata S1–S6 (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={transcriptS16Weight}
                    onChange={(e) =>
                      setTranscriptS16Weight(
                        Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0))
                      )
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-center text-blue-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Bobot Nilai Ujian Sekolah / US (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={100 - Math.min(100, Math.max(0, transcriptS16Weight))}
                    onChange={(e) => {
                      const us = Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0));
                      setTranscriptS16Weight(100 - us);
                    }}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-center text-amber-800"
                  />
                </div>
                <div className="text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  <div className="font-bold text-slate-800">Simulasi Contoh (S1–6: 82.00 | US: 85.00):</div>
                  <div className="font-mono font-bold text-blue-700 mt-0.5">
                    Nilai Akhir ={' '}
                    {(
                      (82 * Math.min(100, Math.max(0, transcriptS16Weight)) +
                        85 * (100 - Math.min(100, Math.max(0, transcriptS16Weight)))) /
                      100
                    ).toFixed(2)}
                  </div>
                </div>
              </div>
            )}

            <div className="text-[11px] text-blue-800">
              Catatan: <strong>JUMLAH NILAI</strong> menjumlahkan 11 mata pelajaran dan{' '}
              <strong>RATA-RATA NILAI = JUMLAH NILAI ÷ 11</strong> (format 2 desimal, contoh 81.96).
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-2 shadow-xs transition"
            >
              <Save className="w-4 h-4" />
              Simpan Pengaturan Persuratan &amp; Rumus Nilai Kelulusan
            </button>
          </div>
        </form>
      </div>

      {/* PENGATURAN BOBOT NILAI RAPOR */}
      <PengaturanBobotNilaiView
        assessmentPolicy={assessmentPolicy}
        currentUser={currentUser}
        academicYear={school.activeAcademicYear}
        semester={school.activeSemester}
        onSaveAssessmentPolicy={onSaveAssessmentPolicy}
        embedded={true}
      />

      {/* Audit Logs Table */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <History className="w-5 h-5 text-slate-600" />
            Riwayat Aktivitas & Audit Log Sistem
          </div>
          <span className="text-xs text-slate-500 font-medium">
            Merekam seluruh perubahan data, sinkronisasi cloud & hak akses
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 w-40">Waktu</th>
                <th className="px-4 py-2.5 w-44">Pengguna & Peran</th>
                <th className="px-4 py-2.5 w-40">Aksi</th>
                <th className="px-4 py-2.5">Rincian Perubahan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2 text-slate-500 font-mono text-[11px]">{log.timestamp}</td>
                  <td className="px-4 py-2 font-bold text-slate-800">
                    <div>{log.userName}</div>
                    <span className="text-[10px] text-slate-400 uppercase font-normal">{log.role}</span>
                  </td>
                  <td className="px-4 py-2 font-semibold text-blue-700">{log.action}</td>
                  <td className="px-4 py-2 text-slate-600">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
