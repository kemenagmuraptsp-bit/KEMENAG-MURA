import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  Building2,
  Camera,
  CheckCircle2,
  Edit3,
  Film,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Loader2,
  Network,
  Newspaper,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuthRole } from '@/src/context/AuthRoleContext';
import { NewsManagerPanel } from '@/src/components/NewsManagerPanel';
import {
  GALLERY_ITEMS,
  OFFICE_INFO,
  OFFICIAL_NEWS_IMAGE_PRESETS,
  VIDEO_ITEMS,
} from '@/src/data/kemenagData';
import {
  DEFAULT_OFFICE_PROFILE,
  DEFAULT_ORG_STRUCTURE_ITEMS,
  deleteMediaCenterItem,
  deleteOrgStructureItem,
  resetPortalOfficeProfile,
  restoreBuiltInMediaCenterItem,
  restoreBuiltInOrgStructureItem,
  saveMediaCenterItem,
  saveOrgStructureItem,
  savePortalOfficeProfile,
  type MediaCenterType,
  type OrgStructureItemRecord,
  type OrgStructureLevel,
} from '@/src/firebase';

type WorkspaceTab = 'berita' | 'profil' | 'struktur' | 'media';

const ORG_LEVEL_OPTIONS: { value: OrgStructureLevel; label: string; badgeClass: string }[] = [
  {
    value: 'pimpinan',
    label: 'Pimpinan / Kepala Kantor',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-900/50 dark:text-emerald-200 dark:border-emerald-800',
  },
  {
    value: 'eselon_iv',
    label: 'Kasubbag TU / Kepala Seksi / Penyelenggara',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-900/50 dark:text-amber-200 dark:border-amber-800',
  },
  {
    value: 'koordinator',
    label: 'Kepala KUA / Madrasah / Koordinator',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-200 dark:bg-sky-900/50 dark:text-sky-200 dark:border-sky-800',
  },
  {
    value: 'staf',
    label: 'Jabatan Fungsional / Pelaksana',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
  },
];

const MEDIA_PHOTO_CATEGORIES = [
  'Upacara & ASN',
  'Keagamaan',
  'Madrasah',
  'Pelayanan PTSP',
  'KUA & Wakaf',
  'Humas & Kegiatan',
];

const MEDIA_VIDEO_CATEGORIES = [
  'Profil Layanan',
  'Moderasi',
  'Pendidikan',
  'Keagamaan',
  'Bimas & KUA',
  'Liputan Kegiatan',
];

function getTodayLabelId(): string {
  return new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function getOrgLevelMeta(level: OrgStructureLevel) {
  return ORG_LEVEL_OPTIONS.find((opt) => opt.value === level) ?? ORG_LEVEL_OPTIONS[3];
}

function getOrgLevelShortLabel(level: OrgStructureLevel): string {
  switch (level) {
    case 'pimpinan':
      return 'Pimpinan';
    case 'eselon_iv':
      return 'Eselon IV / Seksi';
    case 'koordinator':
      return 'KUA / Madrasah / Koordinator';
    case 'staf':
    default:
      return 'Fungsional / Pelaksana';
  }
}

function getSuggestedChildLevel(level: OrgStructureLevel): OrgStructureLevel {
  if (level === 'pimpinan') return 'eselon_iv';
  if (level === 'eselon_iv') return 'koordinator';
  return 'staf';
}

interface OrgTreeNode {
  item: OrgStructureItemRecord;
  children: OrgTreeNode[];
}

function buildOrgTree(items: OrgStructureItemRecord[]): OrgTreeNode[] {
  const byId = new Map<string, OrgStructureItemRecord>();
  for (const item of items) {
    byId.set(item.id, item);
  }

  const childrenMap = new Map<string, OrgStructureItemRecord[]>();
  const rootItems: OrgStructureItemRecord[] = [];

  for (const item of items) {
    const hasValidParent =
      Boolean(item.parentId) && item.parentId !== item.id && byId.has(item.parentId);
    if (hasValidParent) {
      const list = childrenMap.get(item.parentId) ?? [];
      list.push(item);
      childrenMap.set(item.parentId, list);
    } else {
      rootItems.push(item);
    }
  }

  const visited = new Set<string>();
  const buildNode = (item: OrgStructureItemRecord): OrgTreeNode => {
    visited.add(item.id);
    const rawChildren = childrenMap.get(item.id) ?? [];
    const childNodes: OrgTreeNode[] = [];
    for (const child of rawChildren) {
      if (!visited.has(child.id)) {
        childNodes.push(buildNode(child));
      }
    }
    return { item, children: childNodes };
  };

  const roots = rootItems.filter((item) => !visited.has(item.id)).map((item) => buildNode(item));

  for (const item of items) {
    if (!visited.has(item.id)) {
      roots.push(buildNode(item));
    }
  }

  return roots;
}

const MAX_ORG_PHOTO_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_ORG_PHOTO_COMPRESSED_CHARS = 180000;

async function compressOrgPortraitPhoto(file: File): Promise<string> {
  const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowedMimes.includes(file.type)) {
    throw new Error('Format foto harus JPG, PNG, atau WebP.');
  }
  if (file.size > MAX_ORG_PHOTO_UPLOAD_BYTES) {
    throw new Error('Ukuran file foto maksimal 10 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Gagal membaca file foto.'));
    };
    reader.onerror = () => reject(new Error('Gagal membaca file foto yang dipilih.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('File foto tidak valid atau rusak.'));
    el.src = rawDataUrl;
  });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Peramban tidak mendukung pemrosesan foto.');
  }

  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);
  const cropSide = Math.min(srcW, srcH);
  const cropX = Math.max(0, Math.round((srcW - cropSide) / 2));
  const cropY = Math.max(0, Math.round((srcH - cropSide) * 0.15));

  const targetSizes = [360, 280, 220];
  const qualities = [0.84, 0.72, 0.6, 0.48];

  for (const size of targetSizes) {
    canvas.width = size;
    canvas.height = size;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, cropX, cropY, cropSide, cropSide, 0, 0, size, size);

    for (const q of qualities) {
      const encoded = canvas.toDataURL('image/jpeg', q);
      if (encoded.length <= MAX_ORG_PHOTO_COMPRESSED_CHARS) {
        return encoded;
      }
    }
  }

  throw new Error('Foto terlalu besar untuk dikompresi. Gunakan foto beresolusi lebih kecil.');
}

export function AdminBeritaWorkspace({
  compactHeader = false,
}: {
  compactHeader?: boolean;
}) {
  const {
    user,
    isAdmin,
    isAdminBerita,
    newsArticles,
    officeProfile,
    orgStructureItems,
    cloudOrgStructureItems,
    galleryItems,
    videoItems,
    cloudMediaCenterItems,
  } = useAuthRole();

  const canManage = Boolean(user && (isAdmin || isAdminBerita));
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('berita');

  /* ----------------------------- PROFIL KANTOR ----------------------------- */
  const [heroKicker, setHeroKicker] = useState(officeProfile.heroKicker);
  const [heroTitle, setHeroTitle] = useState(officeProfile.heroTitle);
  const [heroDescription, setHeroDescription] = useState(officeProfile.heroDescription);
  const [historyTitle, setHistoryTitle] = useState(officeProfile.historyTitle);
  const [historyText, setHistoryText] = useState(officeProfile.historyText);
  const [buildingImage, setBuildingImage] = useState(officeProfile.buildingImage);
  const [visionText, setVisionText] = useState(officeProfile.visionText);
  const [missionText, setMissionText] = useState(officeProfile.missionText);
  const [statsKecamatan, setStatsKecamatan] = useState(officeProfile.statsKecamatan);
  const [statsKua, setStatsKua] = useState(officeProfile.statsKua);
  const [statsFee, setStatsFee] = useState(officeProfile.statsFee);
  const [leaderTitle, setLeaderTitle] = useState(officeProfile.leaderTitle);
  const [leaderName, setLeaderName] = useState(officeProfile.leaderName);
  const [leaderNip, setLeaderNip] = useState(officeProfile.leaderNip);
  const [leaderSummary, setLeaderSummary] = useState(officeProfile.leaderSummary);
  const [orgChartNote, setOrgChartNote] = useState(officeProfile.orgChartNote);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileError, setProfileError] = useState('');
  const [confirmProfileReset, setConfirmProfileReset] = useState(false);

  useEffect(() => {
    setHeroKicker(officeProfile.heroKicker);
    setHeroTitle(officeProfile.heroTitle);
    setHeroDescription(officeProfile.heroDescription);
    setHistoryTitle(officeProfile.historyTitle);
    setHistoryText(officeProfile.historyText);
    setBuildingImage(officeProfile.buildingImage);
    setVisionText(officeProfile.visionText);
    setMissionText(officeProfile.missionText);
    setStatsKecamatan(officeProfile.statsKecamatan);
    setStatsKua(officeProfile.statsKua);
    setStatsFee(officeProfile.statsFee);
    setLeaderTitle(officeProfile.leaderTitle);
    setLeaderName(officeProfile.leaderName);
    setLeaderNip(officeProfile.leaderNip);
    setLeaderSummary(officeProfile.leaderSummary);
    setOrgChartNote(officeProfile.orgChartNote);
  }, [officeProfile]);

  /* -------------------------- STRUKTUR ORGANISASI -------------------------- */
  const builtInOrgIds = useMemo(
    () => new Set(DEFAULT_ORG_STRUCTURE_ITEMS.map((item) => item.id)),
    []
  );
  const deletedBuiltInOrgItems = useMemo(
    () =>
      cloudOrgStructureItems.filter((item) => builtInOrgIds.has(item.id) && item.isDeleted),
    [cloudOrgStructureItems, builtInOrgIds]
  );

  const [orgFormOpen, setOrgFormOpen] = useState(false);
  const [editingOrgId, setEditingOrgId] = useState<string | null>(null);
  const [orgPositionTitle, setOrgPositionTitle] = useState('');
  const [orgOfficialName, setOrgOfficialName] = useState('');
  const [orgNip, setOrgNip] = useState('');
  const [orgUnitName, setOrgUnitName] = useState('');
  const [orgLevel, setOrgLevel] = useState<OrgStructureLevel>('eselon_iv');
  const [orgParentId, setOrgParentId] = useState('org-kepala-kantor');
  const [orgPhotoUrl, setOrgPhotoUrl] = useState('');
  const [orgDuties, setOrgDuties] = useState('');
  const [orgOrderIndex, setOrgOrderIndex] = useState('10');
  const [orgSearch, setOrgSearch] = useState('');
  const orgFormRef = useRef<HTMLFormElement | null>(null);
  const orgPhotoFileInputRef = useRef<HTMLInputElement | null>(null);
  const quickOrgPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [quickPhotoTargetItem, setQuickPhotoTargetItem] = useState<OrgStructureItemRecord | null>(
    null
  );
  const [orgPhotoProcessing, setOrgPhotoProcessing] = useState(false);
  const [uploadingOrgPhotoId, setUploadingOrgPhotoId] = useState<string | null>(null);
  const [orgViewMode, setOrgViewMode] = useState<'bagan' | 'daftar' | 'keduanya'>('bagan');
  const [orgBusy, setOrgBusy] = useState(false);
  const [orgSuccess, setOrgSuccess] = useState('');
  const [orgError, setOrgError] = useState('');

  const filteredOrgItems = useMemo(() => {
    const q = orgSearch.trim().toLowerCase();
    if (!q) return orgStructureItems;
    return orgStructureItems.filter(
      (item) =>
        item.positionTitle.toLowerCase().includes(q) ||
        item.officialName.toLowerCase().includes(q) ||
        item.unitName.toLowerCase().includes(q) ||
        item.nip.toLowerCase().includes(q)
    );
  }, [orgStructureItems, orgSearch]);

  const orgSearchMatchIds = useMemo(() => {
    const q = orgSearch.trim().toLowerCase();
    if (!q) return null;
    return new Set(filteredOrgItems.map((item) => item.id));
  }, [filteredOrgItems, orgSearch]);

  const orgTreeRoots = useMemo(() => buildOrgTree(orgStructureItems), [orgStructureItems]);

  /* ------------------------------ MEDIA CENTER ----------------------------- */
  const builtInPhotoIds = useMemo(() => new Set(GALLERY_ITEMS.map((g) => g.id)), []);
  const builtInVideoIds = useMemo(() => new Set(VIDEO_ITEMS.map((v) => v.id)), []);
  const deletedBuiltInMediaItems = useMemo(
    () =>
      cloudMediaCenterItems.filter(
        (m) => (builtInPhotoIds.has(m.id) || builtInVideoIds.has(m.id)) && m.isDeleted
      ),
    [cloudMediaCenterItems, builtInPhotoIds, builtInVideoIds]
  );

  const [mediaFilter, setMediaFilter] = useState<'all' | 'foto' | 'video'>('all');
  const [mediaSearch, setMediaSearch] = useState('');
  const [mediaFormOpen, setMediaFormOpen] = useState(false);
  const [editingMediaId, setEditingMediaId] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<MediaCenterType>('foto');
  const [mediaTitle, setMediaTitle] = useState('');
  const [mediaCategory, setMediaCategory] = useState('Upacara & ASN');
  const [mediaDate, setMediaDate] = useState(getTodayLabelId());
  const [mediaLocation, setMediaLocation] = useState('Puruk Cahu, Murung Raya');
  const [mediaImageUrl, setMediaImageUrl] = useState<string>(OFFICIAL_NEWS_IMAGE_PRESETS[0].src);
  const [mediaYoutubeUrl, setMediaYoutubeUrl] = useState('');
  const [mediaDuration, setMediaDuration] = useState('03:30');
  const [mediaDescription, setMediaDescription] = useState('');
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaSuccess, setMediaSuccess] = useState('');
  const [mediaError, setMediaError] = useState('');

  const filteredPhotos = useMemo(() => {
    const q = mediaSearch.trim().toLowerCase();
    if (!q) return galleryItems;
    return galleryItems.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        g.location.toLowerCase().includes(q)
    );
  }, [galleryItems, mediaSearch]);

  const filteredVideos = useMemo(() => {
    const q = mediaSearch.trim().toLowerCase();
    if (!q) return videoItems;
    return videoItems.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q)
    );
  }, [videoItems, mediaSearch]);

  if (!canManage || !user) return null;

  /* -------------------------- HANDLERS: PROFIL ----------------------------- */
  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileBusy(true);
    setProfileError('');
    setProfileSuccess('');
    try {
      await savePortalOfficeProfile({
        actorUser: user,
        profile: {
          heroKicker,
          heroTitle,
          heroDescription,
          historyTitle,
          historyText,
          buildingImage,
          visionText,
          missionText,
          statsKecamatan,
          statsKua,
          statsFee,
          leaderTitle,
          leaderName,
          leaderNip,
          leaderSummary,
          orgChartNote,
        },
      });
      setProfileSuccess(
        'Profil Kantor Kemenag Kab. Murung Raya berhasil disimpan dan langsung tayang di halaman Profil.'
      );
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Gagal menyimpan profil kantor.');
    } finally {
      setProfileBusy(false);
    }
  };

  const handleResetProfile = async () => {
    setProfileBusy(true);
    setProfileError('');
    setProfileSuccess('');
    try {
      await resetPortalOfficeProfile();
      setConfirmProfileReset(false);
      setProfileSuccess('Profil kantor telah dikembalikan ke data bawaan resmi portal.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Gagal mereset profil kantor.');
    } finally {
      setProfileBusy(false);
    }
  };

  /* ------------------------- HANDLERS: STRUKTUR ---------------------------- */
  const resetOrgForm = () => {
    setEditingOrgId(null);
    setOrgPositionTitle('');
    setOrgOfficialName('');
    setOrgNip('');
    setOrgUnitName('');
    setOrgLevel('eselon_iv');
    setOrgParentId(orgStructureItems[0]?.id || 'org-kepala-kantor');
    setOrgPhotoUrl('');
    setOrgDuties('');
    setOrgOrderIndex(String(orgStructureItems.length + 1));
    setOrgError('');
  };

  const scrollToOrgForm = () => {
    requestAnimationFrame(() => {
      orgFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const openCreateOrgForm = () => {
    resetOrgForm();
    setOrgFormOpen(true);
    setOrgSuccess('');
    scrollToOrgForm();
  };

  const openCreateSubordinateForm = (parentItem: OrgStructureItemRecord) => {
    resetOrgForm();
    setOrgParentId(parentItem.id);
    setOrgLevel(getSuggestedChildLevel(parentItem.level));
    setOrgFormOpen(true);
    setOrgSuccess('');
    scrollToOrgForm();
  };

  const openEditOrgForm = (item: OrgStructureItemRecord) => {
    setEditingOrgId(item.id);
    setOrgPositionTitle(item.positionTitle);
    setOrgOfficialName(item.officialName);
    setOrgNip(item.nip);
    setOrgUnitName(item.unitName);
    setOrgLevel(item.level);
    setOrgParentId(item.parentId);
    setOrgPhotoUrl(item.photoUrl);
    setOrgDuties(item.duties);
    setOrgOrderIndex(String(item.orderIndex));
    setOrgError('');
    setOrgSuccess('');
    setOrgFormOpen(true);
    scrollToOrgForm();
  };

  const handleSaveOrgItem = async (e: FormEvent) => {
    e.preventDefault();
    setOrgBusy(true);
    setOrgError('');
    setOrgSuccess('');
    try {
      await saveOrgStructureItem({
        actorUser: user,
        id: editingOrgId ?? undefined,
        positionTitle: orgPositionTitle,
        officialName: orgOfficialName,
        nip: orgNip,
        unitName: orgUnitName,
        level: orgLevel,
        parentId: orgLevel === 'pimpinan' ? '' : orgParentId,
        photoUrl: orgPhotoUrl,
        duties: orgDuties,
        orderIndex: Number(orgOrderIndex) || 1,
      });
      setOrgSuccess(
        editingOrgId
          ? 'Data pejabat pada Struktur Organisasi berhasil diperbarui.'
          : 'Jabatan/pejabat baru berhasil ditambahkan ke bagan Struktur Organisasi.'
      );
      setOrgFormOpen(false);
      resetOrgForm();
    } catch (err) {
      setOrgError(err instanceof Error ? err.message : 'Gagal menyimpan data struktur organisasi.');
    } finally {
      setOrgBusy(false);
    }
  };

  const handleDeleteOrgItem = async (item: OrgStructureItemRecord) => {
    setOrgBusy(true);
    setOrgError('');
    setOrgSuccess('');
    try {
      await deleteOrgStructureItem({
        actorUser: user,
        item,
        isBuiltIn: builtInOrgIds.has(item.id),
      });
      setOrgSuccess(`Jabatan "${item.positionTitle}" berhasil dihapus dari bagan publik.`);
    } catch (err) {
      setOrgError(err instanceof Error ? err.message : 'Gagal menghapus jabatan struktur organisasi.');
    } finally {
      setOrgBusy(false);
    }
  };

  const handleFormOrgPhotoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setOrgPhotoProcessing(true);
    setOrgError('');
    try {
      const compressedDataUrl = await compressOrgPortraitPhoto(file);
      setOrgPhotoUrl(compressedDataUrl);
    } catch (err) {
      setOrgError(err instanceof Error ? err.message : 'Gagal memproses foto pejabat.');
    } finally {
      setOrgPhotoProcessing(false);
    }
  };

  const triggerQuickOrgPhotoUpload = (item: OrgStructureItemRecord) => {
    setQuickPhotoTargetItem(item);
    setOrgError('');
    quickOrgPhotoInputRef.current?.click();
  };

  const handleQuickOrgPhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = quickPhotoTargetItem;
    setQuickPhotoTargetItem(null);
    if (!file || !target) return;

    setUploadingOrgPhotoId(target.id);
    setOrgError('');
    setOrgSuccess('');
    try {
      const compressedDataUrl = await compressOrgPortraitPhoto(file);
      await saveOrgStructureItem({
        actorUser: user,
        id: target.id,
        positionTitle: target.positionTitle,
        officialName: target.officialName,
        nip: target.nip,
        unitName: target.unitName,
        level: target.level,
        parentId: target.level === 'pimpinan' ? '' : target.parentId,
        photoUrl: compressedDataUrl,
        duties: target.duties,
        orderIndex: target.orderIndex,
      });
      if (editingOrgId === target.id) {
        setOrgPhotoUrl(compressedDataUrl);
      }
      setOrgSuccess(`Foto untuk ${target.positionTitle} berhasil diperbarui.`);
    } catch (err) {
      setOrgError(err instanceof Error ? err.message : 'Gagal mengunggah foto pejabat.');
    } finally {
      setUploadingOrgPhotoId(null);
    }
  };

  const handleRestoreOrgItem = async (itemId: string) => {
    setOrgBusy(true);
    setOrgError('');
    setOrgSuccess('');
    try {
      await restoreBuiltInOrgStructureItem(itemId);
      setOrgSuccess('Jabatan bawaan struktur organisasi berhasil dipulihkan.');
    } catch (err) {
      setOrgError(err instanceof Error ? err.message : 'Gagal memulihkan jabatan bawaan.');
    } finally {
      setOrgBusy(false);
    }
  };

  /* ----------------------- HANDLERS: MEDIA CENTER -------------------------- */
  const resetMediaForm = (nextType: MediaCenterType = 'foto') => {
    setEditingMediaId(null);
    setMediaType(nextType);
    setMediaTitle('');
    setMediaCategory(nextType === 'video' ? MEDIA_VIDEO_CATEGORIES[0] : MEDIA_PHOTO_CATEGORIES[0]);
    setMediaDate(getTodayLabelId());
    setMediaLocation('Puruk Cahu, Murung Raya');
    setMediaImageUrl(OFFICIAL_NEWS_IMAGE_PRESETS[0].src);
    setMediaYoutubeUrl('');
    setMediaDuration('03:30');
    setMediaDescription('');
    setMediaError('');
  };

  const openCreateMediaForm = (type: MediaCenterType) => {
    resetMediaForm(type);
    setMediaFormOpen(true);
    setMediaSuccess('');
  };

  const openEditPhotoForm = (photo: (typeof galleryItems)[number]) => {
    setEditingMediaId(photo.id);
    setMediaType('foto');
    setMediaTitle(photo.title);
    setMediaCategory(photo.category);
    setMediaDate(photo.date);
    setMediaLocation(photo.location);
    setMediaImageUrl(photo.image);
    setMediaYoutubeUrl('');
    setMediaDuration('');
    setMediaDescription('');
    setMediaError('');
    setMediaSuccess('');
    setMediaFormOpen(true);
  };

  const openEditVideoForm = (video: (typeof videoItems)[number]) => {
    setEditingMediaId(video.id);
    setMediaType('video');
    setMediaTitle(video.title);
    setMediaCategory(video.category);
    setMediaDate(video.date);
    setMediaLocation('');
    setMediaImageUrl(video.thumbnail);
    setMediaYoutubeUrl(video.youtubeUrl);
    setMediaDuration(video.duration);
    setMediaDescription(video.description);
    setMediaError('');
    setMediaSuccess('');
    setMediaFormOpen(true);
  };

  const handleSaveMediaItem = async (e: FormEvent) => {
    e.preventDefault();
    setMediaBusy(true);
    setMediaError('');
    setMediaSuccess('');
    try {
      await saveMediaCenterItem({
        actorUser: user,
        id: editingMediaId ?? undefined,
        mediaType,
        title: mediaTitle,
        category: mediaCategory,
        date: mediaDate,
        location: mediaLocation,
        imageUrl: mediaImageUrl,
        youtubeUrl: mediaYoutubeUrl,
        duration: mediaDuration,
        description: mediaDescription,
      });
      setMediaSuccess(
        editingMediaId
          ? `${mediaType === 'video' ? 'Video' : 'Foto'} Media Center berhasil diperbarui.`
          : `${mediaType === 'video' ? 'Video' : 'Foto'} baru berhasil ditayangkan di Media Center & Beranda.`
      );
      setMediaFormOpen(false);
      resetMediaForm(mediaType);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Gagal menyimpan konten Media Center.');
    } finally {
      setMediaBusy(false);
    }
  };

  const handleDeletePhoto = async (photo: (typeof galleryItems)[number]) => {
    setMediaBusy(true);
    setMediaError('');
    setMediaSuccess('');
    try {
      await deleteMediaCenterItem({
        actorUser: user,
        item: {
          id: photo.id,
          mediaType: 'foto',
          title: photo.title,
          category: photo.category,
          date: photo.date,
          location: photo.location,
          imageUrl: photo.image,
        },
        isBuiltIn: builtInPhotoIds.has(photo.id),
      });
      setMediaSuccess(`Foto "${photo.title}" berhasil dihapus dari Media Center.`);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Gagal menghapus foto.');
    } finally {
      setMediaBusy(false);
    }
  };

  const handleDeleteVideo = async (video: (typeof videoItems)[number]) => {
    setMediaBusy(true);
    setMediaError('');
    setMediaSuccess('');
    try {
      await deleteMediaCenterItem({
        actorUser: user,
        item: {
          id: video.id,
          mediaType: 'video',
          title: video.title,
          category: video.category,
          date: video.date,
          imageUrl: video.thumbnail,
          youtubeUrl: video.youtubeUrl,
          duration: video.duration,
          description: video.description,
        },
        isBuiltIn: builtInVideoIds.has(video.id),
      });
      setMediaSuccess(`Video "${video.title}" berhasil dihapus dari Media Center.`);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Gagal menghapus video.');
    } finally {
      setMediaBusy(false);
    }
  };

  const handleRestoreMediaItem = async (itemId: string) => {
    setMediaBusy(true);
    setMediaError('');
    setMediaSuccess('');
    try {
      await restoreBuiltInMediaCenterItem(itemId);
      setMediaSuccess('Konten Media Center bawaan berhasil dipulihkan.');
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Gagal memulihkan media bawaan.');
    } finally {
      setMediaBusy(false);
    }
  };

  const previewBuildingSrc = buildingImage.trim() || OFFICE_INFO.officeBuildingImage;

  return (
    <div className="space-y-5">
      {/* Header Konsol Redaksi, Profil, Struktur Organisasi & Media Center */}
      <div
        className={`rounded-2xl border ${
          compactHeader
            ? 'border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/20 p-4'
            : 'border-emerald-200 dark:border-emerald-800 bg-gradient-to-r from-emerald-50 via-white to-amber-50/50 dark:from-emerald-950/50 dark:via-slate-900 dark:to-amber-950/20 p-5 sm:p-6 shadow-xs'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
              {isAdmin
                ? 'Konsol Publikasi · Super Admin & Admin Berita'
                : 'Konsol Redaksi & Humas · Admin Berita'}
            </p>
            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
              Kelola Berita, Profil Kantor, Struktur Organisasi &amp; Media Center
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Seluruh perubahan yang disimpan di sini tersinkronisasi real-time ke halaman publik
              Beranda, Berita, Profil &amp; Bagan Organisasi, serta Media Center (Galeri Foto &amp; Video).
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('berita')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                activeTab === 'berita'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-emerald-500'
              }`}
            >
              <Newspaper className="w-3.5 h-3.5" />
              <span>Berita ({newsArticles.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profil')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                activeTab === 'profil'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-emerald-500'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Profil Kantor</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('struktur')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                activeTab === 'struktur'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-emerald-500'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Struktur Organisasi ({orgStructureItems.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('media')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                activeTab === 'media'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-emerald-500'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>
                Media Center ({galleryItems.length + videoItems.length})
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: BERITA */}
      {activeTab === 'berita' && <NewsManagerPanel compactHeader />}

      {/* TAB 2: PROFIL KANTOR */}
      {activeTab === 'profil' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h4 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>Pengaturan Profil Kantor, Visi, Misi &amp; Pimpinan</span>
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Perbarui informasi resmi yang tampil pada halaman Profil Kemenag Kab. Murung Raya.
              </p>
            </div>

            {!confirmProfileReset ? (
              <button
                type="button"
                onClick={() => setConfirmProfileReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:border-amber-500 hover:text-amber-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Bawaan</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 px-3 py-1.5 rounded-lg">
                <span className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                  Reset profil ke bawaan?
                </span>
                <button
                  type="button"
                  disabled={profileBusy}
                  onClick={() => void handleResetProfile()}
                  className="px-2.5 py-1 rounded bg-amber-600 text-white text-[11px] font-bold hover:bg-amber-700 disabled:opacity-60"
                >
                  Ya, Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmProfileReset(false)}
                  className="px-2 py-1 rounded bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold border border-slate-200 dark:border-slate-700"
                >
                  Batal
                </button>
              </div>
            )}
          </div>

          {profileSuccess && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 dark:border-emerald-800 px-4 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{profileSuccess}</span>
            </div>
          )}

          {profileError && (
            <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/60 dark:border-red-800 px-4 py-2.5 text-xs font-semibold text-red-900 dark:text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{profileError}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-6">
            {/* Identitas Header */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Label Atas (Kicker)
                </label>
                <input
                  type="text"
                  required
                  value={heroKicker}
                  onChange={(e) => setHeroKicker(e.target.value)}
                  maxLength={120}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Judul Utama Halaman Profil
                </label>
                <input
                  type="text"
                  required
                  value={heroTitle}
                  onChange={(e) => setHeroTitle(e.target.value)}
                  maxLength={180}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Ringkasan Pengantar Instansi
                </label>
                <textarea
                  rows={2}
                  required
                  value={heroDescription}
                  onChange={(e) => setHeroDescription(e.target.value)}
                  maxLength={600}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Sejarah & Foto Gedung */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="lg:col-span-7 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Judul Bagian Sejarah &amp; Kedudukan
                  </label>
                  <input
                    type="text"
                    required
                    value={historyTitle}
                    onChange={(e) => setHistoryTitle(e.target.value)}
                    maxLength={160}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Narasi Sejarah &amp; Kedudukan (pisahkan paragraf dengan Enter)
                  </label>
                  <textarea
                    rows={6}
                    required
                    value={historyText}
                    onChange={(e) => setHistoryText(e.target.value)}
                    maxLength={4000}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none leading-relaxed"
                  />
                </div>

                {/* Statistik 3 Kartu */}
                <div className="grid grid-cols-3 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Jumlah Kecamatan
                    </label>
                    <input
                      type="text"
                      required
                      value={statsKecamatan}
                      onChange={(e) => setStatsKecamatan(e.target.value)}
                      maxLength={40}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      KUA Kecamatan
                    </label>
                    <input
                      type="text"
                      required
                      value={statsKua}
                      onChange={(e) => setStatsKua(e.target.value)}
                      maxLength={40}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Biaya Layanan PTSP
                    </label>
                    <input
                      type="text"
                      required
                      value={statsFee}
                      onChange={(e) => setStatsFee(e.target.value)}
                      maxLength={40}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 space-y-3">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Foto Gedung Kantor (URL HTTPS atau Pilih Preset Resmi)
                </label>
                <div className="aspect-[16/10] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950">
                  <img
                    src={previewBuildingSrc}
                    alt="Pratinjau Gedung Kantor"
                    className="w-full h-full object-cover"
                  />
                </div>
                <input
                  type="text"
                  value={buildingImage}
                  onChange={(e) => setBuildingImage(e.target.value)}
                  placeholder="Kosongkan untuk foto gedung default, atau masukkan https://..."
                  maxLength={500}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBuildingImage('')}
                    className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-emerald-500"
                  >
                    Default Gedung
                  </button>
                  {OFFICIAL_NEWS_IMAGE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setBuildingImage(preset.src)}
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-emerald-500"
                    >
                      {preset.label.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Visi & Misi */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Visi Instansi
                </label>
                <textarea
                  rows={5}
                  required
                  value={visionText}
                  onChange={(e) => setVisionText(e.target.value)}
                  maxLength={1000}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none leading-relaxed"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Misi Instansi (satu poin misi per baris)
                </label>
                <textarea
                  rows={5}
                  required
                  value={missionText}
                  onChange={(e) => setMissionText(e.target.value)}
                  maxLength={3000}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none leading-relaxed"
                />
              </div>
            </div>

            {/* Profil Singkat Pimpinan & Catatan Bagan */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5" />
                <span>Sorotan Pimpinan Kantor &amp; Catatan Struktur Organisasi</span>
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nama Pimpinan / Kepala Kantor
                  </label>
                  <input
                    type="text"
                    required
                    value={leaderName}
                    onChange={(e) => setLeaderName(e.target.value)}
                    maxLength={120}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Jabatan Pimpinan
                  </label>
                  <input
                    type="text"
                    required
                    value={leaderTitle}
                    onChange={(e) => setLeaderTitle(e.target.value)}
                    maxLength={160}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    NIP Pimpinan (opsional)
                  </label>
                  <input
                    type="text"
                    value={leaderNip}
                    onChange={(e) => setLeaderNip(e.target.value)}
                    maxLength={40}
                    placeholder="197005121998031004"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Sambutan / Profil Singkat Pimpinan
                  </label>
                  <textarea
                    rows={2}
                    value={leaderSummary}
                    onChange={(e) => setLeaderSummary(e.target.value)}
                    maxLength={800}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Kaki Bagan Organisasi
                  </label>
                  <textarea
                    rows={2}
                    value={orgChartNote}
                    onChange={(e) => setOrgChartNote(e.target.value)}
                    maxLength={500}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Terakhir diperbarui oleh:{' '}
                <strong className="text-slate-700 dark:text-slate-300">
                  {officeProfile.updatedBy || DEFAULT_OFFICE_PROFILE.updatedBy}
                </strong>
              </p>
              <button
                type="submit"
                disabled={profileBusy}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{profileBusy ? 'Menyimpan...' : 'Simpan Profil Kantor'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: STRUKTUR ORGANISASI */}
      {activeTab === 'struktur' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h4 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>Pengelolaan Struktur Organisasi &amp; Daftar Pejabat</span>
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tambah, ubah, atau atur urutan jabatan dan pejabat yang tampil pada Bagan Struktur
                Organisasi di halaman Profil.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateOrgForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Jabatan / Pejabat</span>
            </button>
          </div>

          {orgSuccess && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 dark:border-emerald-800 px-4 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{orgSuccess}</span>
            </div>
          )}

          {orgError && (
            <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/60 dark:border-red-800 px-4 py-2.5 text-xs font-semibold text-red-900 dark:text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{orgError}</span>
            </div>
          )}

          {/* Form Tambah / Edit Jabatan */}
          {orgFormOpen && (
            <form
              ref={orgFormRef}
              onSubmit={(e) => void handleSaveOrgItem(e)}
              className="p-4 sm:p-5 rounded-xl border-2 border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h5 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 dark:text-emerald-300">
                  {editingOrgId
                    ? 'Edit Jabatan & Pejabat Struktur Organisasi'
                    : 'Tambah Jabatan Baru ke Struktur Organisasi'}
                </h5>
                <button
                  type="button"
                  onClick={() => {
                    setOrgFormOpen(false);
                    resetOrgForm();
                  }}
                  className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nama Jabatan *
                  </label>
                  <input
                    type="text"
                    required
                    value={orgPositionTitle}
                    onChange={(e) => setOrgPositionTitle(e.target.value)}
                    placeholder="Contoh: Kepala Seksi Bimas Islam"
                    maxLength={160}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nama Pejabat *
                  </label>
                  <input
                    type="text"
                    required
                    value={orgOfficialName}
                    onChange={(e) => setOrgOfficialName(e.target.value)}
                    placeholder="Contoh: H. Maslan, S.Ag., M.Pd."
                    maxLength={120}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    NIP Pejabat (opsional)
                  </label>
                  <input
                    type="text"
                    value={orgNip}
                    onChange={(e) => setOrgNip(e.target.value)}
                    placeholder="197005121998031004"
                    maxLength={40}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Unit / Satuan Kerja *
                  </label>
                  <input
                    type="text"
                    required
                    value={orgUnitName}
                    onChange={(e) => setOrgUnitName(e.target.value)}
                    placeholder="Contoh: Seksi Pendidikan Islam"
                    maxLength={140}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tingkatan / Level Hierarki *
                  </label>
                  <select
                    value={orgLevel}
                    onChange={(e) => setOrgLevel(e.target.value as OrgStructureLevel)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  >
                    {ORG_LEVEL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Urutan Tampil
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={orgOrderIndex}
                      onChange={(e) => setOrgOrderIndex(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Atasan Langsung
                    </label>
                    <select
                      value={orgLevel === 'pimpinan' ? '' : orgParentId}
                      disabled={orgLevel === 'pimpinan'}
                      onChange={(e) => setOrgParentId(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white disabled:opacity-50"
                    >
                      <option value="">(Puncak Bagan)</option>
                      {orgStructureItems
                        .filter((p) => p.id !== editingOrgId)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.positionTitle}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tugas Pokok &amp; Fungsi Singkat
                  </label>
                  <textarea
                    rows={2}
                    value={orgDuties}
                    onChange={(e) => setOrgDuties(e.target.value)}
                    maxLength={400}
                    placeholder="Uraikan tugas pokok jabatan secara ringkas..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div className="md:col-span-2 lg:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Foto Pejabat (Unggah dari Perangkat atau URL HTTPS)
                  </label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                    <div className="shrink-0">
                      {orgPhotoUrl ? (
                        <img
                          src={orgPhotoUrl}
                          alt={orgOfficialName || 'Pratinjau foto pejabat'}
                          className="w-20 h-20 rounded-xl object-cover object-top border border-emerald-200 dark:border-emerald-800 shadow-2xs"
                        />
                      ) : (
                        <div className="w-20 h-20 rounded-xl bg-slate-100 dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center text-slate-400">
                          <Camera className="w-5 h-5" />
                          <span className="text-[10px] font-semibold mt-1">Belum ada</span>
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={orgPhotoFileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handleFormOrgPhotoFileChange(e)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={orgPhotoProcessing || orgBusy}
                          onClick={() => orgPhotoFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-60"
                        >
                          {orgPhotoProcessing ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {orgPhotoProcessing
                              ? 'Memproses Foto...'
                              : orgPhotoUrl
                                ? 'Ganti Foto dari Perangkat'
                                : 'Unggah Foto Pejabat'}
                          </span>
                        </button>
                        {orgPhotoUrl && (
                          <button
                            type="button"
                            disabled={orgPhotoProcessing || orgBusy}
                            onClick={() => setOrgPhotoUrl('')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus Foto</span>
                          </button>
                        )}
                      </div>

                      {orgPhotoUrl.startsWith('data:image/') ? (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                          Foto unggahan dari perangkat sudah terkompresi otomatis dan siap disimpan.
                        </p>
                      ) : (
                        <input
                          type="text"
                          value={orgPhotoUrl}
                          onChange={(e) => setOrgPhotoUrl(e.target.value)}
                          placeholder="Atau tempel tautan foto https://... (opsional)"
                          maxLength={500}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                        />
                      )}
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Mendukung format JPG, PNG, atau WebP (otomatis dipotong rapi &amp; dikompresi
                        agar ringan di bagan dan halaman Profil).
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOrgFormOpen(false);
                    resetOrgForm();
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={orgBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{orgBusy ? 'Menyimpan...' : 'Simpan Jabatan'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Input Tersembunyi untuk Ganti Foto Cepat Langsung dari Bagan / Kartu */}
          <input
            ref={quickOrgPhotoInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => void handleQuickOrgPhotoChange(e)}
            className="hidden"
          />

          {/* Toolbar Pencarian & Pilihan Tampilan Bagan / Daftar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative w-full lg:max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={orgSearch}
                onChange={(e) => setOrgSearch(e.target.value)}
                placeholder="Cari nama jabatan, pejabat, NIP, atau satker..."
                className="w-full pl-9 pr-8 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              {orgSearch && (
                <button
                  type="button"
                  onClick={() => setOrgSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  title="Bersihkan pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 self-start">
              <button
                type="button"
                onClick={() => setOrgViewMode('bagan')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                  orgViewMode === 'bagan'
                    ? 'bg-white dark:bg-slate-800 text-emerald-800 dark:text-emerald-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Network className="w-3.5 h-3.5" />
                <span>Bagan Hierarki</span>
              </button>
              <button
                type="button"
                onClick={() => setOrgViewMode('daftar')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                  orgViewMode === 'daftar'
                    ? 'bg-white dark:bg-slate-800 text-emerald-800 dark:text-emerald-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Daftar Kartu</span>
              </button>
              <button
                type="button"
                onClick={() => setOrgViewMode('keduanya')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                  orgViewMode === 'keduanya'
                    ? 'bg-white dark:bg-slate-800 text-emerald-800 dark:text-emerald-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>Keduanya</span>
              </button>
            </div>
          </div>

          {/* Bagan Struktur Organisasi Hierarkis */}
          {(orgViewMode === 'bagan' || orgViewMode === 'keduanya') && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
                    <Network className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span>Bagan Struktur Organisasi Kemenag Kab. Murung Raya</span>
                  </h5>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Garis komando tersusun otomatis dari relasi Atasan Langsung. Klik + Bawahan pada
                    kotak jabatan untuk menambah unit di bawahnya.
                  </p>
                </div>
                {orgSearchMatchIds && (
                  <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                    {orgSearchMatchIds.size} jabatan cocok dengan pencarian
                  </p>
                )}
              </div>

              {orgTreeRoots.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Belum ada data jabatan untuk ditampilkan pada bagan struktur organisasi.
                  </p>
                </div>
              ) : (
                <>
                  {/* Tampilan Desktop/Tablet: Bagan Pohon Atas-ke-Bawah */}
                  <div className="hidden md:block overflow-x-auto pb-3">
                    <div className="min-w-max mx-auto flex flex-col items-center py-2 px-3">
                      <div className="flex items-start justify-center gap-6">
                        {orgTreeRoots.map((rootNode) => {
                          const renderDesktopNode = (node: OrgTreeNode) => {
                            const { item, children } = node;
                            const isRootLevel = item.level === 'pimpinan';
                            const isEselonIv = item.level === 'eselon_iv';
                            const isKoordinator = item.level === 'koordinator';
                            const isMatched =
                              orgSearchMatchIds !== null && orgSearchMatchIds.has(item.id);
                            const isDimmed =
                              orgSearchMatchIds !== null && !orgSearchMatchIds.has(item.id);

                            const cardToneClass = isRootLevel
                              ? 'border-2 border-emerald-700 bg-emerald-950 text-white shadow-sm'
                              : isEselonIv
                                ? 'border border-emerald-200 dark:border-emerald-900/70 border-t-4 border-t-emerald-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                                : isKoordinator
                                  ? 'border border-sky-200 dark:border-sky-900/70 border-t-4 border-t-sky-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                                  : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white';

                            return (
                              <div key={item.id} className="flex flex-col items-center">
                                <div
                                  className={`${
                                    isRootLevel ? 'w-72' : 'w-56'
                                  } rounded-xl p-3.5 transition-opacity ${cardToneClass} ${
                                    isMatched ? 'ring-2 ring-amber-400 ring-offset-2 dark:ring-offset-slate-950' : ''
                                  } ${isDimmed ? 'opacity-40' : 'opacity-100'}`}
                                >
                                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider mb-1.5">
                                    <span
                                      className={
                                        isRootLevel
                                          ? 'text-emerald-300'
                                          : isEselonIv
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : isKoordinator
                                              ? 'text-sky-700 dark:text-sky-400'
                                              : 'text-slate-500 dark:text-slate-400'
                                      }
                                    >
                                      {getOrgLevelShortLabel(item.level)}
                                    </span>
                                    <span
                                      className={
                                        isRootLevel
                                          ? 'text-emerald-300/80'
                                          : 'text-slate-400 dark:text-slate-500'
                                      }
                                    >
                                      #{item.orderIndex}
                                    </span>
                                  </div>

                                  <div className="flex items-start gap-2.5">
                                    <button
                                      type="button"
                                      disabled={uploadingOrgPhotoId === item.id || orgBusy}
                                      onClick={() => triggerQuickOrgPhotoUpload(item)}
                                      className="relative group shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                                      title={
                                        item.photoUrl
                                          ? `Ganti foto ${item.officialName}`
                                          : `Unggah foto ${item.officialName}`
                                      }
                                    >
                                      {item.photoUrl ? (
                                        <img
                                          src={item.photoUrl}
                                          alt={item.officialName}
                                          className={`${
                                            isRootLevel ? 'w-14 h-14' : 'w-11 h-11'
                                          } rounded-lg object-cover object-top border ${
                                            isRootLevel
                                              ? 'border-emerald-400/60'
                                              : 'border-slate-200 dark:border-slate-700'
                                          }`}
                                        />
                                      ) : (
                                        <div
                                          className={`${
                                            isRootLevel ? 'w-14 h-14' : 'w-11 h-11'
                                          } rounded-lg flex flex-col items-center justify-center border border-dashed ${
                                            isRootLevel
                                              ? 'bg-emerald-900/80 border-emerald-500/60 text-emerald-200'
                                              : isKoordinator
                                                ? 'bg-sky-50 dark:bg-sky-900/40 border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300'
                                                : 'bg-emerald-50 dark:bg-emerald-900/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                          }`}
                                        >
                                          <Camera className="w-4 h-4" />
                                          <span className="text-[9px] font-bold mt-0.5">Foto</span>
                                        </div>
                                      )}
                                      <span className="absolute inset-0 rounded-lg bg-slate-950/55 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                        {uploadingOrgPhotoId === item.id ? (
                                          <Loader2 className="w-4 h-4 animate-spin" />
                                        ) : (
                                          <Camera className="w-4 h-4" />
                                        )}
                                      </span>
                                    </button>
                                    <div className="min-w-0">
                                      <p
                                        className={`text-xs font-extrabold leading-snug ${
                                          isRootLevel
                                            ? 'text-white'
                                            : 'text-slate-900 dark:text-white'
                                        }`}
                                      >
                                        {item.positionTitle}
                                      </p>
                                      <p
                                        className={`text-[11px] font-semibold mt-0.5 ${
                                          isRootLevel
                                            ? 'text-emerald-200'
                                            : 'text-emerald-700 dark:text-emerald-400'
                                        }`}
                                      >
                                        {item.officialName}
                                      </p>
                                      <p
                                        className={`text-[10px] mt-0.5 leading-snug ${
                                          isRootLevel
                                            ? 'text-emerald-200/80'
                                            : 'text-slate-500 dark:text-slate-400'
                                        }`}
                                      >
                                        {item.unitName}
                                      </p>
                                      {item.nip && (
                                        <p
                                          className={`text-[10px] font-mono mt-0.5 ${
                                            isRootLevel
                                              ? 'text-emerald-200/75'
                                              : 'text-slate-400 dark:text-slate-500'
                                          }`}
                                        >
                                          NIP. {item.nip}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div
                                    className={`mt-2.5 pt-2 border-t flex items-center justify-between gap-1.5 ${
                                      isRootLevel
                                        ? 'border-emerald-800/80'
                                        : 'border-slate-100 dark:border-slate-800'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => openCreateSubordinateForm(item)}
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                                        isRootLevel
                                          ? 'bg-emerald-800/90 hover:bg-emerald-700 text-emerald-100'
                                          : 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300'
                                      }`}
                                      title={`Tambah unit/jabatan di bawah ${item.positionTitle}`}
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>Bawahan</span>
                                    </button>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={uploadingOrgPhotoId === item.id || orgBusy}
                                        onClick={() => triggerQuickOrgPhotoUpload(item)}
                                        className={`p-1 rounded transition-colors disabled:opacity-50 ${
                                          isRootLevel
                                            ? 'text-emerald-200 hover:bg-emerald-800 hover:text-white'
                                            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-700 dark:hover:text-emerald-300'
                                        }`}
                                        title={item.photoUrl ? 'Ganti foto pejabat' : 'Unggah foto pejabat'}
                                      >
                                        {uploadingOrgPhotoId === item.id ? (
                                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                          <Camera className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openEditOrgForm(item)}
                                        className={`p-1 rounded transition-colors ${
                                          isRootLevel
                                            ? 'text-emerald-200 hover:bg-emerald-800 hover:text-white'
                                            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-700 dark:hover:text-emerald-300'
                                        }`}
                                        title="Edit jabatan"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={orgBusy}
                                        onClick={() => void handleDeleteOrgItem(item)}
                                        className={`p-1 rounded transition-colors disabled:opacity-50 ${
                                          isRootLevel
                                            ? 'text-red-300 hover:bg-red-900/60 hover:text-white'
                                            : 'text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50'
                                        }`}
                                        title="Hapus jabatan"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                </div>

                                {children.length > 0 && (
                                  <>
                                    <div
                                      className="w-px h-5 bg-emerald-400 dark:bg-emerald-700"
                                      aria-hidden="true"
                                    />
                                    <div className="flex items-start justify-center">
                                      {children.map((child, idx) => (
                                        <div
                                          key={child.item.id}
                                          className="relative flex flex-col items-center px-2.5 pt-5"
                                        >
                                          <div
                                            className="absolute top-0 left-1/2 -translate-x-1/2 w-px h-5 bg-emerald-400 dark:bg-emerald-700"
                                            aria-hidden="true"
                                          />
                                          {children.length > 1 && (
                                            <div
                                              className={`absolute top-0 h-px bg-emerald-400 dark:bg-emerald-700 ${
                                                idx === 0
                                                  ? 'left-1/2 right-0'
                                                  : idx === children.length - 1
                                                    ? 'left-0 right-1/2'
                                                    : 'left-0 right-0'
                                              }`}
                                              aria-hidden="true"
                                            />
                                          )}
                                          {renderDesktopNode(child)}
                                        </div>
                                      ))}
                                    </div>
                                  </>
                                )}
                              </div>
                            );
                          };

                          return renderDesktopNode(rootNode);
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Tampilan Mobile: Pohon Hierarki Vertikal */}
                  <div className="md:hidden space-y-3">
                    {orgTreeRoots.map((rootNode) => {
                      const renderMobileNode = (node: OrgTreeNode, depth: number) => {
                        const { item, children } = node;
                        const isRootLevel = item.level === 'pimpinan';
                        const isMatched =
                          orgSearchMatchIds !== null && orgSearchMatchIds.has(item.id);
                        const isDimmed =
                          orgSearchMatchIds !== null && !orgSearchMatchIds.has(item.id);

                        return (
                          <div key={item.id} className="space-y-2">
                            <div
                              className={`rounded-xl p-3.5 border ${
                                isRootLevel
                                  ? 'border-emerald-700 bg-emerald-950 text-white'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                              } ${
                                isMatched ? 'ring-2 ring-amber-400' : ''
                              } ${isDimmed ? 'opacity-40' : 'opacity-100'}`}
                            >
                              <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider mb-1">
                                <span
                                  className={
                                    isRootLevel
                                      ? 'text-emerald-300'
                                      : 'text-emerald-700 dark:text-emerald-400'
                                  }
                                >
                                  {getOrgLevelShortLabel(item.level)}
                                </span>
                                <span className={isRootLevel ? 'text-emerald-300/80' : 'text-slate-400'}>
                                  #{item.orderIndex}
                                </span>
                              </div>
                              <div className="flex items-start gap-3">
                                <button
                                  type="button"
                                  disabled={uploadingOrgPhotoId === item.id || orgBusy}
                                  onClick={() => triggerQuickOrgPhotoUpload(item)}
                                  className="relative group shrink-0 rounded-lg"
                                  title={item.photoUrl ? 'Ganti foto pejabat' : 'Unggah foto pejabat'}
                                >
                                  {item.photoUrl ? (
                                    <img
                                      src={item.photoUrl}
                                      alt={item.officialName}
                                      className="w-12 h-12 rounded-lg object-cover object-top border border-slate-200 dark:border-slate-700"
                                    />
                                  ) : (
                                    <div
                                      className={`w-12 h-12 rounded-lg border border-dashed flex flex-col items-center justify-center ${
                                        isRootLevel
                                          ? 'bg-emerald-900/80 border-emerald-500/60 text-emerald-200'
                                          : 'bg-emerald-50 dark:bg-emerald-900/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                      }`}
                                    >
                                      <Camera className="w-4 h-4" />
                                      <span className="text-[9px] font-bold mt-0.5">Foto</span>
                                    </div>
                                  )}
                                </button>
                                <div className="min-w-0">
                                  <p className="text-xs font-extrabold leading-snug">
                                    {item.positionTitle}
                                  </p>
                                  <p
                                    className={`text-xs font-semibold mt-0.5 ${
                                      isRootLevel
                                        ? 'text-emerald-200'
                                        : 'text-emerald-700 dark:text-emerald-400'
                                    }`}
                                  >
                                    {item.officialName}
                                  </p>
                                  <p
                                    className={`text-[11px] mt-0.5 ${
                                      isRootLevel ? 'text-emerald-200/80' : 'text-slate-500'
                                    }`}
                                  >
                                    {item.unitName}
                                    {item.nip ? ` · NIP. ${item.nip}` : ''}
                                  </p>
                                </div>
                              </div>
                              <div className="mt-2.5 pt-2 border-t border-slate-200/20 flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => openCreateSubordinateForm(item)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold ${
                                    isRootLevel
                                      ? 'bg-emerald-800 text-emerald-100'
                                      : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                  }`}
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Tambah Bawahan</span>
                                </button>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={uploadingOrgPhotoId === item.id || orgBusy}
                                    onClick={() => triggerQuickOrgPhotoUpload(item)}
                                    className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                                    title={item.photoUrl ? 'Ganti foto pejabat' : 'Unggah foto pejabat'}
                                  >
                                    {uploadingOrgPhotoId === item.id ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Camera className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditOrgForm(item)}
                                    className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                                    title="Edit jabatan"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={orgBusy}
                                    onClick={() => void handleDeleteOrgItem(item)}
                                    className="p-1.5 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                                    title="Hapus jabatan"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>

                            {children.length > 0 && depth < 6 && (
                              <div className="relative pl-5 space-y-2">
                                <div
                                  className="absolute left-2 top-0 bottom-3 w-px bg-emerald-300 dark:bg-emerald-800"
                                  aria-hidden="true"
                                />
                                {children.map((child) => (
                                  <div key={child.item.id} className="relative">
                                    <div
                                      className="absolute -left-3 top-5 w-3 h-px bg-emerald-300 dark:bg-emerald-800"
                                      aria-hidden="true"
                                    />
                                    {renderMobileNode(child, depth + 1)}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      };

                      return renderMobileNode(rootNode, 0);
                    })}
                  </div>
                </>
              )}

              {officeProfile.orgChartNote && (
                <p className="text-[11px] text-slate-600 dark:text-slate-400 italic border-t border-slate-200 dark:border-slate-800 pt-3">
                  {officeProfile.orgChartNote}
                </p>
              )}
            </div>
          )}

          {/* Daftar Jabatan */}
          {(orgViewMode === 'daftar' || orgViewMode === 'keduanya') && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredOrgItems.map((item) => {
                const lvl = getOrgLevelMeta(item.level);
                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          #{item.orderIndex} · {lvl.label}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openCreateSubordinateForm(item)}
                            className="px-2 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-100"
                            title="Tambah bawahan"
                          >
                            + Bawahan
                          </button>
                          <button
                            type="button"
                            disabled={uploadingOrgPhotoId === item.id || orgBusy}
                            onClick={() => triggerQuickOrgPhotoUpload(item)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-700 disabled:opacity-50"
                            title={item.photoUrl ? 'Ganti foto pejabat' : 'Unggah foto pejabat'}
                          >
                            {uploadingOrgPhotoId === item.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Camera className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditOrgForm(item)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-700"
                            title="Edit jabatan"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={orgBusy}
                            onClick={() => void handleDeleteOrgItem(item)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-red-600 hover:border-red-400 hover:bg-red-50 disabled:opacity-50"
                            title="Hapus jabatan"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          disabled={uploadingOrgPhotoId === item.id || orgBusy}
                          onClick={() => triggerQuickOrgPhotoUpload(item)}
                          className="relative group shrink-0 rounded-lg"
                          title={item.photoUrl ? 'Ganti foto pejabat' : 'Unggah foto pejabat'}
                        >
                          {item.photoUrl ? (
                            <img
                              src={item.photoUrl}
                              alt={item.officialName}
                              className="w-12 h-12 rounded-lg object-cover object-top border border-slate-200 dark:border-slate-700"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-emerald-50 dark:bg-emerald-900/40 border border-dashed border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 flex flex-col items-center justify-center">
                              <Camera className="w-4 h-4" />
                              <span className="text-[9px] font-bold mt-0.5">Foto</span>
                            </div>
                          )}
                          <span className="absolute inset-0 rounded-lg bg-slate-950/55 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            {uploadingOrgPhotoId === item.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Camera className="w-4 h-4" />
                            )}
                          </span>
                        </button>
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug">
                            {item.positionTitle}
                          </p>
                          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                            {item.officialName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.unitName}
                            {item.nip ? ` · NIP. ${item.nip}` : ''}
                          </p>
                        </div>
                      </div>

                      {item.duties && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                          {item.duties}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {deletedBuiltInOrgItems.length > 0 && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
                Jabatan Bawaan Tersembunyi ({deletedBuiltInOrgItems.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {deletedBuiltInOrgItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={orgBusy}
                    onClick={() => void handleRestoreOrgItem(item.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Pulihkan: {item.positionTitle}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: MEDIA CENTER (FOTO & VIDEO) */}
      {activeTab === 'media' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h4 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Camera className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>Pengelolaan Media Center (Galeri Foto &amp; Kanal Video)</span>
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Dokumentasi foto kegiatan dan video YouTube resmi yang tayang pada halaman Media
                Center dan Beranda portal.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openCreateMediaForm('foto')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Tambah Foto</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateMediaForm('video')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs"
              >
                <Film className="w-3.5 h-3.5" />
                <span>Tambah Video</span>
              </button>
            </div>
          </div>

          {mediaSuccess && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 dark:border-emerald-800 px-4 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{mediaSuccess}</span>
            </div>
          )}

          {mediaError && (
            <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/60 dark:border-red-800 px-4 py-2.5 text-xs font-semibold text-red-900 dark:text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{mediaError}</span>
            </div>
          )}

          {/* Form Tambah / Edit Media */}
          {mediaFormOpen && (
            <form
              onSubmit={(e) => void handleSaveMediaItem(e)}
              className="p-4 sm:p-5 rounded-xl border-2 border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h5 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 dark:text-emerald-300">
                  {editingMediaId
                    ? `Edit ${mediaType === 'video' ? 'Video' : 'Foto'} Media Center`
                    : `Tambah ${mediaType === 'video' ? 'Video' : 'Foto'} Baru ke Media Center`}
                </h5>
                <button
                  type="button"
                  onClick={() => {
                    setMediaFormOpen(false);
                    resetMediaForm('foto');
                  }}
                  className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Jenis Konten *
                    </label>
                    <select
                      value={mediaType}
                      disabled={Boolean(editingMediaId)}
                      onChange={(e) => {
                        const next = e.target.value as MediaCenterType;
                        setMediaType(next);
                        setMediaCategory(
                          next === 'video' ? MEDIA_VIDEO_CATEGORIES[0] : MEDIA_PHOTO_CATEGORIES[0]
                        );
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white disabled:opacity-60"
                    >
                      <option value="foto">Galeri Foto Kegiatan</option>
                      <option value="video">Kanal Video YouTube</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Kategori *
                    </label>
                    <select
                      value={mediaCategory}
                      onChange={(e) => setMediaCategory(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                    >
                      {(mediaType === 'video' ? MEDIA_VIDEO_CATEGORIES : MEDIA_PHOTO_CATEGORIES).map(
                        (cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Judul {mediaType === 'video' ? 'Video' : 'Foto'} *
                    </label>
                    <input
                      type="text"
                      required
                      value={mediaTitle}
                      onChange={(e) => setMediaTitle(e.target.value)}
                      placeholder="Masukkan judul dokumentasi yang jelas..."
                      maxLength={180}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Tanggal Kegiatan *
                    </label>
                    <input
                      type="text"
                      required
                      value={mediaDate}
                      onChange={(e) => setMediaDate(e.target.value)}
                      placeholder="Contoh: 12 Desember 2026"
                      maxLength={60}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  {mediaType === 'foto' ? (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Lokasi Kegiatan
                      </label>
                      <input
                        type="text"
                        value={mediaLocation}
                        onChange={(e) => setMediaLocation(e.target.value)}
                        placeholder="Puruk Cahu, Murung Raya"
                        maxLength={140}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Durasi Video
                      </label>
                      <input
                        type="text"
                        value={mediaDuration}
                        onChange={(e) => setMediaDuration(e.target.value)}
                        placeholder="04:20"
                        maxLength={30}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  {mediaType === 'video' && (
                    <>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Tautan Video YouTube (HTTPS) *
                        </label>
                        <input
                          type="url"
                          required
                          value={mediaYoutubeUrl}
                          onChange={(e) => setMediaYoutubeUrl(e.target.value)}
                          placeholder="https://www.youtube.com/watch?v=..."
                          maxLength={500}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Deskripsi Singkat Video
                        </label>
                        <textarea
                          rows={2}
                          value={mediaDescription}
                          onChange={(e) => setMediaDescription(e.target.value)}
                          maxLength={600}
                          placeholder="Ringkasan isi tayangan video..."
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                    </>
                  )}

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      URL {mediaType === 'video' ? 'Thumbnail Video' : 'Foto'} (HTTPS atau Pilih Preset) *
                    </label>
                    <input
                      type="text"
                      required
                      value={mediaImageUrl}
                      onChange={(e) => setMediaImageUrl(e.target.value)}
                      maxLength={500}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {OFFICIAL_NEWS_IMAGE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setMediaImageUrl(preset.src)}
                          className={`px-2.5 py-1 rounded border text-[11px] font-semibold ${
                            mediaImageUrl === preset.src
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-4 space-y-2">
                  <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Pratinjau Media
                  </p>
                  <div className="aspect-[16/10] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950">
                    {mediaImageUrl ? (
                      <img
                        src={mediaImageUrl}
                        alt="Pratinjau Media"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                        Belum ada gambar
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMediaFormOpen(false);
                    resetMediaForm('foto');
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={mediaBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{mediaBusy ? 'Menyimpan...' : 'Simpan ke Media Center'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setMediaFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                  mediaFilter === 'all'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                Semua ({galleryItems.length + videoItems.length})
              </button>
              <button
                type="button"
                onClick={() => setMediaFilter('foto')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                  mediaFilter === 'foto'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                Galeri Foto ({galleryItems.length})
              </button>
              <button
                type="button"
                onClick={() => setMediaFilter('video')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                  mediaFilter === 'video'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                Kanal Video ({videoItems.length})
              </button>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={mediaSearch}
                onChange={(e) => setMediaSearch(e.target.value)}
                placeholder="Cari foto atau video..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Daftar Foto */}
          {(mediaFilter === 'all' || mediaFilter === 'foto') && (
            <div className="space-y-3">
              <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>Galeri Foto ({filteredPhotos.length})</span>
              </h5>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredPhotos.map((photo) => (
                  <div
                    key={photo.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/70 dark:bg-slate-950/60 flex flex-col"
                  >
                    <div className="aspect-[16/10] bg-slate-200 dark:bg-slate-800 relative">
                      <img
                        src={photo.image}
                        alt={photo.title}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-bold">
                        {photo.category}
                      </span>
                    </div>
                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2">
                          {photo.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          {photo.date} · {photo.location}
                        </p>
                      </div>
                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => openEditPhotoForm(photo)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={mediaBusy}
                          onClick={() => void handleDeletePhoto(photo)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-200 bg-white dark:bg-slate-900 text-[11px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Daftar Video */}
          {(mediaFilter === 'all' || mediaFilter === 'video') && (
            <div className="space-y-3 pt-2">
              <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Kanal Video YouTube ({filteredVideos.length})</span>
              </h5>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredVideos.map((video) => (
                  <div
                    key={video.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/70 dark:bg-slate-950/60 flex flex-col"
                  >
                    <div className="aspect-video bg-slate-900 relative">
                      <img
                        src={video.thumbnail}
                        alt={video.title}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-amber-600 text-white text-[10px] font-bold">
                        {video.category}
                      </span>
                      <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/75 text-white text-[10px] font-bold">
                        {video.duration}
                      </span>
                    </div>
                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2">
                          {video.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          {video.date}
                        </p>
                        {video.description && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                            {video.description}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => openEditVideoForm(video)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={mediaBusy}
                          onClick={() => void handleDeleteVideo(video)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-200 bg-white dark:bg-slate-900 text-[11px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {deletedBuiltInMediaItems.length > 0 && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
                Konten Media Bawaan Tersembunyi ({deletedBuiltInMediaItems.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {deletedBuiltInMediaItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={mediaBusy}
                    onClick={() => void handleRestoreMediaItem(item.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>
                      Pulihkan ({item.mediaType === 'video' ? 'Video' : 'Foto'}): {item.title}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
