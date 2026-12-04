import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuthRole } from '@/src/context/AuthRoleContext';
import { KUA_BRANCHES } from '@/src/data/kemenagData';
import {
  sanitizeNipDigits,
  sendPublicPasswordResetEmail,
  type EmployeeUnitCategory,
} from '@/src/firebase';
import { KemenagEmblem } from '@/src/components/KemenagEmblem';
import {
  checkAuthRateLimit,
  clearAuthRateLimit,
  generateSecureCaptchaCode,
  recordAuthFailure,
  validateStrongPassword,
} from '@/src/utils/security';

function generateCaptchaCode(length = 5): string {
  return generateSecureCaptchaCode(undefined, length);
}

function CaptchaCanvas({
  code,
  onRefresh,
}: {
  code: string;
  onRefresh: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    ctx.clearRect(0, 0, w, h);

    // Background gradient
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#f1f5f9');
    grad.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Noise lines
    for (let i = 0; i < 6; i += 1) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(16, 185, 129, 0.35)' : 'rgba(99, 102, 241, 0.3)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(Math.random() * w, Math.random() * h);
      ctx.lineTo(Math.random() * w, Math.random() * h);
      ctx.stroke();
    }

    // Noise dots
    for (let i = 0; i < 36; i += 1) {
      ctx.fillStyle = 'rgba(71, 85, 105, 0.35)';
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Characters
    const palette = ['#065f46', '#1e293b', '#312e81', '#0f766e', '#7c2d12'];
    const charStep = (w - 24) / code.length;
    for (let i = 0; i < code.length; i += 1) {
      const ch = code[i];
      ctx.save();
      const x = 16 + i * charStep + charStep * 0.3;
      const y = h / 2 + (Math.random() * 8 - 4);
      const angle = (Math.random() - 0.5) * 0.42;
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.font = 'bold 22px monospace';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette[i % palette.length];
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }
  }, [code]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <canvas
        ref={canvasRef}
        width={176}
        height={48}
        aria-label="Gambar kode keamanan captcha"
        className="rounded-lg border border-slate-300 dark:border-slate-700 shrink-0 select-none max-w-full"
      />
      <button
        type="button"
        onClick={onRefresh}
        title="Ganti kode captcha"
        className="inline-flex items-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors shrink-0"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        <span>Ganti</span>
      </button>
    </div>
  );
}

export function LoginModal() {
  const {
    loginModalOpen,
    loginModalTab,
    loginModalPrompt,
    openLoginModal,
    closeLoginModal,
    signInWithGoogle,
    signInPublicWithEmail,
    registerPublicWithEmail,
    checkInOccasionalGuest,
    portalConfig,
    signInWithNip,
    registerWithNip,
    authError,
    clearAuthError,
  } = useAuthRole();

  const [publicSubMode, setPublicSubMode] = useState<'akun' | 'tamu'>('akun');
  const [guestName, setGuestName] = useState('');
  const [guestOrigin, setGuestOrigin] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestPurpose, setGuestPurpose] = useState('Konsultasi / Pengajuan Layanan PTSP');

  const [publicEmailMode, setPublicEmailMode] = useState<'login' | 'register'>('login');
  const [publicName, setPublicName] = useState('');
  const [publicEmail, setPublicEmail] = useState('');
  const [publicPassword, setPublicPassword] = useState('');
  const [showPublicPassword, setShowPublicPassword] = useState(false);
  const [publicSuccessMsg, setPublicSuccessMsg] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const [employeeMode, setEmployeeMode] = useState<'login' | 'register'>('login');
  const [nip, setNip] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Self-activation fields
  const [fullName, setFullName] = useState('');
  const [jabatan, setJabatan] = useState('');
  const [unitCategory, setUnitCategory] = useState<EmployeeUnitCategory>('kankemenag');
  const [unitKerja, setUnitKerja] = useState('');

  const [captchaCode, setCaptchaCode] = useState(() => generateCaptchaCode());
  const [captchaInput, setCaptchaInput] = useState('');
  const [localError, setLocalError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);

  const currentHost =
    typeof window !== 'undefined' && window.location.hostname ? window.location.hostname : '';

  const refreshCaptcha = useCallback(() => {
    setCaptchaCode(generateCaptchaCode());
    setCaptchaInput('');
  }, []);

  useEffect(() => {
    if (!loginModalOpen) return;
    setLocalError('');
    setPublicSuccessMsg('');
    clearAuthError();
    setCopiedHost(false);
    refreshCaptcha();
  }, [loginModalOpen, loginModalTab, employeeMode, publicEmailMode, publicSubMode, refreshCaptcha]);

  useEffect(() => {
    if (!loginModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLoginModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [loginModalOpen, closeLoginModal]);

  if (!loginModalOpen) return null;

  const handleGoogleLogin = async () => {
    setLocalError('');
    setPublicSuccessMsg('');
    setBusy(true);
    try {
      await signInWithGoogle();
    } finally {
      setBusy(false);
    }
  };

  const handleOccasionalGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setPublicSuccessMsg('');
    clearAuthError();

    if (!portalConfig.allowOccasionalGuest) {
      setLocalError(
        'Check-in tamu sesekali sedang dinonaktifkan oleh Super Admin. Silakan masuk dengan Akun Google atau Email.'
      );
      return;
    }
    if (guestName.trim().length < 2 || guestOrigin.trim().length < 2) {
      setLocalError('Mohon isi Nama Lengkap dan Asal Instansi/Alamat Anda.');
      return;
    }
    setBusy(true);
    try {
      await checkInOccasionalGuest({
        fullName: guestName.trim(),
        originOrUnit: guestOrigin.trim(),
        phone: guestPhone.trim() || undefined,
        purpose: guestPurpose.trim() || 'Layanan Umum PTSP',
      });
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Gagal mencatat buku tamu pengunjung.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePublicEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setPublicSuccessMsg('');
    clearAuthError();

    const rateBucket = `public-email:${publicEmailMode}`;
    const rate = checkAuthRateLimit(rateBucket);
    if (!rate.allowed) {
      setLocalError(
        `Terlalu banyak percobaan gagal. Silakan tunggu ${rate.retryAfterSeconds} detik sebelum mencoba lagi.`
      );
      return;
    }

    const cleanEmail = publicEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setLocalError('Masukkan alamat email yang valid.');
      return;
    }
    if (publicEmailMode === 'login') {
      if (publicPassword.length < 6) {
        setLocalError('Kata sandi minimal harus 6 karakter.');
        return;
      }
    } else {
      const pwErr = validateStrongPassword(publicPassword);
      if (pwErr) {
        setLocalError(pwErr);
        return;
      }
    }

    setBusy(true);
    try {
      if (publicEmailMode === 'login') {
        await signInPublicWithEmail(cleanEmail, publicPassword);
        clearAuthRateLimit(rateBucket);
        setPublicPassword('');
      } else {
        if (publicName.trim().length < 2) {
          setLocalError('Nama lengkap wajib diisi minimal 2 huruf.');
          setBusy(false);
          return;
        }
        await registerPublicWithEmail({
          fullName: publicName.trim(),
          email: cleanEmail,
          password: publicPassword,
        });
        clearAuthRateLimit(rateBucket);
        setPublicPassword('');
        setPublicSuccessMsg(
          `Akun masyarakat untuk ${cleanEmail} berhasil dibuat. Tautan verifikasi telah dikirim ke kotak masuk/spam email Anda — klik tautan tersebut lalu masuk menggunakan email & kata sandi Anda.`
        );
        setPublicEmailMode('login');
      }
    } catch (err) {
      const failState = recordAuthFailure(rateBucket);
      const baseMsg =
        err instanceof Error ? err.message : 'Gagal memproses login email masyarakat.';
      setLocalError(
        failState.locked
          ? `${baseMsg} Percobaan dibatasi sementara selama ${failState.retryAfterSeconds} detik.`
          : baseMsg
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePublicPasswordReset = async () => {
    setLocalError('');
    setPublicSuccessMsg('');
    clearAuthError();
    const rateBucket = 'public-reset';
    const rate = checkAuthRateLimit(rateBucket);
    if (!rate.allowed) {
      setLocalError(
        `Permintaan atur ulang sandi dibatasi sementara. Coba lagi dalam ${rate.retryAfterSeconds} detik.`
      );
      return;
    }

    setResetBusy(true);
    try {
      await sendPublicPasswordResetEmail(publicEmail);
      setPublicSuccessMsg(
        `Jika email ${publicEmail.trim().toLowerCase()} terdaftar, tautan atur ulang kata sandi telah dikirim. Periksa kotak masuk atau folder spam Anda.`
      );
    } catch (err) {
      recordAuthFailure(rateBucket);
      setLocalError(err instanceof Error ? err.message : 'Gagal mengirim email atur ulang sandi.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleNipSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    clearAuthError();

    const rateBucket = `employee-nip:${employeeMode}`;
    const rate = checkAuthRateLimit(rateBucket);
    if (!rate.allowed) {
      setLocalError(
        `Terlalu banyak percobaan login gagal. Silakan tunggu ${rate.retryAfterSeconds} detik sebelum mencoba lagi.`
      );
      return;
    }

    const cleanNip = sanitizeNipDigits(nip);
    if (cleanNip.length < 8) {
      setLocalError('NIP minimal harus 8 digit angka (contoh: NIP ASN 18 digit).');
      return;
    }
    if (employeeMode === 'login') {
      if (password.length < 6) {
        setLocalError('Password minimal harus 6 karakter.');
        return;
      }
    } else {
      const pwErr = validateStrongPassword(password);
      if (pwErr) {
        setLocalError(pwErr);
        return;
      }
    }
    if (captchaInput.trim().toUpperCase() !== captchaCode.toUpperCase()) {
      recordAuthFailure(rateBucket);
      setLocalError('Kode keamanan (Captcha) tidak sesuai. Silakan periksa dan ketik ulang.');
      refreshCaptcha();
      return;
    }

    setBusy(true);
    try {
      if (employeeMode === 'login') {
        await signInWithNip(cleanNip, password);
        clearAuthRateLimit(rateBucket);
        setPassword('');
        setCaptchaInput('');
      } else {
        if (fullName.trim().length < 2 || jabatan.trim().length < 2 || unitKerja.trim().length < 2) {
          setLocalError('Lengkapi Nama Lengkap, Jabatan, dan Unit Kerja Anda.');
          setBusy(false);
          return;
        }
        await registerWithNip({
          fullName: fullName.trim(),
          nip: cleanNip,
          password,
          jabatan: jabatan.trim(),
          unitKerja: unitKerja.trim(),
          unitCategory,
        });
        clearAuthRateLimit(rateBucket);
        setPassword('');
        setCaptchaInput('');
      }
    } catch (err) {
      const failState = recordAuthFailure(rateBucket);
      const baseMsg = err instanceof Error ? err.message : 'Gagal masuk dengan akun pegawai.';
      setLocalError(
        failState.locked
          ? `${baseMsg} Percobaan dibatasi sementara selama ${failState.retryAfterSeconds} detik.`
          : baseMsg
      );
      refreshCaptcha();
    } finally {
      setBusy(false);
    }
  };

  const activeError = localError || authError;
  const isUnauthorizedDomainError =
    Boolean(activeError) &&
    (activeError.includes('Authorized Domains') ||
      activeError.includes('unauthorized-domain') ||
      activeError.includes('belum diotorisasi untuk domain'));

  const handleCopyHost = async () => {
    if (!currentHost || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(currentHost);
      setCopiedHost(true);
      window.setTimeout(() => setCopiedHost(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted iframes
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeLoginModal();
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Top Bar */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-emerald-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-white/15 border border-white/20 p-1 flex items-center justify-center shrink-0">
              <KemenagEmblem className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                Kemenag Kab. Murung Raya
              </p>
              <h2 id="login-modal-title" className="text-sm font-extrabold truncate">
                Masuk Portal Layanan & PTSP
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={closeLoginModal}
            aria-label="Tutup jendela login"
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Method Selector Tabs */}
        <div className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shrink-0">
          <button
            type="button"
            onClick={() => openLoginModal('google')}
            className={`py-3 px-2.5 sm:px-3 min-h-[44px] text-[11px] sm:text-xs font-extrabold border-b-2 transition-colors flex items-center justify-center gap-1.5 ${
              loginModalTab === 'google'
                ? 'border-emerald-700 text-emerald-800 dark:text-emerald-400 bg-white dark:bg-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Akun Masyarakat</span>
          </button>
          <button
            type="button"
            onClick={() => openLoginModal('pegawai')}
            className={`py-3 px-2.5 sm:px-3 min-h-[44px] text-[11px] sm:text-xs font-extrabold border-b-2 transition-colors flex items-center justify-center gap-1.5 ${
              loginModalTab === 'pegawai'
                ? 'border-indigo-700 text-indigo-800 dark:text-indigo-400 bg-white dark:bg-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Login Pegawai (NIP)</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
          {loginModalPrompt && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/40 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
              <span className="leading-relaxed font-medium">{loginModalPrompt}</span>
            </div>
          )}

          {publicSuccessMsg && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 p-3.5 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <span className="leading-relaxed">{publicSuccessMsg}</span>
            </div>
          )}

          {activeError && (
            <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 p-3.5 space-y-2.5 text-xs text-red-700 dark:text-red-300">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{activeError}</span>
              </div>
              {isUnauthorizedDomainError && (
                <details open className="pl-6 pt-2 border-t border-red-200 dark:border-red-900/60">
                  <summary className="cursor-pointer font-bold text-[11px] text-red-800 dark:text-red-200 hover:underline">
                    Langkah Pengelola Website untuk Mengaktifkan Login Google:
                  </summary>
                  <div className="mt-2 space-y-2">
                    <p className="text-[11px] leading-relaxed">
                      1. Buka <strong>Firebase Console &gt; Authentication &gt; Settings &gt; Authorized domains</strong>, lalu klik <strong>Add domain</strong> untuk menambahkan domain di bawah:
                    </p>
                    {currentHost && (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-950 border border-red-200 dark:border-red-900 px-2.5 py-1.5">
                        <code className="text-[11px] text-slate-800 dark:text-amber-300 truncate select-all">
                          {currentHost}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopyHost()}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 shrink-0 transition-colors"
                        >
                          {copiedHost ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              <span>Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Salin Domain</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                    <p className="text-[11px] leading-relaxed">
                      2. Pastikan provider <strong>Google</strong> sudah aktif pada tab <strong>Sign-in method</strong> di Firebase Console pengelola.
                    </p>
                  </div>
                </details>
              )}
            </div>
          )}

          {loginModalTab === 'google' ? (
            <div className="space-y-4">
              {/* Public Mode Switcher: Google/Email vs Occasional Guest Check-in */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPublicSubMode('akun')}
                  className={`py-2 px-2.5 rounded-lg text-[11px] font-extrabold transition-colors ${
                    publicSubMode === 'akun'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-900'
                  }`}
                >
                  Akun Google / Email
                </button>
                <button
                  type="button"
                  onClick={() => setPublicSubMode('tamu')}
                  className={`py-2 px-2.5 rounded-lg text-[11px] font-extrabold transition-colors ${
                    publicSubMode === 'tamu'
                      ? 'bg-teal-700 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-900'
                  }`}
                >
                  Pengunjung Sesekali
                </button>
              </div>

              {publicSubMode === 'tamu' ? (
                <form onSubmit={(e) => void handleOccasionalGuestSubmit(e)} className="space-y-3">
                  <div className="rounded-xl bg-teal-50/75 dark:bg-teal-950/35 border border-teal-200/80 dark:border-teal-900 p-3.5 space-y-1">
                    <p className="text-xs font-extrabold text-teal-900 dark:text-teal-300">
                      Buku Tamu Pengunjung Layanan Sesekali
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      Bagi masyarakat yang hanya berkunjung sesekali tanpa login Google, cukup isi
                      identitas singkat di bawah — kehadiran Anda tercatat otomatis pada{' '}
                      <strong>Buku Tamu PTSP</strong> dan akses layanan umum A–E langsung dibuka.
                    </p>
                  </div>

                  {!portalConfig.allowOccasionalGuest && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-300">
                      Mode pengunjung sesekali sedang dinonaktifkan sementara. Silakan masuk dengan
                      Akun Google atau Email.
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nama Lengkap Pengunjung *
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!portalConfig.allowOccasionalGuest}
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Contoh: H. Ahmad Subekti"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-teal-700"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Asal Kecamatan / Instansi *
                      </label>
                      <input
                        type="text"
                        required
                        disabled={!portalConfig.allowOccasionalGuest}
                        value={guestOrigin}
                        onChange={(e) => setGuestOrigin(e.target.value)}
                        placeholder="Puruk Cahu / Masjid / Madrasah"
                        className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-teal-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        No. HP / WhatsApp (Opsional)
                      </label>
                      <input
                        type="tel"
                        disabled={!portalConfig.allowOccasionalGuest}
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        placeholder="08xxxxxxxxxx"
                        className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-teal-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Keperluan Layanan *
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!portalConfig.allowOccasionalGuest}
                      value={guestPurpose}
                      onChange={(e) => setGuestPurpose(e.target.value)}
                      placeholder="Konsultasi PTSP / Legalisir / Rekomendasi..."
                      className="w-full px-3.5 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-teal-700"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !portalConfig.allowOccasionalGuest}
                    className="w-full py-2.5 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                  >
                    <BadgeCheck className="w-4 h-4" />
                    <span>{busy ? 'Mencatat Buku Tamu...' : 'Isi Buku Tamu & Akses Layanan Umum'}</span>
                  </button>
                </form>
              ) : (
                <>
                  <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-900 p-3.5 space-y-1.5">
                    <p className="text-xs font-extrabold text-emerald-900 dark:text-emerald-300">
                      Akun Masyarakat &amp; Pengguna Rutin PTSP
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Dengan login Google/Email, <strong>Buku Tamu</strong> tercatat otomatis,
                      riwayat berkas pengajuan PTSP (Bidang A–E) tersimpan di cloud, serta{' '}
                      <strong>lonceng notifikasi pesan petugas</strong> aktif otomatis.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGoogleLogin()}
                    className="w-full py-2.5 px-4 rounded-xl bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 border-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm font-bold flex items-center justify-center gap-3 shadow-xs transition-colors disabled:opacity-60"
                  >
                    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M12 5.04c1.64 0 3.11.56 4.27 1.66l3.2-3.2C17.53 1.7 14.96.6 12 .6 7.42.6 3.48 3.23 1.56 7.06l3.73 2.9C6.17 7.1 8.85 5.04 12 5.04z"
                      />
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.51h6.47c-.28 1.49-1.12 2.75-2.39 3.6l3.71 2.88c2.17-2 3.7-4.95 3.7-8.72z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.29 14.04A6.98 6.98 0 0 1 4.92 12c0-.71.13-1.4.37-2.04L1.56 7.06A11.4 11.4 0 0 0 .4 12c0 1.84.44 3.58 1.16 5.14l3.73-3.1z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23.4c3.08 0 5.66-1.02 7.55-2.77l-3.71-2.88c-1.03.69-2.34 1.11-3.84 1.11-3.15 0-5.83-2.13-6.71-5.01l-3.73 3.1C3.48 20.77 7.42 23.4 12 23.4z"
                      />
                    </svg>
                    <span>{busy ? 'Menghubungkan ke Google...' : 'Masuk dengan Akun Google'}</span>
                  </button>

                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                    <span className="shrink mx-3 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                      atau gunakan Email &amp; Kata Sandi
                    </span>
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                  </div>

                  <form onSubmit={(e) => void handlePublicEmailSubmit(e)} className="space-y-3">
                    {publicEmailMode === 'register' && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Nama Lengkap *
                        </label>
                        <input
                          type="text"
                          required
                          value={publicName}
                          onChange={(e) => setPublicName(e.target.value)}
                          placeholder="Contoh: Budi Santoso"
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-emerald-700"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Alamat Email *
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={publicEmail}
                          onChange={(e) => setPublicEmail(e.target.value)}
                          placeholder="nama@gmail.com"
                          className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-emerald-700"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                          {publicEmailMode === 'login'
                            ? 'Kata Sandi *'
                            : 'Buat Kata Sandi (Min. 8 Karakter, Huruf & Angka) *'}
                        </label>
                        {publicEmailMode === 'login' && (
                          <button
                            type="button"
                            disabled={resetBusy}
                            onClick={() => void handlePublicPasswordReset()}
                            className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-60"
                          >
                            {resetBusy ? 'Mengirim...' : 'Lupa Kata Sandi?'}
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          type={showPublicPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={publicPassword}
                          onChange={(e) => setPublicPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full pl-3.5 pr-10 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-emerald-700"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPublicPassword((prev) => !prev)}
                          aria-label={showPublicPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1"
                        >
                          {showPublicPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                    >
                      {publicEmailMode === 'login' ? (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>{busy ? 'Memeriksa Akun...' : 'Masuk dengan Email'}</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{busy ? 'Mendaftarkan Akun...' : 'Daftar Akun Masyarakat'}</span>
                        </>
                      )}
                    </button>

                    <div className="text-center">
                      {publicEmailMode === 'login' ? (
                        <button
                          type="button"
                          onClick={() => setPublicEmailMode('register')}
                          className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          Belum punya akun? Daftar Akun Masyarakat Baru
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPublicEmailMode('login')}
                          className="text-xs font-bold text-slate-600 dark:text-slate-400 hover:underline"
                        >
                          ← Sudah punya akun? Kembali ke Login Email
                        </button>
                      )}
                    </div>
                  </form>
                </>
              )}
            </div>
          ) : (
            <form onSubmit={(e) => void handleNipSubmit(e)} className="space-y-3.5">
              <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200/80 dark:border-indigo-900 p-3.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {employeeMode === 'login' ? (
                  <>
                    Masuk khusus <strong>Pegawai Lingkup Kemenag Murung Raya & KUA Kecamatan</strong>{' '}
                    menggunakan NIP dan Password yang telah terverifikasi Admin.
                  </>
                ) : (
                  <>
                    Daftarkan <strong>NIP & Password</strong> Anda. Permohonan akan diperiksa
                    terlebih dahulu oleh Admin sebelum menu Kepegawaian dibuka.
                  </>
                )}
              </div>

              {employeeMode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nama Lengkap & Gelar Sesuai SK *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Contoh: Ahmad Fauzi, S.HI."
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-indigo-700"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Kategori Satker *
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
                        className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-indigo-700"
                      >
                        <option value="kankemenag">Kantor Kemenag Kab.</option>
                        <option value="kua_kecamatan">KUA Kecamatan</option>
                        <option value="madrasah">Madrasah Negeri</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Unit Kerja *
                      </label>
                      {unitCategory === 'kua_kecamatan' ? (
                        <select
                          value={unitKerja}
                          onChange={(e) => setUnitKerja(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-indigo-700"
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
                          placeholder="Subbag TU / MAN 1 Mura"
                          className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-indigo-700"
                        />
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Jabatan *
                    </label>
                    <input
                      type="text"
                      required
                      value={jabatan}
                      onChange={(e) => setJabatan(e.target.value)}
                      placeholder="Contoh: Kepala KUA / Penghulu / Analis Kepegawaian"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-indigo-700"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  NIP / NI PPPK (Angka) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={nip}
                  onChange={(e) => setNip(sanitizeNipDigits(e.target.value))}
                  placeholder="Contoh: 198805122015031002"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-indigo-700"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {employeeMode === 'login'
                    ? 'Kata Sandi / Password *'
                    : 'Buat Kata Sandi (Min. 8 Karakter, Huruf & Angka) *'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-indigo-700"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Kode Keamanan (Captcha) *
                </label>
                <CaptchaCanvas code={captchaCode} onRefresh={refreshCaptcha} />
                <input
                  type="text"
                  required
                  maxLength={8}
                  value={captchaInput}
                  onChange={(e) => setCaptchaInput(e.target.value.toUpperCase())}
                  placeholder="Ketik 5 huruf/angka pada gambar di atas"
                  className="w-full px-3.5 py-2 text-sm font-mono-tabular uppercase tracking-widest border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg focus:outline-none focus:border-indigo-700"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
              >
                {employeeMode === 'login' ? (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>{busy ? 'Memeriksa Akun Pegawai...' : 'Masuk Sebagai Pegawai'}</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    <span>{busy ? 'Mengirim Aktivasi...' : 'Daftar NIP & Ajukan Verifikasi'}</span>
                  </>
                )}
              </button>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-center">
                {employeeMode === 'login' ? (
                  <button
                    type="button"
                    onClick={() => setEmployeeMode('register')}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-400 hover:underline"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Belum punya password NIP? Ajukan Aktivasi Pegawai</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEmployeeMode('login')}
                    className="text-xs font-bold text-slate-600 dark:text-slate-400 hover:underline"
                  >
                    ← Kembali ke Form Login Pegawai
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
