import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Building2,
  Calendar,
  FileCheck2,
  FileText,
  KeyRound,
  QrCode,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { KemenagEmblem } from '@/src/components/KemenagEmblem';
import { OFFICE_INFO } from '@/src/data/kemenagData';
import {
  lookupTteVerificationByCode,
  type TteVerificationRecord,
} from '@/src/firebase';

export function TteVerificationView({
  initialCode = '',
  onBackHome,
}: {
  initialCode?: string;
  onBackHome: () => void;
}) {
  const [inputCode, setInputCode] = useState(initialCode);
  const [searchedCode, setSearchedCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TteVerificationRecord | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const extractCode = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      if (trimmed.includes('verify_tte=')) {
        const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://example.com/${trimmed}`);
        const fromParam = parsed.searchParams.get('verify_tte');
        if (fromParam) return fromParam.trim();
      }
    } catch {
      // Fallback to raw code extraction
    }
    return trimmed.replace(/[^a-zA-Z0-9_\-]/g, '');
  };

  const runLookup = async (rawCode: string) => {
    const clean = extractCode(rawCode);
    setSearchedCode(clean);
    setErrorMsg('');
    setNotFound(false);
    setResult(null);

    if (!clean) return;

    setLoading(true);
    try {
      const record = await lookupTteVerificationByCode(clean);
      if (!record) {
        setNotFound(true);
      } else {
        setResult(record);
      }
    } catch {
      setErrorMsg(
        'Gagal terhubung ke registri verifikasi TTE saat ini. Periksa koneksi internet lalu coba kembali.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setInputCode(initialCode);
    if (initialCode.trim()) {
      void runLookup(initialCode);
    }
  }, [initialCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runLookup(inputCode);
  };

  return (
    <div className="bg-slate-50 dark:bg-slate-950 min-h-[75vh] pt-20 sm:pt-24 lg:pt-32 pb-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-6">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-400 hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Kembali ke Beranda Portal</span>
        </button>

        {/* Header Verifikasi */}
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
              <KemenagEmblem className="w-10 h-10" />
            </div>
            <div className="space-y-1">
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                Verifikasi Keaslian Tanda Tangan Elektronik (TTE)
              </p>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                Portal Validasi QR &amp; Sertifikat Elektronik BSrE
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                {OFFICE_INFO.officialName} — Periksa keaslian dokumen layanan PTSP yang telah
                disahkan Pimpinan secara elektronik.
              </p>
            </div>
          </div>

          {/* Form Pencarian Kode Verifikasi */}
          <form onSubmit={handleSubmit} className="space-y-2">
            <label
              htmlFor="tte-verify-code-input"
              className="block text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              Masukkan Kode Verifikasi TTE (contoh: TTE-MURA-2026-XXXXXXXX) atau tempel tautan QR
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <QrCode className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="tte-verify-code-input"
                  type="text"
                  value={inputCode}
                  onChange={(e) => setInputCode(e.target.value)}
                  placeholder="TTE-MURA-2026-..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-tabular font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !inputCode.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider shrink-0"
              >
                <Search className="w-4 h-4" />
                <span>{loading ? 'Memeriksa...' : 'Verifikasi Dokumen'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Status Loading */}
        {loading && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-600 dark:text-slate-300">
            Memeriksa kode verifikasi <strong className="font-mono-tabular">{searchedCode}</strong>{' '}
            pada registri resmi TTE Kemenag Kabupaten Murung Raya...
          </div>
        )}

        {/* Error */}
        {!loading && errorMsg && (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-5 text-sm text-rose-800 dark:text-rose-200 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600" />
            <p>{errorMsg}</p>
          </div>
        )}

        {/* Tidak Ditemukan */}
        {!loading && notFound && searchedCode && (
          <div className="rounded-2xl border-2 border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/30 p-6 space-y-2">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-300 font-extrabold text-base">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>Dokumen Belum Terdaftar atau Kode Tidak Valid</span>
            </div>
            <p className="text-xs sm:text-sm text-amber-900/90 dark:text-amber-200 leading-relaxed">
              Kode <strong className="font-mono-tabular">{searchedCode}</strong> tidak ditemukan
              pada registri TTE sah. Kemungkinan surat masih berstatus <strong>Draf</strong> (belum
              disahkan oleh Pimpinan), kode salah ketik, atau dokumen tidak diterbitkan oleh sistem
              PTSP {OFFICE_INFO.officialName}.
            </p>
          </div>
        )}

        {/* Hasil Terverifikasi Sah */}
        {!loading && result && (
          <div className="rounded-2xl border-2 border-emerald-600 bg-white dark:bg-slate-900 overflow-hidden shadow-md">
            <div
              className={`px-6 py-4 flex flex-wrap items-center justify-between gap-3 ${
                result.status === 'valid'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-rose-700 text-white'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <BadgeCheck className="w-6 h-6 shrink-0" />
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest opacity-90">
                    Hasil Validasi Registri Elektronik
                  </p>
                  <h2 className="text-base sm:text-lg font-extrabold">
                    {result.status === 'valid'
                      ? 'DOKUMEN ASLI & TERVERIFIKASI TTE SAH'
                      : 'STATUS DOKUMEN DICABUT / TIDAK BERLAKU'}
                  </h2>
                </div>
              </div>
              <span className="font-mono-tabular text-xs font-extrabold px-3 py-1 rounded-lg bg-white/15 border border-white/25">
                {result.verificationCode}
              </span>
            </div>

            <div className="p-6 space-y-6">
              {/* Identitas Surat */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-400 text-[11px]">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Identitas Dokumen Resmi</span>
                  </div>
                  <div className="space-y-1.5">
                    <div>
                      <span className="text-slate-500 block">Judul Dokumen</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {result.docHeading}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Nomor Surat</span>
                      <span className="font-mono-tabular font-extrabold text-emerald-800 dark:text-emerald-400">
                        {result.docNumber}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Jenis Layanan / Tiket PTSP</span>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {result.serviceTitle} ({result.ticketNo})
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Unit / Seksi Penerbit</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {result.unitSectionName}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Nama Pemohon / Penerima</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {result.applicantName}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/60 space-y-2.5">
                  <div className="flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-400 text-[11px]">
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Pejabat Penandatangan Elektronik</span>
                  </div>
                  <div className="space-y-1.5">
                    <div>
                      <span className="text-slate-500 block">Nama Penandatangan</span>
                      <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                        {result.signerName}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Jabatan</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 whitespace-pre-line">
                        {result.signerTitle}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">NIP</span>
                      <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                        {result.signerNip}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1 text-emerald-800 dark:text-emerald-300 font-semibold">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>Disahkan pada: {result.signedAtLabel}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Metadata Sertifikat Elektronik X.509 BSrE */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  <KeyRound className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <span>Informasi Sertifikat Elektronik X.509 BSrE</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                      Common Name (CN)
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {result.certificateCommonName}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                      Organization (O)
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>{result.certificateOrganization}</span>
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                      Country (C)
                    </span>
                    <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                      {result.certificateCountry}
                    </span>
                  </div>
                  <div className="sm:col-span-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                      Serial Number
                    </span>
                    <span className="font-mono-tabular font-bold text-emerald-800 dark:text-emerald-400 break-all">
                      {result.certificateSerial}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                      Description
                    </span>
                    <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white break-all">
                      {result.certificateDescription}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <p>
                  Data validasi ini diambil langsung dari registri elektronik resmi PTSP{' '}
                  {OFFICE_INFO.officialName}. Pastikan Nomor Surat, Nama Pemohon, dan Nomor Seri
                  Sertifikat di atas sesuai dengan dokumen cetak/PDF yang Anda pegang.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Info singkat jika belum mencari */}
        {!loading && !result && !notFound && !errorMsg && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
            <FileCheck2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-slate-900 dark:text-white">
                Cara Memverifikasi Surat Bertanda Tangan Elektronik (TTE)
              </p>
              <p className="leading-relaxed">
                Arahkan kamera ponsel Anda ke <strong>QR Code</strong> pada pojok kanan bawah surat
                resmi PTSP Kemenag Kab. Murung Raya, atau ketikkan <strong>Kode Verifikasi</strong>{' '}
                (format <span className="font-mono-tabular">TTE-MURA-2026-XXXXXXXX</span>) pada
                kolom di atas.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
