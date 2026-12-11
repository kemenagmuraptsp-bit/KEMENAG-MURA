import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  Download,
  Globe,
  Search,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import writeXlsxFile, { type SheetData } from 'write-excel-file/browser';
import { useAuthRole } from '@/src/context/AuthRoleContext';
import {
  deleteGuestbookEntry,
  getLocalDateKey,
  subscribeGuestbookEntries,
  type GuestbookEntryRecord,
  type GuestbookVisitorType,
} from '@/src/firebase';
import { neutralizeSpreadsheetCell } from '@/src/utils/security';

const VISITOR_TYPE_LABELS: Record<GuestbookVisitorType, string> = {
  public_google: 'Public (Akun Google)',
  public_tamu: 'Public (Arsip)',
  pegawai: 'Pegawai Kemenag',
};

function getVisitorBadgeClass(vt: GuestbookVisitorType): string {
  switch (vt) {
    case 'pegawai':
      return 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800';
    case 'public_google':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800';
    default:
      return 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800';
  }
}

interface GuestbookConsolePanelProps {
  readOnly?: boolean;
}

export function GuestbookConsolePanel({ readOnly = false }: GuestbookConsolePanelProps) {
  const { user, isAdmin, isOperatorPtsp, isPimpinan, portalConfig } = useAuthRole();
  const [entries, setEntries] = useState<GuestbookEntryRecord[]>([]);
  const [filterType, setFilterType] = useState<'all' | GuestbookVisitorType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const canReadAll = isAdmin || isOperatorPtsp || isPimpinan;

  useEffect(() => {
    if (!user && !canReadAll) {
      setEntries([]);
      return;
    }
    const unsub = subscribeGuestbookEntries(
      user,
      canReadAll,
      (rows) => setEntries(rows),
      (err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data buku tamu.');
      }
    );
    return () => unsub();
  }, [user, canReadAll]);

  const todayKey = getLocalDateKey();

  const stats = useMemo(() => {
    let googleCount = 0;
    let pegawaiCount = 0;
    let todayCount = 0;
    entries.forEach((e) => {
      if (e.visitorType === 'public_google' || e.visitorType === 'public_tamu') googleCount += 1;
      else if (e.visitorType === 'pegawai') pegawaiCount += 1;
      if (e.visitedDateKey === todayKey) todayCount += 1;
    });
    return {
      total: entries.length,
      googleCount,
      pegawaiCount,
      todayCount,
    };
  }, [entries, todayKey]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (filterType !== 'all' && e.visitorType !== filterType) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        (e.email || '').toLowerCase().includes(q) ||
        (e.nip || '').toLowerCase().includes(q) ||
        (isAdmin && (e.ipAddress || '').toLowerCase().includes(q)) ||
        e.originOrUnit.toLowerCase().includes(q) ||
        e.purpose.toLowerCase().includes(q)
      );
    });
  }, [entries, filterType, searchQuery, isAdmin]);

  const handleExportExcel = async () => {
    if (filteredEntries.length === 0) return;
    setBusyId('export-xlsx');
    setErrorMsg('');
    setFeedback('');
    try {
      const headers = [
        'No',
        'Waktu Kunjungan',
        'Kategori Pengunjung',
        'Nama Lengkap',
        'Email / NIP',
        ...(isAdmin ? ['Alamat IP'] : []),
        'Asal Instansi / Unit Kerja',
        'No. HP',
        'Keperluan Layanan',
      ];
      const headerRow = headers.map((h) => ({
        value: neutralizeSpreadsheetCell(h),
        fontWeight: 'bold' as const,
        backgroundColor: '#ECFDF5',
        color: '#065F46',
      }));
      const bodyRows = filteredEntries.map((row, idx) => [
        { value: String(idx + 1) },
        { value: neutralizeSpreadsheetCell(row.visitedAtLabel || row.visitedDateKey) },
        { value: neutralizeSpreadsheetCell(VISITOR_TYPE_LABELS[row.visitorType]) },
        { value: neutralizeSpreadsheetCell(row.fullName) },
        { value: neutralizeSpreadsheetCell(row.nip ? `NIP ${row.nip}` : row.email || '-') },
        ...(isAdmin ? [{ value: neutralizeSpreadsheetCell(row.ipAddress || '-') }] : []),
        { value: neutralizeSpreadsheetCell(row.originOrUnit) },
        { value: neutralizeSpreadsheetCell(row.phone || '-') },
        { value: neutralizeSpreadsheetCell(row.purpose) },
      ]);

      const sheetData: SheetData = [headerRow, ...bodyRows];
      await writeXlsxFile(sheetData, {
        sheet: 'Buku Tamu PTSP',
      }).toFile(`buku_tamu_ptsp_kemenag_mura_${todayKey}.xlsx`);
      setFeedback(`Berhasil mengekspor ${filteredEntries.length} catatan buku tamu ke Excel.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengekspor Excel buku tamu.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConfirm = async (entry: GuestbookEntryRecord) => {
    setBusyId(`del-${entry.id}`);
    setErrorMsg('');
    setFeedback('');
    try {
      await deleteGuestbookEntry(entry.id);
      setConfirmDeleteId(null);
      setFeedback(`Catatan buku tamu "${entry.fullName}" berhasil dihapus.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus catatan buku tamu.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <BookOpenCheck className="w-3.5 h-3.5" />
            <span>Buku Tamu Digital Otomatis PTSP</span>
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Tercatat otomatis saat pengunjung Public (Akun Google) maupun Pegawai (NIP) masuk ke portal{isAdmin ? ' beserta Alamat IP pengunjung.' : '.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
              portalConfig.autoGuestbookEnabled
                ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            Auto-Catat: {portalConfig.autoGuestbookEnabled ? 'Aktif' : 'Nonaktif'}
          </span>
          <button
            type="button"
            disabled={filteredEntries.length === 0 || busyId === 'export-xlsx'}
            onClick={() => void handleExportExcel()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh Excel</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 dark:border-emerald-800 px-3.5 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/60 dark:border-red-800 px-3.5 py-2 text-xs font-semibold text-red-900 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
          <p className="text-[11px] font-semibold text-slate-500">Kunjungan Hari Ini</p>
          <p className="text-xl font-extrabold font-mono-tabular text-slate-900 dark:text-white mt-0.5">
            {stats.todayCount}
          </p>
        </div>
        <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20">
          <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
            Public (Akun Google)
          </p>
          <p className="text-xl font-extrabold font-mono-tabular text-emerald-900 dark:text-emerald-200 mt-0.5">
            {stats.googleCount}
          </p>
        </div>
        <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20">
          <p className="text-[11px] font-semibold text-indigo-800 dark:text-indigo-300">
            User Pegawai
          </p>
          <p className="text-xl font-extrabold font-mono-tabular text-indigo-900 dark:text-indigo-200 mt-0.5">
            {stats.pegawaiCount}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: `Semua (${stats.total})` },
              { id: 'public_google', label: `Public Google (${stats.googleCount})` },
              { id: 'pegawai', label: `Pegawai (${stats.pegawaiCount})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterType(f.id)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                filterType === f.id
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-emerald-700 dark:border-emerald-700'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isAdmin
                ? 'Cari nama, email, NIP, IP Address...'
                : 'Cari nama, NIP, instansi, keperluan...'
            }
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
          />
        </div>
      </div>

      {/* Entries list */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-950">
        {filteredEntries.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <Users className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
              Belum ada catatan buku tamu yang sesuai filter.
            </p>
            <p className="text-[11px] text-slate-500">
              Data kunjungan akan masuk otomatis saat pengunjung login dengan Akun Google atau Pegawai (NIP).
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredEntries.map((row) => {
              const isConfirming = confirmDeleteId === row.id;
              return (
                <div
                  key={row.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold ${getVisitorBadgeClass(
                          row.visitorType
                        )}`}
                      >
                        <UserCheck className="w-3 h-3" />
                        <span>{VISITOR_TYPE_LABELS[row.visitorType]}</span>
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-500">
                        {row.visitedAtLabel || row.visitedDateKey}
                      </span>
                      {row.nip && (
                        <span className="font-mono-tabular text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                          NIP {row.nip}
                        </span>
                      )}
                      {isAdmin && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono-tabular text-[10px] font-bold ${
                            row.ipAddress
                              ? 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800'
                              : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                          }`}
                        >
                          <Globe className="w-3 h-3" />
                          <span>IP: {row.ipAddress || 'Tidak terdeteksi'}</span>
                        </span>
                      )}
                    </div>
                    <p className="font-extrabold text-slate-900 dark:text-white">
                      {row.fullName}{' '}
                      <span className="font-normal text-slate-500">
                        — {row.originOrUnit}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      Keperluan: <span className="font-semibold">{row.purpose}</span>
                      {row.email ? ` · ${row.email}` : ''}
                      {row.phone ? ` · HP ${row.phone}` : ''}
                    </p>
                  </div>

                  {!readOnly && isAdmin && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            disabled={busyId === `del-${row.id}`}
                            onClick={() => void handleDeleteConfirm(row)}
                            className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold"
                          >
                            Hapus Ya
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded-lg border border-slate-300 text-[11px] font-semibold text-slate-600"
                          >
                            Batal
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(row.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-[11px] font-bold"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
