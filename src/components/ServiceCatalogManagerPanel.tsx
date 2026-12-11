import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  FilePlus2,
  FolderCog,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { SERVICE_UNITS } from '@/src/data/kemenagData';
import { useAuthRole } from '@/src/context/AuthRoleContext';
import {
  resetServiceUnitConfig,
  saveServiceUnitConfig,
  type SeksiUnitId,
} from '@/src/firebase';
import {
  getSubServiceRequirementConfigs,
  type RequirementFileType,
  type RequirementUploadConfig,
  type ServiceUnit,
  type SubService,
} from '@/src/types';

function slugifyServiceId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
}

function buildEditableUnit(
  baseUnit: ServiceUnit,
  cloudConfig?: {
    code: string;
    title: string;
    shortDesc: string;
    officer: string;
    subServices: SubService[];
  }
): ServiceUnit {
  if (!cloudConfig) {
    return {
      ...baseUnit,
      subServices: baseUnit.subServices.map((sub) => {
        const cfgs = getSubServiceRequirementConfigs(sub);
        return {
          ...sub,
          requirements: cfgs.map((c) => c.label),
          requirementConfigs: cfgs,
        };
      }),
    };
  }
  return {
    ...baseUnit,
    code: cloudConfig.code || baseUnit.code,
    title: cloudConfig.title || baseUnit.title,
    shortDesc: cloudConfig.shortDesc || baseUnit.shortDesc,
    officer: cloudConfig.officer || baseUnit.officer,
    subServices: cloudConfig.subServices.map((sub) => {
      const cfgs = getSubServiceRequirementConfigs(sub);
      return {
        ...sub,
        requirements: cfgs.map((c) => c.label),
        requirementConfigs: cfgs,
      };
    }),
  };
}

export function ServiceCatalogManagerPanel() {
  const { user, isAdmin, cloudServiceUnitConfigs } = useAuthRole();

  const [selectedUnitId, setSelectedUnitId] = useState<SeksiUnitId>('sekretariat');
  const [draftUnit, setDraftUnit] = useState<ServiceUnit>(() =>
    buildEditableUnit(SERVICE_UNITS[0])
  );
  const [selectedSubId, setSelectedSubId] = useState<string>(
    SERVICE_UNITS[0]?.subServices[0]?.id || ''
  );
  const [subFilter, setSubFilter] = useState('');
  const [batchType, setBatchType] = useState<RequirementFileType>('pdf_and_image');
  const [batchMaxKb, setBatchMaxKb] = useState<number>(560);
  const [batchRequired, setBatchRequired] = useState<boolean>(false);

  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteSubId, setConfirmDeleteSubId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const baseUnit = useMemo(
    () => SERVICE_UNITS.find((u) => u.id === selectedUnitId) || SERVICE_UNITS[0],
    [selectedUnitId]
  );

  const cloudConfigForSelected = useMemo(
    () => cloudServiceUnitConfigs.find((c) => c.unitId === selectedUnitId),
    [cloudServiceUnitConfigs, selectedUnitId]
  );

  useEffect(() => {
    const nextUnit = buildEditableUnit(baseUnit, cloudConfigForSelected);
    setDraftUnit(nextUnit);
    setSelectedSubId((prev) =>
      nextUnit.subServices.some((s) => s.id === prev)
        ? prev
        : nextUnit.subServices[0]?.id || ''
    );
    setDirty(false);
    setConfirmReset(false);
    setConfirmDeleteSubId(null);
  }, [baseUnit, cloudConfigForSelected]);

  const filteredSubs = useMemo(() => {
    const q = subFilter.trim().toLowerCase();
    if (!q) return draftUnit.subServices;
    return draftUnit.subServices.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.output.toLowerCase().includes(q)
    );
  }, [draftUnit.subServices, subFilter]);

  if (!user || !isAdmin) return null;

  const activeSub =
    draftUnit.subServices.find((s) => s.id === selectedSubId) ||
    draftUnit.subServices[0] ||
    null;

  const activeSubReqs: RequirementUploadConfig[] = activeSub
    ? getSubServiceRequirementConfigs(activeSub)
    : [];

  const updateDraftUnitField = (
    field: 'code' | 'title' | 'shortDesc' | 'officer',
    value: string
  ) => {
    setDraftUnit((prev) => ({ ...prev, [field]: value }));
    setDirty(true);
    setFeedback('');
    setErrorMsg('');
  };

  const updateSubService = (subId: string, updater: (prev: SubService) => SubService) => {
    setDraftUnit((prev) => ({
      ...prev,
      subServices: prev.subServices.map((s) => (s.id === subId ? updater(s) : s)),
    }));
    setDirty(true);
    setFeedback('');
    setErrorMsg('');
  };

  const handleAddSubService = () => {
    const suffix = Date.now().toString(36).slice(-4);
    const prefix = selectedUnitId.slice(0, 3);
    const newId = `${prefix}-layanan-${suffix}`;
    const defaultReqs: RequirementUploadConfig[] = [
      {
        label: 'Surat Permohonan Resmi / Formulir Layanan',
        required: true,
        allowedTypes: 'pdf_only',
        maxSizeKb: 560,
      },
      {
        label: 'Fotokopi KTP / Identitas Pemohon',
        required: true,
        allowedTypes: 'pdf_and_image',
        maxSizeKb: 400,
      },
    ];
    const newSub: SubService = {
      id: newId,
      title: 'Layanan Baru Satuan Kerja',
      sla: '1–3 Hari Kerja',
      fee: 'Rp 0 (Gratis)',
      output: 'Surat Keterangan / Rekomendasi Resmi',
      requirements: defaultReqs.map((r) => r.label),
      requirementConfigs: defaultReqs,
      isCustom: true,
      isDisabled: false,
    };
    setDraftUnit((prev) => ({
      ...prev,
      subServices: [...prev.subServices, newSub],
    }));
    setSelectedSubId(newId);
    setSubFilter('');
    setDirty(true);
    setFeedback('');
    setErrorMsg('');
  };

  const handleMoveSubService = (subId: string, dir: -1 | 1) => {
    setDraftUnit((prev) => {
      const idx = prev.subServices.findIndex((s) => s.id === subId);
      const targetIdx = idx + dir;
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.subServices.length) return prev;
      const copy = [...prev.subServices];
      const [item] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, item);
      return { ...prev, subServices: copy };
    });
    setDirty(true);
  };

  const handleDeleteSubService = (subId: string) => {
    setDraftUnit((prev) => {
      const nextSubs = prev.subServices.filter((s) => s.id !== subId);
      if (selectedSubId === subId) {
        setSelectedSubId(nextSubs[0]?.id || '');
      }
      return { ...prev, subServices: nextSubs };
    });
    setConfirmDeleteSubId(null);
    setDirty(true);
  };

  const handleAddRequirement = (subId: string) => {
    updateSubService(subId, (sub) => {
      const cfgs = getSubServiceRequirementConfigs(sub);
      const nextCfgs: RequirementUploadConfig[] = [
        ...cfgs,
        {
          label: `Dokumen Persyaratan ${cfgs.length + 1}`,
          required: false,
          allowedTypes: 'pdf_and_image',
          maxSizeKb: 560,
        },
      ];
      return {
        ...sub,
        requirementConfigs: nextCfgs,
        requirements: nextCfgs.map((c) => c.label),
      };
    });
  };

  const handleUpdateRequirement = (
    subId: string,
    reqIdx: number,
    patch: Partial<RequirementUploadConfig>
  ) => {
    updateSubService(subId, (sub) => {
      const cfgs = getSubServiceRequirementConfigs(sub);
      const nextCfgs = cfgs.map((c, idx) => (idx === reqIdx ? { ...c, ...patch } : c));
      return {
        ...sub,
        requirementConfigs: nextCfgs,
        requirements: nextCfgs.map((c) => c.label),
      };
    });
  };

  const handleMoveRequirement = (subId: string, reqIdx: number, dir: -1 | 1) => {
    updateSubService(subId, (sub) => {
      const cfgs = [...getSubServiceRequirementConfigs(sub)];
      const targetIdx = reqIdx + dir;
      if (reqIdx < 0 || targetIdx < 0 || targetIdx >= cfgs.length) return sub;
      const [item] = cfgs.splice(reqIdx, 1);
      cfgs.splice(targetIdx, 0, item);
      return {
        ...sub,
        requirementConfigs: cfgs,
        requirements: cfgs.map((c) => c.label),
      };
    });
  };

  const handleRemoveRequirement = (subId: string, reqIdx: number) => {
    updateSubService(subId, (sub) => {
      const cfgs = getSubServiceRequirementConfigs(sub).filter((_, idx) => idx !== reqIdx);
      return {
        ...sub,
        requirementConfigs: cfgs,
        requirements: cfgs.map((c) => c.label),
      };
    });
  };

  const handleApplyBatchToRequirements = (subId: string) => {
    const safeKb = Math.min(700, Math.max(50, Math.round(Number(batchMaxKb) || 560)));
    updateSubService(subId, (sub) => {
      const cfgs = getSubServiceRequirementConfigs(sub).map((c) => ({
        ...c,
        allowedTypes: batchType,
        maxSizeKb: safeKb,
        required: batchRequired,
      }));
      return {
        ...sub,
        requirementConfigs: cfgs,
        requirements: cfgs.map((c) => c.label),
      };
    });
    setFeedback(
      `Aturan batch (${batchType === 'pdf_only' ? 'Hanya PDF' : batchType === 'image_only' ? 'Hanya Gambar' : 'PDF & Gambar'}, maks ${safeKb} KB, ${batchRequired ? 'Wajib' : 'Opsional'}) diterapkan ke semua berkas layanan ini. Klik Simpan untuk menyimpan ke database.`
    );
  };

  const handleSaveUnitToCloud = async () => {
    setErrorMsg('');
    setFeedback('');

    if (!draftUnit.title.trim() || !draftUnit.officer.trim()) {
      setErrorMsg('Nama Satker dan Nama Pejabat Penanggung Jawab wajib diisi.');
      return;
    }

    const seenIds = new Set<string>();
    const normalizedSubs: SubService[] = [];
    for (let i = 0; i < draftUnit.subServices.length; i += 1) {
      const sub = draftUnit.subServices[i];
      const cleanId = slugifyServiceId(sub.id) || `layanan-${i + 1}`;
      if (seenIds.has(cleanId)) {
        setErrorMsg(`Terdapat ID layanan duplikat "${cleanId}". Gunakan ID unik untuk setiap layanan.`);
        return;
      }
      seenIds.add(cleanId);

      if (!sub.title.trim()) {
        setErrorMsg(`Judul layanan pada urutan ke-${i + 1} belum diisi.`);
        return;
      }

      const cfgs = getSubServiceRequirementConfigs(sub).filter((c) => c.label.trim().length > 0);
      if (cfgs.length === 0) {
        setErrorMsg(`Layanan "${sub.title}" minimal harus memiliki 1 berkas persyaratan.`);
        return;
      }

      normalizedSubs.push({
        ...sub,
        id: cleanId,
        title: sub.title.trim(),
        sla: sub.sla.trim() || '1–3 Hari Kerja',
        fee: sub.fee.trim() || 'Rp 0 (Gratis)',
        output: sub.output.trim() || 'Surat Keterangan / Rekomendasi',
        requirementConfigs: cfgs,
        requirements: cfgs.map((c) => c.label.trim()),
      });
    }

    setBusy(true);
    try {
      await saveServiceUnitConfig({
        unitId: selectedUnitId,
        code: draftUnit.code,
        title: draftUnit.title,
        shortDesc: draftUnit.shortDesc,
        officer: draftUnit.officer,
        subServices: normalizedSubs,
        updatedByName: user.displayName || user.email || 'Super Admin',
      });
      setDirty(false);
      setFeedback(
        `Pengaturan layanan Satker "${draftUnit.title}" (${normalizedSubs.length} layanan) berhasil disimpan ke database Firestore dan langsung aktif di portal publik.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan layanan.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetUnitToDefault = async () => {
    setBusy(true);
    setErrorMsg('');
    setFeedback('');
    try {
      await resetServiceUnitConfig(selectedUnitId);
      setConfirmReset(false);
      setDirty(false);
      setFeedback(`Katalog layanan "${baseUnit.title}" telah dikembalikan ke pengaturan bawaan sistem.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mereset katalog layanan.');
    } finally {
      setBusy(false);
    }
  };

  const isBuiltInSub = (subId: string) =>
    baseUnit.subServices.some((b) => b.id === subId);

  return (
    <div className="space-y-5">
      {/* Header & Satker Selector */}
      <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-extrabold text-emerald-950 dark:text-emerald-200 flex items-center gap-2">
              <FolderCog className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Pengaturan Katalog Layanan Satker, Berkas Persyaratan &amp; Aturan Unggahan</span>
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Kelola seluruh data yang tampil pada menu Layanan Satker: identitas unit, daftar layanan,
              penambahan/pengurangan berkas persyaratan, jenis format file, batas ukuran KB, dan status wajib unggah.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {cloudConfigForSelected && !confirmReset && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 text-xs font-bold hover:bg-rose-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset ke Bawaan</span>
              </button>
            )}
            {confirmReset && (
              <div className="flex items-center gap-1.5 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 px-2.5 py-1.5 rounded-lg">
                <span className="text-[11px] font-bold text-rose-800 dark:text-rose-200">
                  Reset satker ini?
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleResetUnitToDefault()}
                  className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-bold"
                >
                  Ya, Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-1 rounded border border-slate-300 bg-white dark:bg-slate-900 text-[11px] font-semibold"
                >
                  Batal
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveUnitToCloud()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold shadow-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {busy
                  ? 'Menyimpan...'
                  : dirty
                  ? 'Simpan Perubahan Satker *'
                  : 'Simpan ke Database Cloud'}
              </span>
            </button>
          </div>
        </div>

        {/* Satker Switcher */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {SERVICE_UNITS.map((u) => {
            const unitId = u.id as SeksiUnitId;
            const cloudMatch = cloudServiceUnitConfigs.find((c) => c.unitId === unitId);
            const activeCount = cloudMatch
              ? cloudMatch.subServices.filter((s) => !s.isDisabled).length
              : u.subServices.length;
            const isSelected = selectedUnitId === unitId;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => setSelectedUnitId(unitId)}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  isSelected
                    ? 'border-emerald-600 bg-emerald-700 text-white shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-emerald-400'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider">
                  <span className={isSelected ? 'text-emerald-200' : 'text-emerald-700 dark:text-emerald-400'}>
                    Bidang {cloudMatch?.code || u.code}
                  </span>
                  {cloudMatch && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      Cloud
                    </span>
                  )}
                </div>
                <p className="text-xs font-extrabold truncate mt-0.5">
                  {cloudMatch?.title || u.title}
                </p>
                <p
                  className={`text-[10px] mt-0.5 font-mono-tabular ${
                    isSelected ? 'text-emerald-100' : 'text-slate-500'
                  }`}
                >
                  {activeCount} layanan aktif
                </p>
              </button>
            );
          })}
        </div>
      </div>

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

      {/* Identitas Satker Editor */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            Data Identitas Unit / Satker (Tampil di Header Katalog Layanan)
          </p>
          <span className="text-[11px] font-mono-tabular text-slate-400">
            ID Tetap: {selectedUnitId}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
              Kode Bidang
            </label>
            <input
              type="text"
              maxLength={20}
              value={draftUnit.code}
              onChange={(e) => updateDraftUnitField('code', e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
              Nama Satker / Bidang *
            </label>
            <input
              type="text"
              maxLength={120}
              value={draftUnit.title}
              onChange={(e) => updateDraftUnitField('title', e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
              Pejabat Penanggung Jawab *
            </label>
            <input
              type="text"
              maxLength={120}
              value={draftUnit.officer}
              onChange={(e) => updateDraftUnitField('officer', e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
              Deskripsi Singkat Satker (Tampil di Beranda &amp; Profil Layanan)
            </label>
            <input
              type="text"
              maxLength={400}
              value={draftUnit.shortDesc}
              onChange={(e) => updateDraftUnitField('shortDesc', e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
        </div>
      </div>

      {/* Master-Detail Editor: Sub-Layanan Satker & Pengaturan Berkas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: List Sub-Services */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5 bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Daftar Layanan ({draftUnit.subServices.length})
              </span>
              <button
                type="button"
                onClick={handleAddSubService}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Layanan</span>
              </button>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={subFilter}
                onChange={(e) => setSubFilter(e.target.value)}
                placeholder="Cari layanan di satker ini..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[620px] overflow-y-auto">
            {filteredSubs.map((sub) => {
              const idx = draftUnit.subServices.findIndex((item) => item.id === sub.id);
              const isActive = activeSub?.id === sub.id;
              const cfgs = getSubServiceRequirementConfigs(sub);
              const requiredCount = cfgs.filter((c) => c.required).length;
              return (
                <div
                  key={sub.id}
                  onClick={() => setSelectedSubId(sub.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedSubId(sub.id);
                    }
                  }}
                  className={`p-3 cursor-pointer transition-colors space-y-1.5 ${
                    isActive
                      ? 'bg-emerald-50/90 dark:bg-emerald-950/50 border-l-4 border-l-emerald-600'
                      : 'bg-white dark:bg-slate-900/70 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p
                      className={`text-xs font-bold leading-snug ${
                        sub.isDisabled
                          ? 'line-through text-slate-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      <span className="font-mono-tabular text-emerald-700 dark:text-emerald-400 mr-1.5">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      {sub.title}
                    </p>
                    <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveSubService(sub.id, -1)}
                        title="Naikkan urutan"
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 text-slate-500"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draftUnit.subServices.length - 1}
                        onClick={() => handleMoveSubService(sub.id, 1)}
                        title="Turunkan urutan"
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 text-slate-500"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                      {cfgs.length} berkas
                    </span>
                    {requiredCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-bold">
                        {requiredCount} wajib
                      </span>
                    )}
                    {sub.isDisabled && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                        Disembunyikan
                      </span>
                    )}
                    {sub.isCustom && (
                      <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold">
                        Baru
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {filteredSubs.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-500">
                Tidak ada layanan cocok dengan pencarian.
              </div>
            )}
          </div>
        </div>

        {/* Right: Detailed Sub-Service + Upload Requirement Config Editor */}
        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 sm:p-5 space-y-5">
          {activeSub ? (
            <>
              {/* Top Bar of Active Sub-Service */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Editor Detail Layanan &amp; Persyaratan
                  </span>
                  <h5 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {activeSub.title || 'Layanan Tanpa Judul'}
                  </h5>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateSubService(activeSub.id, (prev) => ({
                        ...prev,
                        isDisabled: !prev.isDisabled,
                      }))
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold ${
                      activeSub.isDisabled
                        ? 'border-amber-300 bg-amber-50 text-amber-800'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {activeSub.isDisabled ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Status: Disembunyikan</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Status: Tampil Publik</span>
                      </>
                    )}
                  </button>

                  {confirmDeleteSubId === activeSub.id ? (
                    <div className="flex items-center gap-1 bg-rose-50 border border-rose-300 px-2 py-1 rounded-lg">
                      <button
                        type="button"
                        onClick={() => handleDeleteSubService(activeSub.id)}
                        className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold"
                      >
                        Hapus Permanen
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSubId(null)}
                        className="px-2 py-0.5 rounded border border-slate-300 bg-white text-[11px] font-semibold"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={draftUnit.subServices.length <= 1}
                      onClick={() => setConfirmDeleteSubId(activeSub.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-40 text-xs font-bold"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Layanan</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Metadata Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Nama / Judul Layanan PTSP *
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={activeSub.title}
                    onChange={(e) =>
                      updateSubService(activeSub.id, (prev) => ({
                        ...prev,
                        title: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Waktu Penyelesaian (SLA) *
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={activeSub.sla}
                    onChange={(e) =>
                      updateSubService(activeSub.id, (prev) => ({
                        ...prev,
                        sla: e.target.value,
                      }))
                    }
                    placeholder="Contoh: 1–3 Hari Kerja"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Biaya / Tarif *
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={activeSub.fee}
                    onChange={(e) =>
                      updateSubService(activeSub.id, (prev) => ({
                        ...prev,
                        fee: e.target.value,
                      }))
                    }
                    placeholder="Contoh: Rp 0 (Gratis)"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Produk / Output Layanan *
                  </label>
                  <input
                    type="text"
                    maxLength={220}
                    value={activeSub.output}
                    onChange={(e) =>
                      updateSubService(activeSub.id, (prev) => ({
                        ...prev,
                        output: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Batasan Akses &amp; ID Teknis
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={activeSub.restrictedScope || ''}
                      onChange={(e) =>
                        updateSubService(activeSub.id, (prev) => ({
                          ...prev,
                          restrictedScope:
                            e.target.value === 'pegawai' || e.target.value === 'kua'
                              ? e.target.value
                              : undefined,
                        }))
                      }
                      className="flex-1 px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                    >
                      <option value="">Terbuka (Masyarakat &amp; Pegawai)</option>
                      <option value="pegawai">Khusus Pegawai Terverifikasi</option>
                      <option value="kua">Khusus Pegawai KUA Kecamatan</option>
                    </select>
                    {!isBuiltInSub(activeSub.id) && (
                      <input
                        type="text"
                        maxLength={56}
                        value={activeSub.id}
                        onChange={(e) => {
                          const nextId = slugifyServiceId(e.target.value);
                          setSelectedSubId(nextId || activeSub.id);
                          updateSubService(activeSub.id, (prev) => ({
                            ...prev,
                            id: nextId || prev.id,
                          }));
                        }}
                        title="ID unik layanan (huruf kecil dan tanda hubung)"
                        className="w-36 px-2.5 py-2 text-[11px] font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Pengaturan Berkas Persyaratan & Unggahan */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h6 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <FilePlus2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span>Pengaturan Berkas Persyaratan &amp; Jenis Unggahan ({activeSubReqs.length})</span>
                    </h6>
                    <p className="text-[11px] text-slate-500">
                      Tambah/kurangi berkas, atur format (PDF/Gambar), batas ukuran (50–700 KB per file di database),
                      dan tandai berkas yang wajib diunggah pemohon sebelum mengirim tiket.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddRequirement(activeSub.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Berkas</span>
                  </button>
                </div>

                {/* Batch Apply Row */}
                <div className="p-3 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/30 flex flex-wrap items-end gap-2.5 text-xs">
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-indigo-900 dark:text-indigo-300 mr-1 self-center">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Terapkan Massal:</span>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                      Jenis Berkas
                    </label>
                    <select
                      value={batchType}
                      onChange={(e) => setBatchType(e.target.value as RequirementFileType)}
                      className="px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="pdf_and_image">PDF &amp; Gambar (JPG/PNG/WEBP)</option>
                      <option value="pdf_only">Hanya PDF (.pdf)</option>
                      <option value="image_only">Hanya Gambar (JPG/PNG/WEBP)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                      Maks. Ukuran (KB)
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={700}
                      step={10}
                      value={batchMaxKb}
                      onChange={(e) => setBatchMaxKb(Number(e.target.value))}
                      className="w-24 px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular"
                    />
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={batchRequired}
                      onChange={(e) => setBatchRequired(e.target.checked)}
                    />
                    <span className="text-[11px] font-bold">Semua Wajib</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => handleApplyBatchToRequirements(activeSub.id)}
                    className="px-3 py-1.5 rounded-md bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-bold"
                  >
                    Terapkan ke {activeSubReqs.length} Berkas
                  </button>
                </div>

                {/* Individual Requirement Config Cards */}
                <div className="space-y-2.5">
                  {activeSubReqs.map((req, rIdx) => (
                    <div
                      key={rIdx}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-2.5"
                    >
                      <div className="flex items-start gap-2">
                        <span className="font-mono-tabular text-xs font-extrabold text-emerald-700 dark:text-emerald-400 mt-2 shrink-0">
                          {String(rIdx + 1).padStart(2, '0')}.
                        </span>
                        <input
                          type="text"
                          maxLength={280}
                          value={req.label}
                          onChange={(e) =>
                            handleUpdateRequirement(activeSub.id, rIdx, {
                              label: e.target.value,
                            })
                          }
                          placeholder="Nama berkas persyaratan..."
                          className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-medium"
                        />
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={rIdx === 0}
                            onClick={() => handleMoveRequirement(activeSub.id, rIdx, -1)}
                            title="Naikkan"
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={rIdx === activeSubReqs.length - 1}
                            onClick={() => handleMoveRequirement(activeSub.id, rIdx, 1)}
                            title="Turunkan"
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={activeSubReqs.length <= 1}
                            onClick={() => handleRemoveRequirement(activeSub.id, rIdx)}
                            title="Hapus berkas ini"
                            className="p-1.5 rounded border border-red-200 dark:border-red-900 bg-white dark:bg-slate-950 text-red-600 disabled:opacity-30 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="pl-6 flex flex-wrap items-center gap-3 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-500">
                            Format:
                          </span>
                          <select
                            value={req.allowedTypes}
                            onChange={(e) =>
                              handleUpdateRequirement(activeSub.id, rIdx, {
                                allowedTypes: e.target.value as RequirementFileType,
                              })
                            }
                            className="px-2.5 py-1 text-[11px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
                          >
                            <option value="pdf_and_image">PDF &amp; Gambar (JPG/PNG/WEBP)</option>
                            <option value="pdf_only">Hanya PDF (.pdf)</option>
                            <option value="image_only">Hanya Gambar (JPG/PNG/WEBP)</option>
                          </select>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-500">
                            Maks. Ukuran:
                          </span>
                          <input
                            type="number"
                            min={50}
                            max={700}
                            step={10}
                            value={req.maxSizeKb}
                            onChange={(e) =>
                              handleUpdateRequirement(activeSub.id, rIdx, {
                                maxSizeKb: Number(e.target.value),
                              })
                            }
                            className="w-20 px-2 py-1 text-[11px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-tabular font-bold"
                          />
                          <span className="text-[11px] font-mono-tabular text-slate-500">KB</span>
                          <div className="hidden sm:flex items-center gap-1">
                            {[250, 560, 700].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() =>
                                  handleUpdateRequirement(activeSub.id, rIdx, {
                                    maxSizeKb: preset,
                                  })
                                }
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular border ${
                                  req.maxSizeKb === preset
                                    ? 'border-emerald-600 bg-emerald-600 text-white font-bold'
                                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        </div>

                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 cursor-pointer ml-auto">
                          <input
                            type="checkbox"
                            checked={req.required}
                            onChange={(e) =>
                              handleUpdateRequirement(activeSub.id, rIdx, {
                                required: e.target.checked,
                              })
                            }
                          />
                          <span
                            className={`text-[11px] font-bold ${
                              req.required
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {req.required ? 'Wajib Diunggah' : 'Opsional'}
                          </span>
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada layanan di satker ini. Klik &ldquo;Tambah Layanan&rdquo; di sebelah kiri.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
