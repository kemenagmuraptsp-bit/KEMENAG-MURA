import { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  CheckCheck,
  ChevronDown,
  FileClock,
  LogOut,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuthRole, type PortalNotification } from '@/src/context/AuthRoleContext';

interface HeaderAccountControlsProps {
  isTransparentHeroHeader: boolean;
  onNavigateToHistory: () => void;
  onNavigateToKepegawaian: () => void;
}

const TONE_BADGE_CLASSES: Record<PortalNotification['tone'], string> = {
  emerald: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  sky: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  rose: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
  indigo: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
};

export function HeaderAccountControls({
  isTransparentHeroHeader,
  onNavigateToHistory,
  onNavigateToKepegawaian,
}: HeaderAccountControlsProps) {
  const {
    user,
    isAdmin,
    isSimulatingRole,
    isOperatorPtsp,
    isOperatorSeksi,
    isAdminBerita,
    isPimpinan,
    assignedUnitTitle,
    isVerifiedEmployee,
    isVerifiedKuaEmployee,
    myVerifiedEmployee,
    isNipSession,
    guestVisitor,
    clearGuestVisitor,
    openLoginModal,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    requestOpenAdminConsole,
    requestOpenOperatorConsole,
    signOut,
  } = useAuthRole();

  const [bellOpen, setBellOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!bellOpen && !accountOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setBellOpen(false);
        setAccountOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBellOpen(false);
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onEsc);
    };
  }, [bellOpen, accountOpen]);

  if (!user && !guestVisitor) return null;

  if (!user && guestVisitor) {
    const guestShort = guestVisitor.fullName.split(' ').slice(0, 2).join(' ');
    return (
      <div ref={containerRef} className="relative flex items-center gap-2">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setAccountOpen((prev) => !prev);
              setBellOpen(false);
            }}
            className={`inline-flex items-center gap-1.5 sm:gap-2 pl-2 pr-2 sm:pr-2.5 h-10 sm:h-9 rounded-full border text-xs font-bold transition-colors ${
              isTransparentHeroHeader
                ? 'bg-[#071226]/55 border-sky-300/25 text-white hover:bg-[#0b1d3d]/70'
                : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <span className="w-6 h-6 rounded-full bg-teal-600 text-white flex items-center justify-center shrink-0">
              <UserCheck className="w-3.5 h-3.5" />
            </span>
            <span className="hidden xl:inline max-w-[115px] truncate">{guestShort}</span>
            <span className="hidden sm:inline px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-teal-600 text-white">
              Tamu PTSP
            </span>
            <ChevronDown className="w-3.5 h-3.5 opacity-75" />
          </button>

          {accountOpen && (
            <div className="fixed right-3 top-16 w-[calc(100vw-1.5rem)] max-w-xs sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-64 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden z-50">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                  Buku Tamu Layanan Sesekali
                </p>
                <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {guestVisitor.fullName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {guestVisitor.originOrUnit}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                  Keperluan: {guestVisitor.purpose}
                </p>
              </div>
              <div className="p-1.5 space-y-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    openLoginModal('google');
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Masuk Akun Google / Email</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    clearGuestVisitor();
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Akhiri Sesi Tamu</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!user) return null;

  const displayName =
    myVerifiedEmployee?.fullName ||
    user.displayName ||
    (isNipSession ? user.email?.split('@')[0] : user.email?.split('@')[0]) ||
    'Pengguna';

  const shortName = displayName.split(' ').slice(0, 2).join(' ');
  const tierLabel = isAdmin
    ? 'Super Admin'
    : isPimpinan
    ? 'Admin Pimpinan'
    : isOperatorPtsp
    ? 'Admin PTSP'
    : isOperatorSeksi
    ? 'Admin Satker'
    : isAdminBerita
    ? 'Admin Berita'
    : isVerifiedKuaEmployee
    ? 'Pegawai KUA'
    : isVerifiedEmployee
    ? 'Pegawai'
    : 'Public';

  const handleNotificationClick = (item: PortalNotification) => {
    markNotificationRead(item.signature);
    setBellOpen(false);
    if (item.targetUnitId === 'kepegawaian' && !isAdmin) {
      onNavigateToKepegawaian();
    } else {
      onNavigateToHistory();
    }
  };

  return (
    <div ref={containerRef} className="relative flex items-center gap-2">
      {/* Bell Notification Trigger */}
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setBellOpen((prev) => !prev);
            setAccountOpen(false);
          }}
          aria-label={`Notifikasi (${unreadCount} belum dibaca)`}
          title="Notifikasi Pembaruan Berkas & Pesan Petugas"
          className={`relative w-10 h-10 sm:w-9 sm:h-9 rounded-full flex items-center justify-center border transition-colors ${
            isTransparentHeroHeader
              ? 'bg-[#071226]/55 border-sky-300/25 text-white hover:bg-[#0b1d3d]/70'
              : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800'
          }`}
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow-sm ring-2 ring-white dark:ring-slate-950 font-mono-tabular">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {bellOpen && (
          <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[370px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden z-50">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                  Notifikasi Terbaru
                </span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 text-[10px] font-black font-mono-tabular">
                    {unreadCount} baru
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Tandai dibaca</span>
                </button>
              )}
            </div>

            <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.length === 0 ? (
                <div className="p-6 text-center space-y-1.5">
                  <Bell className="w-7 h-7 text-slate-300 dark:text-slate-700 mx-auto" />
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Belum ada pesan atau pembaruan berkas
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pembaruan status pengajuan PTSP dan pesan dari petugas akan tampil di sini.
                  </p>
                </div>
              ) : (
                notifications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNotificationClick(item)}
                    className={`w-full text-left px-4 py-3 transition-colors flex items-start gap-2.5 ${
                      !item.read
                        ? 'bg-emerald-50/55 dark:bg-emerald-950/25 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <span
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                        !item.read ? 'bg-rose-500' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${TONE_BADGE_CLASSES[item.tone]}`}
                        >
                          {item.badge}
                        </span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {item.timeLabel}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                        {item.message}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="p-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => {
                  setBellOpen(false);
                  onNavigateToHistory();
                }}
                className="w-full py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                <FileClock className="w-3.5 h-3.5" />
                <span>Lihat Seluruh Riwayat Pengajuan</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Active Account Dropdown Pill */}
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setAccountOpen((prev) => !prev);
            setBellOpen(false);
          }}
          className={`inline-flex items-center gap-1.5 sm:gap-2 pl-2 pr-2 sm:pr-2.5 h-10 sm:h-9 rounded-full border text-xs font-bold transition-colors ${
            isTransparentHeroHeader
              ? 'bg-[#071226]/55 border-sky-300/25 text-white hover:bg-[#0b1d3d]/70'
              : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-800'
          }`}
        >
          <span
            className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
              isAdmin
                ? 'bg-amber-500 text-slate-950'
                : isVerifiedEmployee
                ? 'bg-indigo-600 text-white'
                : 'bg-emerald-600 text-white'
            }`}
          >
            {isAdmin ? (
              <ShieldCheck className="w-3.5 h-3.5" />
            ) : isVerifiedEmployee ? (
              <BadgeCheck className="w-3.5 h-3.5" />
            ) : (
              <UserCheck className="w-3.5 h-3.5" />
            )}
          </span>
          <span className="hidden xl:inline max-w-[115px] truncate">{shortName}</span>
          <span
            className={`hidden sm:inline px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
              isAdmin
                ? 'bg-amber-400 text-slate-950'
                : isVerifiedEmployee
                ? 'bg-indigo-600 text-white'
                : 'bg-emerald-600 text-white'
            }`}
          >
            {tierLabel}
          </span>
          <ChevronDown className="w-3.5 h-3.5 opacity-75" />
        </button>

        {accountOpen && (
          <div className="fixed right-3 top-16 w-[calc(100vw-1.5rem)] max-w-xs sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-64 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden z-50">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1">
              <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                {displayName}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {myVerifiedEmployee?.nip
                  ? `NIP ${myVerifiedEmployee.nip}`
                  : isNipSession
                  ? `NIP ${user.email?.split('@')[0]}`
                  : user.email}
              </p>
              {myVerifiedEmployee?.unitKerja && (
                <p className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 truncate">
                  {myVerifiedEmployee.unitKerja}
                </p>
              )}
              {(isOperatorPtsp || isOperatorSeksi || isAdminBerita || isPimpinan) && (
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 truncate">
                  {isPimpinan
                    ? 'Peran: Admin Pimpinan (Monitoring & TTE)'
                    : isOperatorPtsp
                    ? 'Peran: Admin Layanan PTSP'
                    : isAdminBerita
                    ? 'Peran: Admin Berita (Satker & Umum)'
                    : `Peran: Admin Satker ${assignedUnitTitle || ''}`}
                </p>
              )}
              {isSimulatingRole && (
                <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                  Mode Lihat Sebagai aktif (Uji Coba Super Admin)
                </p>
              )}
            </div>

            <div className="p-1.5 space-y-0.5 text-xs">
              {!(!isAdmin && isAdminBerita && !isOperatorPtsp && !isOperatorSeksi && !isPimpinan) && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    onNavigateToHistory();
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <FileClock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>Riwayat Layanan &amp; Berkas</span>
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    requestOpenAdminConsole();
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg font-bold text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 flex items-center justify-between gap-2"
                >
                  <span className="flex items-center gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Konsol Super Admin</span>
                  </span>
                  <span className="text-[9px] font-mono-tabular px-1.5 py-0.5 rounded bg-amber-200/80 dark:bg-amber-900/60">
                    Ctrl+Alt+A
                  </span>
                </button>
              )}

              {!isAdmin && (isOperatorPtsp || isOperatorSeksi || isAdminBerita || isPimpinan) && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    requestOpenOperatorConsole();
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg font-bold text-teal-800 dark:text-teal-300 bg-teal-50/70 dark:bg-teal-950/30 hover:bg-teal-100 dark:hover:bg-teal-900/40 flex items-center justify-between gap-2"
                >
                  <span className="flex items-center gap-2">
                    <BadgeCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>
                      {isPimpinan
                        ? 'Konsol Monitoring & TTE'
                        : isAdminBerita
                        ? 'Konsol Admin Berita'
                        : 'Konsol Admin Layanan'}
                    </span>
                  </span>
                  <span className="text-[9px] font-mono-tabular px-1.5 py-0.5 rounded bg-teal-200/80 dark:bg-teal-900/60">
                    Ctrl+Alt+Z
                  </span>
                </button>
              )}

              {!isAdmin && isNipSession && !isVerifiedEmployee && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    onNavigateToKepegawaian();
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg font-semibold text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <BadgeCheck className="w-3.5 h-3.5 text-indigo-700 dark:text-indigo-400" />
                  <span>Status Verifikasi Pegawai</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setAccountOpen(false);
                  void signOut();
                }}
                className="w-full text-left px-3 py-2 rounded-lg font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar Akun</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
