import { useMemo, useState } from 'react';
import { Building2, ChevronRight, Info, MoveHorizontal, UserCheck, Users, X } from 'lucide-react';
import type { OrgStructureItemRecord } from '@/src/firebase';
import { KemenagEmblem } from '@/src/components/KemenagEmblem';
import { SafeImage } from '@/src/components/SafeImage';

interface OrgTreeNode {
  item: OrgStructureItemRecord;
  children: OrgTreeNode[];
}

function isKasubbagTuNode(item: OrgStructureItemRecord): boolean {
  if (item.id === 'org-kasubbag-tu') return true;
  const text = `${item.positionTitle} ${item.unitName}`.toLowerCase();
  return (
    text.includes('kasubbag') ||
    text.includes('sub bagian tata usaha') ||
    text.includes('subbagian tata usaha') ||
    text.includes('subbag tu') ||
    text.includes('tata usaha')
  );
}

function buildOrgTrees(items: OrgStructureItemRecord[]): {
  roots: OrgTreeNode[];
  byId: Map<string, OrgStructureItemRecord>;
} {
  const sorted = [...items].sort((a, b) => a.orderIndex - b.orderIndex);
  const byId = new Map<string, OrgStructureItemRecord>();
  const nodeMap = new Map<string, OrgTreeNode>();

  for (const item of sorted) {
    byId.set(item.id, item);
    nodeMap.set(item.id, { item, children: [] });
  }

  const roots: OrgTreeNode[] = [];
  for (const item of sorted) {
    const node = nodeMap.get(item.id)!;
    const parentId = (item.parentId || '').trim();
    if (parentId && parentId !== item.id && nodeMap.has(parentId)) {
      nodeMap.get(parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  // Prioritize 'pimpinan' roots first
  roots.sort((a, b) => {
    const aLead = a.item.level === 'pimpinan' ? 0 : 1;
    const bLead = b.item.level === 'pimpinan' ? 0 : 1;
    if (aLead !== bLead) return aLead - bLead;
    return a.item.orderIndex - b.item.orderIndex;
  });

  return { roots, byId };
}

function OfficialChartCard({
  item,
  size = 'md',
  onSelect,
}: {
  item: OrgStructureItemRecord;
  size?: 'lg' | 'md' | 'sm';
  onSelect: (item: OrgStructureItemRecord) => void;
}) {
  const isLg = size === 'lg';
  const isSm = size === 'sm';

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      aria-label={`Lihat detail ${item.positionTitle} — ${item.officialName}`}
      className={`group relative flex flex-col items-center text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-emerald-900 rounded-xl transition-transform duration-200 hover:-translate-y-1 ${
        isLg ? 'w-[228px]' : isSm ? 'w-[172px]' : 'w-[190px]'
      }`}
    >
      {/* Badge Jabatan (Bronze/Olive Gold Plaque di atas foto) */}
      <div
        className={`relative z-10 px-3 py-1 rounded-md bg-gradient-to-b from-amber-700 to-amber-900 border border-amber-400/75 shadow-md text-white font-extrabold uppercase tracking-wide leading-tight ${
          isLg
            ? 'text-xs min-w-[126px] max-w-[228px]'
            : isSm
            ? 'text-[9.5px] min-w-[120px] max-w-[172px]'
            : 'text-[10px] min-w-[132px] max-w-[190px]'
        }`}
      >
        <span className="line-clamp-2">{item.positionTitle}</span>
      </div>

      {/* Bingkai Foto Resmi Berpinggiran Putih */}
      <div
        className={`relative -mt-0.5 bg-gradient-to-b from-emerald-50 via-white to-slate-100 border-[3px] border-white shadow-[0_10px_24px_rgba(2,44,34,0.45)] overflow-hidden flex items-center justify-center ${
          isLg
            ? 'w-[146px] h-[154px]'
            : isSm
            ? 'w-[96px] h-[104px]'
            : 'w-[116px] h-[124px]'
        }`}
      >
        {item.photoUrl ? (
          <SafeImage
            src={item.photoUrl}
            alt={`Foto ${item.officialName}`}
            className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-emerald-100/90 to-emerald-50 text-emerald-800/75 px-2">
            <div
              className={`rounded-full bg-emerald-800/12 border border-emerald-700/20 flex items-center justify-center ${
                isLg ? 'w-16 h-16' : isSm ? 'w-11 h-11' : 'w-13 h-13'
              }`}
            >
              {item.level === 'koordinator' ? (
                <Building2 className={isLg ? 'w-8 h-8' : 'w-6 h-6'} />
              ) : (
                <UserCheck className={isLg ? 'w-8 h-8' : 'w-6 h-6'} />
              )}
            </div>
            <span className="mt-1.5 text-[9px] font-bold uppercase tracking-wider text-emerald-900/60">
              {item.level === 'pimpinan'
                ? 'Pimpinan'
                : item.level === 'eselon_iv'
                ? 'Pejabat Struktural'
                : item.level === 'koordinator'
                ? 'Unit Pelaksana'
                : 'Pelaksana'}
            </span>
          </div>
        )}
      </div>

      {/* Pita Nama & NIP Kuning Emas (Tumpang tindih lembut di dasar foto) */}
      <div
        className={`relative z-10 -mt-2.5 w-full rounded-xs bg-gradient-to-b from-amber-300 via-yellow-300 to-amber-400 border border-amber-200 shadow-[4px_4px_0_rgba(146,64,14,0.85)] px-2.5 transition-colors group-hover:from-amber-200 group-hover:to-amber-300 ${
          isLg ? 'py-2' : isSm ? 'py-1.5' : 'py-1.5'
        }`}
      >
        <p
          className={`font-extrabold text-slate-950 leading-tight ${
            isLg ? 'text-[13px]' : isSm ? 'text-[11px]' : 'text-[11.5px]'
          }`}
        >
          {item.officialName}
        </p>
        {item.nip ? (
          <p
            className={`font-mono-tabular italic font-semibold text-slate-900/90 mt-0.5 ${
              isLg ? 'text-[11px]' : 'text-[9.5px]'
            }`}
          >
            NIP. {item.nip}
          </p>
        ) : (
          <p
            className={`italic font-medium text-slate-800/85 mt-0.5 line-clamp-1 ${
              isLg ? 'text-[10.5px]' : 'text-[9.5px]'
            }`}
          >
            {item.unitName}
          </p>
        )}
      </div>
    </button>
  );
}

/**
 * Render bawahan langsung di bawah satu Seksi / Kasubbag dengan garis aliran putih yang jelas.
 * - Jika 1 bawahan: garis lurus vertikal langsung ke bawah kartu induk.
 * - Jika >1 bawahan: garis cabang vertikal-samping (tree trunk) rapi ke kanan sehingga kolom tetap ramping & jelas.
 */
function SubBranchTree({
  nodes,
  onSelect,
}: {
  nodes: OrgTreeNode[];
  onSelect: (item: OrgStructureItemRecord) => void;
}) {
  if (nodes.length === 0) return null;

  if (nodes.length === 1) {
    const only = nodes[0];
    return (
      <div className="flex flex-col items-center w-full">
        <div className="w-[3px] h-7 bg-white shadow-[0_0_6px_rgba(255,255,255,0.4)]" aria-hidden="true" />
        <OfficialChartCard item={only.item} size="sm" onSelect={onSelect} />
        <SubBranchTree nodes={only.children} onSelect={onSelect} />
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center w-full">
      <div className="w-[3px] h-6 bg-white shadow-[0_0_6px_rgba(255,255,255,0.4)]" aria-hidden="true" />
      <div className="relative pl-5 space-y-4">
        {nodes.map((child, idx) => {
          const isLast = idx === nodes.length - 1;
          return (
            <div key={child.item.id} className="relative flex flex-col items-start">
              {/* Garis vertikal trunk kiri */}
              <span
                aria-hidden="true"
                className={`absolute -left-5 top-0 w-[3px] bg-white ${
                  isLast ? 'h-14' : '-bottom-4'
                }`}
              />
              {/* Garis cabang horizontal ke kartu bawahan */}
              <span
                aria-hidden="true"
                className="absolute -left-5 top-14 w-5 h-[3px] bg-white"
              />
              <OfficialChartCard item={child.item} size="sm" onSelect={onSelect} />
              {child.children.length > 0 && (
                <div className="pl-2">
                  <SubBranchTree nodes={child.children} onSelect={onSelect} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Render satu root (Kepala Kantor) beserta cabang samping Kasubbag TU
 * dan deretan horizontal Seksi / Penyelenggara dengan garis aliran putih resmi.
 */
function OfficialRootFlow({
  root,
  onSelect,
}: {
  root: OrgTreeNode;
  onSelect: (item: OrgStructureItemRecord) => void;
}) {
  const tuNode = root.children.find((child) => isKasubbagTuNode(child.item)) || null;
  const mainChildren = tuNode
    ? root.children.filter((child) => child.item.id !== tuNode.item.id)
    : root.children;

  const hasMainChildren = mainChildren.length > 0;

  return (
    <div className="flex flex-col items-center w-full">
      {/* 1. Pimpinan / Kepala Kantor */}
      <OfficialChartCard item={root.item} size="lg" onSelect={onSelect} />

      {/* 2. Garis Utama Vertikal + Cabang Samping Kanan untuk Kasubbag TU */}
      {tuNode ? (
        <div className="relative w-full grid grid-cols-2">
          {/* Garis tulang punggung utama tepat di tengah (50%) */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-1/2 -translate-x-1/2 top-0 w-[3px] bg-white shadow-[0_0_6px_rgba(255,255,255,0.45)] ${
              hasMainChildren ? 'bottom-0' : 'h-8'
            }`}
          />
          {/* Kolom kiri sengaja kosong agar Kasubbag TU berada di cabang kanan persis seperti bagan resmi */}
          <div aria-hidden="true" />
          {/* Kolom kanan: dimulai tepat di 50% (tulang punggung tengah) */}
          <div className="relative flex flex-col items-center pt-14 pb-8 px-3">
            {/* Garis horizontal dari tulang punggung tengah (left-0) menuju pusat kolom kanan (w-1/2) */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-7 left-0 w-1/2 h-[3px] bg-white shadow-[0_0_6px_rgba(255,255,255,0.45)]"
            />
            {/* Garis siku vertikal turun tepat ke atas kartu Kasubbag TU */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-7 left-1/2 -translate-x-1/2 h-7 w-[3px] bg-white shadow-[0_0_6px_rgba(255,255,255,0.45)]"
            />
            <OfficialChartCard item={tuNode.item} size="md" onSelect={onSelect} />
            {tuNode.children.length > 0 && (
              <SubBranchTree nodes={tuNode.children} onSelect={onSelect} />
            )}
          </div>
        </div>
      ) : hasMainChildren ? (
        <div
          className="w-[3px] h-10 bg-white shadow-[0_0_6px_rgba(255,255,255,0.45)]"
          aria-hidden="true"
        />
      ) : null}

      {/* 3. Baris Utama Seksi & Penyelenggara dengan Horizontal Busbar + Vertical Drops */}
      {hasMainChildren && (
        <div className="w-full flex items-start justify-center">
          {mainChildren.map((child, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === mainChildren.length - 1;
            const hasSiblings = mainChildren.length > 1;

            return (
              <div key={child.item.id} className="flex-1 min-w-[205px] flex flex-col items-center">
                {/* Konektor Busbar Horizontal + Drop Vertikal (tanpa padding horizontal agar garis menyambung mulus) */}
                <div className="relative w-full h-9" aria-hidden="true">
                  {hasSiblings && !isFirst && (
                    <span className="absolute top-0 left-0 w-1/2 h-[3px] bg-white shadow-[0_0_6px_rgba(255,255,255,0.45)]" />
                  )}
                  {hasSiblings && !isLast && (
                    <span className="absolute top-0 left-1/2 w-1/2 h-[3px] bg-white shadow-[0_0_6px_rgba(255,255,255,0.45)]" />
                  )}
                  <span className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[3px] bg-white shadow-[0_0_6px_rgba(255,255,255,0.45)]" />
                </div>

                {/* Kartu Seksi / Penyelenggara + Bawahan Langsungnya */}
                <div className="px-2 w-full flex flex-col items-center">
                  <OfficialChartCard item={child.item} size="md" onSelect={onSelect} />
                  {child.children.length > 0 && (
                    <SubBranchTree nodes={child.children} onSelect={onSelect} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function PublicOrgStructureChart({
  items,
  orgChartNote,
}: {
  items: OrgStructureItemRecord[];
  orgChartNote?: string;
}) {
  const [selectedOfficial, setSelectedOfficial] = useState<OrgStructureItemRecord | null>(null);

  const { roots, byId } = useMemo(() => buildOrgTrees(items), [items]);

  const selectedParent = selectedOfficial?.parentId
    ? byId.get(selectedOfficial.parentId) || null
    : null;

  const selectedChildren = useMemo(() => {
    if (!selectedOfficial) return [];
    return items
      .filter((i) => i.parentId === selectedOfficial.id)
      .sort((a, b) => a.orderIndex - b.orderIndex);
  }, [items, selectedOfficial]);

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
        Data struktur organisasi belum tersedia.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Petunjuk Geser di Layar Kecil */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="inline-flex items-center gap-1.5 font-medium">
          <Info className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span>Klik foto atau nama pejabat pada bagan untuk melihat rincian tugas pokok &amp; fungsi.</span>
        </div>
        <div className="lg:hidden inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
          <MoveHorizontal className="w-3.5 h-3.5" />
          <span>Geser ke samping untuk melihat alur lengkap</span>
        </div>
      </div>

      {/* Kanvas Resmi Bagan Struktur Organisasi (Hijau Kemenag + Ornamen + Garis Aliran Putih) */}
      <div className="rounded-2xl overflow-hidden border-2 border-emerald-900 shadow-xl bg-gradient-to-b from-[#04783b] via-[#046635] to-[#034a27] relative">
        {/* Aksen Gelombang Hijau Muda di Bagian Atas (Selaras Poster Resmi) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 240"
          preserveAspectRatio="none"
          className="pointer-events-none absolute top-0 inset-x-0 w-full h-36 sm:h-44 opacity-90"
        >
          <path
            d="M0,175 C210,35 450,0 720,0 C990,0 1230,35 1440,175 L1440,0 L0,0 Z"
            fill="#65b32e"
            fillOpacity="0.45"
          />
          <path
            d="M0,120 C240,15 470,0 720,0 C970,0 1200,15 1440,120 L1440,0 L0,0 Z"
            fill="#84cc16"
            fillOpacity="0.32"
          />
        </svg>

        {/* Aksen Sulur Dayak Lembut di Sisi Kiri & Kanan */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-40 bg-[radial-gradient(circle_at_0%_55%,rgba(163,230,53,0.16),transparent_70%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-40 bg-[radial-gradient(circle_at_100%_55%,rgba(163,230,53,0.16),transparent_70%)]"
        />

        {/* Header Plakat Putih Melengkung + Logo Kemenag */}
        <div className="relative z-10 flex items-start justify-between px-4 sm:px-8 pt-4 sm:pt-5">
          <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl bg-white/10 backdrop-blur-xs border border-white/20 p-1.5 flex items-center justify-center shrink-0">
            <KemenagEmblem className="w-full h-full" />
          </div>

          <div className="-mt-4 sm:-mt-5 mx-2 bg-white text-center px-6 sm:px-14 py-3.5 sm:py-4 rounded-b-[28px] sm:rounded-b-[38px] shadow-[0_12px_28px_rgba(2,44,34,0.35)] border-x border-b border-emerald-100">
            <h3 className="text-base sm:text-2xl font-black tracking-wide text-emerald-800 uppercase leading-tight">
              STRUKTUR ORGANISASI
            </h3>
            <p className="text-[11px] sm:text-sm font-bold text-slate-800 tracking-wider uppercase mt-0.5">
              Kantor Kementerian Agama
            </p>
            <p className="text-[11px] sm:text-sm font-bold text-slate-800 tracking-wider uppercase">
              Kabupaten Murung Raya
            </p>
          </div>

          <div className="w-12 h-12 sm:w-16 sm:h-16 flex flex-col items-center justify-center text-right shrink-0">
            <span className="text-[10px] font-black uppercase tracking-widest text-amber-300 leading-none">
              PRIMA
            </span>
            <span className="text-[9px] font-semibold text-emerald-100/85 mt-1 leading-tight text-center">
              Kemenag Mura
            </span>
          </div>
        </div>

        {/* Area Bagan Garis Aliran Hierarkis (Scrollable horizontal pada layar sempit agar garis tetap 100% utuh) */}
        <div className="relative z-10 overflow-x-auto px-4 sm:px-8 pt-8 pb-10">
          <div className="min-w-[880px] max-w-[1160px] mx-auto space-y-12">
            {roots.map((root) => (
              <OfficialRootFlow key={root.item.id} root={root} onSelect={setSelectedOfficial} />
            ))}
          </div>
        </div>

        {/* Catatan Kaki Resmi di Dasar Kanvas */}
        <div className="relative z-10 border-t border-white/15 bg-emerald-950/45 px-5 sm:px-8 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-emerald-100/90">
          <div className="flex items-center gap-2">
            <Users className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>
              Total <strong className="text-white">{items.length}</strong> posisi pejabat &amp; unit
              aktif tersinkronisasi dari data resmi portal.
            </span>
          </div>
          <span className="text-emerald-200/80">
            Garis putih menunjukkan alur komando &amp; koordinasi struktural
          </span>
        </div>
      </div>

      {orgChartNote && (
        <p className="text-xs text-slate-600 italic bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5">
          {orgChartNote}
        </p>
      )}

      {/* Modal Detail Pejabat saat Kartu Bagan Diklik */}
      {selectedOfficial && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Detail Pejabat ${selectedOfficial.officialName}`}
          onClick={() => setSelectedOfficial(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl overflow-hidden bg-white border border-slate-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-emerald-950 text-white px-5 py-4 flex items-center justify-between gap-3 border-b-2 border-amber-400">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300 truncate">
                  {selectedOfficial.unitName}
                </p>
                <h4 className="text-sm sm:text-base font-extrabold text-white leading-snug mt-0.5">
                  {selectedOfficial.positionTitle}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOfficial(null)}
                aria-label="Tutup detail pejabat"
                className="w-8 h-8 rounded-lg bg-emerald-900 hover:bg-emerald-800 text-emerald-100 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-start gap-4">
                <div className="w-24 h-28 rounded-xl overflow-hidden border-2 border-emerald-200 bg-emerald-50 shrink-0 flex items-center justify-center">
                  {selectedOfficial.photoUrl ? (
                    <SafeImage
                      src={selectedOfficial.photoUrl}
                      alt={selectedOfficial.officialName}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <UserCheck className="w-10 h-10 text-emerald-700/70" />
                  )}
                </div>
                <div className="min-w-0 space-y-1.5">
                  <p className="text-lg font-extrabold text-slate-900 leading-tight">
                    {selectedOfficial.officialName}
                  </p>
                  {selectedOfficial.nip && (
                    <p className="text-xs font-mono-tabular font-semibold text-emerald-800">
                      NIP. {selectedOfficial.nip}
                    </p>
                  )}
                  <p className="text-xs text-slate-600">{selectedOfficial.unitName}</p>
                  {selectedParent && (
                    <p className="text-xs text-slate-600 pt-1">
                      <span className="font-bold text-slate-800">Atasan Langsung:</span>{' '}
                      {selectedParent.positionTitle} ({selectedParent.officialName})
                    </p>
                  )}
                </div>
              </div>

              {selectedOfficial.duties && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                    Tugas Pokok &amp; Fungsi
                  </p>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                    {selectedOfficial.duties}
                  </p>
                </div>
              )}

              {selectedChildren.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                    Unit / Jabatan di Bawah Koordinasi ({selectedChildren.length})
                  </p>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {selectedChildren.map((child) => (
                      <button
                        key={child.id}
                        type="button"
                        onClick={() => setSelectedOfficial(child)}
                        className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/50 flex items-center justify-between gap-2 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {child.positionTitle}
                          </p>
                          <p className="text-[11px] text-slate-600 truncate">
                            {child.officialName}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-emerald-700 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
