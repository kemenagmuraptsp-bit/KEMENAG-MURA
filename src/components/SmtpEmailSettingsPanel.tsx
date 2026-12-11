import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Save,
  Send,
  ServerCog,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { auth } from '@/src/firebase';
import { useAuthRole } from '@/src/context/AuthRoleContext';

interface SmtpConfigResponse {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  fromName: string;
  fromEmail: string;
  hasPassword: boolean;
  configured: boolean;
  source: 'app' | 'env' | 'none';
  envFallbackConfigured: boolean;
  lastTestStatus: 'untested' | 'ready' | 'error';
  lastTestedAtLabel: string;
  lastTestMessage: string;
  updatedBy: string;
}

const DEFAULT_SMTP_STATE: SmtpConfigResponse = {
  enabled: false,
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,
  user: 'kemenagmuraptsp@gmail.com',
  fromName: 'PTSP Kemenag Kab. Murung Raya',
  fromEmail: 'kemenagmuraptsp@gmail.com',
  hasPassword: false,
  configured: false,
  source: 'none',
  envFallbackConfigured: false,
  lastTestStatus: 'untested',
  lastTestedAtLabel: '',
  lastTestMessage: '',
  updatedBy: '',
};

const SMTP_PRESETS = [
  {
    id: 'gmail',
    label: 'Gmail / Google Workspace',
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    hint: 'Gunakan 16 digit App Password dari keamanan Akun Google (bukan kata sandi login biasa).',
  },
  {
    id: 'kemenag',
    label: 'Mail Server Kemenag / Custom',
    host: 'mail.kemenag.go.id',
    port: 587,
    secure: false,
    hint: 'Sesuaikan Host dan Port STARTTLS (587) atau SSL (465) dari administrator mail server.',
  },
  {
    id: 'outlook',
    label: 'Outlook / Microsoft 365',
    host: 'smtp.office365.com',
    port: 587,
    secure: false,
    hint: 'Gunakan port 587 dengan STARTTLS (SSL langsung nonaktif).',
  },
] as const;

export function SmtpEmailSettingsPanel() {
  const { user, isAdmin } = useAuthRole();
  const [config, setConfig] = useState<SmtpConfigResponse>(DEFAULT_SMTP_STATE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [enabled, setEnabled] = useState(false);
  const [host, setHost] = useState(DEFAULT_SMTP_STATE.host);
  const [port, setPort] = useState('587');
  const [secure, setSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState(DEFAULT_SMTP_STATE.user);
  const [smtpPass, setSmtpPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [fromName, setFromName] = useState('PTSP Kemenag Kab. Murung Raya');
  const [fromEmail, setFromEmail] = useState(DEFAULT_SMTP_STATE.fromEmail);
  const [testRecipient, setTestRecipient] = useState('');

  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const applyResponseToForm = (data: SmtpConfigResponse) => {
    setConfig(data);
    setEnabled(Boolean(data.enabled));
    setHost(data.host || DEFAULT_SMTP_STATE.host);
    setPort(String(data.port || 587));
    setSecure(Boolean(data.secure));
    setSmtpUser(data.user || DEFAULT_SMTP_STATE.user);
    setFromName(data.fromName || 'PTSP Kemenag Kab. Murung Raya');
    setFromEmail(data.fromEmail || DEFAULT_SMTP_STATE.fromEmail);
  };

  useEffect(() => {
    if (user?.email && !testRecipient) {
      setTestRecipient(user.email);
    }
  }, [user?.email]);

  useEffect(() => {
    if (!isAdmin || !auth.currentUser) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const loadConfig = async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        const idToken = await auth.currentUser!.getIdToken();
        const res = await fetch('/api/admin/smtp-config', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data = (await res.json().catch(() => ({}))) as Partial<SmtpConfigResponse> & {
          error?: string;
        };
        if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) {
          throw new Error(data.error || `API SMTP belum tersedia. Pastikan versi terbaru telah dideploy dengan Vercel Function. Gagal memuat konfigurasi SMTP (HTTP ${res.status}).`);
        }
        if (!cancelled) {
          applyResponseToForm({
            ...DEFAULT_SMTP_STATE,
            ...data,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Gagal memuat konfigurasi email SMTP.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadConfig();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, user?.uid]);

  if (!isAdmin) return null;

  const handleApplyPreset = (preset: (typeof SMTP_PRESETS)[number]) => {
    setHost(preset.host);
    setPort(String(preset.port));
    setSecure(preset.secure);
    setFeedback(`Preset "${preset.label}" diterapkan. ${preset.hint}`);
    setErrorMsg('');
  };

  const handleSave = async (e: React.FormEvent, clearPassword = false) => {
    e.preventDefault();
    if (!auth.currentUser) return;
    setErrorMsg('');
    setFeedback('');
    setSaving(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const parsedPort = Number(port) || 587;
      const res = await fetch('/api/admin/smtp-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          enabled: clearPassword ? false : enabled,
          host: host.trim(),
          port: parsedPort,
          secure,
          user: smtpUser.trim(),
          pass: clearPassword ? '' : smtpPass.trim(),
          clearPassword,
          fromName: fromName.trim(),
          fromEmail: fromEmail.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        saved?: boolean;
        config?: SmtpConfigResponse;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `Gagal menyimpan konfigurasi SMTP (HTTP ${res.status}).`);
      }
      if (data.config) {
        applyResponseToForm(data.config);
      }
      setSmtpPass('');
      setFeedback(
        clearPassword
          ? 'Password SMTP tersimpan telah dihapus dan pengiriman otomatis dinonaktifkan.'
          : data.message || 'Konfigurasi Email SMTP berhasil disimpan.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi Email SMTP.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTestEmail = async () => {
    if (!auth.currentUser) return;
    setErrorMsg('');
    setFeedback('');
    setTesting(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const parsedPort = Number(port) || 587;
      const res = await fetch('/api/admin/smtp-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          host: host.trim(),
          port: parsedPort,
          secure,
          user: smtpUser.trim(),
          pass: smtpPass.trim(),
          fromName: fromName.trim(),
          fromEmail: fromEmail.trim(),
          testRecipientEmail: testRecipient.trim() || user?.email || '',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
        config?: SmtpConfigResponse;
      };
      if (data.config) {
        applyResponseToForm(data.config);
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || data.message || 'Pengujian koneksi SMTP gagal.');
      }
      setFeedback(data.message || 'Email uji coba berhasil dikirim.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Pengujian koneksi SMTP gagal.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Status Summary */}
      <div className="p-4 sm:p-5 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Mail className="w-4 h-4 text-sky-700 dark:text-sky-400" />
              <span>Konfigurasi Email Notifikasi Layanan Selesai (SMTP)</span>
            </h4>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                config.configured
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              }`}
            >
              {config.source === 'app'
                ? 'Aktif (Pengaturan Aplikasi)'
                : config.source === 'env'
                ? 'Aktif (Fallback Server Env)'
                : 'Belum Aktif'}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
            Atur akun email pengirim di sini agar setiap layanan PTSP yang selesai atau disahkan TTE
            oleh Pimpinan maupun Super Admin langsung mengirimkan pemberitahuan ke email penerima
            layanan dan pegawai. Password SMTP dienkripsi di sisi server sebelum disimpan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {SMTP_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleApplyPreset(preset)}
              className="px-3 py-1.5 rounded-lg border border-sky-300 dark:border-sky-800 bg-white dark:bg-slate-900 hover:bg-sky-100 dark:hover:bg-sky-950 text-[11px] font-bold text-sky-900 dark:text-sky-200 transition-colors"
            >
              Preset: {preset.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 dark:border-emerald-800 px-4 py-3 text-xs font-semibold text-emerald-900 dark:text-emerald-300 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="min-w-0 break-words">{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/60 dark:border-red-800 px-4 py-3 text-xs font-semibold text-red-800 dark:text-red-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="min-w-0 break-words">{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Memuat konfigurasi email SMTP Super Admin...</span>
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleSave(e, false)}
          className="grid grid-cols-1 lg:grid-cols-12 gap-5"
        >
          {/* Left: SMTP Form */}
          <div className="lg:col-span-8 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-4">
            <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 cursor-pointer">
              <div>
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Aktifkan Pengiriman Email Otomatis Saat Layanan Selesai
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Jika aktif, pengesahan TTE Sah / Selesai langsung mengirim email resmi ke pemohon &amp; pegawai.
                </p>
              </div>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-5 h-5 accent-emerald-700 shrink-0"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
              <div className="sm:col-span-6">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Host Server SMTP *
                </label>
                <input
                  type="text"
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  placeholder="smtp.gmail.com"
                  className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Port SMTP *
                </label>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={port}
                  onChange={(e) => {
                    setPort(e.target.value);
                    if (e.target.value === '465') setSecure(true);
                    if (e.target.value === '587') setSecure(false);
                  }}
                  placeholder="465 / 587"
                  className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="sm:col-span-3 flex flex-col justify-end">
                <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer h-[34px]">
                  <input
                    type="checkbox"
                    checked={secure}
                    onChange={(e) => setSecure(e.target.checked)}
                    className="accent-emerald-700"
                  />
                  <span>SSL/TLS (465)</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Username / Email Akun SMTP *
                </label>
                <input
                  type="text"
                  value={smtpUser}
                  onChange={(e) => setSmtpUser(e.target.value)}
                  placeholder="contoh: kemenagmuraptsp@gmail.com"
                  autoComplete="off"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between gap-2">
                  <span>Password / App Password SMTP *</span>
                  {config.hasPassword && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                      <Lock className="w-3 h-3" />
                      <span>Tersimpan Terenkripsi</span>
                    </span>
                  )}
                </label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    placeholder={
                      config.hasPassword
                        ? 'Kosongkan jika tidak ingin mengubah password'
                        : 'Masukkan App Password 16 karakter / password SMTP'
                    }
                    autoComplete="new-password"
                    className="w-full pl-3 pr-9 py-2 text-xs font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:border-emerald-700"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nama Pengirim (From Name)
                </label>
                <input
                  type="text"
                  value={fromName}
                  onChange={(e) => setFromName(e.target.value)}
                  placeholder="PTSP Kemenag Kab. Murung Raya"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Alamat Email Pengirim (From Email)
                </label>
                <input
                  type="email"
                  value={fromEmail}
                  onChange={(e) => setFromEmail(e.target.value)}
                  placeholder="kemenagmuraptsp@gmail.com"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:border-emerald-700"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Untuk Gmail, samakan dengan alamat Username akun Gmail Anda agar tidak ditolak server.
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="submit"
                disabled={saving || testing}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold transition-colors"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{saving ? 'Menyimpan...' : 'Simpan Konfigurasi Email'}</span>
              </button>

              {config.hasPassword && (
                <button
                  type="button"
                  disabled={saving || testing}
                  onClick={(e) => void handleSave(e, true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-xs font-bold disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Password Tersimpan</span>
                </button>
              )}
            </div>
          </div>

          {/* Right: Test Connection & Guide */}
          <div className="lg:col-span-4 space-y-4">
            <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 space-y-3">
              <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <ServerCog className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>Uji Koneksi &amp; Kirim Email Tes</span>
              </h5>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Email Tujuan Uji Coba
                </label>
                <input
                  type="email"
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  placeholder="kemenagmuraptsp@gmail.com"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:border-emerald-700"
                />
              </div>
              <button
                type="button"
                disabled={testing || saving}
                onClick={() => void handleTestEmail()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white text-xs font-bold transition-colors"
              >
                {testing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{testing ? 'Menguji & Mengirim...' : 'Kirim Email Uji Coba'}</span>
              </button>

              {config.lastTestedAtLabel && (
                <div
                  className={`rounded-lg border p-3 text-[11px] space-y-1 ${
                    config.lastTestStatus === 'ready'
                      ? 'border-emerald-200 bg-emerald-50/80 dark:border-emerald-900 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                      : 'border-rose-200 bg-rose-50/80 dark:border-rose-900 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  <p className="font-extrabold">
                    Pengujian Terakhir: {config.lastTestedAtLabel}
                  </p>
                  <p className="leading-relaxed break-words">{config.lastTestMessage}</p>
                </div>
              )}
            </div>

            <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 space-y-2 text-[11px] text-slate-700 dark:text-slate-300">
              <p className="font-extrabold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Panduan Cepat Gmail (App Password)</span>
              </p>
              <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                <li>Aktifkan <strong>Verifikasi 2 Langkah</strong> pada Akun Google resmi PTSP.</li>
                <li>Buka <strong>Akun Google → Keamanan → Sandi Aplikasi (App Passwords)</strong> lalu buat sandi baru (16 huruf).</li>
                <li>Klik tombol <strong>Preset: Gmail</strong> di atas, masukkan email &amp; 16 huruf App Password, lalu klik <strong>Kirim Email Uji Coba</strong> &amp; <strong>Simpan</strong>.</li>
              </ol>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
