import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ADMIN_EMAIL,
  auth,
  completeGoogleRedirectSignIn,
  DEFAULT_OFFICE_PROFILE,
  DEFAULT_ORG_STRUCTURE_ITEMS,
  DEFAULT_PORTAL_CONFIG,
  getLocalDateKey,
  isEligibleSessionUser,
  isGoogleAuthUser,
  isNipEmployeeEmail,
  mapFirebaseAuthError,
  mergeGalleryItems,
  mergeInformasiUnits,
  mergeNewsArticles,
  mergeOrgStructureItems,
  mergeServiceUnits,
  mergeVideoItems,
  recordGuestbookEntry,
  registerEmployeeNipRequest,
  registerPublicWithEmail,
  signInEmployeeWithNip,
  signInOperatorWithNip,
  signInPublicWithEmail,
  signInSuperAdminWithEmail,
  signInWithGoogleAndRecord,
  signOutGoogle,
  subscribeAllEmployeeRequests,
  subscribeInfoSectionData,
  subscribeInfoUnitConfigs,
  subscribeMediaCenterItems,
  subscribeMyEmployeeRequest,
  subscribeMyUserProfile,
  subscribeMyVerifiedEmployee,
  subscribeNewsArticles,
  subscribeOrgStructureItems,
  subscribePortalOfficeProfile,
  subscribePortalSystemConfig,
  subscribePtspTickets,
  subscribeServiceUnitConfigs,
  upsertGoogleUserProfile,
  type AccountTier,
  type CloudInfoSectionRecord,
  type CloudInfoUnitConfigRecord,
  type CloudNewsArticleRecord,
  type CloudPtspTicketRecord,
  type CloudServiceUnitConfigRecord,
  type EmployeeOperatorRole,
  type EmployeeRequestRecord,
  type EmployeeUnitCategory,
  type MediaCenterItemRecord,
  type OperatorUnitAssignment,
  type OrgStructureItemRecord,
  type PortalOfficeProfileRecord,
  type PortalSystemConfigRecord,
  type SeksiUnitId,
  type TicketSubscriptionScope,
  type UserProfileRecord,
  type VerifiedEmployeeRecord,
} from '@/src/firebase';
import { GALLERY_ITEMS, NEWS_ARTICLES, SERVICE_UNITS, VIDEO_ITEMS } from '@/src/data/kemenagData';
import { INFORMASI_UNITS, type InformasiUnitConfig } from '@/src/data/informasiData';
import type { GalleryItem, NewsArticle, ServiceUnit, VideoItem } from '@/src/types';

export type SuperAdminViewAsRole =
  | 'super_admin'
  | 'pimpinan'
  | 'operator_ptsp'
  | 'operator_seksi'
  | 'admin_berita'
  | 'pegawai'
  | 'public';

export interface SuperAdminViewAsConfig {
  role: SuperAdminViewAsRole;
  satkerUnitId: SeksiUnitId;
  employeeUnitCategory: EmployeeUnitCategory;
}

export interface GuestVisitorSession {
  guestId: string;
  fullName: string;
  originOrUnit: string;
  phone?: string;
  purpose: string;
  visitedAtLabel: string;
}

const DEFAULT_VIEW_AS_CONFIG: SuperAdminViewAsConfig = {
  role: 'super_admin',
  satkerUnitId: 'bimas-islam',
  employeeUnitCategory: 'kankemenag',
};

const SATKER_UNIT_TITLES: Record<SeksiUnitId, string> = {
  sekretariat: 'Subbag Tata Usaha / Sekretariat',
  'bimas-islam': 'Seksi Bimas Islam',
  pendis: 'Seksi Pendidikan Islam / Madrasah',
  'bimas-hindu': 'Penyelenggara Bimas Hindu',
  'bimas-kristen': 'Penyelenggara Bimas Kristen',
  kepegawaian: 'Analis SDM / Kepegawaian',
};

export interface PortalNotification {
  id: string;
  signature: string;
  kind: 'ticket' | 'employee' | 'admin';
  badge: string;
  tone: 'emerald' | 'amber' | 'sky' | 'rose' | 'indigo';
  title: string;
  message: string;
  timestampMs: number;
  timeLabel: string;
  read: boolean;
  actionView: 'layanan';
  targetUnitId?: string;
}

interface AuthRoleContextValue {
  user: User | null;
  isEligibleUser: boolean;
  isNipSession: boolean;
  authLoading: boolean;
  authError: string;
  isRealSuperAdmin: boolean;
  isSimulatingRole: boolean;
  viewAsConfig: SuperAdminViewAsConfig;
  setViewAsConfig: (next: Partial<SuperAdminViewAsConfig>) => void;
  resetViewAs: () => void;
  isAdmin: boolean;
  operatorRole: EmployeeOperatorRole;
  isOperatorPtsp: boolean;
  isOperatorSeksi: boolean;
  isAdminBerita: boolean;
  isPimpinan: boolean;
  assignedUnitId?: OperatorUnitAssignment;
  assignedUnitTitle?: string;
  myEmployeeRequest: EmployeeRequestRecord | null;
  myVerifiedEmployee: VerifiedEmployeeRecord | null;
  isVerifiedEmployee: boolean;
  isVerifiedKuaEmployee: boolean;
  isMasyarakatLogin: boolean;
  hasGoogleProvider: boolean;
  myUserProfile: UserProfileRecord | null;
  isRegisteredGoogleVisitor: boolean;
  guestVisitor: GuestVisitorSession | null;
  isOccasionalGuest: boolean;
  portalConfig: PortalSystemConfigRecord;
  accountTier: AccountTier | 'tamu';
  newsArticles: NewsArticle[];
  cloudNewsArticles: CloudNewsArticleRecord[];
  officeProfile: PortalOfficeProfileRecord;
  orgStructureItems: OrgStructureItemRecord[];
  cloudOrgStructureItems: OrgStructureItemRecord[];
  galleryItems: GalleryItem[];
  videoItems: VideoItem[];
  cloudMediaCenterItems: MediaCenterItemRecord[];
  serviceUnits: ServiceUnit[];
  cloudServiceUnitConfigs: CloudServiceUnitConfigRecord[];
  infoUnits: InformasiUnitConfig[];
  cloudInfoSections: CloudInfoSectionRecord[];
  cloudInfoUnitConfigs: CloudInfoUnitConfigRecord[];
  loginModalOpen: boolean;
  loginModalTab: 'google' | 'pegawai';
  loginModalPrompt: string;
  openLoginModal: (tab?: 'google' | 'pegawai', promptMessage?: string) => void;
  closeLoginModal: () => void;
  superAdminModalOpen: boolean;
  openSuperAdminModal: () => void;
  closeSuperAdminModal: () => void;
  adminConsoleTriggerCount: number;
  requestOpenAdminConsole: () => void;
  operatorModalOpen: boolean;
  openOperatorModal: () => void;
  closeOperatorModal: () => void;
  operatorConsoleTriggerCount: number;
  requestOpenOperatorConsole: () => void;
  serviceCatalogRedirectCount: number;
  signInWithGoogle: (options?: { skipRedirect?: boolean }) => Promise<User | null>;
  signInPublicWithEmail: (email: string, password: string) => Promise<User | null>;
  registerPublicWithEmail: (params: {
    fullName: string;
    email: string;
    password: string;
  }) => Promise<void>;
  checkInOccasionalGuest: (params: {
    fullName: string;
    originOrUnit: string;
    phone?: string;
    purpose: string;
  }) => Promise<GuestVisitorSession>;
  clearGuestVisitor: () => void;
  signInSuperAdminWithEmail: (email: string, password: string) => Promise<User | null>;
  signInOperatorWithNip: (nip: string, password: string) => Promise<User | null>;
  signInWithNip: (nip: string, password: string) => Promise<User | null>;
  registerWithNip: (params: {
    fullName: string;
    nip: string;
    password: string;
    jabatan: string;
    unitKerja: string;
    unitCategory: EmployeeUnitCategory;
  }) => Promise<User | null>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
  notifications: PortalNotification[];
  unreadCount: number;
  markNotificationRead: (signature: string) => void;
  markAllNotificationsRead: () => void;
}

const AuthRoleContext = createContext<AuthRoleContextValue | null>(null);

function formatRelativeTimeId(ms: number): string {
  if (!ms) return 'Baru saja';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  return new Date(ms).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function loadReadSignatures(uid: string): Record<string, true> {
  try {
    const raw = localStorage.getItem(`kemenag_mura_notif_read_v1_${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, true>) : {};
  } catch {
    return {};
  }
}

function saveReadSignatures(uid: string, map: Record<string, true>) {
  try {
    localStorage.setItem(`kemenag_mura_notif_read_v1_${uid}`, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function loadSessionViewAs(): SuperAdminViewAsConfig {
  try {
    const raw = sessionStorage.getItem('kemenag_mura_super_admin_view_as');
    if (!raw) return DEFAULT_VIEW_AS_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SuperAdminViewAsConfig>;
    return {
      role: parsed.role || 'super_admin',
      satkerUnitId: parsed.satkerUnitId || 'bimas-islam',
      employeeUnitCategory: parsed.employeeUnitCategory || 'kankemenag',
    };
  } catch {
    return DEFAULT_VIEW_AS_CONFIG;
  }
}

function loadSessionGuestVisitor(): GuestVisitorSession | null {
  try {
    const raw = sessionStorage.getItem('kemenag_mura_occasional_guest_v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GuestVisitorSession;
    if (parsed && parsed.guestId && parsed.fullName) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function AuthRoleProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string>('');
  const [myEmployeeRequest, setMyEmployeeRequest] = useState<EmployeeRequestRecord | null>(null);
  const [myVerifiedEmployee, setMyVerifiedEmployee] = useState<VerifiedEmployeeRecord | null>(null);
  const [myUserProfile, setMyUserProfile] = useState<UserProfileRecord | null>(null);
  const [myOrAllTickets, setMyOrAllTickets] = useState<CloudPtspTicketRecord[]>([]);
  const [adminPendingRequests, setAdminPendingRequests] = useState<EmployeeRequestRecord[]>([]);
  const [cloudNewsArticles, setCloudNewsArticles] = useState<CloudNewsArticleRecord[]>([]);
  const [officeProfile, setOfficeProfile] = useState<PortalOfficeProfileRecord>(
    DEFAULT_OFFICE_PROFILE
  );
  const [cloudOrgStructureItems, setCloudOrgStructureItems] = useState<OrgStructureItemRecord[]>(
    []
  );
  const [cloudMediaCenterItems, setCloudMediaCenterItems] = useState<MediaCenterItemRecord[]>([]);
  const [cloudServiceUnitConfigs, setCloudServiceUnitConfigs] = useState<
    CloudServiceUnitConfigRecord[]
  >([]);
  const [cloudInfoSections, setCloudInfoSections] = useState<CloudInfoSectionRecord[]>([]);
  const [cloudInfoUnitConfigs, setCloudInfoUnitConfigs] = useState<
    CloudInfoUnitConfigRecord[]
  >([]);
  const [portalConfig, setPortalConfig] = useState<PortalSystemConfigRecord>(DEFAULT_PORTAL_CONFIG);
  const [viewAsConfig, setViewAsConfigState] = useState<SuperAdminViewAsConfig>(() =>
    loadSessionViewAs()
  );
  const [guestVisitor, setGuestVisitor] = useState<GuestVisitorSession | null>(() =>
    loadSessionGuestVisitor()
  );
  const [readMap, setReadMap] = useState<Record<string, true>>({});

  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(false);
  const [loginModalTab, setLoginModalTab] = useState<'google' | 'pegawai'>('google');
  const [loginModalPrompt, setLoginModalPrompt] = useState<string>('');
  const [superAdminModalOpen, setSuperAdminModalOpen] = useState<boolean>(false);
  const [adminConsoleTriggerCount, setAdminConsoleTriggerCount] = useState<number>(0);
  const [operatorModalOpen, setOperatorModalOpen] = useState<boolean>(false);
  const [operatorConsoleTriggerCount, setOperatorConsoleTriggerCount] = useState<number>(0);
  const [serviceCatalogRedirectCount, setServiceCatalogRedirectCount] = useState<number>(0);

  const isEligibleUser = isEligibleSessionUser(user);
  const isNipSession = isNipEmployeeEmail(user?.email);
  const hasGoogleProvider = isGoogleAuthUser(user);

  const isRealSuperAdmin = Boolean(user?.email && user.email === ADMIN_EMAIL && user.emailVerified);
  const activeViewAsRole: SuperAdminViewAsRole = isRealSuperAdmin ? viewAsConfig.role : 'super_admin';
  const isSimulatingRole = Boolean(isRealSuperAdmin && activeViewAsRole !== 'super_admin');

  const isAdmin = Boolean(isRealSuperAdmin && activeViewAsRole === 'super_admin');

  const setViewAsConfig = (next: Partial<SuperAdminViewAsConfig>) => {
    setViewAsConfigState((prev) => {
      const merged = { ...prev, ...next };
      try {
        sessionStorage.setItem('kemenag_mura_super_admin_view_as', JSON.stringify(merged));
      } catch {
        // ignore storage quota errors
      }
      return merged;
    });
  };

  const resetViewAs = () => {
    setViewAsConfigState(DEFAULT_VIEW_AS_CONFIG);
    try {
      sessionStorage.removeItem('kemenag_mura_super_admin_view_as');
    } catch {
      // ignore
    }
  };

  const isVerifiedEmployee = isRealSuperAdmin
    ? activeViewAsRole !== 'public'
    : Boolean(isEligibleUser && myVerifiedEmployee?.status === 'active');

  const isVerifiedKuaEmployee = isRealSuperAdmin
    ? activeViewAsRole === 'super_admin' ||
      (activeViewAsRole === 'pegawai' && viewAsConfig.employeeUnitCategory === 'kua_kecamatan')
    : Boolean(
        isEligibleUser &&
          myVerifiedEmployee?.status === 'active' &&
          myVerifiedEmployee.unitCategory === 'kua_kecamatan'
      );

  const operatorRole: EmployeeOperatorRole = isRealSuperAdmin
    ? activeViewAsRole === 'pimpinan' ||
      activeViewAsRole === 'operator_ptsp' ||
      activeViewAsRole === 'operator_seksi' ||
      activeViewAsRole === 'admin_berita'
      ? activeViewAsRole
      : 'pegawai'
    : isEligibleUser && myVerifiedEmployee?.status === 'active'
    ? myVerifiedEmployee.operatorRole || 'pegawai'
    : 'pegawai';

  const isOperatorPtsp = operatorRole === 'operator_ptsp';
  const isOperatorSeksi = operatorRole === 'operator_seksi';
  const isAdminBerita = operatorRole === 'admin_berita';
  const isPimpinan = operatorRole === 'pimpinan';

  const assignedUnitId: OperatorUnitAssignment | undefined = isOperatorSeksi
    ? isRealSuperAdmin
      ? viewAsConfig.satkerUnitId
      : myVerifiedEmployee?.assignedUnitId
    : undefined;

  const assignedUnitTitle = isOperatorSeksi
    ? isRealSuperAdmin
      ? SATKER_UNIT_TITLES[viewAsConfig.satkerUnitId] || viewAsConfig.satkerUnitId
      : myVerifiedEmployee?.assignedUnitTitle
    : undefined;

  const isMasyarakatLogin = isRealSuperAdmin
    ? activeViewAsRole === 'public'
    : Boolean(user && !isRealSuperAdmin && !isVerifiedEmployee && !isNipSession);

  const isRegisteredGoogleVisitor = isRealSuperAdmin
    ? activeViewAsRole === 'public'
    : Boolean(user && hasGoogleProvider && myUserProfile);

  const isOccasionalGuest = Boolean(!user && guestVisitor);

  const accountTier: AccountTier | 'tamu' = !user
    ? 'tamu'
    : isAdmin
    ? 'admin'
    : isVerifiedEmployee
    ? 'pegawai'
    : 'masyarakat';

  const newsArticles = useMemo(
    () => mergeNewsArticles(NEWS_ARTICLES, cloudNewsArticles),
    [cloudNewsArticles]
  );

  const orgStructureItems = useMemo(
    () => mergeOrgStructureItems(DEFAULT_ORG_STRUCTURE_ITEMS, cloudOrgStructureItems),
    [cloudOrgStructureItems]
  );

  const galleryItems = useMemo(
    () => mergeGalleryItems(GALLERY_ITEMS, cloudMediaCenterItems),
    [cloudMediaCenterItems]
  );

  const videoItems = useMemo(
    () => mergeVideoItems(VIDEO_ITEMS, cloudMediaCenterItems),
    [cloudMediaCenterItems]
  );

  const serviceUnits = useMemo(
    () => mergeServiceUnits(SERVICE_UNITS, cloudServiceUnitConfigs),
    [cloudServiceUnitConfigs]
  );

  const infoUnits = useMemo(
    () => mergeInformasiUnits(INFORMASI_UNITS, cloudInfoSections, cloudInfoUnitConfigs),
    [cloudInfoSections, cloudInfoUnitConfigs]
  );

  useEffect(() => {
    const unsubNews = subscribeNewsArticles(
      (rows) => setCloudNewsArticles(rows),
      () => {
        // Fallback smoothly to static NEWS_ARTICLES on transient connectivity failure
      }
    );
    const unsubOfficeProfile = subscribePortalOfficeProfile(
      (prof) => setOfficeProfile(prof),
      () => {
        // Fallback smoothly to DEFAULT_OFFICE_PROFILE
      }
    );
    const unsubOrgStructure = subscribeOrgStructureItems(
      (rows) => setCloudOrgStructureItems(rows),
      () => {
        // Fallback smoothly to DEFAULT_ORG_STRUCTURE_ITEMS
      }
    );
    const unsubMediaCenter = subscribeMediaCenterItems(
      (rows) => setCloudMediaCenterItems(rows),
      () => {
        // Fallback smoothly to GALLERY_ITEMS & VIDEO_ITEMS
      }
    );
    const unsubServices = subscribeServiceUnitConfigs(
      (rows) => setCloudServiceUnitConfigs(rows),
      () => {
        // Fallback smoothly to static SERVICE_UNITS on transient connectivity failure
      }
    );
    const unsubInfo = subscribeInfoSectionData(
      (rows) => setCloudInfoSections(rows),
      () => {
        // Fallback smoothly to default INFORMASI_UNITS on transient connectivity failure
      }
    );
    const unsubInfoUnitCfgs = subscribeInfoUnitConfigs(
      (rows) => setCloudInfoUnitConfigs(rows),
      () => {
        // Fallback smoothly to default INFORMASI_UNITS metadata
      }
    );
    const unsubPortalCfg = subscribePortalSystemConfig(
      (cfg) => setPortalConfig(cfg),
      () => {
        // Fallback smoothly to DEFAULT_PORTAL_CONFIG
      }
    );
    return () => {
      unsubNews();
      unsubOfficeProfile();
      unsubOrgStructure();
      unsubMediaCenter();
      unsubServices();
      unsubInfo();
      unsubInfoUnitCfgs();
      unsubPortalCfg();
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
      if (currentUser) {
        setReadMap(loadReadSignatures(currentUser.uid));
        setGuestVisitor(null);
        try {
          sessionStorage.removeItem('kemenag_mura_occasional_guest_v1');
        } catch {
          // ignore
        }
        if (isEligibleSessionUser(currentUser)) {
          void upsertGoogleUserProfile(currentUser).catch(() => {
            // handled inside firebase.ts
          });
        }
      } else {
        setReadMap({});
        setViewAsConfigState(DEFAULT_VIEW_AS_CONFIG);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    let cancelled = false;
    void completeGoogleRedirectSignIn()
      .then((redirectUser) => {
        if (cancelled || !redirectUser) return;
        setLoginModalOpen(false);
        if (redirectUser.email !== ADMIN_EMAIL) {
          setServiceCatalogRedirectCount((c) => c + 1);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (!msg.includes('popup-closed-by-user') && !msg.includes('cancelled-popup-request')) {
          setAuthError(mapFirebaseAuthError(err, 'google'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user || !isEligibleUser) {
      setMyEmployeeRequest(null);
      setMyVerifiedEmployee(null);
      setMyUserProfile(null);
      setMyOrAllTickets([]);
      setAdminPendingRequests([]);
      return;
    }

    const unsubProfile = subscribeMyUserProfile(
      user.uid,
      (profile) => setMyUserProfile(profile),
      () => {
        // handled inside firebase.ts
      }
    );

    const unsubReq = subscribeMyEmployeeRequest(
      user.uid,
      (req) => setMyEmployeeRequest(req),
      () => {
        // handled inside firebase.ts
      }
    );

    const unsubEmp = subscribeMyVerifiedEmployee(
      user.uid,
      (emp) => setMyVerifiedEmployee(emp),
      () => {
        // handled inside firebase.ts
      }
    );

    const ticketScope: TicketSubscriptionScope =
      isAdmin || isOperatorPtsp || isPimpinan
        ? { mode: 'all' }
        : isOperatorSeksi && assignedUnitId && assignedUnitId !== 'all'
        ? { mode: 'unit', unitId: assignedUnitId }
        : { mode: 'mine' };

    const unsubTickets = subscribePtspTickets(
      user,
      ticketScope,
      (rows) => setMyOrAllTickets(rows),
      () => {
        // handled inside firebase.ts
      }
    );

    let unsubAdminReqs: (() => void) | null = null;
    if (isRealSuperAdmin || isAdmin) {
      unsubAdminReqs = subscribeAllEmployeeRequests(
        (rows) => setAdminPendingRequests(rows),
        () => {
          // handled inside firebase.ts
        }
      );
    } else {
      setAdminPendingRequests([]);
    }

    return () => {
      unsubProfile();
      unsubReq();
      unsubEmp();
      unsubTickets();
      if (unsubAdminReqs) unsubAdminReqs();
    };
  }, [user, isEligibleUser, isRealSuperAdmin, isAdmin, isOperatorPtsp, isOperatorSeksi, isPimpinan, assignedUnitId]);

  // Automatic daily Guestbook (Buku Tamu) check-in for logged-in Pegawai and Google/Email Public users
  useEffect(() => {
    if (!portalConfig.autoGuestbookEnabled) return;
    if (!user || !isEligibleUser || isRealSuperAdmin) return;

    const dateKey = getLocalDateKey();

    if (myVerifiedEmployee?.status === 'active') {
      const storageKey = `kemenag_mura_gb_checked_${user.uid}_pegawai_${dateKey}`;
      try {
        if (localStorage.getItem(storageKey)) return;
      } catch {
        // ignore storage restrictions
      }
      void recordGuestbookEntry({
        visitorType: 'pegawai',
        userId: user.uid,
        fullName: myVerifiedEmployee.fullName || user.displayName || 'Pegawai Kemenag Mura',
        email: user.email || myVerifiedEmployee.email,
        nip: myVerifiedEmployee.nip,
        originOrUnit: myVerifiedEmployee.unitKerja || 'Kankemenag Kab. Murung Raya',
        purpose: 'Akses Layanan Kepegawaian & Portal PTSP',
        deterministicDaily: true,
      }).then(() => {
        try {
          localStorage.setItem(storageKey, '1');
        } catch {
          // ignore
        }
      });
      return;
    }

    if (!isNipSession) {
      const storageKey = `kemenag_mura_gb_checked_${user.uid}_public_${dateKey}`;
      try {
        if (localStorage.getItem(storageKey)) return;
      } catch {
        // ignore
      }
      void recordGuestbookEntry({
        visitorType: 'public_google',
        userId: user.uid,
        fullName: user.displayName || user.email?.split('@')[0] || 'Pengunjung Portal',
        email: user.email || undefined,
        originOrUnit: hasGoogleProvider ? 'Masyarakat Umum (Akun Google)' : 'Masyarakat Umum (Akun Email)',
        purpose: 'Akses Layanan Publik PTSP Digital',
        deterministicDaily: true,
      }).then(() => {
        try {
          localStorage.setItem(storageKey, '1');
        } catch {
          // ignore
        }
      });
    }
  }, [
    portalConfig.autoGuestbookEnabled,
    user,
    isEligibleUser,
    isRealSuperAdmin,
    isNipSession,
    hasGoogleProvider,
    myVerifiedEmployee,
  ]);

  const requestOpenAdminConsole = () => {
    setAdminConsoleTriggerCount((c) => c + 1);
  };

  const requestOpenOperatorConsole = () => {
    setOperatorConsoleTriggerCount((c) => c + 1);
  };

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (typeof e.key !== 'string' || !e.key) return;
      const key = e.key.toLowerCase();
      const isCtrlAltAdmin = e.ctrlKey && e.altKey && !e.metaKey && (key === 'a' || key === 'k');
      const isAltShiftAdmin = e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && key === 'a';
      const isCtrlAltOperator = e.ctrlKey && e.altKey && !e.metaKey && key === 'z';

      if (isCtrlAltOperator) {
        e.preventDefault();
        if (!isRealSuperAdmin && (isOperatorPtsp || isOperatorSeksi || isAdminBerita || isPimpinan)) {
          setOperatorModalOpen(false);
          setSuperAdminModalOpen(false);
          setLoginModalOpen(false);
          setOperatorConsoleTriggerCount((c) => c + 1);
        } else {
          setAuthError('');
          setLoginModalOpen(false);
          setSuperAdminModalOpen(false);
          setOperatorModalOpen((prev) => !prev);
        }
        return;
      }

      if (!isCtrlAltAdmin && !isAltShiftAdmin) return;

      e.preventDefault();
      if (isRealSuperAdmin) {
        setSuperAdminModalOpen(false);
        setOperatorModalOpen(false);
        setLoginModalOpen(false);
        setAdminConsoleTriggerCount((c) => c + 1);
      } else {
        setAuthError('');
        setLoginModalOpen(false);
        setOperatorModalOpen(false);
        setSuperAdminModalOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [isRealSuperAdmin, isOperatorPtsp, isOperatorSeksi, isAdminBerita, isPimpinan]);

  const openLoginModal = (tab: 'google' | 'pegawai' = 'google', promptMessage?: string) => {
    setAuthError('');
    setSuperAdminModalOpen(false);
    setOperatorModalOpen(false);
    setLoginModalTab(tab);
    if (promptMessage !== undefined) {
      setLoginModalPrompt(promptMessage);
    } else if (!loginModalOpen) {
      setLoginModalPrompt('');
    }
    setLoginModalOpen(true);
  };

  const closeLoginModal = () => {
    setLoginModalOpen(false);
    setLoginModalPrompt('');
  };

  const openSuperAdminModal = () => {
    setAuthError('');
    setLoginModalOpen(false);
    setOperatorModalOpen(false);
    setSuperAdminModalOpen(true);
  };

  const closeSuperAdminModal = () => {
    setSuperAdminModalOpen(false);
  };

  const openOperatorModal = () => {
    setAuthError('');
    setLoginModalOpen(false);
    setSuperAdminModalOpen(false);
    setOperatorModalOpen(true);
  };

  const closeOperatorModal = () => {
    setOperatorModalOpen(false);
  };

  const signInWithGoogle = async (options?: { skipRedirect?: boolean }): Promise<User | null> => {
    setAuthError('');
    try {
      const loggedIn = await signInWithGoogleAndRecord();
      if (!loggedIn) {
        return null;
      }
      setLoginModalOpen(false);
      if (!options?.skipRedirect && loggedIn.email !== ADMIN_EMAIL) {
        setServiceCatalogRedirectCount((c) => c + 1);
      }
      return loggedIn;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user') && !msg.includes('cancelled-popup-request')) {
        setAuthError(mapFirebaseAuthError(err, 'google'));
      }
      return null;
    }
  };

  const handleSignInPublicWithEmail = async (
    email: string,
    password: string
  ): Promise<User | null> => {
    setAuthError('');
    try {
      const loggedIn = await signInPublicWithEmail(email, password);
      setLoginModalOpen(false);
      if (loggedIn && loggedIn.email !== ADMIN_EMAIL) {
        setServiceCatalogRedirectCount((c) => c + 1);
      }
      return loggedIn;
    } catch (err) {
      const friendly = mapFirebaseAuthError(err, 'masyarakat');
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const handleRegisterPublicWithEmail = async (params: {
    fullName: string;
    email: string;
    password: string;
  }): Promise<void> => {
    setAuthError('');
    try {
      await registerPublicWithEmail(params);
    } catch (err) {
      const friendly = mapFirebaseAuthError(err, 'masyarakat');
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const handleSignInSuperAdminWithEmail = async (
    email: string,
    password: string
  ): Promise<User | null> => {
    setAuthError('');
    try {
      const loggedIn = await signInSuperAdminWithEmail(email, password);
      setSuperAdminModalOpen(false);
      setAdminConsoleTriggerCount((c) => c + 1);
      return loggedIn;
    } catch (err) {
      const friendly = mapFirebaseAuthError(err, 'admin');
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const handleSignInOperatorWithNip = async (
    nip: string,
    password: string
  ): Promise<User | null> => {
    setAuthError('');
    try {
      const result = await signInOperatorWithNip(nip, password);
      setOperatorModalOpen(false);
      setOperatorConsoleTriggerCount((c) => c + 1);
      return result.user;
    } catch (err) {
      const friendly = mapFirebaseAuthError(err, 'nip');
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const signInWithNip = async (nip: string, password: string): Promise<User | null> => {
    setAuthError('');
    try {
      const loggedIn = await signInEmployeeWithNip(nip, password);
      setLoginModalOpen(false);
      if (loggedIn) {
        setServiceCatalogRedirectCount((c) => c + 1);
      }
      return loggedIn;
    } catch (err) {
      const friendly = mapFirebaseAuthError(err);
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const registerWithNip = async (params: {
    fullName: string;
    nip: string;
    password: string;
    jabatan: string;
    unitKerja: string;
    unitCategory: EmployeeUnitCategory;
  }): Promise<User | null> => {
    setAuthError('');
    try {
      const created = await registerEmployeeNipRequest(params);
      setLoginModalOpen(false);
      if (created) {
        setServiceCatalogRedirectCount((c) => c + 1);
      }
      return created;
    } catch (err) {
      const friendly = mapFirebaseAuthError(err);
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const checkInOccasionalGuest = async (params: {
    fullName: string;
    originOrUnit: string;
    phone?: string;
    purpose: string;
  }): Promise<GuestVisitorSession> => {
    setAuthError('');
    const fullName = params.fullName.trim();
    const originOrUnit = params.originOrUnit.trim();
    const purpose = params.purpose.trim();
    const phone = params.phone?.trim();

    if (fullName.length < 2) {
      throw new Error('Nama lengkap wajib diisi minimal 2 huruf.');
    }
    if (originOrUnit.length < 2) {
      throw new Error('Asal instansi / alamat wajib diisi.');
    }
    if (purpose.length < 2) {
      throw new Error('Keperluan layanan wajib diisi.');
    }

    const guestId = `tamu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    let visitedAtLabel = new Date().toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    if (portalConfig.autoGuestbookEnabled) {
      const saved = await recordGuestbookEntry({
        visitorType: 'public_tamu',
        userId: guestId,
        fullName,
        originOrUnit,
        phone,
        purpose,
        deterministicDaily: false,
      });
      visitedAtLabel = saved.visitedAtLabel;
    }

    const sessionData: GuestVisitorSession = {
      guestId,
      fullName,
      originOrUnit,
      phone: phone || undefined,
      purpose,
      visitedAtLabel,
    };
    setGuestVisitor(sessionData);
    try {
      sessionStorage.setItem('kemenag_mura_occasional_guest_v1', JSON.stringify(sessionData));
    } catch {
      // ignore
    }
    setLoginModalOpen(false);
    setServiceCatalogRedirectCount((c) => c + 1);
    return sessionData;
  };

  const clearGuestVisitor = () => {
    setGuestVisitor(null);
    try {
      sessionStorage.removeItem('kemenag_mura_occasional_guest_v1');
    } catch {
      // ignore
    }
  };

  const signOut = async (): Promise<void> => {
    setAuthError('');
    resetViewAs();
    clearGuestVisitor();
    await signOutGoogle();
  };

  const notifications = useMemo<PortalNotification[]>(() => {
    if (!user || !isEligibleUser) return [];

    const items: PortalNotification[] = [];

    const isTicketOperator = isAdmin || isOperatorPtsp || isOperatorSeksi || isPimpinan;

    // 1. Ticket notifications
    myOrAllTickets.forEach((t) => {
      const ts = t.updatedAt?.toMillis?.() ?? t.createdAt?.toMillis?.() ?? Date.now();
      const timeLabel = formatRelativeTimeId(ts) || t.submittedAtLabel;
      const isMine = t.userId === user.uid;

      if (isTicketOperator && !isMine) {
        if ((isAdmin || isOperatorPtsp) && t.status === 'Diproses Verifikasi') {
          const sig = `adm_tk_${t.id}_${t.status}_${t.updatedAt?.toMillis?.() ?? 0}`;
          items.push({
            id: `adm-tk-${t.id}`,
            signature: sig,
            kind: 'admin',
            badge: 'Tiket Masuk Baru',
            tone: 'sky',
            title: `${t.ticketNo} · ${t.serviceTitle}`,
            message: `Pemohon: ${t.applicantName} (${t.unitTitle}). Segera verifikasi di ${
              isAdmin ? 'Konsol Super Admin' : 'Konsol Operator PTSP'
            }.`,
            timestampMs: ts,
            timeLabel,
            read: Boolean(readMap[sig]),
            actionView: 'layanan',
            targetUnitId: t.unitId,
          });
        } else if (isOperatorSeksi && t.status === 'Disposisi ke Seksi') {
          const sig = `sek_tk_${t.id}_${t.status}_${t.updatedAt?.toMillis?.() ?? 0}`;
          items.push({
            id: `sek-tk-${t.id}`,
            signature: sig,
            kind: 'admin',
            badge: 'Disposisi Seksi Baru',
            tone: 'indigo',
            title: `${t.ticketNo} · ${t.serviceTitle}`,
            message: `Dikirim oleh Operator PTSP (${t.dispatchedBy || 'PTSP'}). Periksa kelengkapan berkas di Konsol Operator Seksi.`,
            timestampMs: ts,
            timeLabel,
            read: Boolean(readMap[sig]),
            actionView: 'layanan',
            targetUnitId: t.dispatchedUnitId || t.unitId,
          });
        } else if ((isAdmin || isPimpinan) && t.status === 'Siap TTE') {
          const sig = `adm_tte_${t.id}_${t.status}_${t.updatedAt?.toMillis?.() ?? 0}`;
          items.push({
            id: `adm-tte-${t.id}`,
            signature: sig,
            kind: 'admin',
            badge: 'Siap TTE Pimpinan',
            tone: 'indigo',
            title: `${t.ticketNo} · ${t.serviceTitle}`,
            message: `Berkas dinyatakan lengkap oleh ${t.dispatchedUnitTitle || t.unitTitle}. Menunggu pengesahan TTE Pimpinan.`,
            timestampMs: ts,
            timeLabel,
            read: Boolean(readMap[sig]),
            actionView: 'layanan',
            targetUnitId: t.unitId,
          });
        }
        return;
      }

      const tone: PortalNotification['tone'] =
        t.status === 'TTE Sah (Selesai)' || t.status === 'Selesai'
          ? 'emerald'
          : t.status === 'Ditolak PTSP' || t.status === 'Ditolak Seksi'
          ? 'rose'
          : t.status === 'Perlu Revisi' || t.status === 'Menunggu Berkas'
          ? 'amber'
          : t.status === 'Siap TTE'
          ? 'indigo'
          : 'sky';

      const defaultMsg =
        t.status === 'TTE Sah (Selesai)' || t.status === 'Selesai'
          ? `Permohonan ${t.serviceTitle} telah selesai dan disahkan TTE.`
          : t.status === 'Ditolak PTSP'
          ? `Permohonan ${t.serviceTitle} ditolak oleh petugas PTSP.`
          : t.status === 'Ditolak Seksi'
          ? `Permohonan ${t.serviceTitle} ditolak/dikembalikan oleh ${t.dispatchedUnitTitle || 'Admin Seksi'}. Klik tombol Perbaikan pada riwayat tiket untuk memperbaiki berkas.`
          : t.status === 'Diterima PTSP'
          ? `Tiket ${t.serviceTitle} telah diterima petugas PTSP dan siap didisposisikan.`
          : t.status === 'Disposisi ke Seksi'
          ? `Permohonan diteruskan ke ${t.dispatchedUnitTitle || t.unitTitle} untuk telaah berkas.`
          : t.status === 'Telaah Seksi'
          ? `Kelengkapan berkas sedang ditelaah oleh ${t.dispatchedUnitTitle || t.unitTitle}.`
          : t.status === 'Siap TTE'
          ? `Berkas usulan dinyatakan lengkap oleh Seksi dan dikirim ke Pimpinan untuk TTE.`
          : t.status === 'Perlu Revisi' || t.status === 'Menunggu Berkas'
          ? `Mohon lengkapi/perbaiki berkas persyaratan untuk layanan ${t.serviceTitle}.`
          : `Berkas ${t.serviceTitle} sedang dalam antrean verifikasi petugas PTSP.`;

      const sig = `tk_${t.id}_${t.status}_${t.adminNote ?? ''}`;
      items.push({
        id: `tk-${t.id}`,
        signature: sig,
        kind: 'ticket',
        badge: t.status === 'Diproses Verifikasi' ? 'Menunggu Verifikasi' : t.status,
        tone,
        title: `${t.ticketNo} · ${t.serviceTitle}`,
        message: t.adminNote ? `Pesan Petugas: ${t.adminNote}` : defaultMsg,
        timestampMs: ts,
        timeLabel,
        read: Boolean(readMap[sig]),
        actionView: 'layanan',
        targetUnitId: t.unitId,
      });
    });

    // 2. Employee verification status notifications for user
    if (!isAdmin && myVerifiedEmployee) {
      const ts = myVerifiedEmployee.updatedAt?.toMillis?.() ?? myVerifiedEmployee.verifiedAt?.toMillis?.() ?? Date.now();
      const isActive = myVerifiedEmployee.status === 'active';
      const sig = `emp_ver_${myVerifiedEmployee.uid}_${myVerifiedEmployee.status}_${myVerifiedEmployee.unitCategory}_${myVerifiedEmployee.operatorRole}_${ts}`;
      items.push({
        id: `emp-ver-${myVerifiedEmployee.uid}`,
        signature: sig,
        kind: 'employee',
        badge: isActive
          ? isPimpinan
            ? 'Akun Pimpinan Aktif'
            : isOperatorPtsp
            ? 'Operator PTSP Aktif'
            : isOperatorSeksi
            ? 'Operator Seksi Aktif'
            : isAdminBerita
            ? 'Admin Berita Aktif'
            : 'Akun Pegawai Aktif'
          : 'Akses Pegawai Nonaktif',
        tone: isActive ? 'indigo' : 'rose',
        title: isActive
          ? isPimpinan
            ? 'Akun Pimpinan TTE Aktif'
            : isOperatorPtsp
            ? 'Akun Operator PTSP Aktif'
            : isAdminBerita
            ? 'Akun Admin Berita Aktif'
            : isOperatorSeksi
            ? `Akun Operator ${myVerifiedEmployee.assignedUnitTitle || 'Seksi'} Aktif`
            : 'Verifikasi Pegawai Disetujui Super Admin'
          : 'Status Akses Kepegawaian Dicabut',
        message: isActive
          ? `NIP ${myVerifiedEmployee.nip} (${myVerifiedEmployee.unitKerja}) aktif. Akses menu Kepegawaian${
              myVerifiedEmployee.unitCategory === 'kua_kecamatan'
                ? ' & Tauliyah Wali Hakim KUA'
                : ''
            }${
              isPimpinan
                ? ' & Konsol Pengesahan TTE Pimpinan'
                : isOperatorPtsp
                ? ' & Konsol Operator PTSP'
                : isAdminBerita
                ? ' & Konsol Admin Berita'
                : isOperatorSeksi
                ? ` & Konsol Operator ${myVerifiedEmployee.assignedUnitTitle || 'Seksi'}`
                : ''
            } terbuka.`
          : 'Akses kepegawaian Anda dinonaktifkan sementara oleh Super Admin.',
        timestampMs: ts,
        timeLabel: formatRelativeTimeId(ts),
        read: Boolean(readMap[sig]),
        actionView: 'layanan',
        targetUnitId: 'kepegawaian',
      });
    } else if (!isAdmin && myEmployeeRequest) {
      const ts = myEmployeeRequest.updatedAt?.toMillis?.() ?? myEmployeeRequest.createdAt?.toMillis?.() ?? Date.now();
      const sig = `emp_req_${myEmployeeRequest.uid}_${myEmployeeRequest.status}_${myEmployeeRequest.adminNote ?? ''}`;
      const statusLabel =
        myEmployeeRequest.status === 'pending'
          ? 'Menunggu Verifikasi'
          : myEmployeeRequest.status === 'rejected'
          ? 'Verifikasi Ditolak'
          : 'Disetujui';
      items.push({
        id: `emp-req-${myEmployeeRequest.uid}`,
        signature: sig,
        kind: 'employee',
        badge: statusLabel,
        tone: myEmployeeRequest.status === 'rejected' ? 'rose' : 'amber',
        title:
          myEmployeeRequest.status === 'rejected'
            ? 'Pengajuan Verifikasi Pegawai Ditolak Super Admin'
            : 'Pengajuan Verifikasi Pegawai Sedang Ditinjau',
        message:
          myEmployeeRequest.adminNote ||
          `Permohonan NIP ${myEmployeeRequest.nip} (${myEmployeeRequest.unitKerja}) sedang diperiksa oleh Super Admin.`,
        timestampMs: ts,
        timeLabel: formatRelativeTimeId(ts),
        read: Boolean(readMap[sig]),
        actionView: 'layanan',
        targetUnitId: 'kepegawaian',
      });
    }

    // 3. Super Admin notifications for pending employee requests
    if (isAdmin) {
      adminPendingRequests
        .filter((req) => req.status === 'pending')
        .forEach((req) => {
          const ts = req.updatedAt?.toMillis?.() ?? req.createdAt?.toMillis?.() ?? Date.now();
          const sig = `adm_emp_${req.uid}_${req.status}_${ts}`;
          items.push({
            id: `adm-emp-${req.uid}`,
            signature: sig,
            kind: 'admin',
            badge: 'Verifikasi Pegawai',
            tone: 'amber',
            title: `Permintaan Pegawai: ${req.fullName}`,
            message: `NIP ${req.nip} · ${req.unitKerja} menunggu persetujuan di Konsol Super Admin.`,
            timestampMs: ts,
            timeLabel: formatRelativeTimeId(ts),
            read: Boolean(readMap[sig]),
            actionView: 'layanan',
            targetUnitId: 'kepegawaian',
          });
        });
    }

    items.sort((a, b) => b.timestampMs - a.timestampMs);
    return items.slice(0, 20);
  }, [
    user,
    isEligibleUser,
    isAdmin,
    isOperatorPtsp,
    isOperatorSeksi,
    isPimpinan,
    myOrAllTickets,
    myVerifiedEmployee,
    myEmployeeRequest,
    adminPendingRequests,
    readMap,
  ]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const markNotificationRead = (signature: string) => {
    if (!user) return;
    setReadMap((prev) => {
      if (prev[signature]) return prev;
      const next = { ...prev, [signature]: true as const };
      saveReadSignatures(user.uid, next);
      return next;
    });
  };

  const markAllNotificationsRead = () => {
    if (!user) return;
    setReadMap((prev) => {
      const next = { ...prev };
      notifications.forEach((n) => {
        next[n.signature] = true;
      });
      saveReadSignatures(user.uid, next);
      return next;
    });
  };

  return (
    <AuthRoleContext.Provider
      value={{
        user,
        isEligibleUser,
        isNipSession,
        authLoading,
        authError,
        isRealSuperAdmin,
        isSimulatingRole,
        viewAsConfig,
        setViewAsConfig,
        resetViewAs,
        isAdmin,
        operatorRole,
        isOperatorPtsp,
        isOperatorSeksi,
        isAdminBerita,
        isPimpinan,
        assignedUnitId,
        assignedUnitTitle,
        myEmployeeRequest,
        myVerifiedEmployee,
        isVerifiedEmployee,
        isVerifiedKuaEmployee,
        isMasyarakatLogin,
        hasGoogleProvider,
        myUserProfile,
        isRegisteredGoogleVisitor,
        guestVisitor,
        isOccasionalGuest,
        portalConfig,
        accountTier,
        newsArticles,
        cloudNewsArticles,
        officeProfile,
        orgStructureItems,
        cloudOrgStructureItems,
        galleryItems,
        videoItems,
        cloudMediaCenterItems,
        serviceUnits,
        cloudServiceUnitConfigs,
        infoUnits,
        cloudInfoSections,
        cloudInfoUnitConfigs,
        loginModalOpen,
        loginModalTab,
        loginModalPrompt,
        openLoginModal,
        closeLoginModal,
        superAdminModalOpen,
        openSuperAdminModal,
        closeSuperAdminModal,
        adminConsoleTriggerCount,
        requestOpenAdminConsole,
        operatorModalOpen,
        openOperatorModal,
        closeOperatorModal,
        operatorConsoleTriggerCount,
        requestOpenOperatorConsole,
        serviceCatalogRedirectCount,
        signInWithGoogle,
        signInPublicWithEmail: handleSignInPublicWithEmail,
        registerPublicWithEmail: handleRegisterPublicWithEmail,
        checkInOccasionalGuest,
        clearGuestVisitor,
        signInSuperAdminWithEmail: handleSignInSuperAdminWithEmail,
        signInOperatorWithNip: handleSignInOperatorWithNip,
        signInWithNip,
        registerWithNip,
        signOut,
        clearAuthError: () => setAuthError(''),
        notifications,
        unreadCount,
        markNotificationRead,
        markAllNotificationsRead,
      }}
    >
      {children}
    </AuthRoleContext.Provider>
  );
}

export function useAuthRole(): AuthRoleContextValue {
  const ctx = useContext(AuthRoleContext);
  if (!ctx) {
    throw new Error('useAuthRole must be used inside AuthRoleProvider');
  }
  return ctx;
}
