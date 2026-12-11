import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  Database,
  Download,
  HardDriveDownload,
  RefreshCw,
  RotateCcw,
  Save,
  Settings2,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuthRole } from '@/src/context/AuthRoleContext';
import { IwiMascotSettingsCard } from '@/src/components/IwiMascotSettingsCard';
import {
  BACKUPABLE_COLLECTIONS,
  createCloudBackupSnapshot,
  deleteCloudBackupSnapshot,
  exportFullDatabaseBackup,
  getDatabaseCollectionStats,
  purgeCollectionRecords,
  restoreDatabaseFromBackup,
  savePortalSystemConfig,
  subscribeCloudBackups,
  type BackupableCollectionName,
  type DatabaseBackupPayload,
  type DatabaseBackupRecord,
} from '@/src/firebase';

const COLLECTION_LABELS: Record<BackupableCollectionName, string> = {
  users: 'Pengguna Google / Email',
  verifiedEmployees: 'Pegawai & Operator Aktif',
  employeeRequests: 'Pengajuan Verifikasi NIP',
  ptspTickets: 'Tiket Layanan PTSP',
  tteVerifications: 'Registri Verifikasi QR TTE',
  newsArticles: 'Artikel Berita Portal',
  portalProfiles: 'Profil Kantor Kemenag',
  orgStructureItems: 'Struktur Organisasi',
  mediaCenterItems: 'Media Center (Foto & Video)',
  serviceUnitConfigs: 'Katalog Layanan & Berkas PTSP',
  infoSectionData: 'Menu Informasi & Excel',
  infoUnitConfigs: 'Identitas Unit Menu Informasi',
  guestbookEntries: 'Catatan Buku Tamu',
  publicComplaints: 'Laporan E-Pengaduan',
  spanLaporSubmissions: 'Laporan SPAN LAPOR!',
  skmResponses: 'Respon Survei IKM/SKM',
  downloadLogs: 'Riwayat Unduhan Dokumen',
  systemSettings: 'Pengaturan Sistem Portal',
};

export function DatabaseBackupPanel() {
  const { user, isAdmin, portalConfig } = useAuthRole();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [stats, setStats] = useState<Record<BackupableCollectionName, number> | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [cloudBackups, setCloudBackups] = useState<DatabaseBackupRecord[]>([]);
  const [snapshotTitle, setSnapshotTitle] = useState('');

  // Restore staging state
  const [stagedBackup, setStagedBackup] = useState<{
    sourceLabel: string;
    payload: DatabaseBackupPayload;
  } | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [selectedCollections, setSelectedCollections] = useState<BackupableCollectionName[]>([
    ...BACKUPABLE_COLLECTIONS,
  ]);
  const [confirmRestoreStep, setConfirmRestoreStep] = useState(false);

  // Purge staging state
  const [confirmPurgeTarget, setConfirmPurgeTarget] = useState<
    null | 'rejected_requests' | 'old_downloads' | 'all_guestbook'
  >(null);

  // Portal Settings local form
  const [autoGuestbookEnabled, setAutoGuestbookEnabled] = useState(
    portalConfig.autoGuestbookEnabled
  );
  const [allowOccasionalGuest, setAllowOccasionalGuest] = useState(
    portalConfig.allowOccasionalGuest
  );
  const [defaultViewAsEnabled, setDefaultViewAsEnabled] = useState(
    portalConfig.defaultViewAsEnabled
  );
  const [maintenanceNotice, setMaintenanceNotice] = useState(portalConfig.maintenanceNotice);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setAutoGuestbookEnabled(portalConfig.autoGuestbookEnabled);
    setAllowOccasionalGuest(portalConfig.allowOccasionalGuest);
    setDefaultViewAsEnabled(portalConfig.defaultViewAsEnabled);
    setMaintenanceNotice(portalConfig.maintenanceNotice);
  }, [portalConfig]);

  const refreshStats = async () => {
    setStatsLoading(true);
    try {
      const next = await getDatabaseCollectionStats();
      setStats(next);
    } catch {
      // handled gracefully
    } finally {
      setStatsLoading(false);
    }
  };

  useEffect(() => {
    if (!user || !isAdmin) return;
    void refreshStats();
    const unsub = subscribeCloudBackups(
      (rows) => setCloudBackups(rows),
      () => {
        // ignore transient error
      }
    );
    return () => unsub();
  }, [user, isAdmin]);

  if (!user || !isAdmin) return null;

  const totalDbRecords = stats
    ? Object.values(stats).reduce((sum, count) => sum + count, 0)
    : 0;

  const handleSaveSettings = async () => {
    setBusyAction('save-settings');
    setFeedback('');
    setErrorMsg('');
    try {
      await savePortalSystemConfig({
        adminUser: user,
        autoGuestbookEnabled,
        allowOccasionalGuest,
        defaultViewAsEnabled,
        maintenanceNotice,
        iwiMascotVariant: portalConfig.iwiMascotVariant,
      });
      setFeedback('Pengaturan sistem portal dan buku tamu otomatis berhasil disimpan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan sistem.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadJsonBackup = async () => {
    setBusyAction('download-json');
    setFeedback('');
    setErrorMsg('');
    try {
      const backup = await exportFullDatabaseBackup(user);
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `cadangan_database_kemenag_mura_${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setFeedback(
        `Cadangan lengkap berisi ${backup.totalRecords} dokumen dari ${BACKUPABLE_COLLECTIONS.length} koleksi berhasil diunduh.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat file cadangan database.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateCloudSnapshot = async () => {
    setBusyAction('create-cloud-snapshot');
    setFeedback('');
    setErrorMsg('');
    try {
      const snap = await createCloudBackupSnapshot({
        adminUser: user,
        title: snapshotTitle.trim() || `Snapshot Cadangan · ${new Date().toLocaleDateString('id-ID')}`,
      });
      setSnapshotTitle('');
      setFeedback(
        `Restore point cloud "${snap.title}" (${snap.totalRecords} dokumen) berhasil disimpan.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan snapshot cloud.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleStageJsonFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setFeedback('');
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as DatabaseBackupPayload;
      if (!parsed || typeof parsed !== 'object' || !parsed.collections) {
        throw new Error('Struktur file JSON bukan cadangan database portal Kemenag Murung Raya.');
      }
      const availableCols = BACKUPABLE_COLLECTIONS.filter((c) => c in parsed.collections);
      setStagedBackup({
        sourceLabel: `File Lokal: ${file.name}`,
        payload: parsed,
      });
      setSelectedCollections(availableCols);
      setConfirmRestoreStep(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file cadangan JSON.');
    }
  };

  const handleStageCloudSnapshot = (record: DatabaseBackupRecord) => {
    setErrorMsg('');
    setFeedback('');
    try {
      const parsed = JSON.parse(record.payloadJson) as DatabaseBackupPayload;
      const availableCols = BACKUPABLE_COLLECTIONS.filter((c) => c in parsed.collections);
      setStagedBackup({
        sourceLabel: `Snapshot Cloud: ${record.title}`,
        payload: parsed,
      });
      setSelectedCollections(availableCols);
      setConfirmRestoreStep(false);
    } catch {
      setErrorMsg('Snapshot cloud tidak dapat diuraikan.');
    }
  };

  const handleExecuteRestore = async () => {
    if (!stagedBackup) return;
    setBusyAction('execute-restore');
    setFeedback('');
    setErrorMsg('');
    try {
      const result = await restoreDatabaseFromBackup({
        adminUser: user,
        backup: stagedBackup.payload,
        mode: restoreMode,
        collectionsToRestore: selectedCollections,
      });
      setStagedBackup(null);
      setConfirmRestoreStep(false);
      await refreshStats();
      setFeedback(
        `Pengembalian cadangan selesai: ${result.totalRestored} dokumen berhasil dipulihkan${
          result.failedDocs > 0 ? ` (${result.failedDocs} dilewati)` : ''
        }.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memulihkan cadangan database.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadSnapshotJson = (record: DatabaseBackupRecord) => {
    const blob = new Blob([record.payloadJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `snapshot_${record.id}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDeleteSnapshot = async (record: DatabaseBackupRecord) => {
    setBusyAction(`del-snap-${record.id}`);
    setErrorMsg('');
    setFeedback('');
    try {
      await deleteCloudBackupSnapshot(record.id);
      setFeedback(`Snapshot "${record.title}" dihapus dari daftar cadangan cloud.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus snapshot cloud.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePurgeAction = async (
    target: 'rejected_requests' | 'old_downloads' | 'all_guestbook'
  ) => {
    setBusyAction(`purge-${target}`);
    setFeedback('');
    setErrorMsg('');
    try {
      let deleted = 0;
      if (target === 'rejected_requests') {
        deleted = await purgeCollectionRecords({
          adminUser: user,
          collectionName: 'employeeRequests',
          predicate: (_, data) => data.status === 'rejected',
        });
      } else if (target === 'old_downloads') {
        deleted = await purgeCollectionRecords({
          adminUser: user,
          collectionName: 'downloadLogs',
        });
      } else {
        deleted = await purgeCollectionRecords({
          adminUser: user,
          collectionName: 'guestbookEntries',
        });
      }
      setConfirmPurgeTarget(null);
      await refreshStats();
      setFeedback(`Pembersihan selesai: ${deleted} catatan berhasil dihapus dari database.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membersihkan data koleksi.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 dark:border-emerald-800 px-4 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/60 dark:border-red-800 px-4 py-2.5 text-xs font-semibold text-red-900 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 1. Ringkasan Koleksi Database */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Database className="w-4 h-4 text-amber-600" />
              <span>Status &amp; Kapasitas Koleksi Firestore ({totalDbRecords} Total Dokumen)</span>
            </h4>
            <p className="text-[11px] text-slate-500">
              Pemantauan jumlah rekaman aktif per tabel sebelum membuat cadangan atau melakukan pemulihan data.
            </p>
          </div>
          <button
            type="button"
            disabled={statsLoading}
            onClick={() => void refreshStats()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${statsLoading ? 'animate-spin' : ''}`} />
            <span>Segarkan Hitungan</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {BACKUPABLE_COLLECTIONS.map((col) => (
            <div
              key={col}
              className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 truncate">
                  {COLLECTION_LABELS[col]}
                </p>
                <p className="text-[10px] font-mono-tabular text-slate-400 truncate">{col}</p>
              </div>
              <span className="font-mono-tabular text-sm font-extrabold text-amber-700 dark:text-amber-300 shrink-0">
                {stats ? stats[col] : '…'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Cadangan & Restore Points */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 sm:p-5 space-y-4">
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <HardDriveDownload className="w-4 h-4" />
              <span>Buat Cadangan Database (Backup)</span>
            </h4>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              Simpan arsip seluruh koleksi database dalam format JSON ke komputer Anda atau sebagai Restore Point di Cloud.
            </p>
          </div>

          <button
            type="button"
            disabled={busyAction === 'download-json'}
            onClick={() => void handleDownloadJsonBackup()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold shadow-xs"
          >
            <Download className="w-4 h-4" />
            <span>
              {busyAction === 'download-json'
                ? 'Menyusun Cadangan JSON...'
                : 'Unduh Cadangan JSON Lengkap (Semua Koleksi)'}
            </span>
          </button>

          <div className="pt-3 border-t border-emerald-200 dark:border-emerald-800 space-y-2">
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
              Simpan Restore Point ke Cloud Firestore
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={140}
                value={snapshotTitle}
                onChange={(e) => setSnapshotTitle(e.target.value)}
                placeholder="Judul snapshot (misal: Sebelum Pembaruan SKM)"
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <button
                type="button"
                disabled={busyAction === 'create-cloud-snapshot'}
                onClick={() => void handleCreateCloudSnapshot()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 text-white text-xs font-bold shrink-0"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>Simpan Snapshot</span>
              </button>
            </div>
          </div>

          {cloudBackups.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Riwayat Restore Point Cloud ({cloudBackups.length})
              </p>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {cloudBackups.map((bk) => (
                  <div
                    key={bk.id}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">{bk.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {bk.createdAtLabel} · {bk.totalRecords} dokumen
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStageCloudSnapshot(bk)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-bold"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Pulihkan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadSnapshotJson(bk)}
                        title="Unduh file JSON snapshot ini"
                        className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100"
                      >
                        <Download className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === `del-snap-${bk.id}`}
                        onClick={() => void handleDeleteSnapshot(bk)}
                        title="Hapus snapshot"
                        className="p-1.5 rounded-md border border-red-200 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Pengembalian Cadangan (Restore) */}
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 p-4 sm:p-5 space-y-4">
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <RotateCcw className="w-4 h-4" />
              <span>Pengembalian Cadangan (Restore Database)</span>
            </h4>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              Unggah file JSON cadangan lokal atau pilih Restore Point Cloud di samping kiri untuk memeriksa dan memulihkan data.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleStageJsonFile(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dashed border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-xs font-bold text-amber-900 dark:text-amber-200"
          >
            <Upload className="w-4 h-4" />
            <span>Pilih File Cadangan JSON (.json) dari Komputer</span>
          </button>

          {stagedBackup ? (
            <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 p-3.5 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-extrabold text-slate-900 dark:text-white">
                    {stagedBackup.sourceLabel}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Dibuat: {stagedBackup.payload.exportedAtLabel || stagedBackup.payload.exportedAtIso} ·{' '}
                    {stagedBackup.payload.totalRecords} total rekaman
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStagedBackup(null);
                    setConfirmRestoreStep(false);
                  }}
                  className="text-[11px] font-bold text-slate-500 hover:text-slate-800"
                >
                  Tutup
                </button>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  Pilih Koleksi untuk Dipulihkan:
                </p>
                <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                  {BACKUPABLE_COLLECTIONS.filter(
                    (c) => c in stagedBackup.payload.collections
                  ).map((col) => {
                    const checked = selectedCollections.includes(col);
                    const count = Object.keys(
                      stagedBackup.payload.collections[col] || {}
                    ).length;
                    return (
                      <label
                        key={col}
                        className="flex items-center gap-1.5 p-1.5 rounded border border-slate-200 dark:border-slate-800 cursor-pointer text-[11px]"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setSelectedCollections((prev) =>
                              e.target.checked
                                ? [...prev, col]
                                : prev.filter((item) => item !== col)
                            );
                          }}
                        />
                        <span className="truncate font-semibold">{COLLECTION_LABELS[col]}</span>
                        <span className="ml-auto font-mono-tabular text-slate-500">({count})</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  Mode Pengembalian Cadangan:
                </label>
                <select
                  value={restoreMode}
                  onChange={(e) => setRestoreMode(e.target.value as 'merge' | 'replace')}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="merge">
                    Gabung / Timpa ID yang Sama (Aman — Pertahankan data baru lainnya)
                  </option>
                  <option value="replace">
                    Ganti Total Koleksi Terpilih (Hapus isi lama lalu muat cadangan)
                  </option>
                </select>
              </div>

              {confirmRestoreStep ? (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 space-y-2">
                  <p className="text-[11px] font-bold text-red-800 dark:text-red-300">
                    Konfirmasi: Pulihkan {selectedCollections.length} koleksi dengan mode &ldquo;
                    {restoreMode === 'replace' ? 'Ganti Total' : 'Gabung/Timpa'}&rdquo;?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyAction === 'execute-restore' || selectedCollections.length === 0}
                      onClick={() => void handleExecuteRestore()}
                      className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                    >
                      {busyAction === 'execute-restore' ? 'Memulihkan...' : 'Ya, Jalankan Restore'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRestoreStep(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={selectedCollections.length === 0}
                  onClick={() => setConfirmRestoreStep(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Mulai Pengembalian Cadangan ({selectedCollections.length} Koleksi)</span>
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 p-4 text-center text-[11px] text-slate-500">
              Belum ada cadangan yang dipilih. Pilih file JSON lokal atau klik tombol &ldquo;Pulihkan&rdquo; pada salah satu Restore Point Cloud.
            </div>
          )}
        </div>
      </div>

      {/* 3. Pengaturan Maskot Live Chat IWI */}
      <IwiMascotSettingsCard />

      {/* 4. Pengaturan Sistem Portal & Buku Tamu + Pembersihan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 sm:p-5 space-y-3">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Settings2 className="w-4 h-4 text-indigo-600" />
            <span>Pengaturan Operasional Portal &amp; Uji Coba Peran</span>
          </h4>

          <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={autoGuestbookEnabled}
              onChange={(e) => setAutoGuestbookEnabled(e.target.checked)}
              className="mt-0.5"
            />
            <div>
              <p className="font-bold text-slate-900 dark:text-white">
                Buku Tamu Otomatis Saat Login
              </p>
              <p className="text-[11px] text-slate-500">
                Catat otomatis setiap kunjungan User Public Google/Email, Pengunjung Sesekali, dan Pegawai ke koleksi buku tamu.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={allowOccasionalGuest}
              onChange={(e) => setAllowOccasionalGuest(e.target.checked)}
              className="mt-0.5"
            />
            <div>
              <p className="font-bold text-slate-900 dark:text-white">
                Izinkan Pengunjung Public Sesekali (Buku Tamu Cepat)
              </p>
              <p className="text-[11px] text-slate-500">
                Memungkinkan masyarakat yang hanya sesekali menggunakan layanan mengisi identitas cepat tanpa login permanen.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={defaultViewAsEnabled}
              onChange={(e) => setDefaultViewAsEnabled(e.target.checked)}
              className="mt-0.5"
            />
            <div>
              <p className="font-bold text-slate-900 dark:text-white">
                Tampilkan Bilah &ldquo;Lihat Sebagai&rdquo; Uji Coba Super Admin
              </p>
              <p className="text-[11px] text-slate-500">
                Menampilkan pengalih peran langsung di bagian atas portal khusus untuk sesi Super Admin.
              </p>
            </div>
          </label>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Pengumuman Sistem / Maintenance Banner (Opsional)
            </label>
            <input
              type="text"
              maxLength={300}
              value={maintenanceNotice}
              onChange={(e) => setMaintenanceNotice(e.target.value)}
              placeholder="Kosongkan jika layanan berjalan normal tanpa pengumuman khusus"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <button
            type="button"
            disabled={busyAction === 'save-settings'}
            onClick={() => void handleSaveSettings()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-xs font-bold"
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {busyAction === 'save-settings' ? 'Menyimpan...' : 'Simpan Pengaturan Sistem'}
            </span>
          </button>
        </div>

        {/* Pemeliharaan & Pembersihan Data */}
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20 p-4 sm:p-5 space-y-3">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
            <Trash2 className="w-4 h-4" />
            <span>Pemeliharaan &amp; Pembersihan Data Koleksi</span>
          </h4>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Disarankan membuat cadangan JSON terlebih dahulu sebelum membersihkan catatan lama.
          </p>

          {(
            [
              {
                id: 'rejected_requests',
                title: 'Bersihkan Pengajuan Pegawai yang Ditolak',
                desc: 'Menghapus antrean verifikasi NIP berstatus ditolak agar daftar pengajuan tetap rapi.',
              },
              {
                id: 'old_downloads',
                title: 'Bersihkan Log Riwayat Unduhan Dokumen',
                desc: 'Mengosongkan riwayat unduhan Zakat/Imsakiyah lama dari tabel downloadLogs.',
              },
              {
                id: 'all_guestbook',
                title: 'Reset Seluruh Catatan Buku Tamu',
                desc: 'Menghapus semua entri pada koleksi guestbookEntries untuk memulai periode pencatatan baru.',
              },
            ] as const
          ).map((item) => {
            const confirming = confirmPurgeTarget === item.id;
            return (
              <div
                key={item.id}
                className="p-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">{item.title}</p>
                  <p className="text-[11px] text-slate-500">{item.desc}</p>
                </div>
                {confirming ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyAction === `purge-${item.id}`}
                      onClick={() => void handlePurgeAction(item.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold"
                    >
                      Konfirmasi Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmPurgeTarget(null)}
                      className="px-2 py-1.5 rounded-lg border border-slate-300 text-[11px] font-semibold"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmPurgeTarget(item.id)}
                    className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-bold shrink-0"
                  >
                    Bersihkan
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
