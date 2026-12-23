import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Edit,
  Search,
  Users,
  X
} from 'lucide-react';
import { Classroom, SchoolProfile, Student } from '../../types/erapor';
import {
  AgeBucketKey,
  AgeCalculationMode,
  buildStudentAgeRecapMatrix,
  GradeAgeRecapRow,
  resolveDefaultReferenceYear,
  StudentAgeEntry
} from '../../utils/studentAgeRecapHelper';

interface StudentAgeRecapSectionProps {
  students: Student[];
  classrooms: Classroom[];
  school?: Partial<SchoolProfile> | null;
  scopedClassLabel?: string;
  onEditStudent?: (student: Student) => void;
  canEditStudent?: (student: Student) => boolean;
}

interface ActiveDrilldownState {
  title: string;
  subtitle: string;
  entries: StudentAgeEntry[];
}

export const StudentAgeRecapSection: React.FC<StudentAgeRecapSectionProps> = ({
  students,
  classrooms,
  school,
  scopedClassLabel,
  onEditStudent,
  canEditStudent
}) => {
  const defaultRefYear = useMemo(() => resolveDefaultReferenceYear(school), [school]);
  const [referenceYear, setReferenceYear] = useState<number>(defaultRefYear);
  const [calcMode, setCalcMode] = useState<AgeCalculationMode>('dapodik_july_1');
  const [showGenderBreakdown, setShowGenderBreakdown] = useState<boolean>(false);
  const [activeModal, setActiveModal] = useState<ActiveDrilldownState | null>(null);
  const [modalSearch, setModalSearch] = useState('');

  useEffect(() => {
    setReferenceYear(defaultRefYear);
  }, [defaultRefYear]);

  // Close modal with Escape key
  useEffect(() => {
    if (!activeModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveModal(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeModal]);

  const yearOptions = useMemo(() => {
    const start = Math.min(defaultRefYear - 3, referenceYear - 1);
    const end = Math.max(defaultRefYear + 3, referenceYear + 1);
    const list: number[] = [];
    for (let y = start; y <= end; y++) {
      list.push(y);
    }
    return list;
  }, [defaultRefYear, referenceYear]);

  // Pure client-side calculation from loaded state (0 Firestore reads/writes)
  const recap = useMemo(
    () =>
      buildStudentAgeRecapMatrix({
        students,
        classrooms,
        referenceYear,
        mode: calcMode,
        includeInactive: false
      }),
    [students, classrooms, referenceYear, calcMode]
  );

  const methodDescription =
    calcMode === 'dapodik_july_1'
      ? `Cut-off 1 Juli ${referenceYear} (Standar PPDB / Dapodik)`
      : `Tahun Acuan (${referenceYear}) − Tahun Lahir`;

  const openCellDrilldown = (
    rowLabel: string,
    columnLabel: string,
    entries: StudentAgeEntry[],
    genderSuffix?: 'Laki-laki' | 'Perempuan'
  ) => {
    if (!entries || entries.length === 0) return;
    const titleParts = [rowLabel, columnLabel];
    if (genderSuffix) titleParts.push(genderSuffix);
    setModalSearch('');
    setActiveModal({
      title: titleParts.join(' · '),
      subtitle: `${methodDescription} · ${entries.length} siswa aktif`,
      entries
    });
  };

  const filteredModalEntries = useMemo(() => {
    if (!activeModal) return [];
    const q = modalSearch.trim().toLowerCase();
    if (!q) return activeModal.entries;
    return activeModal.entries.filter((item) => {
      const name = (item.student.name || '').toLowerCase();
      const nisn = (item.student.nisn || '').toLowerCase();
      const nis = (item.student.nis || '').toLowerCase();
      const cls = item.classroomName.toLowerCase();
      return name.includes(q) || nisn.includes(q) || nis.includes(q) || cls.includes(q);
    });
  }, [activeModal, modalSearch]);

  const renderCountButton = (
    count: number,
    onClick: () => void,
    options?: {
      isTotal?: boolean;
      isInvalid?: boolean;
      isSubRow?: boolean;
      genderTone?: 'L' | 'P';
    }
  ) => {
    if (count === 0) {
      return <span className="text-slate-300 font-normal select-none">0</span>;
    }

    const toneClass = options?.isInvalid
      ? 'text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200'
      : options?.genderTone === 'L'
        ? 'text-sky-700 hover:bg-sky-100/80'
        : options?.genderTone === 'P'
          ? 'text-rose-700 hover:bg-rose-100/80'
          : options?.isTotal
            ? 'text-slate-900 font-extrabold hover:bg-blue-100/70 hover:text-blue-800'
            : 'text-slate-800 font-bold hover:bg-blue-50 hover:text-blue-700';

    return (
      <button
        type="button"
        onClick={onClick}
        title={`Klik untuk melihat daftar ${count} siswa`}
        className={`inline-flex items-center justify-center min-w-[28px] h-7 px-2 rounded-md transition-colors cursor-pointer tabular-nums ${
          options?.isSubRow ? 'text-xs font-semibold' : 'text-[13px]'
        } ${toneClass}`}
      >
        {count}
      </button>
    );
  };

  const renderGradeRows = (row: GradeAgeRecapRow, isGrandTotal: boolean = false) => {
    const rowBg = isGrandTotal
      ? 'bg-slate-100/90 border-t-2 border-slate-300 font-bold'
      : 'bg-white hover:bg-slate-50/70';

    return (
      <React.Fragment key={row.key}>
        <tr className={`${rowBg} transition-colors`}>
          <td className="px-4 py-3 text-left whitespace-nowrap">
            <div className="flex items-center gap-2">
              <span className={`${isGrandTotal ? 'text-slate-900 font-extrabold' : 'text-slate-900 font-bold'}`}>
                {row.label}
              </span>
              {!isGrandTotal && row.totals.all.length > 0 && (
                <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                  (L:{row.totals.L.length} · P:{row.totals.P.length})
                </span>
              )}
            </div>
          </td>

          {recap.visibleColumns.map((col) => {
            const bucketEntries = row.cells[col.key as AgeBucketKey].all;
            const isInvalid = col.key === 'invalid';
            return (
              <td
                key={col.key}
                className={`px-2.5 py-2.5 text-center tabular-nums ${
                  isInvalid ? 'bg-amber-50/40' : ''
                }`}
              >
                {renderCountButton(
                  bucketEntries.length,
                  () => openCellDrilldown(row.label, col.label, bucketEntries),
                  { isTotal: isGrandTotal, isInvalid }
                )}
              </td>
            );
          })}

          <td className="px-4 py-2.5 text-center bg-slate-50/80 border-l border-slate-200 tabular-nums">
            {renderCountButton(
              row.totals.all.length,
              () => openCellDrilldown(row.label, 'Semua Usia', row.totals.all),
              { isTotal: true }
            )}
          </td>
        </tr>

        {showGenderBreakdown && (
          <>
            <tr className={`${isGrandTotal ? 'bg-slate-50/90' : 'bg-sky-50/25'} border-t border-slate-100`}>
              <td className="pl-8 pr-4 py-1.5 text-left text-[11px] font-semibold text-sky-700 whitespace-nowrap">
                ↳ Laki-laki (L)
              </td>
              {recap.visibleColumns.map((col) => {
                const entries = row.cells[col.key as AgeBucketKey].L;
                return (
                  <td key={col.key} className="px-2.5 py-1 text-center tabular-nums">
                    {renderCountButton(
                      entries.length,
                      () => openCellDrilldown(row.label, col.label, entries, 'Laki-laki'),
                      { isSubRow: true, genderTone: 'L', isInvalid: col.key === 'invalid' && entries.length > 0 }
                    )}
                  </td>
                );
              })}
              <td className="px-4 py-1 text-center bg-slate-50/60 border-l border-slate-200 tabular-nums">
                {renderCountButton(
                  row.totals.L.length,
                  () => openCellDrilldown(row.label, 'Semua Usia', row.totals.L, 'Laki-laki'),
                  { isSubRow: true, genderTone: 'L' }
                )}
              </td>
            </tr>

            <tr className={`${isGrandTotal ? 'bg-slate-50/90' : 'bg-rose-50/25'} border-t border-slate-100`}>
              <td className="pl-8 pr-4 py-1.5 text-left text-[11px] font-semibold text-rose-700 whitespace-nowrap">
                ↳ Perempuan (P)
              </td>
              {recap.visibleColumns.map((col) => {
                const entries = row.cells[col.key as AgeBucketKey].P;
                return (
                  <td key={col.key} className="px-2.5 py-1 text-center tabular-nums">
                    {renderCountButton(
                      entries.length,
                      () => openCellDrilldown(row.label, col.label, entries, 'Perempuan'),
                      { isSubRow: true, genderTone: 'P', isInvalid: col.key === 'invalid' && entries.length > 0 }
                    )}
                  </td>
                );
              })}
              <td className="px-4 py-1 text-center bg-slate-50/60 border-l border-slate-200 tabular-nums">
                {renderCountButton(
                  row.totals.P.length,
                  () => openCellDrilldown(row.label, 'Semua Usia', row.totals.P, 'Perempuan'),
                  { isSubRow: true, genderTone: 'P' }
                )}
              </td>
            </tr>
          </>
        )}
      </React.Fragment>
    );
  };

  return (
    <div className="space-y-4">
      {/* Control Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-600" />
              Rekap Umur Siswa per Tingkat Kelas
              {scopedClassLabel ? (
                <span className="text-xs font-semibold text-blue-700">({scopedClassLabel})</span>
              ) : null}
            </h2>
            <p className="text-xs text-slate-500">
              Kalkulasi dinamis langsung dari tanggal lahir siswa aktif di memori browser tanpa pembacaan ulang database.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none shrink-0 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 hover:bg-slate-100/80 transition">
            <input
              type="checkbox"
              checked={showGenderBreakdown}
              onChange={(e) => setShowGenderBreakdown(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-0"
            />
            <Users className="w-3.5 h-3.5 text-slate-500" />
            <span>Tampilkan Rincian L/P</span>
          </label>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center gap-4 justify-between">
          {/* Tahun Acuan */}
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              Tahun Acuan:
            </span>
            <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setReferenceYear((y) => Math.max(2000, y - 1))}
                className="px-2 py-1.5 text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                title="Kurangi Tahun Acuan"
                aria-label="Kurangi Tahun Acuan"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <select
                value={referenceYear}
                onChange={(e) => setReferenceYear(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-bold text-slate-900 bg-white focus:outline-none tabular-nums cursor-pointer"
                aria-label="Pilih Tahun Acuan"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y} {y === defaultRefYear ? '(Aktif)' : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setReferenceYear((y) => Math.min(2100, y + 1))}
                className="px-2 py-1.5 text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                title="Tambah Tahun Acuan"
                aria-label="Tambah Tahun Acuan"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Patokan Hitung Umur */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700">Patokan Hitung Umur:</span>
            <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => setCalcMode('dapodik_july_1')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  calcMode === 'dapodik_july_1'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cut-off 1 Juli {referenceYear} (Dapodik/PPDB)
              </button>
              <button
                type="button"
                onClick={() => setCalcMode('calendar_year')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  calcMode === 'calendar_year'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {referenceYear} − Tahun Lahir
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">Total Siswa Aktif</div>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {recap.totalStudents}{' '}
            <span className="text-xs font-medium text-slate-500">
              (L: {recap.maleCount} · P: {recap.femaleCount})
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">Rata-rata Usia ({referenceYear})</div>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {recap.averageAgeYears !== null ? `${recap.averageAgeYears} Th` : '-'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">Kelompok Usia Terbanyak</div>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {recap.dominantBucket ? (
              <>
                {recap.dominantBucket.label}{' '}
                <span className="text-xs font-semibold text-blue-700">
                  ({recap.dominantBucket.count} siswa)
                </span>
              </>
            ) : (
              '-'
            )}
          </div>
        </div>

        <div
          className={`border rounded-xl px-4 py-3 ${
            recap.invalidDobCount > 0
              ? 'bg-amber-50/70 border-amber-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-500">Kelengkapan Tanggal Lahir</div>
          {recap.invalidDobCount > 0 ? (
            <button
              type="button"
              onClick={() =>
                openCellDrilldown(
                  'Semua Tingkat',
                  'Tanggal Lahir Belum Diisi / Invalid',
                  recap.totalRow.cells.invalid.all
                )
              }
              className="mt-0.5 text-left flex items-center gap-1.5 text-sm font-bold text-amber-800 hover:underline cursor-pointer tabular-nums"
            >
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{recap.invalidDobCount} siswa belum valid</span>
            </button>
          ) : (
            <div className="text-sm font-bold text-emerald-700 mt-1">
              100% Terisi Valid
            </div>
          )}
        </div>
      </div>

      {/* Age Matrix Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <span>
            Patokan aktif: <strong className="text-slate-900">{methodDescription}</strong>
          </span>
          <span className="text-slate-500">
            Klik angka pada sel tabel untuk melihat daftar nama siswa di kelompok umur tersebut.
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold">
              <tr>
                <th className="px-4 py-3 text-left whitespace-nowrap min-w-[160px]">
                  Tingkat Kelas
                </th>
                {recap.visibleColumns.map((col) => (
                  <th
                    key={col.key}
                    className={`px-2.5 py-3 text-center whitespace-nowrap min-w-[66px] ${
                      col.key === 'invalid' ? 'bg-amber-50/70 text-amber-800' : ''
                    }`}
                  >
                    {col.shortLabel}
                  </th>
                ))}
                <th className="px-4 py-3 text-center whitespace-nowrap bg-slate-100/80 border-l border-slate-200 min-w-[86px]">
                  Jumlah Total
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200">
              {recap.rows.map((row) => renderGradeRows(row, false))}
              {renderGradeRows(recap.totalRow, true)}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive Drill-Down Modal */}
      {activeModal && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900">{activeModal.title}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{activeModal.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Tutup daftar siswa"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={modalSearch}
                  onChange={(e) => setModalSearch(e.target.value)}
                  placeholder="Cari nama, NISN, atau kelas..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="text-xs font-medium text-slate-600 tabular-nums">
                Menampilkan <strong className="text-slate-900">{filteredModalEntries.length}</strong> dari{' '}
                {activeModal.entries.length} siswa
              </div>
            </div>

            <div className="overflow-y-auto flex-1">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5 text-center w-10">No</th>
                    <th className="px-4 py-2.5">Nama Lengkap Siswa</th>
                    <th className="px-4 py-2.5">NISN / NIS</th>
                    <th className="px-3 py-2.5 text-center">JK</th>
                    <th className="px-4 py-2.5">Kelas / Rombel</th>
                    <th className="px-4 py-2.5">Tanggal Lahir</th>
                    <th className="px-4 py-2.5">Umur Tepat</th>
                    {onEditStudent && <th className="px-3 py-2.5 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredModalEntries.length === 0 ? (
                    <tr>
                      <td
                        colSpan={onEditStudent ? 8 : 7}
                        className="px-4 py-8 text-center text-slate-400"
                      >
                        Tidak ada siswa yang cocok dengan kata kunci pencarian.
                      </td>
                    </tr>
                  ) : (
                    filteredModalEntries.map((entry, idx) => {
                      const allowEdit =
                        Boolean(onEditStudent) &&
                        (canEditStudent ? canEditStudent(entry.student) : true);
                      return (
                        <tr key={entry.student.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-2.5 text-center text-slate-500 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-2.5 font-bold text-slate-900">
                            {entry.student.name}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-700 tabular-nums">
                            <div>{entry.student.nisn || '-'}</div>
                            <div className="text-[11px] text-slate-500">
                              NIS: {entry.student.nis || '-'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center font-semibold text-slate-700">
                            {entry.student.gender}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                            {entry.classroomName}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {entry.dobDisplay}
                          </td>
                          <td className="px-4 py-2.5 font-semibold tabular-nums whitespace-nowrap">
                            {entry.ageYears !== null ? (
                              <span className="text-slate-900">{entry.exactAgeLabel}</span>
                            ) : (
                              <span className="text-amber-700">{entry.exactAgeLabel}</span>
                            )}
                          </td>
                          {onEditStudent && (
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              {allowEdit && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveModal(null);
                                    onEditStudent(entry.student);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-blue-700 hover:bg-blue-50 cursor-pointer"
                                  title="Edit biodata & tanggal lahir siswa"
                                >
                                  <Edit className="w-3 h-3" />
                                  Edit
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

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
