import { useState } from 'react';
import { AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
import iwiDefaultImg from '@/src/assets/images/iwi_dayak_fullbody.png';
import iwiHijabImg from '@/src/assets/images/iwi_dayak_hijab.png';
import { useAuthRole } from '@/src/context/AuthRoleContext';
import { saveIwiMascotVariant, type IwiMascotVariant } from '@/src/firebase';

interface MascotOption {
  id: IwiMascotVariant;
  title: string;
  subtitle: string;
  description: string;
  image: string;
  alt: string;
}

const MASCOT_OPTIONS: MascotOption[] = [
  {
    id: 'default',
    title: 'Versi Tanpa Jilbab',
    subtitle: 'Adat Dayak Klasik · Bulu Enggang',
    description:
      'Maskot IWI berbusana adat Dayak Kalimantan Tengah dengan ikat kepala manik dan hiasan bulu burung enggang.',
    image: iwiDefaultImg,
    alt: 'Maskot IWI tanpa jilbab berbusana adat Dayak dan bulu enggang',
  },
  {
    id: 'hijab',
    title: 'Versi Berjilbab',
    subtitle: 'Jilbab Hijau Zamrud · Lengan Panjang',
    description:
      'Maskot IWI mengenakan jilbab hijau zamrud dan busana adat Dayak berlengan panjang lengkap dengan bulu enggang.',
    image: iwiHijabImg,
    alt: 'Maskot IWI berjilbab hijau zamrud berbusana adat Dayak dan bulu enggang',
  },
];

export function IwiMascotSettingsCard({ compact = false }: { compact?: boolean }) {
  const { user, isAdmin, isOperatorPtsp, portalConfig } = useAuthRole();
  const [savingVariant, setSavingVariant] = useState<IwiMascotVariant | null>(null);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  if (!user || (!isAdmin && !isOperatorPtsp)) {
    return null;
  }

  const activeVariant: IwiMascotVariant =
    portalConfig.iwiMascotVariant === 'hijab' ? 'hijab' : 'default';

  const handleSelectVariant = async (variant: IwiMascotVariant) => {
    if (variant === activeVariant || savingVariant) return;
    setSavingVariant(variant);
    setFeedback('');
    setErrorMsg('');
    try {
      await saveIwiMascotVariant({
        actorUser: user,
        variant,
        fallbackConfig: portalConfig,
      });
      setFeedback(
        variant === 'hijab'
          ? 'Maskot Live Chat IWI berhasil diubah ke Versi Berjilbab dan langsung aktif di seluruh portal.'
          : 'Maskot Live Chat IWI berhasil diubah ke Versi Tanpa Jilbab dan langsung aktif di seluruh portal.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan pilihan tampilan maskot Live Chat IWI.'
      );
    } finally {
      setSavingVariant(null);
    }
  };

  return (
    <div
      className={`rounded-xl border border-emerald-200/90 dark:border-emerald-800/80 bg-white dark:bg-slate-950 ${
        compact ? 'p-4 space-y-3.5' : 'p-5 sm:p-6 space-y-5'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h4 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
            <span>Pengaturan Maskot Live Chat IWI</span>
          </h4>
          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Pilih tampilan maskot IWI (Informasi &amp; Wawasan Interaktif) yang tampil pada tombol
            dan jendela Live Chat publik Kemenag Kabupaten Murung Raya.
          </p>
        </div>
        <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 shrink-0">
          Aktif:{' '}
          <span className="text-slate-900 dark:text-white">
            {activeVariant === 'hijab' ? 'Versi Berjilbab' : 'Versi Tanpa Jilbab'}
          </span>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 dark:border-emerald-800 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/60 dark:border-red-800 px-3.5 py-2.5 text-xs font-semibold text-red-900 dark:text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {MASCOT_OPTIONS.map((opt) => {
          const isActive = activeVariant === opt.id;
          const isSavingThis = savingVariant === opt.id;

          return (
            <div
              key={opt.id}
              className={`rounded-2xl border-2 transition-all overflow-hidden flex flex-col ${
                isActive
                  ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/25 shadow-sm'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 hover:border-emerald-400 dark:hover:border-emerald-700'
              }`}
            >
              <div className="flex items-center gap-4 p-4 flex-1">
                <div
                  className={`shrink-0 w-24 sm:w-28 h-40 sm:h-44 rounded-xl flex items-center justify-center p-2 border ${
                    isActive
                      ? 'bg-gradient-to-b from-amber-50/90 to-emerald-50/90 dark:from-emerald-950/80 dark:to-slate-900 border-amber-300/80 dark:border-emerald-700'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <img
                    src={opt.image}
                    alt={opt.alt}
                    className="h-full w-auto object-contain drop-shadow-sm select-none"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {opt.title}
                    </h5>
                    {isActive && (
                      <CheckCircle2
                        className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                        aria-label="Aktif"
                      />
                    )}
                  </div>
                  <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                    {opt.subtitle}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {opt.description}
                  </p>
                </div>
              </div>

              <div className="px-4 py-3 border-t border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/70 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {isActive ? 'Sedang tampil di Live Chat' : 'Siap diaktifkan'}
                </span>
                <button
                  type="button"
                  disabled={isActive || savingVariant !== null}
                  onClick={() => void handleSelectVariant(opt.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                    isActive
                      ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 cursor-default'
                      : 'bg-emerald-700 hover:bg-emerald-800 disabled:opacity-55 text-white shadow-xs'
                  }`}
                >
                  {isSavingThis
                    ? 'Menerapkan...'
                    : isActive
                    ? 'Sedang Aktif'
                    : 'Aktifkan Versi Ini'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Perubahan disimpan langsung ke pengaturan portal dan otomatis memperbarui maskot IWI bagi
        seluruh pengunjung tanpa perlu memuat ulang halaman.
      </p>
    </div>
  );
}
