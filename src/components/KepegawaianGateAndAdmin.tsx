import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  CheckSquare,
  Clock,
  Database,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FolderCog,
  Globe,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Newspaper,
  Paperclip,
  Phone,
  Printer,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Ticket,
  Trash2,
  UserCheck,
  UserCog,
  UserPlus,
  UserX,
  Users,
  X,
  XCircle,
  Wifi,
  ServerCog,
} from 'lucide-react';
import { useAuthRole } from '@/src/context/AuthRoleContext';
import {
  KUA_BRANCHES,
  PTSP_UNIT_OPTIONS,
  SERVICE_UNITS,
} from '@/src/data/kemenagData';
import type { ServiceUnit } from '@/src/types';
import { TicketAttachmentPreviewModal } from '@/src/components/RequirementUploadSection';
import { OfficialTteDocumentModal } from '@/src/components/OfficialTteDocumentModal';
import { isSafeAttachmentDataUrl, sanitizeDownloadFileName } from '@/src/utils/security';
import { InformasiManagerPanel } from '@/src/components/InformasiManagerPanel';
import { AdminBeritaWorkspace } from '@/src/components/AdminBeritaWorkspace';
import { GuestbookConsolePanel } from '@/src/components/GuestbookConsolePanel';
import { DatabaseBackupPanel } from '@/src/components/DatabaseBackupPanel';
import { IwiMascotSettingsCard } from '@/src/components/IwiMascotSettingsCard';
import { ServiceCatalogManagerPanel } from '@/src/components/ServiceCatalogManagerPanel';
import { SmtpEmailSettingsPanel } from '@/src/components/SmtpEmailSettingsPanel';
import {
  buildOfficialTteDocument,
  formatAttachmentBytes,
  generateSuggestedTteDocNumber,
} from '@/src/utils/serviceDocumentTemplates';
import {
  buildCompletionMailtoHref,
  notifyPtspCompletionByEmail,
  resolveTicketRecipientEmail,
} from '@/src/utils/ptspEmailNotification';
import {
  DEFAULT_BSRE_TTE_CONFIG,
  approveEmployeeVerification,
  deleteVerifiedEmployeeAccount,
  fetchTicketAttachments,
  mapFirebaseAuthError,
  pimpinanEndorseTteTicket,
  provisionEmployeeAccountByAdmin,
  ptspVerifyAndDispatchTicket,
  recordTicketEmailDeliveryStatus,
  registerTteVerificationRecord,
  rejectEmployeeVerification,
  sanitizeNipDigits,
  saveBsreTteConfig,
  seksiInspectAndSendTteTicket,
  submitEmployeeVerificationRequest,
  subscribeAllEmployeeRequests,
  subscribeAllGoogleUsers,
  subscribeAllVerifiedEmployees,
  subscribeBsreTteConfig,
  subscribePtspTickets,
  subscribePublicComplaints,
  subscribeSkmResponses,
  subscribeSpanLaporSubmissions,
  testBsreGatewayConnection,
  toggleVerifiedEmployeeStatus,
  updateCloudTicketStatus,
  updateVerifiedEmployeeCategory,
  updateVerifiedEmployeeDetails,
  type BsreEnvironment,
  type BsreSigningMode,
  type BsreTteConfigRecord,
  type CloudPtspTicketAttachment,
  type CloudPtspTicketRecord,
  type CloudPublicComplaintRecord,
  type CloudSkmResponseRecord,
  type CloudSpanLaporRecord,
  type EmployeeOperatorRole,
  type EmployeeRequestRecord,
  type EmployeeUnitCategory,
  type OperatorUnitAssignment,
  type PtspTicketStatus,
  type SeksiUnitId,
  type TicketSubscriptionScope,
  type UserProfileRecord,
  type VerifiedEmployeeRecord,
} from '@/src/firebase';

const UNIT_CATEGORY_LABELS: Record<EmployeeUnitCategory, string> = {
  kankemenag: 'Kantor Kemenag Kab. Murung Raya',
  kua_kecamatan: 'KUA Kecamatan',
  madrasah: 'Madrasah Negeri / Satker Pendidikan',
};

const OPERATOR_ROLE_LABELS: Record<EmployeeOperatorRole, string> = {
  pegawai: 'Pegawai Biasa',
  operator_ptsp: 'Operator PTSP',
  operator_seksi: 'Operator Seksi',
  admin_berita: 'Admin Berita (Publikasi Satker & Umum)',
  pimpinan: 'Pimpinan (Pengesahan TTE)',
};

function getTodayIndonesianDate(): string {
  return new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function getUnitTitleById(unitId: OperatorUnitAssignment | undefined): string {
  if (!unitId || unitId === 'all') return 'Semua Layanan PTSP';
  return PTSP_UNIT_OPTIONS.find((u) => u.id === unitId)?.title || unitId;
}

const SEKSI_SHORT_BADGE: Record<string, string> = {
  sekretariat: 'SEKRETARIAT',
  'bimas-islam': 'BIMAS ISLAM',
  pendis: 'PENDIS',
  'bimas-hindu': 'BIMAS HINDU',
  'bimas-kristen': 'BIMAS KRISTEN',
  kepegawaian: 'KEPEGAWAIAN',
};

function resolveTicketRequirements(
  ticket: CloudPtspTicketRecord,
  customUnits: ServiceUnit[] = SERVICE_UNITS
): string[] {
  const pool = customUnits.length > 0 ? customUnits : SERVICE_UNITS;
  const unit = pool.find((u) => u.id === ticket.unitId);
  const sub =
    unit?.subServices.find((s) => s.id === ticket.subServiceId) ||
    unit?.subServices.find((s) => s.title.toLowerCase() === ticket.serviceTitle.toLowerCase());
  if (sub && sub.requirements.length > 0) {
    return sub.requirements;
  }
  return [
    'Surat Permohonan / Formulir Resmi Layanan',
    'Identitas Pemohon (KTP / NIP / Kartu Pegawai)',
    'Dokumen Pendukung Kelengkapan Usulan',
  ];
}

function parseCheckedPattern(pattern: string | undefined, total: number): boolean[] {
  const result: boolean[] = [];
  for (let i = 0; i < total; i += 1) {
    result.push(pattern?.[i] === '1');
  }
  return result;
}

function encodeCheckedPattern(flags: boolean[]): string {
  return flags.map((f) => (f ? '1' : '0')).join('');
}

function resolveDefaultSeksiUnit(unitId: string): SeksiUnitId {
  const found = PTSP_UNIT_OPTIONS.find((u) => u.id === unitId);
  return (found ? found.id : 'sekretariat') as SeksiUnitId;
}

function getTicketStatusBadgeClass(status: PtspTicketStatus): string {
  switch (status) {
    case 'TTE Sah (Selesai)':
    case 'Selesai':
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
    case 'Siap TTE':
      return 'bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800';
    case 'Disposisi ke Seksi':
    case 'Telaah Seksi':
      return 'bg-teal-50 text-teal-700 border border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800';
    case 'Diterima PTSP':
      return 'bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800';
    case 'Ditolak PTSP':
    case 'Ditolak Seksi':
      return 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
    case 'Perlu Revisi':
    case 'Menunggu Berkas':
      return 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
    case 'Diproses Verifikasi':
    default:
      return 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800';
  }
}

function getTicketDisplayStatus(status: PtspTicketStatus): string {
  return status === 'Diproses Verifikasi' ? 'Menunggu Verifikasi' : status;
}

function formatTicketActionError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Gagal memproses tiket.');
  if (raw.includes('Missing or insufficient permissions') || raw.includes('permission-denied')) {
    return 'Akses pembaruan tiket ditolak oleh aturan keamanan Firestore. Pastikan akun Operator aktif di Konsol Super Admin dan aturan Firestore terbaru sudah diterapkan. Detail: ' + raw;
  }
  return raw;
}

export function AccountAccessBanner({
  showAdminPanel,
  onToggleAdminPanel,
  showOperatorPanel,
  onToggleOperatorPanel,
}: {
  showAdminPanel: boolean;
  onToggleAdminPanel: () => void;
  showOperatorPanel?: boolean;
  onToggleOperatorPanel?: () => void;
}) {
  const {
    user,
    isNipSession,
    authLoading,
    authError,
    isAdmin,
    isOperatorPtsp,
    isOperatorSeksi,
    isAdminBerita,
    isPimpinan,
    isSimulatingRole,
    assignedUnitTitle,
    myVerifiedEmployee,
    isVerifiedEmployee,
    isVerifiedKuaEmployee,
    openLoginModal,
    signOut,
    clearAuthError,
    resetViewAs,
  } = useAuthRole();

  const isAnyOperator =
    !isAdmin && (isOperatorPtsp || isOperatorSeksi || isAdminBerita || isPimpinan);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 p-5 space-y-3 shadow-2xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isAdmin
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                : isAnyOperator
                ? 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                : isVerifiedEmployee
                ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300'
                : user
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {isAdmin ? (
              <ShieldCheck className="w-5 h-5" />
            ) : isAnyOperator ? (
              <UserCog className="w-5 h-5" />
            ) : isVerifiedEmployee ? (
              <BadgeCheck className="w-5 h-5" />
            ) : user ? (
              <UserCheck className="w-5 h-5" />
            ) : (
              <Users className="w-5 h-5" />
            )}
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
                {authLoading
                  ? 'Memeriksa Sesi Akun...'
                  : isAdmin
                  ? 'Mode Super Admin Portal Kemenag Mura'
                  : isPimpinan
                  ? 'Mode Admin Pimpinan — Monitoring Layanan & Validasi TTE'
                  : isOperatorPtsp
                  ? 'Mode Admin Layanan PTSP (Verifikasi & Disposisi Berjenjang)'
                  : isOperatorSeksi
                  ? `Mode Admin Satker — ${assignedUnitTitle || 'Unit Teknis'}`
                  : isAdminBerita
                  ? 'Mode Admin Berita — Publikasi Satker & Umum'
                  : isVerifiedKuaEmployee
                  ? 'Pegawai KUA Kecamatan Terverifikasi'
                  : isVerifiedEmployee
                  ? 'Pegawai Terverifikasi Kemenag Murung Raya'
                  : user && isNipSession
                  ? 'Akun NIP Terhubung — Menunggu Verifikasi Super Admin'
                  : user
                  ? 'Akun Google Terhubung (User Public)'
                  : 'Akses Layanan PTSP (Wajib Login Akun Google)'}
              </span>
              {isSimulatingRole && (
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
                  Simulasi Lihat Sebagai
                </span>
              )}
              {myVerifiedEmployee?.status === 'active' && !isAdmin && !isSimulatingRole && (
                <span className="text-[11px] font-mono-tabular font-semibold px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300">
                  NIP {myVerifiedEmployee.nip}
                </span>
              )}
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isAdmin ? (
                <>
                  Login sebagai <strong className="font-semibold">{user?.email}</strong>. Anda
                  memiliki kewenangan penuh <strong>Super Admin</strong> untuk mengelola berita,
                  akun admin peran di bawahnya, <strong>Buku Tamu</strong>, fitur uji coba{' '}
                  <strong>Lihat Sebagai</strong>, serta <strong>Cadangan &amp; Pemulihan Database</strong>.
                </>
              ) : isPimpinan ? (
                <>
                  <strong className="font-semibold">
                    {myVerifiedEmployee?.fullName || user?.displayName}
                  </strong>{' '}
                  ({myVerifiedEmployee?.jabatan || 'Pimpinan'} ·{' '}
                  {myVerifiedEmployee?.unitKerja || 'Kankemenag Murung Raya'}). Anda bertugas
                  melakukan <strong>Monitoring Hasil Layanan &amp; SKM</strong> serta{' '}
                  <strong>Validasi TTE</strong>.
                </>
              ) : isOperatorPtsp ? (
                <>
                  <strong className="font-semibold">
                    {myVerifiedEmployee?.fullName || user?.displayName}
                  </strong>{' '}
                  ({myVerifiedEmployee?.unitKerja || 'Loket PTSP'}). Setiap layanan masuk diverifikasi
                  terlebih dahulu kelengkapannya, lalu diteruskan ke <strong>Admin Satker</strong>{' '}
                  secara berjenjang.
                </>
              ) : isOperatorSeksi ? (
                <>
                  <strong className="font-semibold">
                    {myVerifiedEmployee?.fullName || user?.displayName}
                  </strong>{' '}
                  ({myVerifiedEmployee?.unitKerja || assignedUnitTitle}). Anda memproses layanan
                  masuk dan data informasi untuk bidang <strong>{assignedUnitTitle}</strong>.
                </>
              ) : isAdminBerita ? (
                <>
                  <strong className="font-semibold">
                    {myVerifiedEmployee?.fullName || user?.displayName}
                  </strong>{' '}
                  ({myVerifiedEmployee?.unitKerja || 'Humas & Publikasi'}). Anda bertugas mengelola
                  berita portal, klasifikasi satker, profil kantor, struktur organisasi, serta Media
                  Center.
                </>
              ) : isVerifiedKuaEmployee ? (
                <>
                  <strong className="font-semibold">
                    {myVerifiedEmployee?.fullName || user?.displayName}
                  </strong>{' '}
                  ({myVerifiedEmployee?.unitKerja}). Akses ke menu <strong>F. KEPEGAWAIAN</strong>{' '}
                  dan layanan khusus KUA Kecamatan (<strong>Tauliyah Wali Hakim</strong>) terbuka,
                  dan buku tamu harian tercatat otomatis.
                </>
              ) : isVerifiedEmployee ? (
                <>
                  <strong className="font-semibold">
                    {myVerifiedEmployee?.fullName || user?.displayName}
                  </strong>{' '}
                  ({myVerifiedEmployee?.unitKerja}). Akses menu <strong>F. KEPEGAWAIAN</strong> dan
                  layanan umum terbuka, serta kehadiran buku tamu tercatat otomatis.
                </>
              ) : user && isNipSession ? (
                <>
                  Terhubung dengan <strong className="font-semibold">NIP {user.email?.split('@')[0]}</strong>{' '}
                  ({user.displayName || 'Pegawai'}). Riwayat layanan A–E aktif; akses Kepegawaian
                  menunggu persetujuan Super Admin.
                </>
              ) : user ? (
                <>
                  Masuk sebagai <strong className="font-semibold">{user.displayName || user.email}</strong>{' '}
                  ({user.email}). Pengajuan layanan umum (Bidang A–E) dan catatan buku tamu harian
                  tersinkron otomatis.
                </>
              ) : (
                <>
                  Setiap pengunjung publik wajib masuk menggunakan <strong>Akun Google</strong> untuk mengakses dan mengajukan layanan Bidang A–E (alamat IP login tercatat untuk keamanan), atau gunakan{' '}
                  <strong>Login Pegawai (NIP)</strong> untuk mengakses menu{' '}
                  <strong>Kepegawaian</strong>.
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isSimulatingRole && (
            <button
              type="button"
              onClick={resetViewAs}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Kembali ke Super Admin</span>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={onToggleAdminPanel}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                showAdminPanel
                  ? 'bg-amber-600 text-white hover:bg-amber-700'
                  : 'bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-800 hover:bg-amber-200 dark:hover:bg-amber-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {showAdminPanel
                  ? 'Tutup Konsol Super Admin'
                  : 'Konsol Super Admin (Berita, Peran & Database)'}
              </span>
            </button>
          )}

          {isAnyOperator && onToggleOperatorPanel && (
            <button
              type="button"
              onClick={onToggleOperatorPanel}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                showOperatorPanel
                  ? 'bg-teal-700 text-white hover:bg-teal-800'
                  : 'bg-teal-100 dark:bg-teal-950 text-teal-900 dark:text-teal-300 border border-teal-300 dark:border-teal-800 hover:bg-teal-200 dark:hover:bg-teal-900'
              }`}
            >
              <UserCog className="w-3.5 h-3.5" />
              <span>
                {showOperatorPanel
                  ? isPimpinan
                    ? 'Tutup Konsol Pimpinan'
                    : isAdminBerita
                    ? 'Tutup Konsol Berita'
                    : 'Tutup Konsol Admin'
                  : isPimpinan
                  ? 'Konsol Monitoring & TTE Pimpinan'
                  : isOperatorPtsp
                  ? 'Konsol Admin Layanan PTSP'
                  : isAdminBerita
                  ? 'Konsol Admin Berita'
                  : 'Konsol Admin Satker'}
              </span>
            </button>
          )}

          {!user ? (
            <>
              <button
                type="button"
                onClick={() => openLoginModal('google')}
                disabled={authLoading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Masuk Akun Google</span>
              </button>
              <button
                type="button"
                onClick={() => openLoginModal('pegawai')}
                disabled={authLoading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-xs font-bold transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Login Pegawai (NIP)</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>
                Keluar {isNipSession ? `(NIP ${user.email?.split('@')[0]})` : ''}
              </span>
            </button>
          )}
        </div>
      </div>

      {authError && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-3.5 py-2 text-xs text-red-700 dark:text-red-300">
          <span>{authError}</span>
          <button type="button" onClick={clearAuthError} className="font-bold underline">
            Tutup
          </button>
        </div>
      )}
    </div>
  );
}

export function OperatorTicketConsole() {
  const {
    user,
    isAdmin,
    isOperatorPtsp,
    isOperatorSeksi,
    isAdminBerita,
    isPimpinan,
    assignedUnitId,
    assignedUnitTitle,
    myVerifiedEmployee,
    serviceUnits,
  } = useAuthRole();
  const [consoleMode, setConsoleMode] = useState<
    'monitoring' | 'tickets' | 'bsre' | 'guestbook' | 'informasi' | 'mascot'
  >(isPimpinan ? 'monitoring' : 'tickets');
  const [tickets, setTickets] = useState<CloudPtspTicketRecord[]>([]);
  const [monitoringComplaints, setMonitoringComplaints] = useState<CloudPublicComplaintRecord[]>([]);
  const [monitoringSpanReports, setMonitoringSpanReports] = useState<CloudSpanLaporRecord[]>([]);
  const [monitoringSkmRows, setMonitoringSkmRows] = useState<CloudSkmResponseRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('semua');
  const [activeTicket, setActiveTicket] = useState<CloudPtspTicketRecord | null>(null);
  const [previewTicket, setPreviewTicket] = useState<{
    ticket: CloudPtspTicketRecord;
    mode: 'resi' | 'tte';
  } | null>(null);

  const [checkedFlags, setCheckedFlags] = useState<boolean[]>([]);
  const [modalNote, setModalNote] = useState('');
  const [targetSeksiId, setTargetSeksiId] = useState<SeksiUnitId>('sekretariat');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [modalFeedback, setModalFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [listErrorMsg, setListErrorMsg] = useState('');

  const [modalAttachments, setModalAttachments] = useState<CloudPtspTicketAttachment[]>([]);
  const [attachmentsLoading, setAttachmentsLoading] = useState(false);
  const [attachmentsError, setAttachmentsError] = useState('');
  const [previewAttachment, setPreviewAttachment] = useState<CloudPtspTicketAttachment | null>(null);
  const [tteDocNumberInput, setTteDocNumberInput] = useState('');

  const [bsreConfig, setBsreConfig] = useState<BsreTteConfigRecord>(DEFAULT_BSRE_TTE_CONFIG);
  const [bsreDraft, setBsreDraft] = useState<BsreTteConfigRecord>(DEFAULT_BSRE_TTE_CONFIG);
  const [bsreSaving, setBsreSaving] = useState(false);
  const [bsreTesting, setBsreTesting] = useState(false);
  const [bsreFeedback, setBsreFeedback] = useState('');
  const [bsreError, setBsreError] = useState('');
  const [bsreSessionPassphrase, setBsreSessionPassphrase] = useState('');

  useEffect(() => {
    if (isPimpinan) {
      setConsoleMode('monitoring');
    } else {
      setConsoleMode('tickets');
    }
  }, [isPimpinan, isOperatorPtsp, isOperatorSeksi, isAdminBerita]);

  useEffect(() => {
    if (!user || isAdmin || !isPimpinan) return;
    const unsub = subscribeBsreTteConfig(
      (cfg) => {
        setBsreConfig(cfg);
        setBsreDraft(cfg);
      },
      () => {
        // fallback ke default jika dokumen belum dibuat
      }
    );
    return () => unsub();
  }, [user, isAdmin, isPimpinan]);

  useEffect(() => {
    if (!user || isAdmin || isAdminBerita || (!isOperatorPtsp && !isOperatorSeksi && !isPimpinan)) {
      return;
    }
    setListErrorMsg('');
    const scope: TicketSubscriptionScope =
      isOperatorPtsp || isPimpinan ? { mode: 'all' } : { mode: 'unit', unitId: assignedUnitId };
    const unsub = subscribePtspTickets(
      user,
      scope,
      setTickets,
      (err) => {
        setListErrorMsg(formatTicketActionError(err));
      }
    );
    return () => unsub();
  }, [user, isAdmin, isAdminBerita, isOperatorPtsp, isOperatorSeksi, isPimpinan, assignedUnitId]);

  useEffect(() => {
    if (!user || isAdmin || !isPimpinan) {
      setMonitoringComplaints([]);
      setMonitoringSpanReports([]);
      setMonitoringSkmRows([]);
      return;
    }
    const u1 = subscribePublicComplaints(user, true, setMonitoringComplaints, () => {});
    const u2 = subscribeSpanLaporSubmissions(user, true, setMonitoringSpanReports, () => {});
    const u3 = subscribeSkmResponses(user, true, setMonitoringSkmRows, () => {});
    return () => {
      u1();
      u2();
      u3();
    };
  }, [user, isAdmin, isPimpinan]);

  useEffect(() => {
    if (!activeTicket) {
      setModalAttachments([]);
      setAttachmentsLoading(false);
      setAttachmentsError('');
      return;
    }
    let cancelled = false;
    setAttachmentsLoading(true);
    setAttachmentsError('');
    setModalAttachments([]);
    fetchTicketAttachments(activeTicket.id)
      .then((rows) => {
        if (!cancelled) setModalAttachments(rows);
      })
      .catch((err) => {
        if (!cancelled) setAttachmentsError(formatTicketActionError(err));
      })
      .finally(() => {
        if (!cancelled) setAttachmentsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTicket?.id]);

  const operatorDisplayName =
    myVerifiedEmployee?.fullName ||
    user?.displayName ||
    (isPimpinan ? 'Pimpinan Kemenag Mura' : isOperatorPtsp ? 'Operator PTSP' : 'Operator Seksi');

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter === 'perlu_aksi') {
        if (isOperatorPtsp && t.status !== 'Diproses Verifikasi' && t.status !== 'Diterima PTSP') {
          return false;
        }
        if (isOperatorSeksi && t.status !== 'Disposisi ke Seksi' && t.status !== 'Telaah Seksi') {
          return false;
        }
        if (isPimpinan && t.status !== 'Siap TTE') {
          return false;
        }
      } else if (statusFilter === 'disposisi') {
        if (t.status !== 'Disposisi ke Seksi' && t.status !== 'Telaah Seksi') return false;
      } else if (statusFilter === 'revisi_tolak') {
        if (
          t.status !== 'Ditolak PTSP' &&
          t.status !== 'Ditolak Seksi' &&
          t.status !== 'Perlu Revisi' &&
          t.status !== 'Menunggu Berkas'
        ) {
          return false;
        }
      } else if (statusFilter === 'tte') {
        if (
          t.status !== 'Siap TTE' &&
          t.status !== 'TTE Sah (Selesai)' &&
          t.status !== 'Selesai'
        ) {
          return false;
        }
      }

      if (!q) return true;
      return (
        t.ticketNo.toLowerCase().includes(q) ||
        t.applicantName.toLowerCase().includes(q) ||
        t.serviceTitle.toLowerCase().includes(q) ||
        (t.institution || '').toLowerCase().includes(q) ||
        t.unitTitle.toLowerCase().includes(q)
      );
    });
  }, [tickets, searchQuery, statusFilter, isOperatorPtsp, isOperatorSeksi, isPimpinan]);

  if (!user || isAdmin || (!isOperatorPtsp && !isOperatorSeksi && !isAdminBerita && !isPimpinan)) {
    return null;
  }

  if (isAdminBerita && !isOperatorPtsp && !isOperatorSeksi && !isPimpinan) {
    return <AdminBeritaWorkspace />;
  }

  const openInspectModal = (ticket: CloudPtspTicketRecord) => {
    const reqs = resolveTicketRequirements(ticket, serviceUnits);
    setActiveTicket(ticket);
    setCheckedFlags(parseCheckedPattern(ticket.checkedDocsPattern, reqs.length));
    setModalNote(ticket.adminNote || '');
    setTargetSeksiId(ticket.dispatchedUnitId || resolveDefaultSeksiUnit(ticket.unitId));
    setTteDocNumberInput(ticket.tteDocNumber || generateSuggestedTteDocNumber(ticket));
    setErrorMsg('');
    setModalFeedback('');
  };

  const toggleCheckIndex = (idx: number) => {
    setCheckedFlags((prev) => prev.map((v, i) => (i === idx ? !v : v)));
  };

  const handleCheckAll = (checked: boolean) => {
    setCheckedFlags((prev) => prev.map(() => checked));
  };

  const handlePtspAction = async (
    nextStatus: 'Diterima PTSP' | 'Ditolak PTSP' | 'Disposisi ke Seksi' | 'Perlu Revisi'
  ) => {
    if (!activeTicket) return;
    setErrorMsg('');
    setModalFeedback('');
    setFeedback('');

    if (nextStatus === 'Ditolak PTSP' && modalNote.trim().length < 5) {
      setErrorMsg('Tuliskan alasan penolakan tiket pada kolom catatan agar jelas bagi pemohon.');
      return;
    }

    const totalDocsCount = checkedFlags.length;
    const verifiedDocsCount = checkedFlags.filter(Boolean).length;
    const checkedDocsPattern = encodeCheckedPattern(checkedFlags);
    const chosenUnit = PTSP_UNIT_OPTIONS.find((u) => u.id === targetSeksiId);
    const resolvedNote =
      modalNote.trim() ||
      (nextStatus === 'Diterima PTSP'
        ? 'Tiket telah diverifikasi dan diterima oleh Operator PTSP.'
        : nextStatus === 'Disposisi ke Seksi'
        ? `Tiket telah diteruskan Operator PTSP ke ${chosenUnit?.title || targetSeksiId}.`
        : '');

    setBusyAction(nextStatus);
    try {
      await ptspVerifyAndDispatchTicket({
        ticketId: activeTicket.id,
        status: nextStatus,
        adminNote: resolvedNote,
        operatorName: operatorDisplayName,
        dispatchedToSeksi: nextStatus === 'Disposisi ke Seksi',
        dispatchedUnitId: nextStatus === 'Disposisi ke Seksi' ? targetSeksiId : undefined,
        dispatchedUnitTitle:
          nextStatus === 'Disposisi ke Seksi' ? chosenUnit?.title || targetSeksiId : undefined,
        checkedDocsPattern,
        verifiedDocsCount,
        totalDocsCount,
      });

      if (nextStatus === 'Diterima PTSP') {
        setActiveTicket((prev) =>
          prev
            ? {
                ...prev,
                status: 'Diterima PTSP',
                adminNote: resolvedNote,
                checkedDocsPattern,
                verifiedDocsCount,
                totalDocsCount,
              }
            : null
        );
        setModalFeedback(
          'Tiket ditandai Diterima PTSP. Pilih Seksi tujuan di bawah lalu klik "Kirim ke Seksi".'
        );
      } else {
        setFeedback(
          nextStatus === 'Disposisi ke Seksi'
            ? `Tiket ${activeTicket.ticketNo} berhasil dikirim ke ${chosenUnit?.title || targetSeksiId}.`
            : `Tiket ${activeTicket.ticketNo} diperbarui menjadi "${nextStatus}".`
        );
        setActiveTicket(null);
      }
    } catch (err) {
      setErrorMsg(formatTicketActionError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSeksiAction = async (
    nextStatus: 'Telaah Seksi' | 'Ditolak Seksi' | 'Perlu Revisi' | 'Siap TTE'
  ) => {
    if (!activeTicket) return;
    setErrorMsg('');
    setFeedback('');

    const totalDocsCount = checkedFlags.length;
    const verifiedDocsCount = checkedFlags.filter(Boolean).length;
    const checkedDocsPattern = encodeCheckedPattern(checkedFlags);

    if ((nextStatus === 'Perlu Revisi' || nextStatus === 'Ditolak Seksi') && modalNote.trim().length < 5) {
      setErrorMsg(
        nextStatus === 'Ditolak Seksi'
          ? 'Tuliskan alasan penolakan berkas pada kolom catatan agar pemohon dapat langsung melakukan perbaikan.'
          : 'Tuliskan dokumen/berkas yang perlu direvisi pada kolom catatan.'
      );
      return;
    }
    if (nextStatus === 'Siap TTE' && verifiedDocsCount < totalDocsCount) {
      setErrorMsg(
        `Masih ada ${totalDocsCount - verifiedDocsCount} dokumen persyaratan yang belum dicentang valid. Centang seluruh kelengkapan berkas sebelum dikirim ke Pimpinan untuk proses TTE.`
      );
      return;
    }

    setBusyAction(nextStatus);
    try {
      await seksiInspectAndSendTteTicket({
        ticketId: activeTicket.id,
        status: nextStatus,
        seksiReviewer: operatorDisplayName,
        adminNote:
          modalNote.trim() ||
          (nextStatus === 'Siap TTE'
            ? `Seluruh ${totalDocsCount} berkas usulan telah diperiksa lengkap oleh ${
                assignedUnitTitle || 'Operator Seksi'
              } dan diteruskan ke Pimpinan untuk TTE.`
            : nextStatus === 'Telaah Seksi'
            ? `Berkas sedang ditelaah oleh ${assignedUnitTitle || 'Operator Seksi'} (${verifiedDocsCount}/${totalDocsCount} dokumen valid).`
            : ''),
        tteLeaderNote:
          nextStatus === 'Siap TTE'
            ? modalNote.trim() ||
              `Usulan lengkap (${verifiedDocsCount}/${totalDocsCount} berkas valid) — Siap Tanda Tangan Elektronik (TTE) Pimpinan.`
            : undefined,
        checkedDocsPattern,
        verifiedDocsCount,
        totalDocsCount,
      });

      setFeedback(
        nextStatus === 'Siap TTE'
          ? `Berkas tiket ${activeTicket.ticketNo} lengkap (${verifiedDocsCount}/${totalDocsCount}) dan telah dikirim ke Pimpinan untuk proses TTE.`
          : nextStatus === 'Ditolak Seksi'
          ? `Tiket ${activeTicket.ticketNo} ditolak Seksi. Tombol Perbaikan otomatis muncul pada riwayat tiket akun pemohon.`
          : `Hasil pemeriksaan tiket ${activeTicket.ticketNo} (${nextStatus}) berhasil disimpan.`
      );
      setActiveTicket(null);
    } catch (err) {
      setErrorMsg(formatTicketActionError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handlePimpinanAction = async (
    nextStatus: 'TTE Sah (Selesai)' | 'Perlu Revisi',
    options?: { targetTicket?: CloudPtspTicketRecord; keepPreviewOpen?: boolean }
  ) => {
    const ticketToProcess = options?.targetTicket || activeTicket;
    if (!ticketToProcess) return;
    setErrorMsg('');
    setFeedback('');

    if (nextStatus === 'Perlu Revisi' && modalNote.trim().length < 5) {
      setErrorMsg('Tuliskan catatan perbaikan sebelum mengembalikan berkas untuk revisi.');
      return;
    }

    setBusyAction(nextStatus);
    try {
      const resolvedNote =
        modalNote.trim() ||
        `Disahkan melalui Tanda Tangan Elektronik (${
          bsreConfig.enabled
            ? `TTE BSrE · ${bsreConfig.environment.toUpperCase()} · CN=${
                bsreConfig.certificateCommonName || 'MASLAN'
              } · SN ${bsreConfig.certificateSerial || '6cf60b11f8efcd7467e96e21305a26cd62362fb4'}`
            : 'TTE Pimpinan'
        }) oleh ${operatorDisplayName}.`;
      const resolvedDocNumber =
        (options?.targetTicket ? ticketToProcess.tteDocNumber : tteDocNumberInput.trim()) ||
        ticketToProcess.tteDocNumber ||
        generateSuggestedTteDocNumber(ticketToProcess);
      const resolvedSignerName =
        bsreConfig.enabled && bsreConfig.signerName.trim()
          ? bsreConfig.signerName.trim()
          : operatorDisplayName;
      const resolvedSignerTitle =
        bsreConfig.enabled && bsreConfig.signerTitle.trim()
          ? bsreConfig.signerTitle.trim()
          : myVerifiedEmployee?.jabatan
          ? `${myVerifiedEmployee.jabatan}\n${myVerifiedEmployee.unitKerja}`
          : 'Kepala Kantor Kementerian Agama\nKabupaten Murung Raya';
      const resolvedSignerNip =
        bsreConfig.enabled && bsreConfig.signerNip.trim()
          ? bsreConfig.signerNip.trim()
          : myVerifiedEmployee?.nip || '197005121998031004';
      const signedAtLabel = getTodayIndonesianDate();

      await pimpinanEndorseTteTicket({
        ticketId: ticketToProcess.id,
        status: nextStatus,
        adminNote: resolvedNote,
        tteLeaderNote: resolvedNote,
        ...(nextStatus === 'TTE Sah (Selesai)'
          ? {
              tteDocNumber: resolvedDocNumber,
              tteSignerName: resolvedSignerName,
              tteSignerTitle: resolvedSignerTitle,
              tteSignerNip: resolvedSignerNip,
              tteSignedAtLabel: signedAtLabel,
            }
          : {}),
      });

      if (nextStatus === 'TTE Sah (Selesai)') {
        const endorsedTicket: CloudPtspTicketRecord = {
          ...ticketToProcess,
          status: 'TTE Sah (Selesai)',
          adminNote: resolvedNote,
          tteLeaderNote: resolvedNote,
          tteDocNumber: resolvedDocNumber,
          tteSignerName: resolvedSignerName,
          tteSignerTitle: resolvedSignerTitle,
          tteSignerNip: resolvedSignerNip,
          tteSignedAtLabel: signedAtLabel,
        };
        const docModel = buildOfficialTteDocument(endorsedTicket, serviceUnits);
        if (user) {
          await registerTteVerificationRecord({
            actorUser: user,
            record: {
              verificationCode: docModel.verificationCode,
              ticketId: endorsedTicket.id,
              ticketNo: endorsedTicket.ticketNo,
              docNumber: docModel.docNumber,
              docHeading: docModel.docHeading,
              serviceTitle: endorsedTicket.serviceTitle,
              unitSectionName: docModel.unitSectionName,
              applicantName: endorsedTicket.applicantName,
              signerName: docModel.signerName,
              signerTitle: docModel.signerTitle,
              signerNip: docModel.signerNip,
              signedAtLabel: docModel.signedAtLabel,
              certificateCommonName:
                bsreConfig.certificateCommonName || DEFAULT_BSRE_TTE_CONFIG.certificateCommonName,
              certificateOrganization:
                bsreConfig.certificateOrganization ||
                DEFAULT_BSRE_TTE_CONFIG.certificateOrganization,
              certificateCountry:
                bsreConfig.certificateCountry || DEFAULT_BSRE_TTE_CONFIG.certificateCountry,
              certificateSerial:
                bsreConfig.certificateSerial || DEFAULT_BSRE_TTE_CONFIG.certificateSerial,
              certificateDescription:
                bsreConfig.certificateDescription ||
                DEFAULT_BSRE_TTE_CONFIG.certificateDescription,
            },
          });
        }
        let emailSummaryNote = '';
        const targetEmail = resolveTicketRecipientEmail(endorsedTicket);
        if (targetEmail) {
          const mailResult = await notifyPtspCompletionByEmail({
            recipientEmail: targetEmail,
            recipientName: endorsedTicket.applicantName,
            ticketNo: endorsedTicket.ticketNo,
            serviceTitle: endorsedTicket.serviceTitle,
            unitTitle: endorsedTicket.dispatchedUnitTitle || endorsedTicket.unitTitle,
            docNumber: docModel.docNumber,
            signerName: docModel.signerName,
            signerTitle: docModel.signerTitle.replace(/\n/g, ' '),
            signedAtLabel: docModel.signedAtLabel,
            verificationCode: docModel.verificationCode,
            adminNote: resolvedNote,
            accountTier: endorsedTicket.accountTier,
          });
          await recordTicketEmailDeliveryStatus({
            ticketId: endorsedTicket.id,
            emailNotifiedTo: targetEmail,
            emailDeliveryStatus: mailResult.sent
              ? 'sent'
              : mailResult.configured
              ? 'failed'
              : 'pending_smtp',
            emailNotifiedAtLabel: mailResult.sentAtLabel,
          }).catch(() => undefined);

          emailSummaryNote = mailResult.sent
            ? ` Email notifikasi layanan selesai terkirim ke ${targetEmail}.`
            : ` Tujuan email layanan selesai: ${targetEmail} (${mailResult.message})`;
        } else {
          emailSummaryNote =
            ' Catatan: alamat email aktif pemohon/pegawai belum tercantum pada tiket ini.';
        }

        if (options?.keepPreviewOpen) {
          setPreviewTicket({ ticket: endorsedTicket, mode: 'tte' });
        }

        setFeedback(
          `Tiket ${ticketToProcess.ticketNo} berhasil disahkan TTE (${resolvedDocNumber}) dan terdaftar aktif pada QR Verifikasi BSrE.${emailSummaryNote}`
        );
      } else {
        setFeedback(`Tiket ${ticketToProcess.ticketNo} dikembalikan untuk revisi berkas.`);
      }
      setActiveTicket(null);
    } catch (err) {
      setErrorMsg(formatTicketActionError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleResendCompletionEmail = async (ticket: CloudPtspTicketRecord) => {
    const targetEmail = resolveTicketRecipientEmail(ticket);
    if (!targetEmail) {
      setErrorMsg(
        `Tiket ${ticket.ticketNo} tidak memiliki alamat email aktif penerima layanan/pegawai.`
      );
      return;
    }
    setErrorMsg('');
    setFeedback('');
    setBusyAction(`email-${ticket.id}`);
    try {
      const docModel = buildOfficialTteDocument(ticket, serviceUnits);
      const mailResult = await notifyPtspCompletionByEmail({
        recipientEmail: targetEmail,
        recipientName: ticket.applicantName,
        ticketNo: ticket.ticketNo,
        serviceTitle: ticket.serviceTitle,
        unitTitle: ticket.dispatchedUnitTitle || ticket.unitTitle,
        docNumber: ticket.tteDocNumber || docModel.docNumber,
        signerName: ticket.tteSignerName || docModel.signerName,
        signerTitle: (ticket.tteSignerTitle || docModel.signerTitle).replace(/\n/g, ' '),
        signedAtLabel: ticket.tteSignedAtLabel || docModel.signedAtLabel,
        verificationCode: docModel.verificationCode,
        adminNote: ticket.adminNote,
        accountTier: ticket.accountTier,
      });
      await recordTicketEmailDeliveryStatus({
        ticketId: ticket.id,
        emailNotifiedTo: targetEmail,
        emailDeliveryStatus: mailResult.sent
          ? 'sent'
          : mailResult.configured
          ? 'failed'
          : 'pending_smtp',
        emailNotifiedAtLabel: mailResult.sentAtLabel,
      }).catch(() => undefined);

      setFeedback(
        mailResult.sent
          ? `Email notifikasi layanan selesai untuk ${ticket.ticketNo} berhasil dikirim ke ${targetEmail}.`
          : `Status pengiriman ke ${targetEmail}: ${mailResult.message}`
      );
    } catch (err) {
      setErrorMsg(formatTicketActionError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestBsreConnection = async () => {
    setBsreError('');
    setBsreFeedback('');
    setBsreTesting(true);
    try {
      const result = await testBsreGatewayConnection(bsreDraft);
      const updatedDraft: BsreTteConfigRecord = {
        ...bsreDraft,
        connectionStatus: result.status,
        lastTestedAtLabel: result.testedAtLabel,
        lastTestMessage: result.message,
      };
      setBsreDraft(updatedDraft);
      if (user) {
        await saveBsreTteConfig({
          actorUser: user,
          config: updatedDraft,
        });
      }
      if (result.ok) {
        setBsreFeedback(result.message);
      } else {
        setBsreError(result.message);
      }
    } catch (err) {
      setBsreError(formatTicketActionError(err));
    } finally {
      setBsreTesting(false);
    }
  };

  const handleSaveBsreSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBsreError('');
    setBsreFeedback('');
    setBsreSaving(true);
    try {
      await saveBsreTteConfig({
        actorUser: user,
        config: bsreDraft,
      });
      setBsreFeedback('Pengaturan koneksi TTE BSrE berhasil disimpan ke database sistem.');
    } catch (err) {
      setBsreError(formatTicketActionError(err));
    } finally {
      setBsreSaving(false);
    }
  };

  const pendingPtspCount = tickets.filter((t) => t.status === 'Diproses Verifikasi').length;
  const readySeksiCount = tickets.filter((t) => t.status === 'Disposisi ke Seksi').length;
  const readyPimpinanTteCount = tickets.filter((t) => t.status === 'Siap TTE').length;
  const siapkanTteCount = tickets.filter(
    (t) => t.status === 'Siap TTE' || t.status === 'TTE Sah (Selesai)' || t.status === 'Selesai'
  ).length;

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900 overflow-hidden shadow-md">
      {/* Header Console */}
      <div className="p-5 sm:p-6 bg-slate-50/90 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-extrabold uppercase tracking-widest text-teal-700 dark:text-teal-400">
            {isPimpinan
              ? 'Konsol Pimpinan — Pengesahan Tanda Tangan Elektronik (TTE)'
              : isOperatorPtsp
              ? 'Konsol Operator PTSP — Verifikasi & Disposisi Layanan'
              : `Konsol Operator Seksi — ${assignedUnitTitle || assignedUnitId}`}
          </p>
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
            {isPimpinan
              ? `Antrean Layanan & Pengesahan TTE Pimpinan (${tickets.length})`
              : isOperatorPtsp
              ? `Seluruh Tiket Pengajuan Pemohon (${tickets.length})`
              : `Tiket Disposisi dari Operator PTSP (${tickets.length})`}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isPimpinan
              ? 'Tinjau hasil telaah Operator Seksi pada tiket berstatus Siap TTE lalu sahkan dengan TTE.'
              : isOperatorPtsp
              ? 'Verifikasi permohonan masuk (Diterima / Ditolak) kemudian kirim ke Seksi tujuan.'
              : 'Periksa kelengkapan berkas usulan yang dikirim Operator PTSP lalu kirim ke Pimpinan untuk proses TTE.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <span className="text-slate-500 mr-1.5">
              {isPimpinan
                ? 'Menunggu TTE:'
                : isOperatorPtsp
                ? 'Menunggu Verifikasi:'
                : 'Disposisi Baru:'}
            </span>
            <strong className="font-mono-tabular text-blue-700 dark:text-blue-400">
              {isPimpinan ? readyPimpinanTteCount : isOperatorPtsp ? pendingPtspCount : readySeksiCount}
            </strong>
          </div>
          <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <span className="text-slate-500 mr-1.5">Siap / Sah TTE:</span>
            <strong className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
              {siapkanTteCount}
            </strong>
          </div>
        </div>
      </div>

      {/* Role-scoped Console Switcher */}
      {isPimpinan && (
        <div className="px-5 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/70 dark:bg-emerald-950/30 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setConsoleMode('monitoring')}
              className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold ${
                consoleMode === 'monitoring'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-emerald-500'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span className="menu-expand-label">Monitoring Hasil Layanan &amp; SKM</span>
            </button>
            <button
              type="button"
              onClick={() => setConsoleMode('tickets')}
              className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold ${
                consoleMode === 'tickets'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-emerald-500'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span className="menu-expand-label">Validasi TTE ({readyPimpinanTteCount} Siap)</span>
            </button>
            <button
              type="button"
              onClick={() => setConsoleMode('bsre')}
              className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold ${
                consoleMode === 'bsre'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-emerald-500'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="menu-expand-label">Koneksi TTE BSrE</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                  bsreConfig.enabled && bsreConfig.connectionStatus === 'ready'
                    ? 'bg-emerald-100 text-emerald-800'
                    : bsreConfig.connectionStatus === 'error'
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {bsreConfig.enabled
                  ? bsreConfig.connectionStatus === 'ready'
                    ? 'Aktif'
                    : bsreConfig.connectionStatus === 'error'
                    ? 'Perlu Cek'
                    : 'Siaga'
                  : 'Nonaktif'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setConsoleMode('guestbook')}
              className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold ${
                consoleMode === 'guestbook'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-emerald-500'
              }`}
            >
              <BookOpenCheck className="w-3.5 h-3.5" />
              <span className="menu-expand-label">Buku Tamu Digital</span>
            </button>
          </div>
          <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
            Pengesahan &amp; Monitoring Eksekutif
          </span>
        </div>
      )}

      {isOperatorPtsp && !isPimpinan && (
        <div className="px-5 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-teal-50/70 dark:bg-teal-950/30 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setConsoleMode('tickets')}
              className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold ${
                consoleMode === 'tickets'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-teal-500'
              }`}
            >
              <Ticket className="w-3.5 h-3.5" />
              <span className="menu-expand-label">
                Verifikasi &amp; Disposisi PTSP ({tickets.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setConsoleMode('guestbook')}
              className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold ${
                consoleMode === 'guestbook'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-teal-500'
              }`}
            >
              <BookOpenCheck className="w-3.5 h-3.5" />
              <span className="menu-expand-label">Buku Tamu PTSP</span>
            </button>
            <button
              type="button"
              onClick={() => setConsoleMode('mascot')}
              className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold ${
                consoleMode === 'mascot'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-teal-500'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="menu-expand-label">Pengaturan Maskot IWI</span>
            </button>
          </div>
          <span className="text-[11px] font-semibold text-teal-800 dark:text-teal-300">
            Verifikasi Awal &amp; Disposisi Berjenjang
          </span>
        </div>
      )}

      {isOperatorSeksi && (
        <div className="px-5 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-teal-50/70 dark:bg-teal-950/30 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setConsoleMode('tickets')}
              className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold ${
                consoleMode === 'tickets'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-teal-500 hover:bg-teal-50/70'
              }`}
            >
              <Ticket className="w-3.5 h-3.5" />
              <span className="menu-expand-label">Verifikasi Tiket PTSP ({tickets.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setConsoleMode('informasi')}
              className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold ${
                consoleMode === 'informasi'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-teal-500 hover:bg-teal-50/70'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span className="menu-expand-label">Kelola Menu Informasi &amp; Ekspor/Impor Excel</span>
            </button>
          </div>
          <span className="text-[11px] font-semibold text-teal-800 dark:text-teal-300">
            Kewenangan Seksi: {assignedUnitTitle || assignedUnitId}
          </span>
        </div>
      )}

      {isPimpinan && consoleMode === 'monitoring' ? (
        <div className="p-5 sm:p-6 space-y-5">
          {(() => {
            const totalAll = tickets.length;
            const tteDone = tickets.filter(
              (t) => t.status === 'TTE Sah (Selesai)' || t.status === 'Selesai'
            ).length;
            const completionRate = totalAll > 0 ? Math.round((tteDone / totalAll) * 100) : 0;
            const avgIkm =
              monitoringSkmRows.length > 0
                ? (
                    monitoringSkmRows.reduce((sum, r) => sum + (Number(r.ikmScore) || 0), 0) /
                    monitoringSkmRows.length
                  ).toFixed(2)
                : '—';

            return (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                    <p className="text-[11px] font-bold uppercase text-slate-500">Total Layanan Masuk</p>
                    <p className="text-2xl font-black font-mono-tabular text-slate-900 dark:text-white mt-1">
                      {totalAll}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {pendingPtspCount} verifikasi · {readySeksiCount} proses Satker
                    </p>
                  </div>
                  <div className="p-4 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/60 dark:bg-purple-950/30">
                    <p className="text-[11px] font-bold uppercase text-purple-700 dark:text-purple-300">
                      Menunggu Validasi TTE
                    </p>
                    <p className="text-2xl font-black font-mono-tabular text-purple-900 dark:text-purple-200 mt-1">
                      {readyPimpinanTteCount}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setConsoleMode('tickets');
                        setStatusFilter('perlu_aksi');
                      }}
                      className="text-[11px] font-bold text-purple-700 dark:text-purple-300 hover:underline mt-0.5"
                    >
                      Buka Antrean Validasi →
                    </button>
                  </div>
                  <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30">
                    <p className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                      Layanan TTE Sah Selesai
                    </p>
                    <p className="text-2xl font-black font-mono-tabular text-emerald-800 dark:text-emerald-300 mt-1">
                      {tteDone} <span className="text-xs font-bold">({completionRate}%)</span>
                    </p>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                      Rasio penyelesaian layanan
                    </p>
                  </div>
                  <div className="p-4 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30">
                    <p className="text-[11px] font-bold uppercase text-sky-700 dark:text-sky-300">
                      Indeks Kepuasan (SKM/IKM)
                    </p>
                    <p className="text-2xl font-black font-mono-tabular text-sky-900 dark:text-sky-200 mt-1">
                      {avgIkm}
                    </p>
                    <p className="text-[11px] text-sky-700 dark:text-sky-400 mt-0.5">
                      {monitoringSkmRows.length} responden ·{' '}
                      {monitoringComplaints.length + monitoringSpanReports.length} aduan/aspirasi
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Rekapitulasi Layanan per Satuan Kerja */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-3">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      Capaian Penyelesaian Layanan per Bidang / Satker
                    </h4>
                    <div className="space-y-2.5 text-xs">
                      {PTSP_UNIT_OPTIONS.map((unitOpt) => {
                        const unitTickets = tickets.filter(
                          (t) => (t.dispatchedUnitId || t.unitId) === unitOpt.id
                        );
                        const unitDone = unitTickets.filter(
                          (t) => t.status === 'TTE Sah (Selesai)' || t.status === 'Selesai'
                        ).length;
                        const pct =
                          unitTickets.length > 0
                            ? Math.round((unitDone / unitTickets.length) * 100)
                            : 0;
                        return (
                          <div key={unitOpt.id} className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                {unitOpt.title}
                              </span>
                              <span className="font-mono-tabular text-[11px] text-slate-500 shrink-0">
                                {unitDone}/{unitTickets.length} selesai ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full bg-emerald-600 rounded-full transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Ringkasan Pengaduan, SPAN LAPOR & Responden SKM Terbaru */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-3">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      E-Pengaduan, SPAN LAPOR! &amp; Survei SKM Terbaru
                    </h4>
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
                        <p className="text-lg font-black font-mono-tabular text-rose-700 dark:text-rose-300">
                          {monitoringComplaints.length}
                        </p>
                        <p className="text-[10px] font-bold text-rose-800 dark:text-rose-300">
                          E-Pengaduan
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                        <p className="text-lg font-black font-mono-tabular text-amber-700 dark:text-amber-300">
                          {monitoringSpanReports.length}
                        </p>
                        <p className="text-[10px] font-bold text-amber-800 dark:text-amber-300">
                          SPAN LAPOR!
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900">
                        <p className="text-lg font-black font-mono-tabular text-sky-700 dark:text-sky-300">
                          {monitoringSkmRows.length}
                        </p>
                        <p className="text-[10px] font-bold text-sky-800 dark:text-sky-300">
                          Respon SKM
                        </p>
                      </div>
                    </div>

                    <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-48 overflow-y-auto text-xs">
                      {monitoringSkmRows.slice(0, 4).map((skm) => (
                        <div key={skm.id} className="py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">
                              SKM: {skm.unitTitle} ({skm.userName})
                            </p>
                            {skm.feedback && (
                              <p className="text-[11px] text-slate-500 truncate">{skm.feedback}</p>
                            )}
                          </div>
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono-tabular font-bold shrink-0">
                            {skm.ikmScore} ({skm.grade})
                          </span>
                        </div>
                      ))}
                      {monitoringComplaints.slice(0, 3).map((comp) => (
                        <div key={comp.id} className="py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-rose-800 dark:text-rose-300 truncate">
                              Aduan: {comp.subject}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {comp.category} · {comp.submittedAtLabel}
                            </p>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-mono-tabular text-[10px] font-bold shrink-0">
                            {comp.ticketNo}
                          </span>
                        </div>
                      ))}
                      {monitoringSkmRows.length === 0 && monitoringComplaints.length === 0 && (
                        <p className="text-slate-500 py-4 text-center">
                          Belum ada data survei SKM atau laporan pengaduan masuk.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      ) : isPimpinan && consoleMode === 'bsre' ? (
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <ServerCog className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Pengaturan Koneksi Tanda Tangan Elektronik (TTE) BSrE BSSN
                </h4>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                    bsreDraft.connectionStatus === 'ready'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : bsreDraft.connectionStatus === 'error'
                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  }`}
                >
                  {bsreDraft.connectionStatus === 'ready'
                    ? 'Terkoneksi / Siap'
                    : bsreDraft.connectionStatus === 'error'
                    ? 'Perlu Pemeriksaan'
                    : 'Belum Diuji'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Konfigurasi gateway TTE Kemenag / BSrE BSSN, sertifikat elektronik, dan profil pejabat
                penandatangan pada konsol TTE Pimpinan.
              </p>
            </div>
            <button
              type="button"
              disabled={bsreTesting || bsreSaving}
              onClick={() => void handleTestBsreConnection()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-600 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 text-xs font-bold shrink-0 disabled:opacity-60"
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>{bsreTesting ? 'Menguji Koneksi...' : 'Uji Koneksi Endpoint BSrE'}</span>
            </button>
          </div>

          <div className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/30 px-4 py-3 text-xs text-sky-900 dark:text-sky-200 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-sky-700 dark:text-sky-400" />
            <div className="space-y-0.5">
              <p className="font-bold">Perlindungan Kredensial &amp; Passphrase BSrE</p>
              <p className="text-[11px] leading-relaxed">
                Demi keamanan standar BSSN, <strong>Passphrase TTE, kunci privat (.p12), dan API Secret</strong>{' '}
                tidak pernah disimpan ke database maupun kode peramban. Pengaturan di bawah menyimpan endpoint gateway,
                kode satker, nomor sertifikat, dan identitas pejabat penandatangan yang hanya dapat diakses oleh Pimpinan
                &amp; Super Admin.
              </p>
            </div>
          </div>

          {bsreFeedback && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 dark:border-emerald-800 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{bsreFeedback}</span>
            </div>
          )}

          {bsreError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/50 dark:border-rose-900 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{bsreError}</span>
            </div>
          )}

          <form onSubmit={handleSaveBsreSettings} className="space-y-5 text-xs">
            {/* Aktivasi & Lingkungan */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bsreDraft.enabled}
                  onChange={(e) =>
                    setBsreDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                  className="mt-0.5 w-4 h-4 rounded accent-emerald-700"
                />
                <span>
                  <strong className="block text-slate-900 dark:text-white">
                    Aktifkan Integrasi TTE BSrE
                  </strong>
                  <span className="text-[11px] text-slate-500">
                    Gunakan metadata BSrE saat Pimpinan mengesahkan dokumen PTSP.
                  </span>
                </span>
              </label>

              <div className="space-y-1">
                <label className="block font-bold text-slate-700 dark:text-slate-200">
                  Mode Pengesahan TTE
                </label>
                <select
                  value={bsreDraft.signingMode}
                  onChange={(e) =>
                    setBsreDraft((prev) => ({
                      ...prev,
                      signingMode: e.target.value as BsreSigningMode,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                >
                  <option value="portal_qr_bsre">Mode QR TTE Portal + Referensi BSrE</option>
                  <option value="bsre_api_gateway">Mode Gateway API BSrE (HTTPS)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-700 dark:text-slate-200">
                  Lingkungan Server BSrE
                </label>
                <select
                  value={bsreDraft.environment}
                  onChange={(e) =>
                    setBsreDraft((prev) => ({
                      ...prev,
                      environment: e.target.value as BsreEnvironment,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                >
                  <option value="sandbox">Sandbox / Uji Coba BSrE</option>
                  <option value="production">Production (Resmi BSSN / Kemenag)</option>
                </select>
              </div>
            </div>

            {/* Endpoint & Identitas Satker */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2 space-y-1">
                <label className="block font-bold text-slate-700 dark:text-slate-200">
                  URL Endpoint API Gateway BSrE (Wajib HTTPS)
                </label>
                <input
                  type="url"
                  value={bsreDraft.apiBaseUrl}
                  onChange={(e) =>
                    setBsreDraft((prev) => ({ ...prev, apiBaseUrl: e.target.value }))
                  }
                  placeholder="https://tte.kemenag.go.id"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-tabular"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-700 dark:text-slate-200">
                  Kode Satker Kemenag
                </label>
                <input
                  type="text"
                  value={bsreDraft.unitCode}
                  onChange={(e) =>
                    setBsreDraft((prev) => ({ ...prev, unitCode: e.target.value }))
                  }
                  placeholder="417811"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-tabular"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-700 dark:text-slate-200">
                  Client ID / ID Aplikasi Terdaftar
                </label>
                <input
                  type="text"
                  value={bsreDraft.clientId}
                  onChange={(e) =>
                    setBsreDraft((prev) => ({ ...prev, clientId: e.target.value }))
                  }
                  placeholder="ptsp-kemenag-mura"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-tabular"
                />
              </div>

              <div className="md:col-span-2 space-y-1">
                <label className="block font-bold text-slate-700 dark:text-slate-200">
                  Masa Berlaku Sertifikat s.d. (Opsional)
                </label>
                <input
                  type="date"
                  value={bsreDraft.certificateValidUntil}
                  onChange={(e) =>
                    setBsreDraft((prev) => ({
                      ...prev,
                      certificateValidUntil: e.target.value,
                    }))
                  }
                  className="w-full sm:max-w-xs px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-tabular"
                />
              </div>
            </div>

            {/* Metadata Sertifikat Elektronik X.509 BSrE */}
            <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 dark:text-emerald-300">
                  Data Sertifikat Elektronik X.509 BSrE
                </h5>
                <span className="font-mono-tabular text-[10px] font-bold px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300">
                  CN={bsreDraft.certificateCommonName || '-'}, O={bsreDraft.certificateOrganization || '-'}, C={bsreDraft.certificateCountry || '-'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-200">
                    Common Name (CN)
                  </label>
                  <input
                    type="text"
                    value={bsreDraft.certificateCommonName}
                    onChange={(e) =>
                      setBsreDraft((prev) => ({
                        ...prev,
                        certificateCommonName: e.target.value,
                      }))
                    }
                    placeholder="MASLAN"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-200">
                    Organization (O)
                  </label>
                  <input
                    type="text"
                    value={bsreDraft.certificateOrganization}
                    onChange={(e) =>
                      setBsreDraft((prev) => ({
                        ...prev,
                        certificateOrganization: e.target.value,
                      }))
                    }
                    placeholder="Kementerian Agama"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-200">
                    Country (C)
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={bsreDraft.certificateCountry}
                    onChange={(e) =>
                      setBsreDraft((prev) => ({
                        ...prev,
                        certificateCountry: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="ID"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular uppercase"
                  />
                </div>

                <div className="md:col-span-2 space-y-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-200">
                    Serial Number Sertifikat Elektronik
                  </label>
                  <input
                    type="text"
                    value={bsreDraft.certificateSerial}
                    onChange={(e) =>
                      setBsreDraft((prev) => ({
                        ...prev,
                        certificateSerial: e.target.value,
                      }))
                    }
                    placeholder="6cf60b11f8efcd7467e96e21305a26cd62362fb4"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-200">
                    Description
                  </label>
                  <input
                    type="text"
                    value={bsreDraft.certificateDescription}
                    onChange={(e) =>
                      setBsreDraft((prev) => ({
                        ...prev,
                        certificateDescription: e.target.value,
                      }))
                    }
                    placeholder="5170259S5OZALQ4X_Tanda Tangan Elektronik"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular"
                  />
                </div>
              </div>
            </div>

            {/* Profil Pejabat Penandatangan TTE */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 bg-white dark:bg-slate-950/60">
              <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Identitas Pejabat Penandatangan TTE BSrE
              </h5>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-200">
                    Nama Pejabat Penandatangan (Beserta Gelar)
                  </label>
                  <input
                    type="text"
                    value={bsreDraft.signerName}
                    onChange={(e) =>
                      setBsreDraft((prev) => ({ ...prev, signerName: e.target.value }))
                    }
                    placeholder="H. Maslan, S.Ag., M.Pd."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-200">
                    Jabatan Resmi pada Blok TTE
                  </label>
                  <input
                    type="text"
                    value={bsreDraft.signerTitle}
                    onChange={(e) =>
                      setBsreDraft((prev) => ({ ...prev, signerTitle: e.target.value }))
                    }
                    placeholder="Kepala Kantor Kementerian Agama Kab. Murung Raya"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-200">
                    NIP Penandatangan
                  </label>
                  <input
                    type="text"
                    value={bsreDraft.signerNip}
                    onChange={(e) =>
                      setBsreDraft((prev) => ({
                        ...prev,
                        signerNip: sanitizeNipDigits(e.target.value),
                      }))
                    }
                    placeholder="197005121998031004"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-200">
                    NIK Terdaftar BSrE (Opsional, 16 Digit)
                  </label>
                  <input
                    type="text"
                    value={bsreDraft.signerNik}
                    onChange={(e) =>
                      setBsreDraft((prev) => ({
                        ...prev,
                        signerNik: e.target.value.replace(/\D/g, '').slice(0, 16),
                      }))
                    }
                    placeholder="6212xxxxxxxxxxxx"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular"
                  />
                </div>
              </div>
            </div>

            {/* Sesi Passphrase Lokal (Tidak Disimpan) & Log Hasil Uji */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2">
                <label className="block font-bold text-slate-800 dark:text-slate-200">
                  Passphrase Sesi BSrE (Hanya Memori Sesi — Tidak Disimpan ke Database)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    autoComplete="off"
                    value={bsreSessionPassphrase}
                    onChange={(e) => setBsreSessionPassphrase(e.target.value)}
                    placeholder="Opsional: masukkan passphrase saat sesi tanda tangan aktif..."
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  {bsreSessionPassphrase && (
                    <button
                      type="button"
                      onClick={() => setBsreSessionPassphrase('')}
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold"
                    >
                      Bersihkan
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Status sesi lokal:{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {bsreSessionPassphrase.trim().length >= 4
                      ? 'Passphrase sesi terisi sementara'
                      : 'Kosong (diminta langsung di gateway BSrE saat penandatanganan)'}
                  </strong>
                </p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    Hasil Diagnostik Koneksi Terakhir
                  </span>
                  {bsreDraft.lastTestedAtLabel && (
                    <span className="font-mono-tabular text-[10px] text-slate-500">
                      {bsreDraft.lastTestedAtLabel}
                    </span>
                  )}
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {bsreDraft.lastTestMessage || 'Belum ada hasil pengujian koneksi BSrE.'}
                </p>
                {bsreDraft.updatedBy && (
                  <p className="text-[10px] text-slate-500 pt-1">
                    Terakhir diperbarui oleh: <span className="font-mono-tabular">{bsreDraft.updatedBy}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setBsreDraft(bsreConfig)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold"
              >
                Reset Perubahan
              </button>
              <button
                type="submit"
                disabled={bsreSaving || bsreTesting}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold shadow-xs"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{bsreSaving ? 'Menyimpan...' : 'Simpan Pengaturan Koneksi BSrE'}</span>
              </button>
            </div>
          </form>
        </div>
      ) : (isPimpinan || isOperatorPtsp) && consoleMode === 'guestbook' ? (
        <div className="p-5 sm:p-6">
          <GuestbookConsolePanel readOnly />
        </div>
      ) : isOperatorPtsp && !isPimpinan && consoleMode === 'mascot' ? (
        <div className="p-5 sm:p-6">
          <IwiMascotSettingsCard />
        </div>
      ) : isOperatorSeksi && consoleMode === 'informasi' ? (
        <div className="p-5 sm:p-6">
          <InformasiManagerPanel />
        </div>
      ) : (
        <>
          {/* Filter & Search Bar */}
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari no. resi, layanan, nama pemohon, atau instansi..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:border-teal-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: 'semua', label: 'Semua' },
              {
                id: 'perlu_aksi',
                label: isPimpinan
                  ? 'Menunggu TTE'
                  : isOperatorPtsp
                  ? 'Perlu Verifikasi'
                  : 'Perlu Telaah',
              },
              ...(isOperatorPtsp ? [{ id: 'disposisi', label: 'Terkirim ke Seksi' }] : []),
              { id: 'revisi_tolak', label: 'Revisi / Ditolak' },
              { id: 'tte', label: 'Proses & Sah TTE' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`menu-expand-btn px-3 py-1.5 rounded-lg font-semibold ${
                statusFilter === tab.id
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-teal-50 dark:hover:bg-slate-700 hover:text-teal-800 dark:hover:text-teal-300'
              }`}
            >
              <span className="menu-expand-label">{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {listErrorMsg && (
        <div className="mx-5 mt-4 rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/50 dark:border-red-900 px-4 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="min-w-0 break-words [overflow-wrap:anywhere]">{listErrorMsg}</span>
        </div>
      )}

      {feedback && (
        <div className="mx-5 mt-4 rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 dark:border-emerald-800 px-4 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback('')}
            className="text-emerald-700 hover:text-emerald-950 font-bold"
          >
            Tutup
          </button>
        </div>
      )}

      {/* 5-Column Operator Table Matching Reference UI */}
      {filteredTickets.length === 0 ? (
        <div className="p-10 text-center text-xs text-slate-500">
          {tickets.length === 0
            ? isOperatorPtsp
              ? 'Belum ada tiket permohonan pemohon yang masuk.'
              : `Belum ada tiket yang dikirim oleh Operator PTSP ke ${
                  assignedUnitTitle || 'seksi ini'
                }.`
            : 'Tidak ada tiket yang cocok dengan filter pencarian Anda.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-5">No. Resi &amp; Tanggal</th>
                <th className="py-3.5 px-4">Layanan &amp; Seksi</th>
                <th className="py-3.5 px-4">Pemohon / Instansi</th>
                <th className="py-3.5 px-4">Status &amp; Progres</th>
                <th className="py-3.5 px-5 text-right">Aksi Operator</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {filteredTickets.map((t) => {
                const reqs = resolveTicketRequirements(t, serviceUnits);
                const totalDocs = t.totalDocsCount ?? reqs.length;
                const validDocs = t.verifiedDocsCount ?? 0;
                const seksiCode =
                  SEKSI_SHORT_BADGE[t.dispatchedUnitId || t.unitId] ||
                  t.unitTitle.toUpperCase();
                const isActionNeeded =
                  (isOperatorPtsp &&
                    (t.status === 'Diproses Verifikasi' || t.status === 'Diterima PTSP')) ||
                  (isOperatorSeksi &&
                    (t.status === 'Disposisi ke Seksi' || t.status === 'Telaah Seksi')) ||
                  (isPimpinan && t.status === 'Siap TTE');
                const hasTteDocument =
                  t.status === 'TTE Sah (Selesai)' || t.status === 'Selesai';

                return (
                  <tr
                    key={t.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    {/* NO. RESI & TANGGAL */}
                    <td className="py-4 px-5 align-top whitespace-nowrap">
                      <p className="font-mono-tabular font-extrabold text-slate-900 dark:text-white text-xs">
                        {t.ticketNo}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{t.submittedAtLabel}</p>
                    </td>

                    {/* LAYANAN & SEKSI */}
                    <td className="py-4 px-4 align-top max-w-xs">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span className="inline-block px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-extrabold uppercase tracking-wide">
                          {seksiCode}
                        </span>
                        {t.dispatchedToSeksi && t.dispatchedUnitTitle && (
                          <span className="text-[10px] font-semibold text-teal-700 dark:text-teal-400">
                            · Seksi Tujuan
                          </span>
                        )}
                      </div>
                      <p className="font-bold text-slate-900 dark:text-white leading-snug line-clamp-1">
                        {t.serviceTitle}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                        {t.notes || t.unitTitle}
                      </p>
                    </td>

                    {/* PEMOHON / INSTANSI */}
                    <td className="py-4 px-4 align-top max-w-[230px]">
                      <p className="font-bold text-slate-900 dark:text-white leading-snug">
                        {t.applicantName}
                        {t.nip ? (
                          <span className="font-mono-tabular text-[11px] font-normal text-slate-500">
                            {' '}
                            (NIP {t.nip})
                          </span>
                        ) : null}
                      </p>
                      <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400 truncate mt-0.5">
                        {t.institution || resolveTicketRecipientEmail(t) || t.userEmail}
                      </p>
                      {resolveTicketRecipientEmail(t) && (
                        <p className="inline-flex items-center gap-1 text-[11px] text-sky-700 dark:text-sky-300 truncate max-w-full mt-0.5">
                          <Mail className="w-3 h-3 shrink-0" />
                          <span className="truncate">{resolveTicketRecipientEmail(t)}</span>
                        </p>
                      )}
                      <p className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                        <Phone className="w-3 h-3" />
                        <span>{t.phone}</span>
                      </p>
                    </td>

                    {/* STATUS & PROGRES */}
                    <td className="py-4 px-4 align-top whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${getTicketStatusBadgeClass(
                          t.status
                        )}`}
                      >
                        {getTicketDisplayStatus(t.status)}
                      </span>
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        {validDocs} dari {totalDocs} dokumen valid
                        {typeof t.uploadedDocsCount === 'number'
                          ? ` · ${t.uploadedDocsCount} berkas terunggah`
                          : ''}
                      </p>
                    </td>

                    {/* AKSI OPERATOR */}
                    <td className="py-4 px-5 align-middle text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewTicket({ ticket: t, mode: 'resi' })}
                          title="Cetak / Pratinjau Resi"
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Printer className="w-4 h-4" />
                        </button>

                        {(hasTteDocument || isPimpinan || t.status === 'Siap TTE') && (
                          <button
                            type="button"
                            onClick={() => setPreviewTicket({ ticket: t, mode: 'tte' })}
                            title={
                              hasTteDocument ? 'Dokumen Sah TTE' : 'Pratinjau Draf Dokumen TTE'
                            }
                            className="p-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900 transition-colors"
                          >
                            <FileCheck2 className="w-4 h-4" />
                          </button>
                        )}
                        {hasTteDocument && isPimpinan && resolveTicketRecipientEmail(t) && (
                          <button
                            type="button"
                            disabled={busyAction === `email-${t.id}`}
                            onClick={() => void handleResendCompletionEmail(t)}
                            title={
                              t.emailDeliveryStatus === 'sent'
                                ? `Kirim Ulang Email ke ${resolveTicketRecipientEmail(t)}`
                                : `Kirim Notifikasi Layanan Selesai ke ${resolveTicketRecipientEmail(t)}`
                            }
                            className="p-2 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900 disabled:opacity-50 transition-colors"
                          >
                            <Mail className="w-4 h-4" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openInspectModal(t)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                            isActionNeeded
                              ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                              : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {isActionNeeded ? (
                            <CheckSquare className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          <span>{isActionNeeded ? 'Proses Berkas' : 'Detail Berkas'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
        </>
      )}

      {/* MODAL PROSES / DETAIL BERKAS OPERATOR PTSP & SEKSI */}
      {activeTicket && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-6">
            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-tabular text-xs font-extrabold text-teal-800 dark:text-teal-300">
                    {activeTicket.ticketNo}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${getTicketStatusBadgeClass(
                      activeTicket.status
                    )}`}
                  >
                    {getTicketDisplayStatus(activeTicket.status)}
                  </span>
                </div>
                <h4 className="text-base font-extrabold text-slate-900 dark:text-white mt-1">
                  {activeTicket.serviceTitle}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setActiveTicket(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto text-xs">
              {/* Identitas Pemohon */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-slate-500 block">Pemohon</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {activeTicket.applicantName}
                    {activeTicket.nip ? ` (NIP ${activeTicket.nip})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Instansi / Kontak</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {activeTicket.institution || activeTicket.userEmail} · {activeTicket.phone}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Bidang Layanan Asal</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {activeTicket.unitTitle}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Status Disposisi / TTE</span>
                  <span className="font-semibold text-teal-700 dark:text-teal-300">
                    {activeTicket.dispatchedToSeksi
                      ? `Dikirim ke ${activeTicket.dispatchedUnitTitle}${
                          activeTicket.dispatchedBy ? ` (${activeTicket.dispatchedBy})` : ''
                        }`
                      : 'Menunggu verifikasi awal loket PTSP'}
                  </span>
                </div>
                {activeTicket.notes && (
                  <div className="sm:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Keterangan Pemohon</span>
                    <p className="text-slate-800 dark:text-slate-200 mt-0.5">{activeTicket.notes}</p>
                  </div>
                )}
              </div>

              {/* Checklist Kelengkapan Berkas Persyaratan & Unggahan Pemohon */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      Pemeriksaan Kelengkapan Berkas Persyaratan
                    </h5>
                    <p className="text-[11px] text-slate-500">
                      {checkedFlags.filter(Boolean).length} dari {checkedFlags.length} dokumen
                      persyaratan dinyatakan valid ·{' '}
                      {attachmentsLoading
                        ? 'Memuat berkas unggahan...'
                        : `${modalAttachments.length} berkas diunggah pemohon`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCheckAll(checkedFlags.filter(Boolean).length < checkedFlags.length)
                    }
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-bold text-[11px] text-slate-700 dark:text-slate-200"
                  >
                    {checkedFlags.filter(Boolean).length < checkedFlags.length
                      ? 'Centang Semua Valid'
                      : 'Kosongkan Centang'}
                  </button>
                </div>

                {attachmentsError && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 px-3.5 py-2 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="break-words">{attachmentsError}</span>
                  </div>
                )}

                {!attachmentsLoading && modalAttachments.length === 0 && !attachmentsError && (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 px-3.5 py-2.5 text-[11px] text-slate-500 flex items-center gap-2">
                    <Paperclip className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Belum ada berkas digital yang dilampirkan pada tiket ini (pemohon membawa fisik atau tiket lama).
                    </span>
                  </div>
                )}

                <div className="space-y-2">
                  {(() => {
                    const reqs = resolveTicketRequirements(activeTicket, serviceUnits);
                    const matchedAtts = modalAttachments.filter(
                      (a) => a.requirementIndex >= 0 && a.requirementIndex < reqs.length
                    );
                    const extraAtts = modalAttachments.filter(
                      (a) => a.requirementIndex < 0 || a.requirementIndex >= reqs.length
                    );
                    return (
                      <>
                        {reqs.map((reqText, idx) => {
                          const isChecked = Boolean(checkedFlags[idx]);
                          const rowAtts = matchedAtts.filter((a) => a.requirementIndex === idx);
                          return (
                            <div
                              key={`${reqText}-${idx}`}
                              className={`rounded-xl border p-3 transition-colors space-y-2 ${
                                isChecked
                                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
                                  : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => toggleCheckIndex(idx)}
                                className="w-full text-left flex items-start gap-2.5"
                              >
                                {isChecked ? (
                                  <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                ) : (
                                  <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                                )}
                                <span className="leading-relaxed font-medium">{reqText}</span>
                              </button>

                              {rowAtts.length > 0 && (
                                <div className="pl-6 space-y-1.5">
                                  {rowAtts.map((att) => (
                                    <div
                                      key={att.id}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-[11px]"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <Paperclip className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                                        <span className="font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[230px]">
                                          {att.fileName}
                                        </span>
                                        <span className="font-mono-tabular text-[10px] text-slate-500 shrink-0">
                                          {att.mimeType === 'application/pdf' ? 'PDF' : 'IMG'} ·{' '}
                                          {formatAttachmentBytes(att.fileSize)}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => setPreviewAttachment(att)}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 text-teal-800 dark:text-teal-300 font-bold"
                                        >
                                          <Eye className="w-3 h-3" />
                                          <span>Lihat Berkas</span>
                                        </button>
                                        {isSafeAttachmentDataUrl(att.dataUrl, att.mimeType) && (
                                          <a
                                            href={att.dataUrl}
                                            download={sanitizeDownloadFileName(att.fileName)}
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-slate-700 dark:text-slate-200 font-semibold"
                                          >
                                            <Download className="w-3 h-3" />
                                            <span>Unduh</span>
                                          </a>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {extraAtts.length > 0 && (
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-2">
                            <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                              Berkas Tambahan Lainnya
                            </p>
                            {extraAtts.map((att) => (
                              <div
                                key={att.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-[11px]"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Paperclip className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                                  <span className="font-semibold truncate max-w-[230px]">
                                    {att.fileName}
                                  </span>
                                  <span className="font-mono-tabular text-[10px] text-slate-500">
                                    {formatAttachmentBytes(att.fileSize)}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewAttachment(att)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-teal-50 text-teal-800 font-bold"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>Lihat Berkas</span>
                                  </button>
                                  {isSafeAttachmentDataUrl(att.dataUrl, att.mimeType) && (
                                    <a
                                      href={att.dataUrl}
                                      download={sanitizeDownloadFileName(att.fileName)}
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 font-semibold"
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>Unduh</span>
                                    </a>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* Catatan Petugas */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                  Catatan Pemeriksaan / Tindak Lanjut{' '}
                  {isPimpinan
                    ? 'Pimpinan (TTE)'
                    : isOperatorPtsp
                    ? 'Operator PTSP'
                    : 'Operator Seksi'}
                </label>
                <textarea
                  rows={2}
                  value={modalNote}
                  onChange={(e) => setModalNote(e.target.value)}
                  placeholder="Tuliskan hasil verifikasi berkas, alasan penolakan/revisi, atau pengantar TTE untuk Pimpinan..."
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:border-teal-600"
                />
              </div>

              {modalFeedback && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 dark:border-emerald-800 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="min-w-0 break-words">{modalFeedback}</span>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/50 dark:border-red-900 px-4 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="min-w-0 break-words [overflow-wrap:anywhere]">{errorMsg}</span>
                </div>
              )}

              {/* AKSI OPERATOR PTSP */}
              {isOperatorPtsp && (
                <div className="space-y-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handlePtspAction('Diterima PTSP')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{busyAction === 'Diterima PTSP' ? 'Menyimpan...' : 'Tiket Diterima'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handlePtspAction('Ditolak PTSP')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold transition-colors"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>{busyAction === 'Ditolak PTSP' ? 'Menyimpan...' : 'Tiket Ditolak'}</span>
                    </button>
                  </div>

                  {/* Kirim ke Seksi Tujuan */}
                  <div className="p-4 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 space-y-2.5">
                    <p className="text-xs font-extrabold text-teal-900 dark:text-teal-200">
                      Kirim / Disposisikan ke Seksi yang Dituju
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={targetSeksiId}
                        onChange={(e) => setTargetSeksiId(e.target.value as SeksiUnitId)}
                        className="flex-1 px-3 py-2 text-xs font-semibold rounded-xl border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-900"
                      >
                        {PTSP_UNIT_OPTIONS.map((unit) => (
                          <option key={unit.id} value={unit.id}>
                            {unit.title}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handlePtspAction('Disposisi ke Seksi')}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-bold transition-colors shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {busyAction === 'Disposisi ke Seksi'
                            ? 'Mengirim ke Seksi...'
                            : 'Kirim ke Seksi'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* AKSI OPERATOR SEKSI */}
              {isOperatorSeksi && (
                <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleSeksiAction('Ditolak Seksi')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold transition-colors"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>
                          {busyAction === 'Ditolak Seksi'
                            ? 'Menyimpan...'
                            : 'Tolak / Kembalikan Perbaikan'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleSeksiAction('Perlu Revisi')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold transition-colors"
                      >
                        <AlertCircle className="w-4 h-4" />
                        <span>
                          {busyAction === 'Perlu Revisi' ? 'Menyimpan...' : 'Perlu Revisi Berkas'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleSeksiAction('Telaah Seksi')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-teal-600 text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950 font-bold transition-colors"
                      >
                        <Clock className="w-4 h-4" />
                        <span>
                          {busyAction === 'Telaah Seksi' ? 'Menyimpan...' : 'Simpan Telaah Seksi'}
                        </span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleSeksiAction('Siap TTE')}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white font-bold transition-colors shadow-xs"
                    >
                      <FileCheck2 className="w-4 h-4" />
                      <span>
                        {busyAction === 'Siap TTE'
                          ? 'Mengirim ke Pimpinan...'
                          : 'Kirim ke Pimpinan (Proses TTE)'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* AKSI PIMPINAN (PENGESAHAN TTE) */}
              {isPimpinan && (
                <div className="space-y-3.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-emerald-900 dark:text-emerald-300">
                        Nomor Surat / Dokumen Resmi TTE (Otomatis Sesuai Layanan)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTicket(null);
                          setConsoleMode('bsre');
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 hover:underline"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>
                          BSrE:{' '}
                          {bsreConfig.enabled
                            ? `${bsreConfig.environment.toUpperCase()} (${
                                bsreConfig.connectionStatus === 'ready' ? 'Siap' : 'Perlu Cek'
                              })`
                            : 'Mode Portal · Atur Koneksi →'}
                        </span>
                      </button>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={tteDocNumberInput}
                        onChange={(e) => setTteDocNumberInput(e.target.value)}
                        placeholder="Nomor dokumen TTE resmi..."
                        className="flex-1 px-3 py-2 text-xs font-mono-tabular font-semibold rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewTicket({
                            ticket: {
                              ...activeTicket,
                              tteDocNumber:
                                tteDocNumberInput.trim() ||
                                activeTicket.tteDocNumber ||
                                generateSuggestedTteDocNumber(activeTicket),
                              tteSignerName:
                                activeTicket.tteSignerName ||
                                (bsreConfig.enabled && bsreConfig.signerName.trim()) ||
                                operatorDisplayName,
                              tteSignerTitle:
                                activeTicket.tteSignerTitle ||
                                (bsreConfig.enabled && bsreConfig.signerTitle.trim()) ||
                                undefined,
                              tteSignerNip:
                                activeTicket.tteSignerNip ||
                                (bsreConfig.enabled && bsreConfig.signerNip.trim()) ||
                                undefined,
                            },
                            mode: 'tte',
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-600 bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 font-bold text-xs shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Pratinjau Dokumen TTE</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handlePimpinanAction('Perlu Revisi')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold transition-colors"
                    >
                      <AlertCircle className="w-4 h-4" />
                      <span>
                        {busyAction === 'Perlu Revisi'
                          ? 'Menyimpan...'
                          : 'Kembalikan Revisi Berkas'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handlePimpinanAction('TTE Sah (Selesai)')}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold transition-colors shadow-xs"
                    >
                      <FileCheck2 className="w-4 h-4" />
                      <span>
                        {busyAction === 'TTE Sah (Selesai)'
                          ? 'Mengesahkan TTE...'
                          : 'Sahkan TTE Pimpinan (Selesai)'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* IN-APP MODAL PRATINJAU LAMPIRAN BERKAS PEMOHON */}
      <TicketAttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />

      {/* IN-APP MODAL DOKUMEN RESI / TTE RESMI SESUAI LAYANAN (TANPA window.open) */}
      <OfficialTteDocumentModal
        ticket={previewTicket?.ticket ?? null}
        mode={previewTicket?.mode || 'resi'}
        bsreCertInfo={bsreConfig}
        canEndorseNow={Boolean(isPimpinan && previewTicket?.mode === 'tte')}
        endorsingNow={busyAction === 'TTE Sah (Selesai)'}
        onEndorseNow={
          previewTicket?.ticket
            ? () =>
                handlePimpinanAction('TTE Sah (Selesai)', {
                  targetTicket: previewTicket.ticket,
                  keepPreviewOpen: true,
                })
            : undefined
        }
        onClose={() => setPreviewTicket(null)}
      />
    </div>
  );
}

export function KepegawaianAccessGate({
  serviceTitle,
  gateMode = 'kepegawaian',
}: {
  serviceTitle: string;
  gateMode?: 'kepegawaian' | 'kua';
}) {
  const {
    user,
    authLoading,
    myEmployeeRequest,
    myVerifiedEmployee,
    isVerifiedEmployee,
    openLoginModal,
  } = useAuthRole();

  const isKuaGate = gateMode === 'kua';
  const [fullName, setFullName] = useState('');
  const [nip, setNip] = useState('');
  const [jabatan, setJabatan] = useState('');
  const [unitCategory, setUnitCategory] = useState<EmployeeUnitCategory>(
    isKuaGate ? 'kua_kecamatan' : 'kankemenag'
  );
  const [unitKerja, setUnitKerja] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (myEmployeeRequest) {
      setFullName(myEmployeeRequest.fullName);
      setNip(myEmployeeRequest.nip);
      setJabatan(myEmployeeRequest.jabatan);
      setUnitCategory(myEmployeeRequest.unitCategory);
      setUnitKerja(myEmployeeRequest.unitKerja);
    } else {
      if (user?.displayName && !fullName) {
        setFullName(user.displayName);
      }
      setUnitCategory(isKuaGate ? 'kua_kecamatan' : 'kankemenag');
    }
  }, [myEmployeeRequest, user?.displayName, isKuaGate]);

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      await submitEmployeeVerificationRequest({
        user,
        fullName,
        nip,
        jabatan,
        unitKerja,
        unitCategory,
      });
      setSuccessMsg(
        'Permohonan verifikasi pegawai berhasil dikirim. Silakan tunggu persetujuan Super Admin Kemenag Murung Raya.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal mengirim permohonan verifikasi pegawai.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isNonKuaEmployeeBlocked =
    isKuaGate &&
    isVerifiedEmployee &&
    myVerifiedEmployee?.status === 'active' &&
    myVerifiedEmployee.unitCategory !== 'kua_kecamatan';

  return (
    <div className="p-6 sm:p-8 space-y-6">
      <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/40 p-5 flex items-start gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-indigo-700 text-white flex items-center justify-center shrink-0">
          <Lock className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
            {isKuaGate
              ? 'Akses Khusus Pegawai KUA Kecamatan Kab. Murung Raya'
              : 'Akses Terbatas Khusus Pegawai Kemenag Kab. Murung Raya'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {isKuaGate ? (
              <>
                Layanan <strong>{serviceTitle}</strong> pada Seksi Bimas Islam dikhususkan bagi{' '}
                <strong>Kepala KUA, Penghulu, atau Pegawai yang bertugas pada KUA Kecamatan</strong>{' '}
                di Kabupaten Murung Raya dan telah diverifikasi secara ketat oleh Super Admin.
              </>
            ) : (
              <>
                Layanan <strong>{serviceTitle}</strong> berada dalam menu{' '}
                <strong>F. KEPEGAWAIAN</strong> yang hanya dapat diakses oleh ASN/Pegawai lingkup
                Kantor Kementerian Agama Kabupaten Murung Raya setelah melalui verifikasi ketat oleh
                Super Admin.
              </>
            )}
          </p>
        </div>
      </div>

      {authLoading ? (
        <div className="text-xs text-slate-500 py-4">Memeriksa status autentikasi...</div>
      ) : !user ? (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-6 bg-slate-50/60 dark:bg-slate-950/60 space-y-4">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              {isKuaGate
                ? 'Login Khusus Pegawai KUA Kecamatan (NIP, Password & Captcha)'
                : 'Login Khusus Pegawai Kemenag Murung Raya (NIP, Password & Captcha)'}
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Masuk menggunakan <strong>NIP & Password</strong> pegawai Anda yang telah didaftarkan
              Super Admin, atau ajukan aktivasi NIP / masuk dengan Akun Google terlebih dahulu untuk
              verifikasi ketat Super Admin.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => openLoginModal('pegawai')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold transition-colors"
            >
              <Lock className="w-4 h-4" />
              <span>
                {isKuaGate
                  ? 'Login Pegawai KUA (NIP & Password)'
                  : 'Login Pegawai (NIP & Password)'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => openLoginModal('google')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>Atau Masuk Akun Google</span>
            </button>
          </div>
        </div>
      ) : isNonKuaEmployeeBlocked && myVerifiedEmployee ? (
        <div className="border border-amber-200 dark:border-amber-900 rounded-xl p-6 bg-amber-50/60 dark:bg-amber-950/30 space-y-3">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-300 font-bold text-sm">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Unit Kerja Anda Terdaftar di Luar KUA Kecamatan</span>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            Akun Anda terverifikasi sebagai pegawai pada unit kerja{' '}
            <strong>{myVerifiedEmployee.unitKerja}</strong> (
            {UNIT_CATEGORY_LABELS[myVerifiedEmployee.unitCategory]}). Layanan{' '}
            <strong>{serviceTitle}</strong> hanya dapat diakses oleh pegawai berstatus kategori{' '}
            <strong>KUA Kecamatan</strong>. Hubungi Super Admin ({' '}
            <span className="font-mono-tabular">kemenagmuraptsp@gmail.com</span>) jika Anda bertugas
            atau dimutasi ke KUA Kecamatan.
          </p>
        </div>
      ) : myVerifiedEmployee?.status === 'revoked' ? (
        <div className="border border-red-200 dark:border-red-900 rounded-xl p-6 bg-red-50/60 dark:bg-red-950/30 space-y-2">
          <div className="flex items-center gap-2 text-red-800 dark:text-red-300 font-bold text-sm">
            <ShieldAlert className="w-4 h-4" />
            <span>Akses Kepegawaian Dinonaktifkan</span>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            Akun <strong>{user.email}</strong> (NIP {myVerifiedEmployee.nip}) saat ini berstatus
            nonaktif/dicabut oleh Super Admin. Hubungi Subbag TU / Pengelola Kepegawaian
            Kankemenag Kab. Murung Raya apabila Anda masih bertugas aktif.
          </p>
        </div>
      ) : myEmployeeRequest?.status === 'pending' ? (
        <div className="border border-amber-200 dark:border-amber-900 rounded-xl p-6 bg-amber-50/60 dark:bg-amber-950/30 space-y-4">
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Pengajuan Verifikasi Pegawai Sedang Ditinjau Super Admin
              </h4>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                Data kepegawaian Anda telah diterima dan menunggu verifikasi NIP serta unit kerja
                oleh Super Admin Kemenag Murung Raya.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg p-4 text-xs">
            <div>
              <span className="text-slate-500 block">Nama Sesuai SK</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {myEmployeeRequest.fullName}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">NIP / NI PPPK</span>
              <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                {myEmployeeRequest.nip}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Jabatan</span>
              <span className="font-medium text-slate-900 dark:text-white">
                {myEmployeeRequest.jabatan}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Kategori & Unit Kerja</span>
              <span className="font-medium text-slate-900 dark:text-white">
                {UNIT_CATEGORY_LABELS[myEmployeeRequest.unitCategory]} ·{' '}
                {myEmployeeRequest.unitKerja}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleRequestSubmit}
          className="border border-slate-200 dark:border-slate-800 rounded-xl p-6 bg-white dark:bg-slate-950 space-y-4"
        >
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Pengajuan Verifikasi Akun Pegawai Kemenag Murung Raya
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Akun terhubung: <strong>{user.email}</strong>.{' '}
              {isKuaGate
                ? 'Pilih kategori KUA Kecamatan dan lengkapi NIP serta nama KUA Kecamatan tempat Anda bertugas.'
                : 'Isi identitas ASN/PPPK/Pegawai Anda untuk diverifikasi oleh Super Admin sebelum menu Kepegawaian dibuka.'}
            </p>
          </div>

          {myEmployeeRequest?.status === 'rejected' && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs text-red-800 dark:text-red-300 space-y-1">
              <p className="font-bold">Permohonan Sebelumnya Ditolak Super Admin:</p>
              <p>{myEmployeeRequest.adminNote || 'Silakan perbaiki data NIP dan Unit Kerja Anda.'}</p>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800">
              {successMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nama Lengkap & Gelar Sesuai SK *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Contoh: Ahmad Fauzi, S.HI."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg focus:outline-none focus:border-indigo-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                NIP / NI PPPK *
              </label>
              <input
                type="text"
                required
                value={nip}
                onChange={(e) => setNip(e.target.value)}
                placeholder="18 digit NIP / NI PPPK"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg focus:outline-none focus:border-indigo-700 font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Kategori Satker / Unit Kerja *
              </label>
              <select
                value={unitCategory}
                onChange={(e) => {
                  const val = e.target.value as EmployeeUnitCategory;
                  setUnitCategory(val);
                  if (val === 'kua_kecamatan' && !unitKerja.toLowerCase().includes('kua')) {
                    setUnitKerja('KUA Kec. Murung');
                  }
                }}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg focus:outline-none focus:border-indigo-700"
              >
                <option value="kankemenag">Kantor Kemenag Kab. Murung Raya</option>
                <option value="kua_kecamatan">KUA Kecamatan (Wajib untuk Tauliyah Wali Hakim)</option>
                <option value="madrasah">Madrasah Negeri / Satker Pendidikan</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {unitCategory === 'kua_kecamatan'
                  ? 'KUA Kecamatan Tempat Bertugas *'
                  : 'Unit Kerja / Satker *'}
              </label>
              {unitCategory === 'kua_kecamatan' ? (
                <select
                  value={unitKerja}
                  onChange={(e) => setUnitKerja(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg focus:outline-none focus:border-indigo-700"
                >
                  {KUA_BRANCHES.map((kua) => {
                    const label = `KUA Kec. ${kua.kecamatan}`;
                    return (
                      <option key={kua.id} value={label}>
                        {label}
                      </option>
                    );
                  })}
                </select>
              ) : (
                <input
                  type="text"
                  required
                  value={unitKerja}
                  onChange={(e) => setUnitKerja(e.target.value)}
                  placeholder="Contoh: Subbag TU / Seksi Bimas Islam / MAN 1 Murung Raya"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg focus:outline-none focus:border-indigo-700"
                />
              )}
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Jabatan *
              </label>
              <input
                type="text"
                required
                value={jabatan}
                onChange={(e) => setJabatan(e.target.value)}
                placeholder={
                  unitCategory === 'kua_kecamatan'
                    ? 'Contoh: Kepala KUA / Penghulu Ahli Muda / Penyuluh / Staf KUA'
                    : 'Contoh: Analis Kepegawaian / Staf / Guru Madya'
                }
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg focus:outline-none focus:border-indigo-700"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-xs font-bold transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>
                {submitting ? 'Mengirim Pengajuan...' : 'Kirim Permohonan Verifikasi Pegawai'}
              </span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function AdminVerificationPanel() {
  const { user, isAdmin, newsArticles, serviceUnits } = useAuthRole();
  const [activeTab, setActiveTab] = useState<
    | 'news'
    | 'services'
    | 'informasi'
    | 'operators'
    | 'pimpinan'
    | 'requests'
    | 'employees'
    | 'tickets'
    | 'email'
    | 'guestbook'
    | 'database'
  >('news');

  const [requests, setRequests] = useState<EmployeeRequestRecord[]>([]);
  const [employees, setEmployees] = useState<VerifiedEmployeeRecord[]>([]);
  const [googleUsers, setGoogleUsers] = useState<UserProfileRecord[]>([]);
  const [googleUserSearch, setGoogleUserSearch] = useState('');
  const [tickets, setTickets] = useState<CloudPtspTicketRecord[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState('');
  const [errorFeedback, setErrorFeedback] = useState('');

  // ---- OPERATOR CRUD STATE ----
  const [opName, setOpName] = useState('');
  const [opNip, setOpNip] = useState('');
  const [opPassword, setOpPassword] = useState('');
  const [opRole, setOpRole] = useState<EmployeeOperatorRole>('operator_ptsp');
  const [opAssignedUnitId, setOpAssignedUnitId] = useState<OperatorUnitAssignment>('sekretariat');
  const [opCategory, setOpCategory] = useState<EmployeeUnitCategory>('kankemenag');
  const [opUnitKerja, setOpUnitKerja] = useState('Loket PTSP Kankemenag Murung Raya');
  const [opJabatan, setOpJabatan] = useState('Operator PTSP');
  const [opFormError, setOpFormError] = useState('');

  // ---- PIMPINAN CRUD STATE ----
  const [leadName, setLeadName] = useState('');
  const [leadNip, setLeadNip] = useState('');
  const [leadPassword, setLeadPassword] = useState('');
  const [leadJabatan, setLeadJabatan] = useState('Kepala Kantor Kemenag Kab. Murung Raya');
  const [leadUnitKerja, setLeadUnitKerja] = useState('Kantor Kemenag Kab. Murung Raya');
  const [leadCategory, setLeadCategory] = useState<EmployeeUnitCategory>('kankemenag');
  const [leadFormError, setLeadFormError] = useState('');
  const [leadSearchQuery, setLeadSearchQuery] = useState('');

  // Inline Edit Operator / Verified Employee State
  const [editingEmp, setEditingEmp] = useState<VerifiedEmployeeRecord | null>(null);
  const [editEmpName, setEditEmpName] = useState('');
  const [editEmpNip, setEditEmpNip] = useState('');
  const [editEmpJabatan, setEditEmpJabatan] = useState('');
  const [editEmpUnitKerja, setEditEmpUnitKerja] = useState('');
  const [editEmpCategory, setEditEmpCategory] = useState<EmployeeUnitCategory>('kankemenag');
  const [editEmpRole, setEditEmpRole] = useState<EmployeeOperatorRole>('pegawai');
  const [editEmpUnitId, setEditEmpUnitId] = useState<OperatorUnitAssignment>('sekretariat');
  const [editEmpStatus, setEditEmpStatus] = useState<'active' | 'revoked'>('active');
  const [confirmDeleteEmpUid, setConfirmDeleteEmpUid] = useState<string | null>(null);

  // Quick manual promote state
  const [promoteUser, setPromoteUser] = useState<UserProfileRecord | null>(null);
  const [promoteName, setPromoteName] = useState('');
  const [promoteNip, setPromoteNip] = useState('');
  const [promoteJabatan, setPromoteJabatan] = useState('');
  const [promoteCategory, setPromoteCategory] = useState<EmployeeUnitCategory>('kankemenag');
  const [promoteUnitKerja, setPromoteUnitKerja] = useState('');
  const [promoteOpRole, setPromoteOpRole] = useState<EmployeeOperatorRole>('pegawai');
  const [promoteOpUnitId, setPromoteOpUnitId] = useState<OperatorUnitAssignment>('sekretariat');

  // Admin direct NIP+Password employee creation state
  const [newEmpName, setNewEmpName] = useState('');
  const [newEmpNip, setNewEmpNip] = useState('');
  const [newEmpPassword, setNewEmpPassword] = useState('');
  const [newEmpCategory, setNewEmpCategory] = useState<EmployeeUnitCategory>('kankemenag');
  const [newEmpUnitKerja, setNewEmpUnitKerja] = useState('');
  const [newEmpJabatan, setNewEmpJabatan] = useState('');
  const [newEmpError, setNewEmpError] = useState('');

  // Category override on pending request approval
  const [requestCategories, setRequestCategories] = useState<Record<string, EmployeeUnitCategory>>(
    {}
  );

  // Reject note per uid
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  // Ticket notes draft per id
  const [ticketNotes, setTicketNotes] = useState<Record<string, string>>({});

  // Admin ticket attachment inspection & TTE document preview
  const [adminInspectTicket, setAdminInspectTicket] = useState<CloudPtspTicketRecord | null>(null);
  const [adminAttachments, setAdminAttachments] = useState<CloudPtspTicketAttachment[]>([]);
  const [adminAttLoading, setAdminAttLoading] = useState(false);
  const [adminAttError, setAdminAttError] = useState('');
  const [adminPreviewAtt, setAdminPreviewAtt] = useState<CloudPtspTicketAttachment | null>(null);
  const [adminDocPreview, setAdminDocPreview] = useState<{
    ticket: CloudPtspTicketRecord;
    mode: 'resi' | 'tte';
  } | null>(null);

  useEffect(() => {
    if (!user || !isAdmin) return;
    const u1 = subscribeAllEmployeeRequests(setRequests, () => {});
    const u2 = subscribeAllVerifiedEmployees(setEmployees, () => {});
    const u3 = subscribeAllGoogleUsers(setGoogleUsers, () => {});
    const u4 = subscribePtspTickets(user, { mode: 'all' }, setTickets, () => {});
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [user, isAdmin]);

  useEffect(() => {
    if (!adminInspectTicket) {
      setAdminAttachments([]);
      setAdminAttLoading(false);
      setAdminAttError('');
      return;
    }
    let cancelled = false;
    setAdminAttLoading(true);
    setAdminAttError('');
    setAdminAttachments([]);
    fetchTicketAttachments(adminInspectTicket.id)
      .then((rows) => {
        if (!cancelled) setAdminAttachments(rows);
      })
      .catch((err) => {
        if (!cancelled) setAdminAttError(formatTicketActionError(err));
      })
      .finally(() => {
        if (!cancelled) setAdminAttLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [adminInspectTicket?.id]);

  if (!user || !isAdmin) return null;

  const operatorAccounts = employees.filter(
    (e) =>
      e.operatorRole === 'operator_ptsp' ||
      e.operatorRole === 'operator_seksi' ||
      e.operatorRole === 'admin_berita'
  );
  const pimpinanAccounts = employees.filter((e) => e.operatorRole === 'pimpinan');
  const filteredPimpinanAccounts = pimpinanAccounts.filter((emp) => {
    const q = leadSearchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      emp.fullName.toLowerCase().includes(q) ||
      emp.nip.toLowerCase().includes(q) ||
      emp.jabatan.toLowerCase().includes(q) ||
      emp.unitKerja.toLowerCase().includes(q)
    );
  });
  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const activeEmployeesCount = employees.filter((e) => e.status === 'active').length;
  const verifiedUidSet = new Set(employees.filter((e) => e.status === 'active').map((e) => e.uid));

  // ---- OPERATOR & EMPLOYEE HANDLERS ----
  const handleCreateOperatorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOpFormError('');
    setStatusFeedback('');
    setErrorFeedback('');
    setBusyId('create-operator');
    try {
      const assignedId: OperatorUnitAssignment =
        opRole === 'operator_seksi' ? opAssignedUnitId : 'all';
      const assignedTitle = getUnitTitleById(assignedId);
      await provisionEmployeeAccountByAdmin({
        adminUser: user,
        fullName: opName,
        nip: opNip,
        password: opPassword,
        jabatan: opJabatan,
        unitKerja: opUnitKerja,
        unitCategory: opCategory,
        operatorRole: opRole,
        assignedUnitId: assignedId,
        assignedUnitTitle: assignedTitle,
      });
      setStatusFeedback(
        `Akun ${OPERATOR_ROLE_LABELS[opRole]} (${opName} · NIP ${sanitizeNipDigits(opNip)}) berhasil dibuat dan diaktifkan untuk ${assignedTitle}.`
      );
      setOpName('');
      setOpNip('');
      setOpPassword('');
    } catch (err) {
      setOpFormError(mapFirebaseAuthError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleCreatePimpinanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeadFormError('');
    setStatusFeedback('');
    setErrorFeedback('');

    const cleanNip = sanitizeNipDigits(leadNip);
    if (cleanNip.length < 8) {
      setLeadFormError('NIP Pimpinan minimal harus 8 digit angka.');
      return;
    }
    if (leadName.trim().length < 2 || leadJabatan.trim().length < 2 || leadUnitKerja.trim().length < 2) {
      setLeadFormError('Nama Lengkap, Jabatan Pimpinan, dan Unit Kerja wajib diisi.');
      return;
    }
    if (!leadPassword || leadPassword.length < 6) {
      setLeadFormError('Password awal minimal 6 karakter.');
      return;
    }

    setBusyId('create-pimpinan');
    try {
      await provisionEmployeeAccountByAdmin({
        adminUser: user,
        fullName: leadName,
        nip: cleanNip,
        password: leadPassword,
        jabatan: leadJabatan,
        unitKerja: leadUnitKerja,
        unitCategory: leadCategory,
        operatorRole: 'pimpinan',
        assignedUnitId: 'all',
        assignedUnitTitle: 'Pimpinan (Pengesahan TTE)',
      });
      setStatusFeedback(
        `Akun Pimpinan (${leadName} · NIP ${cleanNip}) berhasil ditambahkan dan diaktifkan.`
      );
      setLeadName('');
      setLeadNip('');
      setLeadPassword('');
      setLeadJabatan('Kepala Kantor Kemenag Kab. Murung Raya');
      setLeadUnitKerja('Kantor Kemenag Kab. Murung Raya');
      setLeadCategory('kankemenag');
    } catch (err) {
      setLeadFormError(mapFirebaseAuthError(err));
    } finally {
      setBusyId(null);
    }
  };

  const startEditVerifiedEmployee = (emp: VerifiedEmployeeRecord) => {
    setErrorFeedback('');
    setStatusFeedback('');
    setEditingEmp(emp);
    setEditEmpName(emp.fullName);
    setEditEmpNip(emp.nip);
    setEditEmpJabatan(emp.jabatan);
    setEditEmpUnitKerja(emp.unitKerja);
    setEditEmpCategory(emp.unitCategory);
    setEditEmpRole(emp.operatorRole || 'pegawai');
    setEditEmpUnitId(
      emp.assignedUnitId && emp.assignedUnitId !== 'all' ? emp.assignedUnitId : 'sekretariat'
    );
    setEditEmpStatus(emp.status);
  };

  const handleSaveEditVerifiedEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmp) return;
    setBusyId(`edit-emp-${editingEmp.uid}`);
    setErrorFeedback('');
    setStatusFeedback('');
    try {
      const resolvedUnitId: OperatorUnitAssignment =
        editEmpRole === 'operator_seksi' ? editEmpUnitId : 'all';
      const resolvedUnitTitle = getUnitTitleById(resolvedUnitId);
      await updateVerifiedEmployeeDetails({
        adminUser: user,
        targetUid: editingEmp.uid,
        fullName: editEmpName,
        nip: editEmpNip,
        jabatan: editEmpJabatan,
        unitKerja: editEmpUnitKerja,
        unitCategory: editEmpCategory,
        operatorRole: editEmpRole,
        assignedUnitId: resolvedUnitId,
        assignedUnitTitle: resolvedUnitTitle,
        status: editEmpStatus,
      });
      setStatusFeedback(
        `Data akun "${editEmpName}" (${OPERATOR_ROLE_LABELS[editEmpRole]}) berhasil diperbarui.`
      );
      setEditingEmp(null);
    } catch (err) {
      setErrorFeedback(err instanceof Error ? err.message : 'Gagal memperbarui data akun.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteEmployeeConfirm = async (emp: VerifiedEmployeeRecord) => {
    setBusyId(`del-emp-${emp.uid}`);
    setErrorFeedback('');
    setStatusFeedback('');
    try {
      await deleteVerifiedEmployeeAccount(emp.uid);
      setConfirmDeleteEmpUid(null);
      if (editingEmp?.uid === emp.uid) setEditingEmp(null);
      setStatusFeedback(
        `Akun "${emp.fullName}" (NIP ${emp.nip}) telah dihapus dari daftar akses operator & pegawai aktif.`
      );
    } catch (err) {
      setErrorFeedback(err instanceof Error ? err.message : 'Gagal menghapus akun.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveRequest = async (req: EmployeeRequestRecord) => {
    setBusyId(req.uid);
    setStatusFeedback('');
    const chosenCategory = requestCategories[req.uid] || req.unitCategory;
    try {
      await approveEmployeeVerification({
        adminUser: user,
        targetUid: req.uid,
        email: req.email,
        fullName: req.fullName,
        nip: req.nip,
        jabatan: req.jabatan,
        unitKerja: req.unitKerja,
        unitCategory: chosenCategory,
      });
      setStatusFeedback(
        `Akun pegawai ${req.fullName} (${UNIT_CATEGORY_LABELS[chosenCategory]}) telah diverifikasi aktif oleh Super Admin.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectRequest = async (req: EmployeeRequestRecord) => {
    setBusyId(req.uid);
    setStatusFeedback('');
    try {
      await rejectEmployeeVerification({
        adminUser: user,
        targetUid: req.uid,
        adminNote:
          rejectNotes[req.uid] ||
          'Data NIP atau Unit Kerja belum cocok dengan daftar pegawai Kemenag Kab. Murung Raya.',
      });
      setStatusFeedback(`Pengajuan ${req.email} ditolak.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleEmployee = async (emp: VerifiedEmployeeRecord) => {
    const nextStatus = emp.status === 'active' ? 'revoked' : 'active';
    setBusyId(emp.uid);
    setStatusFeedback('');
    try {
      await toggleVerifiedEmployeeStatus({
        adminUser: user,
        targetUid: emp.uid,
        nextStatus,
      });
      setStatusFeedback(
        `Status akun ${emp.fullName} diubah menjadi ${
          nextStatus === 'active' ? 'Aktif' : 'Dinonaktifkan'
        }.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleChangeEmployeeCategory = async (
    emp: VerifiedEmployeeRecord,
    unitCategory: EmployeeUnitCategory
  ) => {
    setBusyId(emp.uid);
    setStatusFeedback('');
    try {
      await updateVerifiedEmployeeCategory({
        adminUser: user,
        targetUid: emp.uid,
        unitCategory,
      });
      setStatusFeedback(
        `Kategori unit ${emp.fullName} diubah menjadi ${UNIT_CATEGORY_LABELS[unitCategory]}.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleManualPromoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoteUser) return;
    setBusyId(promoteUser.uid);
    setStatusFeedback('');
    try {
      const resolvedUnitId: OperatorUnitAssignment =
        promoteOpRole === 'operator_seksi' ? promoteOpUnitId : 'all';
      await approveEmployeeVerification({
        adminUser: user,
        targetUid: promoteUser.uid,
        email: promoteUser.email,
        fullName: promoteName || promoteUser.displayName,
        nip: promoteNip,
        jabatan: promoteJabatan,
        unitKerja: promoteUnitKerja,
        unitCategory: promoteCategory,
        operatorRole: promoteOpRole,
        assignedUnitId: resolvedUnitId,
        assignedUnitTitle: getUnitTitleById(resolvedUnitId),
      });
      setStatusFeedback(
        `${promoteUser.email} berhasil ditetapkan sebagai ${OPERATOR_ROLE_LABELS[promoteOpRole]} (${UNIT_CATEGORY_LABELS[promoteCategory]}).`
      );
      setPromoteUser(null);
      setPromoteName('');
      setPromoteNip('');
      setPromoteJabatan('');
      setPromoteUnitKerja('');
      setPromoteOpRole('pegawai');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateNipEmployeeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewEmpError('');
    setStatusFeedback('');
    setBusyId('create-nip-emp');
    try {
      await provisionEmployeeAccountByAdmin({
        adminUser: user,
        fullName: newEmpName,
        nip: newEmpNip,
        password: newEmpPassword,
        jabatan: newEmpJabatan,
        unitKerja: newEmpUnitKerja,
        unitCategory: newEmpCategory,
        operatorRole: 'pegawai',
      });
      setStatusFeedback(
        `Akun Pegawai NIP ${sanitizeNipDigits(newEmpNip)} (${newEmpName}) berhasil dibuat dan aktif.`
      );
      setNewEmpName('');
      setNewEmpNip('');
      setNewEmpPassword('');
      setNewEmpJabatan('');
      setNewEmpUnitKerja('');
      setNewEmpCategory('kankemenag');
    } catch (err) {
      setNewEmpError(mapFirebaseAuthError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateTicket = async (
    ticket: CloudPtspTicketRecord,
    nextStatus: CloudPtspTicketRecord['status'],
    keepPreviewOpen = false
  ) => {
    setBusyId(ticket.id);
    setStatusFeedback('');
    setErrorFeedback('');
    try {
      const activeLead =
        pimpinanAccounts.find((p) => p.status === 'active') || pimpinanAccounts[0];
      const signerName = activeLead?.fullName || DEFAULT_BSRE_TTE_CONFIG.signerName;
      const signerTitle = activeLead?.jabatan
        ? `${activeLead.jabatan}\n${activeLead.unitKerja}`
        : DEFAULT_BSRE_TTE_CONFIG.signerTitle;
      const signerNip = activeLead?.nip || DEFAULT_BSRE_TTE_CONFIG.signerNip;
      const resolvedDocNumber = ticket.tteDocNumber || generateSuggestedTteDocNumber(ticket);
      const signedAtLabel = ticket.tteSignedAtLabel || getTodayIndonesianDate();

      const existingSignerIsGeneric =
        !ticket.tteSignerName || ticket.tteSignerName.trim() === 'Pimpinan Kemenag Mura';
      const finalSignerName = existingSignerIsGeneric ? signerName : ticket.tteSignerName!;
      const finalSignerTitle = ticket.tteSignerTitle || signerTitle;
      const finalSignerNip = ticket.tteSignerNip || signerNip;

      await updateCloudTicketStatus({
        ticketId: ticket.id,
        status: nextStatus,
        adminNote: ticketNotes[ticket.id] ?? ticket.adminNote ?? '',
        ...(nextStatus === 'TTE Sah (Selesai)'
          ? {
              tteDocNumber: resolvedDocNumber,
              tteSignerName: finalSignerName,
              tteSignerTitle: finalSignerTitle,
              tteSignerNip: finalSignerNip,
              tteSignedAtLabel: signedAtLabel,
            }
          : {}),
      });

      if (nextStatus === 'TTE Sah (Selesai)') {
        const endorsedTicket: CloudPtspTicketRecord = {
          ...ticket,
          status: 'TTE Sah (Selesai)',
          tteDocNumber: resolvedDocNumber,
          tteSignerName: finalSignerName,
          tteSignerTitle: finalSignerTitle,
          tteSignerNip: finalSignerNip,
          tteSignedAtLabel: signedAtLabel,
        };
        const docModel = buildOfficialTteDocument(endorsedTicket, serviceUnits);
        if (user) {
          await registerTteVerificationRecord({
            actorUser: user,
            record: {
              verificationCode: docModel.verificationCode,
              ticketId: endorsedTicket.id,
              ticketNo: endorsedTicket.ticketNo,
              docNumber: docModel.docNumber,
              docHeading: docModel.docHeading,
              serviceTitle: endorsedTicket.serviceTitle,
              unitSectionName: docModel.unitSectionName,
              applicantName: endorsedTicket.applicantName,
              signerName: docModel.signerName,
              signerTitle: docModel.signerTitle,
              signerNip: docModel.signerNip,
              signedAtLabel: docModel.signedAtLabel,
              certificateCommonName: DEFAULT_BSRE_TTE_CONFIG.certificateCommonName,
              certificateOrganization: DEFAULT_BSRE_TTE_CONFIG.certificateOrganization,
              certificateCountry: DEFAULT_BSRE_TTE_CONFIG.certificateCountry,
              certificateSerial: DEFAULT_BSRE_TTE_CONFIG.certificateSerial,
              certificateDescription: DEFAULT_BSRE_TTE_CONFIG.certificateDescription,
            },
          });
        }
        if (keepPreviewOpen) {
          setAdminDocPreview({ ticket: endorsedTicket, mode: 'tte' });
        }
      }

      let emailNoticeSuffix = '';
      if (nextStatus === 'TTE Sah (Selesai)' || nextStatus === 'Selesai') {
        const completedTicket: CloudPtspTicketRecord = {
          ...ticket,
          status: nextStatus,
          adminNote: ticketNotes[ticket.id] ?? ticket.adminNote ?? '',
          tteDocNumber: nextStatus === 'TTE Sah (Selesai)' ? resolvedDocNumber : ticket.tteDocNumber,
          tteSignerName: nextStatus === 'TTE Sah (Selesai)' ? finalSignerName : ticket.tteSignerName,
          tteSignerTitle: nextStatus === 'TTE Sah (Selesai)' ? finalSignerTitle : ticket.tteSignerTitle,
          tteSignerNip: nextStatus === 'TTE Sah (Selesai)' ? finalSignerNip : ticket.tteSignerNip,
          tteSignedAtLabel: nextStatus === 'TTE Sah (Selesai)' ? signedAtLabel : ticket.tteSignedAtLabel,
        };
        const targetEmail = resolveTicketRecipientEmail(completedTicket);
        if (targetEmail) {
          const docModel = buildOfficialTteDocument(completedTicket, serviceUnits);
          const mailResult = await notifyPtspCompletionByEmail({
            recipientEmail: targetEmail,
            recipientName: completedTicket.applicantName,
            ticketNo: completedTicket.ticketNo,
            serviceTitle: completedTicket.serviceTitle,
            unitTitle: completedTicket.dispatchedUnitTitle || completedTicket.unitTitle,
            docNumber: completedTicket.tteDocNumber || docModel.docNumber,
            signerName: completedTicket.tteSignerName || docModel.signerName,
            signerTitle: (completedTicket.tteSignerTitle || docModel.signerTitle).replace(/\n/g, ' '),
            signedAtLabel: completedTicket.tteSignedAtLabel || docModel.signedAtLabel,
            verificationCode: docModel.verificationCode,
            adminNote: completedTicket.adminNote,
            accountTier: completedTicket.accountTier,
          });
          await recordTicketEmailDeliveryStatus({
            ticketId: completedTicket.id,
            emailNotifiedTo: targetEmail,
            emailDeliveryStatus: mailResult.sent
              ? 'sent'
              : mailResult.configured
              ? 'failed'
              : 'pending_smtp',
            emailNotifiedAtLabel: mailResult.sentAtLabel,
          }).catch(() => undefined);
          emailNoticeSuffix = mailResult.sent
            ? ` Notifikasi layanan selesai terkirim ke email ${targetEmail}.`
            : ` Email tujuan: ${targetEmail} (${mailResult.message})`;
        } else {
          emailNoticeSuffix =
            ' Catatan: tiket ini belum memiliki alamat email aktif penerima/pegawai.';
        }
      }

      setStatusFeedback(
        `Status tiket ${ticket.ticketNo} diperbarui menjadi "${nextStatus}".${emailNoticeSuffix}`
      );
    } catch (err) {
      setErrorFeedback(formatTicketActionError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleAdminResendEmail = async (ticket: CloudPtspTicketRecord) => {
    const targetEmail = resolveTicketRecipientEmail(ticket);
    if (!targetEmail) {
      setErrorFeedback(
        `Tiket ${ticket.ticketNo} belum memiliki alamat email aktif penerima layanan atau pegawai.`
      );
      return;
    }
    setBusyId(`mail-${ticket.id}`);
    setStatusFeedback('');
    setErrorFeedback('');
    try {
      const docModel = buildOfficialTteDocument(ticket, serviceUnits);
      const mailResult = await notifyPtspCompletionByEmail({
        recipientEmail: targetEmail,
        recipientName: ticket.applicantName,
        ticketNo: ticket.ticketNo,
        serviceTitle: ticket.serviceTitle,
        unitTitle: ticket.dispatchedUnitTitle || ticket.unitTitle,
        docNumber: ticket.tteDocNumber || docModel.docNumber,
        signerName: ticket.tteSignerName || docModel.signerName,
        signerTitle: (ticket.tteSignerTitle || docModel.signerTitle).replace(/\n/g, ' '),
        signedAtLabel: ticket.tteSignedAtLabel || docModel.signedAtLabel,
        verificationCode: docModel.verificationCode,
        adminNote: ticketNotes[ticket.id] ?? ticket.adminNote,
        accountTier: ticket.accountTier,
      });
      await recordTicketEmailDeliveryStatus({
        ticketId: ticket.id,
        emailNotifiedTo: targetEmail,
        emailDeliveryStatus: mailResult.sent
          ? 'sent'
          : mailResult.configured
          ? 'failed'
          : 'pending_smtp',
        emailNotifiedAtLabel: mailResult.sentAtLabel,
      }).catch(() => undefined);
      setStatusFeedback(
        mailResult.sent
          ? `Email notifikasi layanan selesai untuk ${ticket.ticketNo} berhasil dikirim ke ${targetEmail}.`
          : `Pengiriman ke ${targetEmail}: ${mailResult.message}`
      );
    } catch (err) {
      setErrorFeedback(formatTicketActionError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="border-2 border-amber-300 dark:border-amber-800 rounded-2xl bg-white dark:bg-slate-900 overflow-hidden shadow-md">
      <div className="p-5 sm:p-6 bg-amber-50/90 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-widest text-amber-800 dark:text-amber-300">
            Konsol Super Admin Portal Kemenag Kab. Murung Raya
          </p>
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
            Manajemen Berita, Menu Informasi, Akun Pimpinan, Operator PTSP &amp; Seksi, Pegawai, dan Tiket
          </h3>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('news')}
            className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
              activeTab === 'news'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-200 dark:border-amber-800 hover:border-amber-500'
            }`}
          >
            <Newspaper className="w-3.5 h-3.5" />
            <span className="menu-expand-label">Berita, Profil &amp; Media ({newsArticles.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('services')}
            className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
              activeTab === 'services'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-200 dark:border-amber-800 hover:border-amber-500'
            }`}
          >
            <FolderCog className="w-3.5 h-3.5" />
            <span className="menu-expand-label">Layanan &amp; Berkas Satker</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('informasi')}
            className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
              activeTab === 'informasi'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-200 dark:border-amber-800 hover:border-amber-500'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span className="menu-expand-label">Menu Informasi &amp; Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('operators')}
            className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
              activeTab === 'operators'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-200 dark:border-amber-800 hover:border-amber-500'
            }`}
          >
            <UserCog className="w-3.5 h-3.5" />
            <span className="menu-expand-label">Admin PTSP, Satker &amp; Berita ({operatorAccounts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pimpinan')}
            className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
              activeTab === 'pimpinan'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-200 dark:border-amber-800 hover:border-amber-500'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="menu-expand-label">Akun Pimpinan ({pimpinanAccounts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`menu-expand-btn px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
              activeTab === 'requests'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-200 dark:border-amber-800 hover:border-amber-500'
            }`}
          >
            <span className="menu-expand-label">Pengajuan Pegawai ({pendingCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('employees')}
            className={`menu-expand-btn px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
              activeTab === 'employees'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-200 dark:border-amber-800 hover:border-amber-500'
            }`}
          >
            <span className="menu-expand-label">Pegawai Aktif ({activeEmployeesCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tickets')}
            className={`menu-expand-btn px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
              activeTab === 'tickets'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-200 dark:border-amber-800 hover:border-amber-500'
            }`}
          >
            <span className="menu-expand-label">Antrean Tiket ({tickets.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('email')}
            className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
              activeTab === 'email'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-200 dark:border-amber-800 hover:border-amber-500'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span className="menu-expand-label">Email &amp; SMTP</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('guestbook')}
            className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
              activeTab === 'guestbook'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-200 dark:border-amber-800 hover:border-amber-500'
            }`}
          >
            <BookOpenCheck className="w-3.5 h-3.5" />
            <span className="menu-expand-label">Buku Tamu</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('database')}
            className={`menu-expand-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
              activeTab === 'database'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-200 dark:border-amber-800 hover:border-amber-500'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span className="menu-expand-label">Database &amp; Cadangan</span>
          </button>
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        {statusFeedback && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 dark:border-emerald-800 px-4 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusFeedback}</span>
          </div>
        )}

        {errorFeedback && (
          <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/60 dark:border-red-800 px-4 py-2.5 text-xs font-semibold text-red-900 dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorFeedback}</span>
          </div>
        )}

        {/* TAB 1: KELOLA DATA BERITA, PROFIL, STRUKTUR ORGANISASI & MEDIA CENTER */}
        {activeTab === 'news' && <AdminBeritaWorkspace compactHeader />}

        {/* TAB 1B: KELOLA KATALOG LAYANAN, BERKAS, FORMAT & UKURAN PER SATKER */}
        {activeTab === 'services' && <ServiceCatalogManagerPanel />}

        {/* TAB 2: KELOLA AKUN ADMIN PTSP, SATKER & BERITA */}
        {activeTab === 'operators' && (
          <div className="space-y-6">
            {/* Form Tambah Admin PTSP / Admin Satker / Admin Berita */}
            <form
              onSubmit={(e) => void handleCreateOperatorSubmit(e)}
              className="p-4 sm:p-5 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/50 dark:bg-teal-950/30 space-y-3"
            >
              <div className="space-y-0.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-teal-900 dark:text-teal-200 flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Tambah Akun Admin Layanan PTSP, Admin Satker, atau Admin Berita</span>
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Super Admin dapat mendaftarkan akun <strong>Admin Layanan PTSP</strong> (verifikasi
                  &amp; disposisi), <strong>Admin Satker</strong> (proses bidang/seksi tertentu),
                  atau <strong>Admin Berita</strong> (publikasi berita, profil kantor, struktur
                  organisasi, dan Media Center).
                </p>
              </div>

              {opFormError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {opFormError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={opName}
                  onChange={(e) => setOpName(e.target.value)}
                  placeholder="Nama Lengkap Petugas *"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={opNip}
                  onChange={(e) => setOpNip(sanitizeNipDigits(e.target.value))}
                  placeholder="NIP / ID Login (8-20 digit angka) *"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular"
                />
                <input
                  type="text"
                  required
                  minLength={6}
                  value={opPassword}
                  onChange={(e) => setOpPassword(e.target.value)}
                  placeholder="Password Awal (min. 6 karakter) *"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />

                <select
                  value={opRole}
                  onChange={(e) => {
                    const next = e.target.value as EmployeeOperatorRole;
                    setOpRole(next);
                    if (next === 'operator_ptsp') {
                      setOpJabatan('Admin Layanan PTSP');
                      setOpUnitKerja('Loket PTSP Kankemenag Murung Raya');
                    } else if (next === 'admin_berita') {
                      setOpJabatan('Admin Berita / Humas');
                      setOpUnitKerja('Humas & Publikasi Kankemenag Murung Raya');
                    } else if (next === 'operator_seksi') {
                      const unitTitle = getUnitTitleById(opAssignedUnitId);
                      setOpJabatan(`Admin Satker ${unitTitle}`);
                      setOpUnitKerja(unitTitle);
                    }
                  }}
                  className="px-3 py-2 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="operator_ptsp">Peran: Admin Layanan PTSP (Semua Bidang)</option>
                  <option value="operator_seksi">Peran: Admin Satker (Per Bidang)</option>
                  <option value="admin_berita">Peran: Admin Berita (Satker &amp; Umum)</option>
                </select>

                {opRole === 'operator_seksi' ? (
                  <select
                    value={opAssignedUnitId}
                    onChange={(e) => {
                      const val = e.target.value as OperatorUnitAssignment;
                      setOpAssignedUnitId(val);
                      const unitTitle = getUnitTitleById(val);
                      setOpUnitKerja(unitTitle);
                      setOpJabatan(`Operator ${unitTitle}`);
                    }}
                    className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {PTSP_UNIT_OPTIONS.map((unit) => (
                      <option key={unit.id} value={unit.id}>
                        Seksi/Unit: {unit.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={opCategory}
                    onChange={(e) => setOpCategory(e.target.value as EmployeeUnitCategory)}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="kankemenag">Kantor Kemenag Kab. Murung Raya</option>
                    <option value="kua_kecamatan">KUA Kecamatan</option>
                    <option value="madrasah">Madrasah Negeri / Satker Pendidikan</option>
                  </select>
                )}

                <input
                  type="text"
                  required
                  value={opJabatan}
                  onChange={(e) => setOpJabatan(e.target.value)}
                  placeholder="Jabatan Operator *"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />

                <input
                  type="text"
                  required
                  value={opUnitKerja}
                  onChange={(e) => setOpUnitKerja(e.target.value)}
                  placeholder="Unit Kerja / Loket *"
                  className="sm:col-span-2 lg:col-span-3 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busyId === 'create-operator'}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-xs font-bold transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>
                    {busyId === 'create-operator'
                      ? 'Mendaftarkan Operator...'
                      : 'Simpan & Aktifkan Akun Operator'}
                  </span>
                </button>
              </div>
            </form>

            {/* Daftar Akun Operator Aktif / Nonaktif */}
            <div className="space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Daftar Akun Operator PTSP & Operator Seksi ({operatorAccounts.length})
              </h4>

              {operatorAccounts.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  Belum ada akun Operator PTSP atau Operator Seksi yang terdaftar. Gunakan formulir
                  di atas untuk menambah akun baru atau ubah peran pegawai yang sudah ada.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {operatorAccounts.map((emp) => {
                    const isEditingThis = editingEmp?.uid === emp.uid;
                    const isConfirmDelete = confirmDeleteEmpUid === emp.uid;
                    return (
                      <div key={emp.uid} className="p-4 bg-white dark:bg-slate-950 space-y-3">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="text-xs space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-bold text-slate-900 dark:text-white">
                                {emp.fullName}
                              </p>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                                  emp.operatorRole === 'operator_ptsp'
                                    ? 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                                    : emp.operatorRole === 'admin_berita'
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                    : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                                }`}
                              >
                                {emp.operatorRole === 'operator_ptsp'
                                  ? 'Admin Layanan PTSP (Semua Bidang)'
                                  : emp.operatorRole === 'admin_berita'
                                  ? 'Admin Berita (Satker & Umum)'
                                  : `Admin Satker · ${
                                      emp.assignedUnitTitle ||
                                      getUnitTitleById(emp.assignedUnitId)
                                    }`}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  emp.status === 'active'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {emp.status === 'active' ? 'Aktif' : 'Nonaktif'}
                              </span>
                            </div>
                            <p className="text-slate-600 dark:text-slate-400">
                              <span className="font-mono-tabular font-semibold text-indigo-700 dark:text-indigo-300">
                                NIP {emp.nip}
                              </span>{' '}
                              · {emp.jabatan} · {emp.unitKerja} · {emp.email}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                isEditingThis ? setEditingEmp(null) : startEditVerifiedEmployee(emp)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{isEditingThis ? 'Tutup Edit' : 'Edit'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={busyId === emp.uid}
                              onClick={() => void handleToggleEmployee(emp)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                emp.status === 'active'
                                  ? 'border-amber-200 text-amber-800 hover:bg-amber-50'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              {emp.status === 'active' ? (
                                <>
                                  <UserX className="w-3.5 h-3.5" />
                                  <span>Nonaktifkan</span>
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  <span>Aktifkan</span>
                                </>
                              )}
                            </button>

                            {isConfirmDelete ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busyId === `del-emp-${emp.uid}`}
                                  onClick={() => void handleDeleteEmployeeConfirm(emp)}
                                  className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                                >
                                  Yakin Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteEmpUid(null)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteEmpUid(emp.uid)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-bold"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Hapus</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditingThis && (
                          <form
                            onSubmit={(e) => void handleSaveEditVerifiedEmployee(e)}
                            className="p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/30 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5"
                          >
                            <input
                              type="text"
                              required
                              value={editEmpName}
                              onChange={(e) => setEditEmpName(e.target.value)}
                              placeholder="Nama Lengkap"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <input
                              type="text"
                              required
                              value={editEmpNip}
                              onChange={(e) => setEditEmpNip(e.target.value)}
                              placeholder="NIP"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular"
                            />
                            <input
                              type="text"
                              required
                              value={editEmpJabatan}
                              onChange={(e) => setEditEmpJabatan(e.target.value)}
                              placeholder="Jabatan"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <input
                              type="text"
                              required
                              value={editEmpUnitKerja}
                              onChange={(e) => setEditEmpUnitKerja(e.target.value)}
                              placeholder="Unit Kerja"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <select
                              value={editEmpRole}
                              onChange={(e) =>
                                setEditEmpRole(e.target.value as EmployeeOperatorRole)
                              }
                              className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            >
                              <option value="operator_ptsp">Peran: Admin Layanan PTSP (Semua)</option>
                              <option value="operator_seksi">Peran: Admin Satker</option>
                              <option value="admin_berita">Peran: Admin Berita (Satker &amp; Umum)</option>
                              <option value="pimpinan">Peran: Pimpinan (Monitoring &amp; TTE)</option>
                              <option value="pegawai">Turunkan ke User Pegawai</option>
                            </select>
                            {editEmpRole === 'operator_seksi' ? (
                              <select
                                value={editEmpUnitId}
                                onChange={(e) =>
                                  setEditEmpUnitId(e.target.value as OperatorUnitAssignment)
                                }
                                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              >
                                {PTSP_UNIT_OPTIONS.map((unit) => (
                                  <option key={unit.id} value={unit.id}>
                                    Unit: {unit.title}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <select
                                value={editEmpStatus}
                                onChange={(e) =>
                                  setEditEmpStatus(e.target.value as 'active' | 'revoked')
                                }
                                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              >
                                <option value="active">Status: Aktif</option>
                                <option value="revoked">Status: Nonaktif</option>
                              </select>
                            )}
                            <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingEmp(null)}
                                className="px-3 py-1.5 text-xs font-semibold text-slate-600"
                              >
                                Batal
                              </button>
                              <button
                                type="submit"
                                disabled={busyId === `edit-emp-${emp.uid}`}
                                className="px-4 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold"
                              >
                                {busyId === `edit-emp-${emp.uid}`
                                  ? 'Menyimpan...'
                                  : 'Simpan Perubahan Akun'}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2B: KELOLA DAFTAR AKUN PIMPINAN */}
        {activeTab === 'pimpinan' && (
          <div className="space-y-6">
            {/* Form Tambah Akun Pimpinan */}
            <form
              onSubmit={(e) => void handleCreatePimpinanSubmit(e)}
              className="p-4 sm:p-5 rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-4"
            >
              <div className="space-y-0.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Tambah Akun Pimpinan</span>
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Daftarkan akun pimpinan (Kepala Kantor, Plh. Kepala Kantor, atau Pejabat
                  Berwenang TTE) dengan NIP dan Password awal agar dapat masuk dan mengesahkan
                  dokumen layanan.
                </p>
              </div>

              {leadFormError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                  {leadFormError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nama Lengkap &amp; Gelar Pimpinan *
                  </label>
                  <input
                    type="text"
                    required
                    value={leadName}
                    onChange={(e) => setLeadName(e.target.value)}
                    placeholder="Contoh: H. Marzuki, S.Ag., M.Pd.I"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    NIP / ID Login (8–20 digit) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={leadNip}
                    onChange={(e) => setLeadNip(sanitizeNipDigits(e.target.value))}
                    placeholder="18 digit NIP angka"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Password Awal (min. 6 karakter) *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={leadPassword}
                    onChange={(e) => setLeadPassword(e.target.value)}
                    placeholder="Password login pimpinan"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Jabatan Pimpinan *
                  </label>
                  <input
                    type="text"
                    required
                    value={leadJabatan}
                    onChange={(e) => setLeadJabatan(e.target.value)}
                    placeholder="Contoh: Kepala Kantor Kemenag Kab. Murung Raya"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Unit Kerja / Satker *
                  </label>
                  <input
                    type="text"
                    required
                    value={leadUnitKerja}
                    onChange={(e) => setLeadUnitKerja(e.target.value)}
                    placeholder="Kantor Kemenag Kab. Murung Raya"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Kategori Satker *
                  </label>
                  <select
                    value={leadCategory}
                    onChange={(e) => setLeadCategory(e.target.value as EmployeeUnitCategory)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="kankemenag">Kantor Kemenag Kab. Murung Raya</option>
                    <option value="kua_kecamatan">KUA Kecamatan</option>
                    <option value="madrasah">Madrasah Negeri / Satker Pendidikan</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busyId === 'create-pimpinan'}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {busyId === 'create-pimpinan'
                      ? 'Menyimpan Akun Pimpinan...'
                      : 'Tambah & Aktifkan Akun Pimpinan'}
                  </span>
                </button>
              </div>
            </form>

            {/* Daftar Akun Pimpinan */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Daftar Akun Pimpinan ({pimpinanAccounts.length})
                </h4>
                {pimpinanAccounts.length > 0 && (
                  <div className="relative w-full sm:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={leadSearchQuery}
                      onChange={(e) => setLeadSearchQuery(e.target.value)}
                      placeholder="Cari nama, NIP, atau jabatan..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:border-indigo-700"
                    />
                  </div>
                )}
              </div>

              {pimpinanAccounts.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  Belum ada akun pimpinan yang terdaftar. Gunakan formulir di atas untuk menambah
                  akun pimpinan baru.
                </p>
              ) : filteredPimpinanAccounts.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  Tidak ada akun pimpinan yang cocok dengan kata kunci pencarian.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {filteredPimpinanAccounts.map((emp) => {
                    const isEditingThis = editingEmp?.uid === emp.uid;
                    const isConfirmDelete = confirmDeleteEmpUid === emp.uid;
                    return (
                      <div key={emp.uid} className="p-4 bg-white dark:bg-slate-950 space-y-3">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="text-xs space-y-1 min-w-0">
                            <p className="text-sm font-bold text-slate-900 dark:text-white">
                              {emp.fullName}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                              <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                                Pimpinan (Pengesahan TTE)
                              </span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`inline-flex items-center gap-1 font-semibold ${
                                  emp.status === 'active'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {emp.status === 'active' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <XCircle className="w-3.5 h-3.5" />
                                )}
                                <span>{emp.status === 'active' ? 'Aktif' : 'Nonaktif'}</span>
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                                NIP {emp.nip}
                              </span>
                            </div>
                            <p className="text-slate-600 dark:text-slate-400">
                              {emp.jabatan} · {emp.unitKerja} · {emp.email}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                isEditingThis ? setEditingEmp(null) : startEditVerifiedEmployee(emp)
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold whitespace-nowrap shrink-0"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{isEditingThis ? 'Tutup Edit' : 'Edit'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={busyId === emp.uid}
                              onClick={() => void handleToggleEmployee(emp)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border whitespace-nowrap shrink-0 transition-colors ${
                                emp.status === 'active'
                                  ? 'border-amber-200 text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/40'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/40'
                              }`}
                            >
                              {emp.status === 'active' ? (
                                <>
                                  <UserX className="w-3.5 h-3.5" />
                                  <span>Nonaktifkan</span>
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  <span>Aktifkan</span>
                                </>
                              )}
                            </button>

                            {isConfirmDelete ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busyId === `del-emp-${emp.uid}`}
                                  onClick={() => void handleDeleteEmployeeConfirm(emp)}
                                  className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold whitespace-nowrap shrink-0"
                                >
                                  Yakin Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteEmpUid(null)}
                                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold whitespace-nowrap shrink-0"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteEmpUid(emp.uid)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40 text-xs font-bold whitespace-nowrap shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Hapus</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditingThis && (
                          <form
                            onSubmit={(e) => void handleSaveEditVerifiedEmployee(e)}
                            className="p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/30 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5"
                          >
                            <input
                              type="text"
                              required
                              value={editEmpName}
                              onChange={(e) => setEditEmpName(e.target.value)}
                              placeholder="Nama Lengkap & Gelar"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <input
                              type="text"
                              required
                              value={editEmpNip}
                              onChange={(e) => setEditEmpNip(sanitizeNipDigits(e.target.value))}
                              placeholder="NIP Pimpinan"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                            />
                            <input
                              type="text"
                              required
                              value={editEmpJabatan}
                              onChange={(e) => setEditEmpJabatan(e.target.value)}
                              placeholder="Jabatan Pimpinan"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <input
                              type="text"
                              required
                              value={editEmpUnitKerja}
                              onChange={(e) => setEditEmpUnitKerja(e.target.value)}
                              placeholder="Unit Kerja / Satker"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <select
                              value={editEmpCategory}
                              onChange={(e) =>
                                setEditEmpCategory(e.target.value as EmployeeUnitCategory)
                              }
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            >
                              <option value="kankemenag">Kantor Kemenag Kab. Murung Raya</option>
                              <option value="kua_kecamatan">KUA Kecamatan</option>
                              <option value="madrasah">Madrasah Negeri</option>
                            </select>
                            <select
                              value={editEmpRole}
                              onChange={(e) =>
                                setEditEmpRole(e.target.value as EmployeeOperatorRole)
                              }
                              className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            >
                              <option value="pimpinan">Peran: Pimpinan (Pengesahan TTE)</option>
                              <option value="operator_ptsp">Peran: Operator PTSP</option>
                              <option value="operator_seksi">Peran: Operator Seksi</option>
                              <option value="pegawai">Turunkan ke Pegawai Biasa</option>
                            </select>
                            {editEmpRole === 'operator_seksi' ? (
                              <select
                                value={editEmpUnitId}
                                onChange={(e) =>
                                  setEditEmpUnitId(e.target.value as OperatorUnitAssignment)
                                }
                                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              >
                                {PTSP_UNIT_OPTIONS.map((unit) => (
                                  <option key={unit.id} value={unit.id}>
                                    Unit: {unit.title}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <select
                                value={editEmpStatus}
                                onChange={(e) =>
                                  setEditEmpStatus(e.target.value as 'active' | 'revoked')
                                }
                                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              >
                                <option value="active">Status: Aktif</option>
                                <option value="revoked">Status: Nonaktif</option>
                              </select>
                            )}
                            <p className="sm:col-span-2 text-[11px] text-slate-500 dark:text-slate-400 self-center">
                              ID kredensial login tetap menggunakan {emp.email}.
                            </p>
                            <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingEmp(null)}
                                className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
                              >
                                Batal
                              </button>
                              <button
                                type="submit"
                                disabled={busyId === `edit-emp-${emp.uid}`}
                                className="px-4 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold whitespace-nowrap shrink-0"
                              >
                                {busyId === `edit-emp-${emp.uid}`
                                  ? 'Menyimpan...'
                                  : 'Simpan Perubahan Akun'}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: PENGAJUAN VERIFIKASI PEGAWAI */}
        {activeTab === 'requests' && (
          <div className="space-y-3">
            {requests.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Belum ada pengajuan verifikasi pegawai yang masuk.
              </p>
            ) : (
              requests.map((req) => (
                <div
                  key={req.uid}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/50"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {req.fullName}
                        </p>
                        <span className="font-mono-tabular text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                          NIP {req.nip}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-bold">
                          {UNIT_CATEGORY_LABELS[req.unitCategory]}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {req.jabatan} · {req.unitKerja} ·{' '}
                        <span className="font-medium">{req.email}</span>
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded text-[11px] font-bold uppercase w-fit ${
                        req.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : req.status === 'rejected'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {req.status === 'approved'
                        ? 'Disetujui'
                        : req.status === 'rejected'
                        ? 'Ditolak'
                        : 'Menunggu Verifikasi'}
                    </span>
                  </div>

                  {req.status === 'pending' && (
                    <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <select
                        value={requestCategories[req.uid] || req.unitCategory}
                        onChange={(e) =>
                          setRequestCategories((prev) => ({
                            ...prev,
                            [req.uid]: e.target.value as EmployeeUnitCategory,
                          }))
                        }
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <option value="kankemenag">Kantor Kemenag Kab.</option>
                        <option value="kua_kecamatan">KUA Kecamatan (Akses Tauliyah)</option>
                        <option value="madrasah">Madrasah Negeri</option>
                      </select>
                      <input
                        type="text"
                        value={rejectNotes[req.uid] || ''}
                        onChange={(e) =>
                          setRejectNotes((prev) => ({ ...prev, [req.uid]: e.target.value }))
                        }
                        placeholder="Catatan verifikasi / alasan jika ditolak..."
                        className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        disabled={busyId === req.uid}
                        onClick={() => void handleApproveRequest(req)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Verifikasi & Aktifkan</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.uid}
                        onClick={() => void handleRejectRequest(req)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                      >
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>Tolak</span>
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 4: PEGAWAI AKTIF */}
        {activeTab === 'employees' && (
          <div className="space-y-6">
            <div className="space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Daftar Pegawai Terverifikasi ({employees.length})
              </h4>
              {employees.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">
                  Belum ada pegawai yang ditetapkan aktif.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {employees.map((emp) => {
                    const isEditingThis = editingEmp?.uid === emp.uid;
                    const isConfirmDelete = confirmDeleteEmpUid === emp.uid;
                    return (
                      <div key={emp.uid} className="p-4 bg-white dark:bg-slate-950 space-y-3">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="text-xs space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-bold text-slate-900 dark:text-white">
                                {emp.fullName}
                              </p>
                              <span className="font-mono-tabular text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                                · NIP {emp.nip}
                              </span>
                              {emp.operatorRole !== 'pegawai' && (
                                <span className="px-2 py-0.5 rounded bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300 text-[10px] font-bold">
                                  {OPERATOR_ROLE_LABELS[emp.operatorRole]}
                                  {emp.operatorRole === 'operator_seksi' && emp.assignedUnitTitle
                                    ? ` (${emp.assignedUnitTitle})`
                                    : ''}
                                </span>
                              )}
                              {emp.unitCategory === 'kua_kecamatan' && (
                                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 text-[10px] font-bold">
                                  KUA Kecamatan
                                </span>
                              )}
                            </div>
                            <p className="text-slate-600 dark:text-slate-400">
                              {emp.jabatan} · {emp.unitKerja} · {emp.email}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <select
                              value={emp.unitCategory}
                              disabled={busyId === emp.uid}
                              onChange={(e) =>
                                void handleChangeEmployeeCategory(
                                  emp,
                                  e.target.value as EmployeeUnitCategory
                                )
                              }
                              aria-label={`Kategori satker ${emp.fullName}`}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                            >
                              <option value="kankemenag">Kankemenag Kab.</option>
                              <option value="kua_kecamatan">KUA Kecamatan</option>
                              <option value="madrasah">Madrasah Negeri</option>
                            </select>

                            <button
                              type="button"
                              onClick={() =>
                                isEditingThis ? setEditingEmp(null) : startEditVerifiedEmployee(emp)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{isEditingThis ? 'Tutup' : 'Edit / Peran'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={busyId === emp.uid}
                              onClick={() => void handleToggleEmployee(emp)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                emp.status === 'active'
                                  ? 'border-amber-200 text-amber-800 hover:bg-amber-50'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              {emp.status === 'active' ? (
                                <>
                                  <UserX className="w-3.5 h-3.5" />
                                  <span>Cabut</span>
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  <span>Aktifkan</span>
                                </>
                              )}
                            </button>

                            {isConfirmDelete ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busyId === `del-emp-${emp.uid}`}
                                  onClick={() => void handleDeleteEmployeeConfirm(emp)}
                                  className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold"
                                >
                                  Yakin Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteEmpUid(null)}
                                  className="px-2 py-1.5 rounded-lg border border-slate-300 text-xs"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteEmpUid(emp.uid)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-bold"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Hapus</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditingThis && (
                          <form
                            onSubmit={(e) => void handleSaveEditVerifiedEmployee(e)}
                            className="p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/30 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5"
                          >
                            <input
                              type="text"
                              required
                              value={editEmpName}
                              onChange={(e) => setEditEmpName(e.target.value)}
                              placeholder="Nama Lengkap"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <input
                              type="text"
                              required
                              value={editEmpNip}
                              onChange={(e) => setEditEmpNip(e.target.value)}
                              placeholder="NIP"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular"
                            />
                            <input
                              type="text"
                              required
                              value={editEmpJabatan}
                              onChange={(e) => setEditEmpJabatan(e.target.value)}
                              placeholder="Jabatan"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <input
                              type="text"
                              required
                              value={editEmpUnitKerja}
                              onChange={(e) => setEditEmpUnitKerja(e.target.value)}
                              placeholder="Unit Kerja"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <select
                              value={editEmpRole}
                              onChange={(e) =>
                                setEditEmpRole(e.target.value as EmployeeOperatorRole)
                              }
                              className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            >
                              <option value="pegawai">Peran: User Pegawai</option>
                              <option value="operator_ptsp">Peran: Admin Layanan PTSP</option>
                              <option value="operator_seksi">Peran: Admin Satker</option>
                              <option value="admin_berita">Peran: Admin Berita (Satker &amp; Umum)</option>
                              <option value="pimpinan">Peran: Admin Pimpinan (Monitoring &amp; TTE)</option>
                            </select>
                            {editEmpRole === 'operator_seksi' ? (
                              <select
                                value={editEmpUnitId}
                                onChange={(e) =>
                                  setEditEmpUnitId(e.target.value as OperatorUnitAssignment)
                                }
                                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              >
                                {PTSP_UNIT_OPTIONS.map((unit) => (
                                  <option key={unit.id} value={unit.id}>
                                    Seksi: {unit.title}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <select
                                value={editEmpStatus}
                                onChange={(e) =>
                                  setEditEmpStatus(e.target.value as 'active' | 'revoked')
                                }
                                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              >
                                <option value="active">Status: Aktif</option>
                                <option value="revoked">Status: Nonaktif</option>
                              </select>
                            )}
                            <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingEmp(null)}
                                className="px-3 py-1.5 text-xs font-semibold text-slate-600"
                              >
                                Batal
                              </button>
                              <button
                                type="submit"
                                disabled={busyId === `edit-emp-${emp.uid}`}
                                className="px-4 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold"
                              >
                                Simpan Perubahan
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Direct NIP + Password Employee Provisioning by Super Admin */}
            <form
              onSubmit={(e) => void handleCreateNipEmployeeSubmit(e)}
              className="p-4 sm:p-5 rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/30 space-y-3"
            >
              <div className="space-y-0.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-900 dark:text-indigo-200">
                  Daftarkan Akun Pegawai Langsung (NIP & Password)
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Super Admin dapat membuatkan akun pegawai berbasis NIP dan Password awal agar
                  pegawai langsung bisa masuk lewat menu Login Pegawai.
                </p>
              </div>

              {newEmpError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {newEmpError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={newEmpName}
                  onChange={(e) => setNewEmpName(e.target.value)}
                  placeholder="Nama Lengkap Sesuai SK *"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={newEmpNip}
                  onChange={(e) => setNewEmpNip(sanitizeNipDigits(e.target.value))}
                  placeholder="NIP (8-20 digit angka) *"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular"
                />
                <input
                  type="text"
                  required
                  minLength={6}
                  value={newEmpPassword}
                  onChange={(e) => setNewEmpPassword(e.target.value)}
                  placeholder="Password Awal (min. 6 karakter) *"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <select
                  value={newEmpCategory}
                  onChange={(e) => {
                    const val = e.target.value as EmployeeUnitCategory;
                    setNewEmpCategory(val);
                    if (val === 'kua_kecamatan' && !newEmpUnitKerja.toLowerCase().includes('kua')) {
                      setNewEmpUnitKerja('KUA Kec. Murung');
                    }
                  }}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="kankemenag">Kantor Kemenag Kab. Murung Raya</option>
                  <option value="kua_kecamatan">KUA Kecamatan (Akses Tauliyah Wali Hakim)</option>
                  <option value="madrasah">Madrasah Negeri / Satker Pendidikan</option>
                </select>
                {newEmpCategory === 'kua_kecamatan' ? (
                  <select
                    value={newEmpUnitKerja}
                    onChange={(e) => setNewEmpUnitKerja(e.target.value)}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {KUA_BRANCHES.map((kua) => {
                      const label = `KUA Kec. ${kua.kecamatan}`;
                      return (
                        <option key={kua.id} value={label}>
                          {label}
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={newEmpUnitKerja}
                    onChange={(e) => setNewEmpUnitKerja(e.target.value)}
                    placeholder="Unit Kerja / Satker *"
                    className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                )}
                <input
                  type="text"
                  required
                  value={newEmpJabatan}
                  onChange={(e) => setNewEmpJabatan(e.target.value)}
                  placeholder="Jabatan (Contoh: Kepala KUA / Staf) *"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busyId === 'create-nip-emp'}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-xs font-bold transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>
                    {busyId === 'create-nip-emp'
                      ? 'Mendaftarkan Akun Pegawai...'
                      : 'Buat & Aktifkan Akun Pegawai NIP'}
                  </span>
                </button>
              </div>
            </form>

            {/* Pemantauan Pengunjung Login Google & Alamat IP + Penetapan Peran */}
            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>
                      Pemantauan Pengunjung Login Google &amp; IP Address ({googleUsers.length})
                    </span>
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Setiap pengunjung publik wajib masuk dengan Akun Google; IP login terakhir tercatat untuk pemantauan Super Admin (
                    {googleUsers.filter((u) => Boolean(u.lastLoginIp)).length} akun memiliki IP tercatat).
                  </p>
                </div>
                <div className="relative w-full sm:w-64 shrink-0">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={googleUserSearch}
                    onChange={(e) => setGoogleUserSearch(e.target.value)}
                    placeholder="Cari nama, email, atau IP Address..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>

              {promoteUser && (
                <form
                  onSubmit={handleManualPromoteSubmit}
                  className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30 space-y-3"
                >
                  <p className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                    Verifikasi & Tetapkan Peran Akun: {promoteUser.email}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={promoteName}
                      onChange={(e) => setPromoteName(e.target.value)}
                      placeholder="Nama Lengkap Sesuai SK"
                      className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <input
                      type="text"
                      required
                      value={promoteNip}
                      onChange={(e) => setPromoteNip(e.target.value)}
                      placeholder="NIP / NI PPPK (min. 8 karakter)"
                      className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular"
                    />
                    <select
                      value={promoteCategory}
                      onChange={(e) => {
                        const val = e.target.value as EmployeeUnitCategory;
                        setPromoteCategory(val);
                        if (val === 'kua_kecamatan' && !promoteUnitKerja) {
                          setPromoteUnitKerja('KUA Kec. Murung');
                        }
                      }}
                      className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="kankemenag">Kantor Kemenag Kab. Murung Raya</option>
                      <option value="kua_kecamatan">KUA Kecamatan (Akses Tauliyah Wali Hakim)</option>
                      <option value="madrasah">Madrasah Negeri / Satker Pendidikan</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={promoteUnitKerja}
                      onChange={(e) => setPromoteUnitKerja(e.target.value)}
                      placeholder="Unit Kerja (Contoh: KUA Kec. Murung)"
                      className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <select
                      value={promoteOpRole}
                      onChange={(e) => setPromoteOpRole(e.target.value as EmployeeOperatorRole)}
                      className="px-3 py-2 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="pegawai">Peran: User Pegawai</option>
                      <option value="operator_ptsp">Peran: Admin Layanan PTSP</option>
                      <option value="operator_seksi">Peran: Admin Satker</option>
                      <option value="admin_berita">Peran: Admin Berita (Satker &amp; Umum)</option>
                      <option value="pimpinan">Peran: Admin Pimpinan (Monitoring &amp; TTE)</option>
                    </select>
                    {promoteOpRole === 'operator_seksi' ? (
                      <select
                        value={promoteOpUnitId}
                        onChange={(e) =>
                          setPromoteOpUnitId(e.target.value as OperatorUnitAssignment)
                        }
                        className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        {PTSP_UNIT_OPTIONS.map((unit) => (
                          <option key={unit.id} value={unit.id}>
                            Seksi: {unit.title}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        required
                        value={promoteJabatan}
                        onChange={(e) => setPromoteJabatan(e.target.value)}
                        placeholder="Jabatan (Contoh: Kepala KUA / Penghulu)"
                        className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    )}
                    {promoteOpRole === 'operator_seksi' && (
                      <input
                        type="text"
                        required
                        value={promoteJabatan}
                        onChange={(e) => setPromoteJabatan(e.target.value)}
                        placeholder="Jabatan (Contoh: Operator Seksi Bimas Islam)"
                        className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    )}
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPromoteUser(null)}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-600"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={busyId === promoteUser.uid}
                      className="px-4 py-1.5 rounded-lg bg-indigo-700 text-white text-xs font-bold"
                    >
                      Simpan & Aktifkan Akun
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {googleUsers
                  .filter((gu) => {
                    const q = googleUserSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      gu.displayName.toLowerCase().includes(q) ||
                      gu.email.toLowerCase().includes(q) ||
                      (gu.lastLoginIp || '').toLowerCase().includes(q)
                    );
                  })
                  .map((gu) => {
                    const alreadyActive = verifiedUidSet.has(gu.uid);
                    const lastLoginText = gu.lastLoginAt
                      ? gu.lastLoginAt.toDate().toLocaleString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : null;
                    return (
                      <div
                        key={gu.uid}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2 text-xs bg-white dark:bg-slate-950"
                      >
                        <div className="min-w-0 space-y-1">
                          <p className="font-bold text-slate-900 dark:text-white truncate">
                            {gu.displayName}
                          </p>
                          <p className="text-slate-500 truncate">{gu.email}</p>
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono-tabular text-[10px] font-bold ${
                                gu.lastLoginIp
                                  ? 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800'
                                  : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                              }`}
                            >
                              <Globe className="w-3 h-3" />
                              <span>IP: {gu.lastLoginIp || 'Belum tercatat'}</span>
                            </span>
                            {lastLoginText && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                                <Clock className="w-3 h-3" />
                                <span>{lastLoginText}</span>
                              </span>
                            )}
                          </div>
                        </div>
                        {alreadyActive ? (
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                            Terverifikasi
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setPromoteUser(gu);
                              setPromoteName(gu.displayName);
                              setPromoteNip('');
                              setPromoteJabatan('');
                              setPromoteCategory('kankemenag');
                              setPromoteUnitKerja('');
                              setPromoteOpRole('pegawai');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold shrink-0"
                          >
                            Tetapkan Peran
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: ANTREAN TIKET & PENGESAHAN TTE PIMPINAN */}
        {activeTab === 'tickets' && (
          <div className="space-y-3">
            {tickets.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Belum ada tiket permohonan cloud yang masuk.
              </p>
            ) : (
              tickets.map((t) => {
                const reqs = resolveTicketRequirements(t, serviceUnits);
                const totalDocs = t.totalDocsCount ?? reqs.length;
                const validDocs = t.verifiedDocsCount ?? 0;
                const isTteSah = t.status === 'TTE Sah (Selesai)' || t.status === 'Selesai';

                return (
                  <div
                    key={t.id}
                    className={`border rounded-xl p-4 space-y-3 ${
                      t.status === 'Siap TTE'
                        ? 'border-purple-300 dark:border-purple-800 bg-purple-50/40 dark:bg-purple-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-0.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 font-mono-tabular font-bold text-emerald-800 dark:text-emerald-400">
                            <Ticket className="w-3.5 h-3.5" />
                            {t.ticketNo}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-bold uppercase">
                            {t.accountTier === 'pegawai'
                              ? 'Pegawai'
                              : t.accountTier === 'admin'
                              ? 'Super Admin'
                              : 'Masyarakat'}
                          </span>
                          {t.dispatchedToSeksi && t.dispatchedUnitTitle && (
                            <span className="px-2 py-0.5 rounded bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300 text-[10px] font-bold">
                              Disposisi: {t.dispatchedUnitTitle}
                            </span>
                          )}
                          <span className="text-[11px] text-slate-500">
                            ({validDocs}/{totalDocs} dokumen valid
                            {typeof t.uploadedDocsCount === 'number'
                              ? ` · ${t.uploadedDocsCount} berkas terunggah`
                              : ''}
                            )
                          </span>
                        </div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {t.serviceTitle}
                        </p>
                        <p className="text-slate-600 dark:text-slate-400">
                          {t.applicantName} {t.nip ? `(NIP ${t.nip})` : ''} · {t.phone} ·{' '}
                          {resolveTicketRecipientEmail(t) || t.userEmail} · {t.unitTitle}
                        </p>
                        {isTteSah && resolveTicketRecipientEmail(t) && (
                          <p className="text-[11px] font-semibold text-sky-800 dark:text-sky-300 pt-0.5 flex flex-wrap items-center gap-1.5">
                            <Mail className="w-3 h-3 shrink-0" />
                            <span>
                              {t.emailDeliveryStatus === 'sent'
                                ? `Email selesai terkirim ke ${t.emailNotifiedTo || resolveTicketRecipientEmail(t)}${t.emailNotifiedAtLabel ? ` (${t.emailNotifiedAtLabel})` : ''}`
                                : `Tujuan email selesai: ${resolveTicketRecipientEmail(t)}`}
                            </span>
                            {t.emailDeliveryStatus !== 'sent' && (
                              <a
                                href={buildCompletionMailtoHref({
                                  recipientEmail: resolveTicketRecipientEmail(t),
                                  subject: `[PTSP Kemenag Murung Raya] Layanan Selesai - ${t.ticketNo}`,
                                  textBody: `Yth. ${t.applicantName},\n\nPermohonan layanan PTSP Anda (${t.serviceTitle}, Tiket ${t.ticketNo}) telah SELESAI diproses${t.tteDocNumber ? ` dengan Nomor Dokumen ${t.tteDocNumber}` : ''}.\n\nSilakan masuk ke portal PTSP Kantor Kementerian Agama Kabupaten Murung Raya untuk mengunduh dokumen resmi Anda.`,
                                })}
                                className="underline text-emerald-700 dark:text-emerald-400 hover:text-emerald-900"
                              >
                                Buka di Aplikasi Email
                              </a>
                            )}
                          </p>
                        )}
                        {t.tteLeaderNote && (
                          <p className="text-[11px] font-semibold text-purple-800 dark:text-purple-300 pt-0.5">
                            Pengantar Seksi ke Pimpinan: {t.tteLeaderNote}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setAdminInspectTicket(t)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 text-[11px] font-bold text-slate-700 dark:text-slate-200"
                        >
                          <Paperclip className="w-3 h-3 text-teal-700" />
                          <span>Lihat Berkas</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdminDocPreview({ ticket: t, mode: 'resi' })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 text-[11px] font-bold text-slate-700 dark:text-slate-200"
                        >
                          <Printer className="w-3 h-3" />
                          <span>Resi</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdminDocPreview({ ticket: t, mode: 'tte' })}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                            isTteSah
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300'
                              : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:border-indigo-800 dark:text-indigo-300'
                          }`}
                        >
                          <FileCheck2 className="w-3 h-3" />
                          <span>{isTteSah ? 'Dokumen TTE' : 'Draf TTE'}</span>
                        </button>
                        {isTteSah && resolveTicketRecipientEmail(t) && (
                          <button
                            type="button"
                            disabled={busyId === `mail-${t.id}`}
                            onClick={() => void handleAdminResendEmail(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 text-[11px] font-bold text-sky-800 dark:text-sky-300 disabled:opacity-50"
                          >
                            <Mail className="w-3 h-3" />
                            <span>
                              {busyId === `mail-${t.id}`
                                ? 'Mengirim...'
                                : t.emailDeliveryStatus === 'sent'
                                ? 'Kirim Ulang Email'
                                : 'Kirim Email'}
                            </span>
                          </button>
                        )}
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${getTicketStatusBadgeClass(
                            t.status
                          )}`}
                        >
                          {getTicketDisplayStatus(t.status)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <input
                        type="text"
                        value={ticketNotes[t.id] ?? t.adminNote ?? ''}
                        onChange={(e) =>
                          setTicketNotes((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        placeholder="Catatan pimpinan / super admin untuk pemohon..."
                        className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            'Diproses Verifikasi',
                            'Perlu Revisi',
                            'Siap TTE',
                            'TTE Sah (Selesai)',
                          ] as const
                        ).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={busyId === t.id}
                            onClick={() => void handleUpdateTicket(t, st)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                              t.status === st
                                ? 'bg-slate-900 text-white dark:bg-emerald-700'
                                : st === 'TTE Sah (Selesai)'
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {st === 'TTE Sah (Selesai)' ? 'Sahkan TTE (Selesai)' : st}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB KONFIGURASI EMAIL & SMTP */}
        {activeTab === 'email' && <SmtpEmailSettingsPanel />}

        {/* TAB MENU INFORMASI & EKSPOR/IMPOR EXCEL (6 SEKSI) */}
        {activeTab === 'informasi' && <InformasiManagerPanel />}

        {/* TAB BUKU TAMU DIGITAL */}
        {activeTab === 'guestbook' && <GuestbookConsolePanel />}

        {/* TAB PENGELOLAAN DATABASE, CADANGAN & PEMULIHAN */}
        {activeTab === 'database' && <DatabaseBackupPanel />}
      </div>

      {/* MODAL INSPEKSI BERKAS UNGGAHAN UNTUK SUPER ADMIN */}
      {adminInspectTicket && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-6">
            <div className="px-5 py-4 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div>
                <p className="font-mono-tabular text-xs font-extrabold text-emerald-800 dark:text-emerald-400">
                  {adminInspectTicket.ticketNo}
                </p>
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5">
                  Berkas Persyaratan — {adminInspectTicket.serviceTitle}
                </h4>
                <p className="text-[11px] text-slate-500">
                  Pemohon: {adminInspectTicket.applicantName} ({adminInspectTicket.unitTitle})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdminInspectTicket(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-[70vh] overflow-y-auto text-xs">
              {adminAttLoading ? (
                <p className="text-slate-500 py-6 text-center">
                  Memuat berkas persyaratan yang diunggah pemohon...
                </p>
              ) : adminAttError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/40 dark:border-red-900 px-3.5 py-2.5 text-red-700 dark:text-red-300">
                  {adminAttError}
                </div>
              ) : adminAttachments.length === 0 ? (
                <p className="text-slate-500 py-6 text-center">
                  Tidak ada berkas digital yang diunggah pada tiket ini.
                </p>
              ) : (
                adminAttachments.map((att) => (
                  <div
                    key={att.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        {att.requirementIndex + 1}. {att.requirementLabel}
                      </p>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {att.fileName}{' '}
                        <span className="font-mono-tabular text-[11px] text-slate-500 font-normal">
                          ({att.mimeType === 'application/pdf' ? 'PDF' : 'Gambar'} ·{' '}
                          {formatAttachmentBytes(att.fileSize)})
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setAdminPreviewAtt(att)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-bold text-[11px]"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Lihat Berkas</span>
                      </button>
                      {isSafeAttachmentDataUrl(att.dataUrl, att.mimeType) && (
                        <a
                          href={att.dataUrl}
                          download={sanitizeDownloadFileName(att.fileName)}
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold text-[11px]"
                        >
                          <Download className="w-3 h-3" />
                          <span>Unduh</span>
                        </a>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <TicketAttachmentPreviewModal
        attachment={adminPreviewAtt}
        onClose={() => setAdminPreviewAtt(null)}
      />

      <OfficialTteDocumentModal
        ticket={adminDocPreview?.ticket ?? null}
        mode={adminDocPreview?.mode || 'resi'}
        canEndorseNow={Boolean(isAdmin && adminDocPreview?.mode === 'tte')}
        endorsingNow={Boolean(adminDocPreview?.ticket && busyId === adminDocPreview.ticket.id)}
        onEndorseNow={
          adminDocPreview?.ticket
            ? () => handleUpdateTicket(adminDocPreview.ticket, 'TTE Sah (Selesai)', true)
            : undefined
        }
        onClose={() => setAdminDocPreview(null)}
      />
    </div>
  );
}
