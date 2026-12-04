import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Image as ImageIcon,
  Layers,
  Newspaper,
  PlusCircle,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuthRole } from '@/src/context/AuthRoleContext';
import { NEWS_ARTICLES, OFFICIAL_NEWS_IMAGE_PRESETS } from '@/src/data/kemenagData';
import type { NewsArticle, SatkerClassification } from '@/src/types';
import { SafeImage } from '@/src/components/SafeImage';
import {
  deleteNewsArticle,
  deriveSatkerClassification,
  restoreBuiltInNewsArticle,
  SATKER_NEWS_CLASSIFICATIONS,
  saveNewsArticle,
} from '@/src/firebase';

const NEWS_CATEGORIES = [
  'Kegiatan',
  'Sekretariat',
  'Bimas Islam',
  'Pendidikan Madrasah',
  'Bimas Hindu',
  'Bimas Kristen',
  'Penyelenggara Zakat & Wakaf',
  'Kepegawaian',
  'Nasional',
] as const;

const NEWS_SECTIONS: { value: NewsArticle['section']; label: string }[] = [
  { value: 'hari-ini', label: 'Berita Hari Ini (Utama)' },
  { value: 'kegiatan', label: 'Kegiatan Kantor & Daerah' },
  { value: 'terpopuler', label: 'Sorotan / Terpopuler' },
  { value: 'nasional', label: 'Nasional / Kebijakan Pusat' },
];

function getTodayIndonesianDate(): string {
  return new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function getSatkerBadgeClass(satker: SatkerClassification): string {
  switch (satker) {
    case 'Sekretariat':
      return 'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700';
    case 'Bimas Islam':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800';
    case 'Pendidikan Madrasah':
      return 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800';
    case 'Bimas Hindu':
      return 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/70 dark:text-orange-300 dark:border-orange-800';
    case 'Bimas Kristen':
      return 'bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800';
    case 'Penyelenggara Zakat & Wakaf':
      return 'bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950/70 dark:text-teal-300 dark:border-teal-800';
    case 'Kepegawaian':
      return 'bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/70 dark:text-purple-300 dark:border-purple-800';
    default:
      return 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800';
  }
}

interface NewsManagerPanelProps {
  compactHeader?: boolean;
}

export function NewsManagerPanel({ compactHeader = false }: NewsManagerPanelProps) {
  const { user, isAdmin, isAdminBerita, newsArticles, cloudNewsArticles } = useAuthRole();

  const [editingNewsId, setEditingNewsId] = useState<string | null>(null);
  const [newsTitle, setNewsTitle] = useState('');
  const [newsCategory, setNewsCategory] = useState<string>('Kegiatan');
  const [newsSatker, setNewsSatker] = useState<SatkerClassification>('Umum');
  const [newsSection, setNewsSection] = useState<NewsArticle['section']>('hari-ini');
  const [newsDate, setNewsDate] = useState(() => getTodayIndonesianDate());
  const [newsImage, setNewsImage] = useState<string>(OFFICIAL_NEWS_IMAGE_PRESETS[0].src);
  const [newsExcerpt, setNewsExcerpt] = useState('');
  const [newsContentText, setNewsContentText] = useState('');
  const [newsEditingReactions, setNewsEditingReactions] = useState<NewsArticle['reactions']>({
    bermanfaat: 0,
    informatif: 0,
    inspiratif: 0,
  });
  const [newsEditingViews, setNewsEditingViews] = useState<number>(1);
  const [confirmDeleteNewsId, setConfirmDeleteNewsId] = useState<string | null>(null);

  const [satkerFilter, setSatkerFilter] = useState<'all' | SatkerClassification>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState('');
  const [errorFeedback, setErrorFeedback] = useState('');

  const builtInNewsIds = useMemo(() => new Set(NEWS_ARTICLES.map((a) => a.id)), []);
  const deletedBuiltInCloudNews = useMemo(
    () => cloudNewsArticles.filter((c) => builtInNewsIds.has(c.id) && c.isDeleted),
    [cloudNewsArticles, builtInNewsIds]
  );

  const classificationCounts = useMemo(() => {
    const counts: Record<SatkerClassification, number> = {
      Umum: 0,
      Sekretariat: 0,
      'Bimas Islam': 0,
      'Pendidikan Madrasah': 0,
      'Bimas Hindu': 0,
      'Bimas Kristen': 0,
      'Penyelenggara Zakat & Wakaf': 0,
      Kepegawaian: 0,
    };
    newsArticles.forEach((art) => {
      const cls = deriveSatkerClassification(art.category, art.satkerClassification);
      counts[cls] = (counts[cls] || 0) + 1;
    });
    return counts;
  }, [newsArticles]);

  const filteredNews = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return newsArticles.filter((art) => {
      const cls = deriveSatkerClassification(art.category, art.satkerClassification);
      if (satkerFilter !== 'all' && cls !== satkerFilter) return false;
      if (!q) return true;
      return (
        art.title.toLowerCase().includes(q) ||
        art.category.toLowerCase().includes(q) ||
        cls.toLowerCase().includes(q) ||
        art.excerpt.toLowerCase().includes(q)
      );
    });
  }, [newsArticles, satkerFilter, searchQuery]);

  if (!user || (!isAdmin && !isAdminBerita)) {
    return null;
  }

  const resetNewsForm = () => {
    setEditingNewsId(null);
    setNewsTitle('');
    setNewsCategory('Kegiatan');
    setNewsSatker('Umum');
    setNewsSection('hari-ini');
    setNewsDate(getTodayIndonesianDate());
    setNewsImage(OFFICIAL_NEWS_IMAGE_PRESETS[0].src);
    setNewsExcerpt('');
    setNewsContentText('');
    setNewsEditingReactions({ bermanfaat: 0, informatif: 0, inspiratif: 0 });
    setNewsEditingViews(1);
  };

  const handleCategoryChange = (nextCategory: string) => {
    setNewsCategory(nextCategory);
    setNewsSatker(deriveSatkerClassification(nextCategory));
  };

  const handleStartEditNews = (art: NewsArticle) => {
    setErrorFeedback('');
    setStatusFeedback('');
    setEditingNewsId(art.id);
    setNewsTitle(art.title);
    setNewsCategory(art.category);
    setNewsSatker(deriveSatkerClassification(art.category, art.satkerClassification));
    setNewsSection(art.section);
    setNewsDate(art.date);
    setNewsImage(art.image);
    setNewsExcerpt(art.excerpt);
    setNewsContentText(art.content.join('\n\n'));
    setNewsEditingReactions(art.reactions || { bermanfaat: 0, informatif: 0, inspiratif: 0 });
    setNewsEditingViews(art.views || 1);
  };

  const handleSaveNewsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorFeedback('');
    setStatusFeedback('');
    const paragraphs = newsContentText
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (paragraphs.length === 0) {
      setErrorFeedback('Isi berita minimal harus memiliki 1 paragraf.');
      return;
    }

    setBusyId('save-news');
    try {
      await saveNewsArticle({
        adminUser: user,
        id: editingNewsId || undefined,
        title: newsTitle,
        category: newsCategory,
        satkerClassification: newsSatker,
        section: newsSection,
        date: newsDate,
        views: newsEditingViews,
        image: newsImage,
        excerpt: newsExcerpt,
        content: paragraphs,
        reactions: newsEditingReactions,
      });
      setStatusFeedback(
        editingNewsId
          ? `Berita "${newsTitle}" [${newsSatker}] berhasil diperbarui dan dipublikasikan.`
          : `Berita baru "${newsTitle}" [${newsSatker}] berhasil dipublikasikan ke portal.`
      );
      resetNewsForm();
    } catch (err) {
      setErrorFeedback(err instanceof Error ? err.message : 'Gagal menyimpan berita.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteNewsConfirm = async (art: NewsArticle) => {
    setBusyId(`del-news-${art.id}`);
    setErrorFeedback('');
    setStatusFeedback('');
    try {
      await deleteNewsArticle({
        adminUser: user,
        article: art,
        isBuiltIn: builtInNewsIds.has(art.id),
      });
      setConfirmDeleteNewsId(null);
      if (editingNewsId === art.id) resetNewsForm();
      setStatusFeedback(`Berita "${art.title}" telah dihapus dari tampilan portal.`);
    } catch (err) {
      setErrorFeedback(err instanceof Error ? err.message : 'Gagal menghapus berita.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRestoreBuiltInNews = async (articleId: string, title: string) => {
    setBusyId(`restore-${articleId}`);
    setErrorFeedback('');
    setStatusFeedback('');
    try {
      await restoreBuiltInNewsArticle(articleId);
      setStatusFeedback(`Berita bawaan "${title}" berhasil dipulihkan.`);
    } catch (err) {
      setErrorFeedback(err instanceof Error ? err.message : 'Gagal memulihkan berita.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {!compactHeader && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <Newspaper className="w-3.5 h-3.5" />
              <span>Manajemen Berita Terklasifikasi Satker &amp; Umum</span>
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Kelola berita utama, berita tiap Seksi/Satuan Kerja, dan berita umum Kemenag Kab. Murung Raya.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-xs font-extrabold text-amber-900 dark:text-amber-200 shrink-0">
            <Layers className="w-3.5 h-3.5" />
            <span>{newsArticles.length} Berita Aktif</span>
          </span>
        </div>
      )}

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

      <form
        onSubmit={(e) => void handleSaveNewsSubmit(e)}
        className="p-4 sm:p-5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              {editingNewsId ? (
                <>
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Artikel Berita</span>
                </>
              ) : (
                <>
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Tambah Berita Baru ke Portal</span>
                </>
              )}
            </h4>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Pilih klasifikasi Satker atau Umum agar pembaca dapat menyaring berita per unit kerja.
            </p>
          </div>
          {editingNewsId && (
            <button
              type="button"
              onClick={resetNewsForm}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              Batal Edit / Buat Baru
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="sm:col-span-2 lg:col-span-5">
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Judul Berita *
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={220}
              value={newsTitle}
              onChange={(e) => setNewsTitle(e.target.value)}
              placeholder="Contoh: Kankemenag Murung Raya Gelar Pembinaan Pelayanan PTSP Prima..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Klasifikasi Satker / Umum *
            </label>
            <select
              value={newsSatker}
              onChange={(e) => setNewsSatker(e.target.value as SatkerClassification)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 font-semibold"
            >
              {SATKER_NEWS_CLASSIFICATIONS.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Label Kategori *
            </label>
            <select
              value={newsCategory}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              {NEWS_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Penempatan / Rubrik *
            </label>
            <select
              value={newsSection}
              onChange={(e) => setNewsSection(e.target.value as NewsArticle['section'])}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              {NEWS_SECTIONS.map((sec) => (
                <option key={sec.value} value={sec.value}>
                  {sec.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Tanggal Publikasi *
            </label>
            <input
              type="text"
              required
              value={newsDate}
              onChange={(e) => setNewsDate(e.target.value)}
              placeholder="Contoh: 18 November 2026"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Foto Berita (Preset Resmi)
            </label>
            <select
              value={
                OFFICIAL_NEWS_IMAGE_PRESETS.some((p) => p.src === newsImage)
                  ? newsImage
                  : ''
              }
              onChange={(e) => {
                if (e.target.value) setNewsImage(e.target.value);
              }}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="" disabled>
                Pilih preset foto...
              </option>
              {OFFICIAL_NEWS_IMAGE_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.src}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-5">
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              URL Gambar Berita *
            </label>
            <div className="flex items-center gap-3">
              <div className="w-16 h-11 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-100 shrink-0 flex items-center justify-center">
                {newsImage ? (
                  <SafeImage
                    src={newsImage}
                    alt="Pratinjau gambar berita"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImageIcon className="w-4 h-4 text-slate-400" />
                )}
              </div>
              <input
                type="text"
                required
                maxLength={500}
                value={newsImage}
                onChange={(e) => setNewsImage(e.target.value)}
                placeholder="https://... atau pilih preset gambar di atas"
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-5">
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Ringkasan Singkat (Excerpt) *
            </label>
            <textarea
              rows={2}
              required
              minLength={5}
              maxLength={600}
              value={newsExcerpt}
              onChange={(e) => setNewsExcerpt(e.target.value)}
              placeholder="Tuliskan ringkasan 1-2 kalimat yang tampil pada kartu berita..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-5">
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Isi Artikel Lengkap (Pisahkan tiap paragraf dengan baris baru) *
            </label>
            <textarea
              rows={5}
              required
              value={newsContentText}
              onChange={(e) => setNewsContentText(e.target.value)}
              placeholder={`PURUK CAHU — Tulis paragraf pertama berita...\n\nTulis paragraf kedua dan seterusnya...`}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 leading-relaxed"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="submit"
            disabled={busyId === 'save-news'}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-bold transition-colors"
          >
            {editingNewsId ? (
              <Edit3 className="w-3.5 h-3.5" />
            ) : (
              <PlusCircle className="w-3.5 h-3.5" />
            )}
            <span>
              {busyId === 'save-news'
                ? 'Menyimpan Berita...'
                : editingNewsId
                ? 'Simpan Perubahan Berita'
                : 'Publikasikan Berita Baru'}
            </span>
          </button>
        </div>
      </form>

      {/* Filter & Klasifikasi Satker */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            Daftar Berita Menurut Klasifikasi Satker &amp; Umum ({filteredNews.length})
          </h4>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul atau satker berita..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSatkerFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
              satkerFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-amber-600 dark:border-amber-600'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
            }`}
          >
            Semua ({newsArticles.length})
          </button>
          {SATKER_NEWS_CLASSIFICATIONS.map((cls) => (
            <button
              key={cls}
              type="button"
              onClick={() => setSatkerFilter(cls)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                satkerFilter === cls
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400'
              }`}
            >
              {cls} ({classificationCounts[cls] || 0})
            </button>
          ))}
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {filteredNews.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 bg-white dark:bg-slate-950">
              Tidak ada berita pada klasifikasi atau pencarian ini.
            </div>
          ) : (
            filteredNews.map((art) => {
              const isBuiltIn = builtInNewsIds.has(art.id);
              const isConfirming = confirmDeleteNewsId === art.id;
              const satkerCls = deriveSatkerClassification(art.category, art.satkerClassification);
              return (
                <div
                  key={art.id}
                  className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-950"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-16 h-12 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 shrink-0">
                      <SafeImage
                        src={art.image}
                        alt={art.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span
                          className={`px-1.5 py-0.5 rounded border font-extrabold ${getSatkerBadgeClass(
                            satkerCls
                          )}`}
                        >
                          {satkerCls}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-bold">
                          {art.category}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 font-semibold">
                          {art.section}
                        </span>
                        <span className="text-slate-500">{art.date}</span>
                        {!isBuiltIn && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                            Berita Cloud
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white line-clamp-1">
                        {art.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                        {art.excerpt}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStartEditNews(art)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Edit</span>
                    </button>

                    {isConfirming ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === `del-news-${art.id}`}
                          onClick={() => void handleDeleteNewsConfirm(art)}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                        >
                          Hapus Ya
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteNewsId(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteNewsId(art.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {deletedBuiltInCloudNews.length > 0 && (
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Berita Bawaan yang Dihapus ({deletedBuiltInCloudNews.length}) — Dapat Dipulihkan
            </p>
            <div className="flex flex-wrap gap-2">
              {deletedBuiltInCloudNews.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  disabled={busyId === `restore-${d.id}`}
                  onClick={() => void handleRestoreBuiltInNews(d.id, d.title)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-emerald-500 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <RotateCcw className="w-3 h-3 text-emerald-600" />
                  <span className="truncate max-w-xs">{d.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
