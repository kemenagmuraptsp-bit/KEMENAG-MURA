import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Columns3,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderPlus,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuthRole } from '@/src/context/AuthRoleContext';
import {
  INFORMASI_UNITS,
  getInformasiUnitBySeksiId,
  type InfoMetric,
  type InfoOrgNode,
  type InfoSection,
  type InformasiUnitConfig,
  type InformasiUnitId,
} from '@/src/data/informasiData';
import {
  resetInfoSectionData,
  resetInfoUnitConfig,
  saveInfoSectionData,
  saveInfoUnitConfig,
  type SeksiUnitId,
} from '@/src/firebase';
import {
  downloadTemplateForSection,
  exportSectionToExcel,
  exportUnitWorkbookToExcel,
  parseExcelFileForSection,
  type ParsedExcelSectionResult,
} from '@/src/utils/infoExcel';

interface InformasiManagerPanelProps {
  /** Optional controlled unit when embedded inside InformasiUnitView */
  controlledUnitId?: InformasiUnitId;
  /** Optional controlled section when embedded inside InformasiUnitView */
  controlledSectionId?: string;
  /** Compact inline mode vs full console tab mode */
  compact?: boolean;
}

const ORG_COLUMNS_FALLBACK = [
  'No',
  'Jabatan',
  'Nama Pejabat',
  'Level (pimpinan/koordinator/pelaksana)',
  'Bidang / Tugas',
  'NIP',
];

function slugifySectionId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function formatSectionRowsForEdit(section: InfoSection): {
  columns: string[];
  rows: string[][];
  isOrgMode: boolean;
} {
  if (section.orgNodes && section.orgNodes.length > 0 && (!section.rows || section.rows.length === 0)) {
    return {
      columns: ORG_COLUMNS_FALLBACK,
      rows: section.orgNodes.map((n, idx) => [
        String(idx + 1),
        n.role,
        n.name,
        n.level,
        n.division || '',
        n.nip || '',
      ]),
      isOrgMode: true,
    };
  }
  const cols =
    section.columns && section.columns.length > 0
      ? section.columns
      : ['No', 'Uraian', 'Keterangan'];
  const rows = (section.rows || []).map((r) => cols.map((_, i) => r[i] ?? ''));
  return { columns: cols, rows, isOrgMode: false };
}

function rowsToOrgNodes(columns: string[], rows: string[][]): InfoOrgNode[] {
  const colLower = columns.map((c) => c.toLowerCase());
  const findIdx = (keys: string[], fallback: number) => {
    const found = colLower.findIndex((c) => keys.some((k) => c.includes(k)));
    return found >= 0 ? found : fallback;
  };
  const roleIdx = findIdx(['jabatan', 'role', 'posisi'], columns.length > 1 ? 1 : 0);
  const nameIdx = findIdx(['nama', 'pejabat'], columns.length > 2 ? 2 : Math.min(1, columns.length - 1));
  const levelIdx = findIdx(['level', 'tingkat'], columns.length > 3 ? 3 : -1);
  const divIdx = findIdx(['bidang', 'tugas', 'divisi', 'keterangan'], columns.length > 4 ? 4 : -1);
  const nipIdx = findIdx(['nip'], columns.length > 5 ? 5 : -1);

  return rows.map((r) => {
    const rawLevel = (levelIdx >= 0 ? r[levelIdx] : '').toLowerCase();
    const level: InfoOrgNode['level'] = rawLevel.includes('pimpinan')
      ? 'pimpinan'
      : rawLevel.includes('koordinator') || rawLevel.includes('kasi') || rawLevel.includes('kasubbag')
      ? 'koordinator'
      : 'pelaksana';
    const node: InfoOrgNode = {
      role: r[roleIdx] || 'Jabatan Unit',
      name: r[nameIdx] || '-',
      level,
    };
    if (divIdx >= 0 && r[divIdx]) node.division = r[divIdx];
    if (nipIdx >= 0 && r[nipIdx]) node.nip = r[nipIdx];
    return node;
  });
}

function formatErrorMsg(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (raw.includes('Missing or insufficient permissions') || raw.includes('permission-denied')) {
    return 'Akses ditolak oleh aturan keamanan Firestore. Pastikan akun Anda aktif sebagai Super Admin atau Operator Seksi yang sesuai dengan unit data ini.';
  }
  return raw || 'Terjadi kesalahan saat memproses data Menu Informasi.';
}

export function InformasiManagerPanel({
  controlledUnitId,
  controlledSectionId,
  compact = false,
}: InformasiManagerPanelProps) {
  const {
    user,
    isAdmin,
    isOperatorSeksi,
    assignedUnitId,
    assignedUnitTitle,
    myVerifiedEmployee,
    infoUnits,
    cloudInfoSections,
    cloudInfoUnitConfigs,
  } = useAuthRole();

  const authorizedUnits = useMemo<InformasiUnitConfig[]>(() => {
    if (isAdmin) return infoUnits;
    if (isOperatorSeksi && assignedUnitId && assignedUnitId !== 'all') {
      const matched = getInformasiUnitBySeksiId(assignedUnitId);
      if (matched) {
        return infoUnits.filter((u) => u.id === matched.id);
      }
    }
    return [];
  }, [isAdmin, isOperatorSeksi, assignedUnitId, infoUnits]);

  const [selectedUnitId, setSelectedUnitId] = useState<InformasiUnitId>(
    controlledUnitId || authorizedUnits[0]?.id || 'kepegawaian'
  );
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    controlledSectionId || authorizedUnits[0]?.sections[0]?.id || 'data-asn-kemenag'
  );

  useEffect(() => {
    if (controlledUnitId) {
      setSelectedUnitId(controlledUnitId);
    } else if (
      authorizedUnits.length > 0 &&
      !authorizedUnits.some((u) => u.id === selectedUnitId)
    ) {
      setSelectedUnitId(authorizedUnits[0].id);
    }
  }, [controlledUnitId, authorizedUnits, selectedUnitId]);

  const activeUnit = useMemo(() => {
    return (
      authorizedUnits.find((u) => u.id === selectedUnitId) || authorizedUnits[0] || null
    );
  }, [authorizedUnits, selectedUnitId]);

  useEffect(() => {
    if (!activeUnit) return;
    if (
      controlledSectionId &&
      activeUnit.sections.some((s) => s.id === controlledSectionId)
    ) {
      setSelectedSectionId(controlledSectionId);
    } else if (!activeUnit.sections.some((s) => s.id === selectedSectionId)) {
      setSelectedSectionId(activeUnit.sections[0]?.id || '');
    }
  }, [activeUnit, controlledSectionId, selectedSectionId]);

  const activeSection = useMemo(() => {
    if (!activeUnit) return null;
    return (
      activeUnit.sections.find((s) => s.id === selectedSectionId) ||
      activeUnit.sections[0] ||
      null
    );
  }, [activeUnit, selectedSectionId]);

  // Unit identity editor state
  const [showUnitMetaEditor, setShowUnitMetaEditor] = useState(false);
  const [unitTitleInput, setUnitTitleInput] = useState('');
  const [unitShortTitleInput, setUnitShortTitleInput] = useState('');
  const [unitDescInput, setUnitDescInput] = useState('');
  const [unitExternalUrlInput, setUnitExternalUrlInput] = useState('');

  // Create new custom section state
  const [showNewSectionForm, setShowNewSectionForm] = useState(false);
  const [newSecLabel, setNewSecLabel] = useState('');
  const [newSecTitle, setNewSecTitle] = useState('');
  const [newSecSubtitle, setNewSecSubtitle] = useState('');
  const [newSecMode, setNewSecMode] = useState<'table' | 'org'>('table');
  const [newSecColumnsText, setNewSecColumnsText] = useState(
    'No, Nama Data / Lembaga, Kecamatan, Keterangan'
  );

  // Active section metadata + table editor state
  const [editSectionLabel, setEditSectionLabel] = useState('');
  const [editSectionTitle, setEditSectionTitle] = useState('');
  const [editSectionSubtitle, setEditSectionSubtitle] = useState('');
  const [editUpdatedAtLabel, setEditUpdatedAtLabel] = useState('');
  const [editMetrics, setEditMetrics] = useState<InfoMetric[]>([]);
  const [autoSyncMetricCount, setAutoSyncMetricCount] = useState(true);
  const [editColumns, setEditColumns] = useState<string[]>([]);
  const [editRows, setEditRows] = useState<string[][]>([]);
  const [editFootnote, setEditFootnote] = useState<string>('');
  const [isOrgMode, setIsOrgMode] = useState<boolean>(false);
  const [newColName, setNewColName] = useState('');
  const [showEditorGrid, setShowEditorGrid] = useState<boolean>(!compact);
  const [confirmDeleteCustom, setConfirmDeleteCustom] = useState(false);

  const [pendingImport, setPendingImport] = useState<ParsedExcelSectionResult | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!activeUnit) return;
    setUnitTitleInput(activeUnit.title);
    setUnitShortTitleInput(activeUnit.shortTitle);
    setUnitDescInput(activeUnit.description);
    setUnitExternalUrlInput(activeUnit.externalUrl || '');
  }, [activeUnit?.id, activeUnit?.title, activeUnit?.shortTitle, activeUnit?.description, activeUnit?.externalUrl]);

  useEffect(() => {
    if (!activeSection) return;
    const formatted = formatSectionRowsForEdit(activeSection);
    setEditSectionLabel(activeSection.label);
    setEditSectionTitle(activeSection.title);
    setEditSectionSubtitle(activeSection.subtitle || '');
    setEditUpdatedAtLabel(activeSection.updatedAt || '');
    setEditMetrics(activeSection.metrics ? activeSection.metrics.map((m) => ({ ...m })) : []);
    setEditColumns(formatted.columns);
    setEditRows(formatted.rows);
    setEditFootnote(activeSection.footnote || '');
    setIsOrgMode(formatted.isOrgMode);
    setPendingImport(null);
    setConfirmDeleteCustom(false);
  }, [
    activeUnit?.id,
    activeSection?.id,
    activeSection?.updatedAt,
    activeSection?.rows?.length,
    activeSection?.title,
    activeSection?.label,
  ]);

  if (!user || authorizedUnits.length === 0 || !activeUnit || !activeSection) {
    return null;
  }

  const baseUnitDef = INFORMASI_UNITS.find((u) => u.id === activeUnit.id);
  const isBuiltInSection = Boolean(
    baseUnitDef?.sections.some((s) => s.id === activeSection.id)
  );
  const hasCloudOverride = cloudInfoSections.some(
    (c) => c.seksiUnitId === activeUnit.seksiUnitId && c.sectionId === activeSection.id
  );
  const hasUnitConfigOverride = cloudInfoUnitConfigs.some(
    (c) => c.infoUnitId === activeUnit.id
  );

  const actorName = isAdmin
    ? 'Super Admin Kemenag Mura'
    : myVerifiedEmployee?.fullName ||
      `Operator ${assignedUnitTitle || activeUnit.shortTitle}`;

  const handleSaveUnitMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitTitleInput.trim() || !unitShortTitleInput.trim()) {
      setErrorMsg('Judul utama unit dan nama pendek tab wajib diisi.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setFeedback('');
    try {
      await saveInfoUnitConfig({
        seksiUnitId: activeUnit.seksiUnitId as SeksiUnitId,
        infoUnitId: activeUnit.id,
        title: unitTitleInput.trim(),
        shortTitle: unitShortTitleInput.trim(),
        description: unitDescInput.trim(),
        externalUrl: unitExternalUrlInput.trim(),
        updatedByName: actorName,
      });
      setShowUnitMetaEditor(false);
      setFeedback(`Identitas satuan kerja "${unitShortTitleInput.trim()}" berhasil disimpan ke database.`);
    } catch (err) {
      setErrorMsg(formatErrorMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResetUnitMeta = async () => {
    setBusy(true);
    setErrorMsg('');
    setFeedback('');
    try {
      await resetInfoUnitConfig(activeUnit.id);
      setFeedback(`Identitas unit "${activeUnit.shortTitle}" dikembalikan ke bawaan portal.`);
    } catch (err) {
      setErrorMsg(formatErrorMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateNewSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSecLabel.trim() || !newSecTitle.trim()) {
      setErrorMsg('Label tab dan judul seksi baru wajib diisi.');
      return;
    }

    const baseSlug = slugifySectionId(newSecLabel) || 'data-baru';
    const existingIds = new Set(activeUnit.sections.map((s) => s.id));
    let nextId = baseSlug;
    if (existingIds.has(nextId)) {
      nextId = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;
    }

    const parsedCols =
      newSecMode === 'org'
        ? ORG_COLUMNS_FALLBACK
        : newSecColumnsText
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean)
            .slice(0, 20);
    const cols = parsedCols.length > 0 ? parsedCols : ['No', 'Uraian', 'Keterangan'];

    const sampleRow =
      newSecMode === 'org'
        ? ['1', 'Koordinator Seksi', 'Nama Pejabat', 'koordinator', activeUnit.shortTitle, '-']
        : cols.map((col, idx) => (idx === 0 ? '1' : `Contoh ${col}`));

    const defaultMetrics: InfoMetric[] = [
      { label: 'Total Data', value: '1 Data', note: newSecLabel.trim() },
    ];

    setBusy(true);
    setErrorMsg('');
    setFeedback('');
    try {
      await saveInfoSectionData({
        seksiUnitId: activeUnit.seksiUnitId as SeksiUnitId,
        infoUnitId: activeUnit.id,
        sectionId: nextId,
        sectionLabel: newSecLabel.trim(),
        title: newSecTitle.trim(),
        subtitle: newSecSubtitle.trim() || `Basis data ${newSecLabel.trim()} pada ${activeUnit.shortTitle}.`,
        columns: cols,
        rows: [sampleRow],
        metrics: defaultMetrics,
        orgNodes: newSecMode === 'org' ? rowsToOrgNodes(cols, [sampleRow]) : [],
        updatedByName: actorName,
      });

      setSelectedSectionId(nextId);
      setShowNewSectionForm(false);
      setShowEditorGrid(true);
      setNewSecLabel('');
      setNewSecTitle('');
      setNewSecSubtitle('');
      setFeedback(
        `Seksi data baru "${newSecLabel.trim()}" berhasil ditambahkan ke ${activeUnit.shortTitle}.`
      );
    } catch (err) {
      setErrorMsg(formatErrorMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg('');
    setFeedback('');
    try {
      const parsed = await parseExcelFileForSection(file, activeSection);
      setPendingImport(parsed);
      setShowEditorGrid(true);
    } catch (err) {
      setErrorMsg(formatErrorMsg(err));
    }
  };

  const buildMetricsForSave = (rowCount: number): InfoMetric[] => {
    const cleaned = editMetrics
      .filter((m) => m.label.trim() && m.value.trim())
      .slice(0, 6)
      .map((m) => ({
        label: m.label.trim(),
        value: m.value.trim(),
        ...(m.note?.trim() ? { note: m.note.trim() } : {}),
      }));
    if (autoSyncMetricCount && cleaned.length > 0) {
      cleaned[0] = {
        ...cleaned[0],
        value: `${rowCount} Data`,
      };
    }
    return cleaned;
  };

  const handleApplyAndSaveImport = async (saveNow: boolean) => {
    if (!pendingImport) return;
    setEditColumns(pendingImport.columns);
    setEditRows(pendingImport.rows);

    if (!saveNow) {
      setPendingImport(null);
      setFeedback(
        `Berhasil memuat ${pendingImport.rows.length} baris dari sheet "${pendingImport.sheetName}" ke editor. Silakan periksa lalu klik Simpan ke Portal.`
      );
      return;
    }

    setBusy(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const updatedMetrics = buildMetricsForSave(pendingImport.rows.length);

      await saveInfoSectionData({
        seksiUnitId: activeUnit.seksiUnitId as SeksiUnitId,
        infoUnitId: activeUnit.id,
        sectionId: activeSection.id,
        sectionLabel: editSectionLabel.trim() || activeSection.label,
        title: editSectionTitle.trim() || activeSection.title,
        subtitle: editSectionSubtitle.trim(),
        updatedAtLabel: editUpdatedAtLabel.trim() || undefined,
        columns: pendingImport.columns,
        rows: pendingImport.rows,
        metrics: updatedMetrics,
        orgNodes: isOrgMode
          ? pendingImport.orgNodes || rowsToOrgNodes(pendingImport.columns, pendingImport.rows)
          : [],
        footnote: editFootnote,
        updatedByName: actorName,
      });

      setPendingImport(null);
      setFeedback(
        `Impor Excel berhasil! ${pendingImport.rows.length} baris untuk "${activeUnit.shortTitle} → ${editSectionLabel || activeSection.label}" telah disimpan dan langsung tampil di Menu Informasi.`
      );
    } catch (err) {
      setErrorMsg(formatErrorMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveManual = async () => {
    if (!editSectionLabel.trim() || !editSectionTitle.trim()) {
      setErrorMsg('Label tab seksi dan judul seksi wajib diisi.');
      return;
    }
    const cleanCols = editColumns.map((c) => c.trim()).filter(Boolean);
    if (cleanCols.length === 0) {
      setErrorMsg('Minimal harus terdapat 1 kolom tabel.');
      return;
    }

    setBusy(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const cleanRows = editRows
        .map((r) => cleanCols.map((_, ci) => r[ci] ?? ''))
        .filter((r) => r.some((cell) => cell.trim().length > 0));
      const updatedMetrics = buildMetricsForSave(cleanRows.length);

      await saveInfoSectionData({
        seksiUnitId: activeUnit.seksiUnitId as SeksiUnitId,
        infoUnitId: activeUnit.id,
        sectionId: activeSection.id,
        sectionLabel: editSectionLabel.trim(),
        title: editSectionTitle.trim(),
        subtitle: editSectionSubtitle.trim(),
        updatedAtLabel: editUpdatedAtLabel.trim() || undefined,
        columns: cleanCols,
        rows: cleanRows,
        metrics: updatedMetrics,
        orgNodes: isOrgMode ? rowsToOrgNodes(cleanCols, cleanRows) : [],
        footnote: editFootnote,
        updatedByName: actorName,
      });

      setFeedback(
        `Perubahan lengkap data "${activeUnit.shortTitle} → ${editSectionLabel.trim()}" berhasil disimpan ke portal.`
      );
    } catch (err) {
      setErrorMsg(formatErrorMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResetOrDeleteSection = async () => {
    setBusy(true);
    setErrorMsg('');
    setFeedback('');
    try {
      await resetInfoSectionData(activeUnit.seksiUnitId as SeksiUnitId, activeSection.id);
      setPendingImport(null);
      setConfirmDeleteCustom(false);
      if (!isBuiltInSection) {
        setSelectedSectionId(activeUnit.sections[0]?.id || '');
        setFeedback(`Seksi kustom "${activeSection.label}" berhasil dihapus dari database.`);
      } else {
        setFeedback(
          `Data "${activeUnit.shortTitle} → ${activeSection.label}" dikembalikan ke data bawaan portal.`
        );
      }
    } catch (err) {
      setErrorMsg(formatErrorMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddRow = () => {
    const nextIdx = String(editRows.length + 1);
    const blankRow = editColumns.map((_, i) => (i === 0 ? nextIdx : ''));
    setEditRows((prev) => [...prev, blankRow]);
    setShowEditorGrid(true);
  };

  const handleCellChange = (rIdx: number, cIdx: number, val: string) => {
    setEditRows((prev) =>
      prev.map((row, ri) =>
        ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? val : cell)) : row
      )
    );
  };

  const handleRemoveRow = (rIdx: number) => {
    setEditRows((prev) => prev.filter((_, ri) => ri !== rIdx));
  };

  const handleRenameColumn = (colIdx: number, nextVal: string) => {
    setEditColumns((prev) => prev.map((c, idx) => (idx === colIdx ? nextVal : c)));
  };

  const handleAddColumn = () => {
    const label = newColName.trim();
    if (!label || editColumns.length >= 20) return;
    setEditColumns((prev) => [...prev, label]);
    setEditRows((prev) => prev.map((r) => [...r, '']));
    setNewColName('');
  };

  const handleRemoveColumn = (colIdx: number) => {
    if (editColumns.length <= 1) return;
    setEditColumns((prev) => prev.filter((_, idx) => idx !== colIdx));
    setEditRows((prev) => prev.map((r) => r.filter((_, idx) => idx !== colIdx)));
  };

  const handleAddMetricCard = () => {
    if (editMetrics.length >= 6) return;
    setEditMetrics((prev) => [
      ...prev,
      { label: 'Ringkasan Baru', value: '0', note: '' },
    ]);
  };

  const handleUpdateMetricCard = (mIdx: number, patch: Partial<InfoMetric>) => {
    setEditMetrics((prev) => prev.map((m, idx) => (idx === mIdx ? { ...m, ...patch } : m)));
  };

  const handleRemoveMetricCard = (mIdx: number) => {
    setEditMetrics((prev) => prev.filter((_, idx) => idx !== mIdx));
  };

  return (
    <div className="rounded-2xl border border-teal-300 dark:border-teal-800 bg-teal-50/40 dark:bg-slate-900/90 p-4 sm:p-6 space-y-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-teal-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-widest text-teal-800 dark:text-teal-300">
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>
              {isAdmin
                ? 'Pengelola Menu Informasi & Basis Data (Super Admin · Semua Seksi)'
                : `Pengelola Menu Informasi — Kewenangan ${activeUnit.shortTitle}`}
            </span>
          </div>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
            Input Data Langsung, Kelola Seksi, Ekspor &amp; Impor Excel — {activeUnit.shortTitle}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Kelola identitas unit, tambah seksi baru, atur kartu statistik KPI, kolom tabel, baris data
            untuk <strong>{activeSection.label}</strong>, atau unggah Excel (.xlsx / .csv).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowUnitMetaEditor((p) => !p);
              setShowNewSectionForm(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-950 text-xs font-bold text-indigo-800 dark:text-indigo-300 hover:bg-indigo-50"
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>{showUnitMetaEditor ? 'Tutup Info Unit' : 'Edit Info Satker'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowNewSectionForm((p) => !p);
              setShowUnitMetaEditor(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>{showNewSectionForm ? 'Tutup Form Seksi' : 'Tambah Seksi Data Baru'}</span>
          </button>

          {activeUnit.externalUrl && (
            <a
              href={activeUnit.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-600/40 bg-white dark:bg-slate-950 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-slate-800 transition-colors"
            >
              <span>Buka Portal</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={() => exportUnitWorkbookToExcel(activeUnit)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-teal-700/40 bg-white dark:bg-slate-950 text-xs font-bold text-teal-900 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor Semua ({activeUnit.shortTitle})</span>
          </button>
        </div>
      </div>

      {/* Collapsible Unit Identity Form */}
      {showUnitMetaEditor && (
        <form
          onSubmit={(e) => void handleSaveUnitMeta(e)}
          className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-950 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-900 dark:text-indigo-300 flex items-center gap-1.5">
              <Settings2 className="w-3.5 h-3.5" />
              <span>Edit Identitas Satker Menu Informasi ({activeUnit.shortTitle})</span>
            </h4>
            {hasUnitConfigOverride && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResetUnitMeta()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-300 text-amber-800 text-[11px] font-bold"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Info Bawaan</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Judul Utama Halaman Unit *
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={unitTitleInput}
                onChange={(e) => setUnitTitleInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Nama Pendek Tombol Tab *
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={unitShortTitleInput}
                onChange={(e) => setUnitShortTitleInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Deskripsi / Ringkasan Unit *
              </label>
              <textarea
                rows={2}
                required
                maxLength={500}
                value={unitDescInput}
                onChange={(e) => setUnitDescInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Tautan Portal Eksternal (Opsional, harus https://...)
              </label>
              <input
                type="url"
                maxLength={300}
                value={unitExternalUrlInput}
                onChange={(e) => setUnitExternalUrlInput(e.target.value)}
                placeholder="https://sipendismura.my.id"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowUnitMetaEditor(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan Info Satker</span>
            </button>
          </div>
        </form>
      )}

      {/* Collapsible New Custom Section Form */}
      {showNewSectionForm && (
        <form
          onSubmit={(e) => void handleCreateNewSection(e)}
          className="rounded-xl border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-950 p-4 space-y-3"
        >
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
            <FolderPlus className="w-3.5 h-3.5" />
            <span>Tambah Seksi / Tab Data Baru di {activeUnit.shortTitle}</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Label Tab Seksi *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={newSecLabel}
                onChange={(e) => setNewSecLabel(e.target.value)}
                placeholder="Contoh: Data Pondok Pesantren"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Mode Tampilan
              </label>
              <select
                value={newSecMode}
                onChange={(e) => setNewSecMode(e.target.value as 'table' | 'org')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
              >
                <option value="table">Tabel Data (Impor Excel / Input Manual)</option>
                <option value="org">Bagan Struktur Organisasi</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Judul Lengkap Seksi Data *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={newSecTitle}
                onChange={(e) => setNewSecTitle(e.target.value)}
                placeholder="Contoh: Direktori Pondok Pesantren & Lembaga Keagamaan Kab. Murung Raya"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Subjudul / Keterangan Seksi
              </label>
              <input
                type="text"
                maxLength={400}
                value={newSecSubtitle}
                onChange={(e) => setNewSecSubtitle(e.target.value)}
                placeholder="Ringkasan cakupan dan sumber data seksi baru..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            {newSecMode === 'table' && (
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Kolom Tabel Awal (pisahkan dengan koma)
                </label>
                <input
                  type="text"
                  value={newSecColumnsText}
                  onChange={(e) => setNewSecColumnsText(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewSectionForm(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{busy ? 'Membuat...' : 'Buat Seksi Data'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Unit & Section Selectors (when not locked by parent view) */}
      {!controlledUnitId && (
        <div className="space-y-3">
          {authorizedUnits.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {authorizedUnits.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setSelectedUnitId(u.id)}
                  className={`menu-expand-btn px-3.5 py-2 rounded-xl text-xs font-bold ${
                    u.id === activeUnit.id
                      ? 'bg-teal-700 text-white shadow-xs'
                      : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-teal-500 hover:bg-teal-50/70'
                  }`}
                >
                  <span className="menu-expand-label">{u.shortTitle}</span>
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {activeUnit.sections.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setSelectedSectionId(sec.id)}
                className={`menu-expand-btn px-3.5 py-2 rounded-xl text-xs font-bold border ${
                  sec.id === activeSection.id
                    ? 'border-emerald-700 bg-emerald-700 text-white shadow-xs'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-emerald-500 hover:bg-emerald-50/60'
                }`}
              >
                <span className="menu-expand-label">{sec.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Excel Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => downloadTemplateForSection(activeUnit, activeSection)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
            <span>Unduh Template Excel</span>
          </button>

          <button
            type="button"
            onClick={() => exportSectionToExcel(activeUnit, activeSection)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor Excel (.xlsx)</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => void handleExcelFileChange(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-bold transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Impor dari Excel (.xlsx)</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowEditorGrid((prev) => !prev)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {showEditorGrid ? 'Tutup Form Editor' : 'Buka Form & Editor Data'}
          </button>

          {!isBuiltInSection ? (
            confirmDeleteCustom ? (
              <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-300 px-2.5 py-1 rounded-lg">
                <span className="text-[11px] font-bold text-rose-800">Hapus seksi ini?</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleResetOrDeleteSection()}
                  className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-bold"
                >
                  Hapus
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteCustom(false)}
                  className="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteCustom(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 text-xs font-bold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Seksi Kustom</span>
              </button>
            )
          ) : (
            hasCloudOverride && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResetOrDeleteSection()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100 transition-colors disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Bawaan</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Feedback & Error Banners */}
      {feedback && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-4 py-3 text-xs font-semibold text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback('')}
            className="font-bold hover:underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words [overflow-wrap:anywhere]">{errorMsg}</span>
        </div>
      )}

      {/* Pending Excel Import Preview */}
      {pendingImport && (
        <div className="rounded-xl border-2 border-teal-500 bg-white dark:bg-slate-950 p-4 space-y-4 shadow-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                Pratinjau Impor File Excel
              </p>
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Sheet &ldquo;{pendingImport.sheetName}&rdquo; · {pendingImport.rows.length} baris &times;{' '}
                {pendingImport.columns.length} kolom
              </h4>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApplyAndSaveImport(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{busy ? 'Menyimpan...' : 'Terapkan & Simpan ke Portal'}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApplyAndSaveImport(false)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Muat ke Editor Saja
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingImport(null)}
                className="px-3 py-2 rounded-lg text-xs font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                Batal
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-900">
                  {pendingImport.columns.map((col, ci) => (
                    <th
                      key={`imp-col-${ci}`}
                      className="px-3 py-2 font-bold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-800 whitespace-nowrap"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {pendingImport.rows.slice(0, 5).map((row, ri) => (
                  <tr key={`imp-row-${ri}`}>
                    {row.map((cell, ci) => (
                      <td
                        key={`imp-cell-${ri}-${ci}`}
                        className="px-3 py-2 text-slate-700 dark:text-slate-300"
                      >
                        {cell || '-'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pendingImport.rows.length > 5 && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Menampilkan 5 baris pertama dari total {pendingImport.rows.length} baris yang akan diimpor.
            </p>
          )}
        </div>
      )}

      {/* Full Form & Data Editor */}
      {showEditorGrid && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Pengelolaan Lengkap Seksi: {editSectionLabel || activeSection.label} ({editRows.length} Baris)
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Semua elemen yang tampil pada halaman informasi seksi (judul, kartu ringkasan KPI,
                kolom &amp; baris tabel/organisasi, serta catatan kaki) dapat diubah dan disimpan di sini.
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveManual()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{busy ? 'Menyimpan...' : 'Simpan Semua ke Database'}</span>
            </button>
          </div>

          {/* 1. Section Header Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Label Tab Seksi *
              </label>
              <input
                type="text"
                maxLength={100}
                value={editSectionLabel}
                onChange={(e) => setEditSectionLabel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Label Pembaruan / Periode
              </label>
              <input
                type="text"
                maxLength={80}
                value={editUpdatedAtLabel}
                onChange={(e) => setEditUpdatedAtLabel(e.target.value)}
                placeholder="Misal: Diperbarui · 2026"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Mode Tampilan Data
              </label>
              <select
                value={isOrgMode ? 'org' : 'table'}
                onChange={(e) => setIsOrgMode(e.target.value === 'org')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
              >
                <option value="table">Tabel Data Publik</option>
                <option value="org">Bagan Struktur Organisasi</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Judul Lengkap Seksi Data *
              </label>
              <input
                type="text"
                maxLength={200}
                value={editSectionTitle}
                onChange={(e) => setEditSectionTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Subjudul / Penjelasan Seksi
              </label>
              <textarea
                rows={2}
                maxLength={400}
                value={editSectionSubtitle}
                onChange={(e) => setEditSectionSubtitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          {/* 2. Summary KPI Metrics Editor */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                  Kartu Statistik / Metrik Ringkasan ({editMetrics.length}/6)
                </p>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSyncMetricCount}
                    onChange={(e) => setAutoSyncMetricCount(e.target.checked)}
                  />
                  <span>Otomatis sinkronkan nilai Kartu #1 dengan jumlah baris saat disimpan</span>
                </label>
              </div>
              <button
                type="button"
                disabled={editMetrics.length >= 6}
                onClick={handleAddMetricCard}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white dark:bg-slate-950 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Kartu Metrik</span>
              </button>
            </div>

            {editMetrics.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {editMetrics.map((m, mIdx) => (
                  <div
                    key={mIdx}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-extrabold uppercase text-emerald-700 dark:text-emerald-400">
                        Kartu #{mIdx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveMetricCard(mIdx)}
                        title="Hapus kartu metrik"
                        className="p-1 rounded text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <input
                      type="text"
                      maxLength={80}
                      value={m.label}
                      onChange={(e) => handleUpdateMetricCard(mIdx, { label: e.target.value })}
                      placeholder="Label (mis: Total ASN)"
                      className="w-full px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 font-semibold"
                    />
                    <input
                      type="text"
                      maxLength={80}
                      value={m.value}
                      onChange={(e) => handleUpdateMetricCard(mIdx, { value: e.target.value })}
                      placeholder="Nilai (mis: 142 Pegawai)"
                      className="w-full px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 font-mono-tabular font-bold"
                    />
                    <input
                      type="text"
                      maxLength={140}
                      value={m.note || ''}
                      onChange={(e) => handleUpdateMetricCard(mIdx, { note: e.target.value })}
                      placeholder="Catatan singkat (opsional)"
                      className="w-full px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. Column Schema Manager (Non-Org or Custom Table Columns) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Columns3 className="w-3.5 h-3.5 text-teal-700" />
                <span>Kelola Kolom Tabel ({editColumns.length} Kolom)</span>
              </p>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={80}
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  placeholder="Nama kolom baru..."
                  className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="button"
                  disabled={!newColName.trim() || editColumns.length >= 20}
                  onClick={handleAddColumn}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white text-[11px] font-bold"
                >
                  <Plus className="w-3 h-3" />
                  <span>Tambah Kolom</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {editColumns.map((col, cIdx) => (
                <div
                  key={`col-chip-${cIdx}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-1"
                >
                  <input
                    type="text"
                    maxLength={80}
                    value={col}
                    onChange={(e) => handleRenameColumn(cIdx, e.target.value)}
                    className="w-28 sm:w-36 px-2 py-0.5 text-[11px] font-semibold bg-transparent focus:outline-none"
                  />
                  {editColumns.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveColumn(cIdx)}
                      title="Hapus kolom ini"
                      className="p-1 rounded text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* 4. Data Grid Rows */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Isi Baris Data ({editRows.length} Baris)
                </h5>
                {isOrgMode && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Mode Bagan Organisasi: kolom Level isi dengan{' '}
                    <code>pimpinan</code>, <code>koordinator</code>, atau <code>pelaksana</code>.
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={handleAddRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-700/40 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Baris</span>
              </button>
            </div>

            <div className="overflow-x-auto max-h-[380px] overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-900">
                  <tr>
                    {editColumns.map((col, ci) => (
                      <th
                        key={`ed-col-${ci}`}
                        className="px-2.5 py-2 font-bold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-800 whitespace-nowrap"
                      >
                        {col}
                      </th>
                    ))}
                    <th className="px-2.5 py-2 font-bold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-800 text-center w-14">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {editRows.map((row, rIdx) => (
                    <tr key={`ed-row-${rIdx}`}>
                      {editColumns.map((_, cIdx) => (
                        <td key={`ed-cell-${rIdx}-${cIdx}`} className="p-1.5">
                          <input
                            type="text"
                            value={row[cIdx] ?? ''}
                            onChange={(e) => handleCellChange(rIdx, cIdx, e.target.value)}
                            className={`w-full px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500 ${
                              cIdx === 0 ? 'w-14 font-mono-tabular' : 'min-w-[130px]'
                            }`}
                          />
                        </td>
                      ))}
                      <td className="p-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(rIdx)}
                          title="Hapus baris"
                          className="p-1.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 5. Footnote */}
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
              Catatan Kaki / Sumber Data (Opsional)
            </label>
            <input
              type="text"
              maxLength={400}
              value={editFootnote}
              onChange={(e) => setEditFootnote(e.target.value)}
              placeholder="Contoh: Sumber data resmi Seksi Bimas Islam Kankemenag Murung Raya."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-teal-500"
            />
          </div>
        </div>
      )}
    </div>
  );
}
