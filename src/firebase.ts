import { deleteApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Timestamp,
  type FirestoreSettings,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  GalleryItem,
  NewsArticle,
  RequirementFileType,
  RequirementUploadConfig,
  SatkerClassification,
  ServiceUnit,
  SubService,
  VideoItem,
} from '@/src/types';
import type {
  InfoMetric,
  InfoOrgNode,
  InfoSection,
  InformasiUnitConfig,
} from '@/src/data/informasiData';
import {
  isSafeHttpOrRelativeUrl,
  isSafeHttpsUrl,
  isSafePortraitImageDataUrl,
  validateStrongPassword,
} from '@/src/utils/security';
import { resolveClientIpAddress, sanitizeIpAddress } from '@/src/utils/clientIp';

const app = initializeApp(firebaseConfig);
function createFirestoreClient() {
  const settings = (
    typeof window !== 'undefined' && typeof XMLHttpRequest !== 'undefined'
      ? { experimentalForceLongPolling: true, useFetchStreams: false }
      : {}
  ) as FirestoreSettings;
  try {
    return initializeFirestore(app, settings, firebaseConfig.firestoreDatabaseId);
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}
export const db = createFirestoreClient();
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export const ADMIN_EMAIL = 'kemenagmuraptsp@gmail.com';

export type AccountTier = 'masyarakat' | 'pegawai' | 'admin';

export type EmployeeUnitCategory = 'kankemenag' | 'kua_kecamatan' | 'madrasah';

export type EmployeeOperatorRole =
  | 'pegawai'
  | 'operator_ptsp'
  | 'operator_seksi'
  | 'admin_berita'
  | 'pimpinan';

export type OperatorUnitAssignment =
  | 'all'
  | 'sekretariat'
  | 'bimas-islam'
  | 'pendis'
  | 'bimas-hindu'
  | 'bimas-kristen'
  | 'kepegawaian';

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  lastLoginIp?: string;
  createdAt?: Timestamp | null;
  lastLoginAt?: Timestamp | null;
}

export interface DownloadLogRecord {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  documentId: string;
  documentTitle: string;
  category: 'zakat' | 'imsakiyah';
  year: number;
  downloadedAt?: Timestamp | null;
}

export interface EmployeeRequestRecord {
  uid: string;
  email: string;
  fullName: string;
  nip: string;
  jabatan: string;
  unitKerja: string;
  unitCategory: EmployeeUnitCategory;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string;
  reviewedBy?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface VerifiedEmployeeRecord {
  uid: string;
  email: string;
  fullName: string;
  nip: string;
  jabatan: string;
  unitKerja: string;
  unitCategory: EmployeeUnitCategory;
  operatorRole: EmployeeOperatorRole;
  assignedUnitId?: OperatorUnitAssignment;
  assignedUnitTitle?: string;
  status: 'active' | 'revoked';
  verifiedBy: string;
  verifiedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CloudNewsArticleRecord extends NewsArticle {
  isDeleted?: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type SeksiUnitId =
  | 'sekretariat'
  | 'bimas-islam'
  | 'pendis'
  | 'bimas-hindu'
  | 'bimas-kristen'
  | 'kepegawaian';

export interface CloudInfoSectionRecord {
  id: string;
  seksiUnitId: SeksiUnitId;
  infoUnitId: string;
  sectionId: string;
  sectionLabel: string;
  title: string;
  subtitle: string;
  updatedAtLabel: string;
  columns: string[];
  rows: string[][];
  rowCount: number;
  metrics?: InfoMetric[];
  orgNodes?: InfoOrgNode[];
  footnote?: string;
  isDeleted?: boolean;
  updatedByName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CloudInfoUnitConfigRecord {
  id: string;
  seksiUnitId: SeksiUnitId;
  infoUnitId: string;
  title: string;
  shortTitle: string;
  description: string;
  externalUrl?: string;
  updatedByName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CloudServiceUnitConfigRecord {
  id: string;
  unitId: SeksiUnitId;
  code: string;
  title: string;
  shortDesc: string;
  officer: string;
  subServices: SubService[];
  subServiceCount: number;
  updatedByName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type PtspTicketStatus =
  | 'Diproses Verifikasi'
  | 'Diterima PTSP'
  | 'Ditolak PTSP'
  | 'Disposisi ke Seksi'
  | 'Telaah Seksi'
  | 'Ditolak Seksi'
  | 'Perlu Revisi'
  | 'Siap TTE'
  | 'TTE Sah (Selesai)'
  | 'Menunggu Berkas'
  | 'Selesai';

export type TicketEmailDeliveryStatus = 'sent' | 'pending_smtp' | 'failed';

export interface CloudPtspTicketRecord {
  id: string;
  ticketNo: string;
  userId: string;
  userEmail: string;
  recipientEmail?: string;
  accountTier: AccountTier;
  unitId: string;
  unitTitle: string;
  subServiceId: string;
  serviceTitle: string;
  applicantName: string;
  phone: string;
  institution?: string;
  nip?: string;
  notes?: string;
  status: PtspTicketStatus;
  adminNote?: string;
  dispatchedToSeksi?: boolean;
  dispatchedUnitId?: SeksiUnitId;
  dispatchedUnitTitle?: string;
  dispatchedBy?: string;
  seksiReviewer?: string;
  tteSentToLeader?: boolean;
  tteLeaderNote?: string;
  checkedDocsPattern?: string;
  verifiedDocsCount?: number;
  totalDocsCount?: number;
  uploadedDocsCount?: number;
  tteDocNumber?: string;
  tteSignerName?: string;
  tteSignerTitle?: string;
  tteSignerNip?: string;
  tteSignedAtLabel?: string;
  emailNotifiedTo?: string;
  emailDeliveryStatus?: TicketEmailDeliveryStatus;
  emailNotifiedAtLabel?: string;
  submittedAtLabel: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type TicketAttachmentMimeType =
  | 'application/pdf'
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp';

export interface TicketAttachmentDraft {
  requirementIndex: number;
  requirementLabel: string;
  fileName: string;
  mimeType: TicketAttachmentMimeType;
  fileSize: number;
  dataUrl: string;
}

export interface CloudPtspTicketAttachment extends TicketAttachmentDraft {
  id: string;
  ticketId: string;
  userId: string;
  createdAt?: Timestamp | null;
}

function clampStr(value: string | null | undefined, max: number, fallback = ''): string {
  const clean = (value ?? '').trim();
  if (!clean) return fallback;
  return clean.slice(0, max);
}

function formatTodayLabel(): string {
  return new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function sanitizeNipDigits(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 20);
}

export function nipToEmployeeEmail(nip: string): string {
  const digits = sanitizeNipDigits(nip);
  if (digits.length < 8 || digits.length > 20) {
    throw new Error('NIP harus terdiri dari 8 sampai 20 digit angka.');
  }
  return `${digits}@pegawai.kemenagmura.id`;
}

export function isNipEmployeeEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return /^[0-9]{8,20}@pegawai\.kemenagmura\.id$/i.test(email.trim());
}

export function isEligibleSessionUser(user: User | null): boolean {
  if (!user) return false;
  return Boolean(user.emailVerified || isNipEmployeeEmail(user.email));
}

export function isGoogleAuthUser(user: User | null): boolean {
  if (!user || !user.emailVerified || isNipEmployeeEmail(user.email)) return false;
  return Boolean(user.providerData?.some((p) => p.providerId === 'google.com'));
}

export function mapFirebaseAuthError(
  error: unknown,
  context: 'nip' | 'admin' | 'google' | 'masyarakat' = 'nip'
): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const msg = error instanceof Error ? error.message : String(error ?? '');

  if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
    const host =
      typeof window !== 'undefined' && window.location.hostname
        ? window.location.hostname
        : 'domain aplikasi ini';
    return `Login Google belum aktif karena domain "${host}" belum ditambahkan ke Authorized Domains pada Firebase Authentication project ini. Pengelola website dapat menambahkannya pada panduan di bawah.`;
  }
  if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
    return 'Jendela pop-up login Google diblokir browser. Harap izinkan pop-up untuk situs ini lalu coba masuk dengan Google kembali.';
  }
  if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
    return 'Metode login Email/Password belum diaktifkan di Firebase Console (Authentication > Sign-in method). Silakan aktifkan terlebih dahulu.';
  }
  if (code === 'auth/invalid-email') {
    return 'Format alamat email tidak valid. Pastikan penulisan email sudah benar.';
  }
  if (
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password'
  ) {
    if (context === 'admin') {
      return 'Kredensial Super Admin tidak sesuai, atau akun belum diaktifkan/disetel kata sandinya di Firebase Auth.';
    }
    if (context === 'masyarakat') {
      return 'Email atau kata sandi yang Anda masukkan tidak sesuai.';
    }
    return 'NIP atau Password yang Anda masukkan tidak sesuai.';
  }
  if (code === 'auth/email-already-in-use') {
    if (context === 'admin') {
      return 'Akun Super Admin sudah terdaftar di Firebase Auth. Gunakan "Kirim Tautan Atur/Reset Sandi" jika perlu menyetel ulang kata sandi.';
    }
    if (context === 'masyarakat') {
      return 'Alamat email ini tidak dapat didaftarkan ulang. Silakan masuk menggunakan akun yang ada atau gunakan fitur Lupa Kata Sandi.';
    }
    return 'NIP ini sudah terdaftar. Silakan langsung masuk menggunakan NIP dan Password Anda.';
  }
  if (code === 'auth/weak-password') {
    return 'Kata sandi terlalu lemah. Gunakan minimal 8 karakter dengan kombinasi huruf dan angka.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Terlalu banyak percobaan login gagal. Silakan tunggu beberapa saat sebelum mencoba lagi.';
  }
  if (msg && !msg.includes('Firebase:') && !msg.includes('auth/')) {
    return msg;
  }
  return 'Terjadi kendala saat proses autentikasi. Silakan coba lagi.';
}

export async function signInWithGoogleAndRecord(): Promise<User | null> {
  try {
    const credential = await signInWithPopup(auth, googleProvider);
    const user = credential.user;
    await upsertGoogleUserProfile(user);
    return user;
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    const isTopLevelWindow =
      typeof window !== 'undefined' && window.self === window.top;
    if (
      isTopLevelWindow &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment')
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw error;
  }
}

export async function completeGoogleRedirectSignIn(): Promise<User | null> {
  const result = await getRedirectResult(auth);
  if (!result?.user) return null;
  await upsertGoogleUserProfile(result.user);
  return result.user;
}

export async function signInPublicWithEmail(
  email: string,
  password: string
): Promise<User> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Masukkan alamat email yang valid.');
  }
  if (cleanEmail === ADMIN_EMAIL) {
    throw new Error('Email atau kata sandi yang Anda masukkan tidak sesuai.');
  }
  if (isNipEmployeeEmail(cleanEmail)) {
    throw new Error('Akun pegawai NIP silakan masuk melalui tab "Login Pegawai (NIP)".');
  }
  if (!password || password.length < 6) {
    throw new Error('Kata sandi wajib diisi minimal 6 karakter.');
  }

  const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
  await credential.user.reload();

  if (!credential.user.emailVerified) {
    try {
      await sendEmailVerification(credential.user);
    } catch {
      // Ignore Firebase rate-limit error if verification email was recently sent
    }
    await signOut(auth);
    throw new Error(
      `Email ${cleanEmail} belum diverifikasi. Tautan verifikasi baru telah dikirim ke kotak masuk/spam ${cleanEmail}. Klik tautan tersebut lalu login kembali.`
    );
  }

  await credential.user.getIdToken(true);
  await upsertGoogleUserProfile(credential.user);
  return credential.user;
}

export async function registerPublicWithEmail(params: {
  fullName: string;
  email: string;
  password: string;
}): Promise<void> {
  const cleanName = clampStr(params.fullName, 120);
  const cleanEmail = params.email.trim().toLowerCase();
  const password = params.password;

  if (cleanName.length < 2) {
    throw new Error('Nama lengkap wajib diisi minimal 2 huruf.');
  }
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Masukkan alamat email yang valid.');
  }
  if (cleanEmail === ADMIN_EMAIL) {
    throw new Error('Alamat email ini tidak tersedia untuk pendaftaran akun masyarakat.');
  }
  if (isNipEmployeeEmail(cleanEmail)) {
    throw new Error('Email domain pegawai silakan mendaftar melalui tab "Login Pegawai (NIP)".');
  }
  const passwordErr = validateStrongPassword(password);
  if (passwordErr) {
    throw new Error(passwordErr);
  }

  const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  try {
    await updateProfile(credential.user, { displayName: cleanName });
    await sendEmailVerification(credential.user);
  } finally {
    await signOut(auth);
  }
}

export async function sendPublicPasswordResetEmail(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Isi alamat email Anda terlebih dahulu untuk mengirim tautan atur ulang kata sandi.');
  }
  if (cleanEmail === ADMIN_EMAIL) {
    // Do not leak admin panel shortcut or account status in public reset flow
    return;
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    // Prevent account enumeration on password reset
    if (code === 'auth/user-not-found') {
      return;
    }
    throw err;
  }
}

export async function signInSuperAdminWithEmail(email: string, password: string): Promise<User> {
  const cleanEmail = email.trim().toLowerCase();
  if (cleanEmail !== ADMIN_EMAIL) {
    throw new Error('Kredensial Super Admin tidak sesuai.');
  }
  if (!password || password.length < 6) {
    throw new Error('Password wajib diisi minimal 6 karakter.');
  }
  const credential = await signInWithEmailAndPassword(auth, ADMIN_EMAIL, password);
  if (!credential.user.emailVerified) {
    try {
      await sendEmailVerification(credential.user);
    } catch {
      // Ignore rate-limit error if verification email was recently sent
    }
    await signOut(auth);
    throw new Error(
      `Email ${ADMIN_EMAIL} belum terverifikasi satu kali. Tautan verifikasi telah dikirim ke kotak masuk ${ADMIN_EMAIL} — klik tautan di email tersebut lalu login kembali.`
    );
  }
  await credential.user.getIdToken(true);
  await upsertGoogleUserProfile(credential.user);
  return credential.user;
}

export async function activateSuperAdminEmailAccount(
  email: string,
  password: string
): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (cleanEmail !== ADMIN_EMAIL) {
    throw new Error('Aktivasi Super Admin hanya berlaku untuk akun resmi pengelola.');
  }
  const passwordErr = validateStrongPassword(password);
  if (passwordErr) {
    throw new Error(passwordErr);
  }
  const credential = await createUserWithEmailAndPassword(auth, ADMIN_EMAIL, password);
  try {
    await sendEmailVerification(credential.user);
  } finally {
    await signOut(auth);
  }
}

export async function sendSuperAdminPasswordResetEmail(): Promise<void> {
  await sendPasswordResetEmail(auth, ADMIN_EMAIL);
}

export async function signInEmployeeWithNip(nip: string, password: string): Promise<User> {
  const email = nipToEmployeeEmail(nip);
  if (!password || password.length < 6) {
    throw new Error('Password wajib diisi minimal 6 karakter.');
  }
  const credential = await signInWithEmailAndPassword(auth, email, password);
  await upsertGoogleUserProfile(credential.user);
  return credential.user;
}

export async function signInOperatorWithNip(
  nip: string,
  password: string
): Promise<{
  user: User;
  operatorRole: 'operator_ptsp' | 'operator_seksi' | 'admin_berita' | 'pimpinan';
  assignedUnitTitle?: string;
}> {
  const email = nipToEmployeeEmail(nip);
  if (!password || password.length < 6) {
    throw new Error('Password wajib diisi minimal 6 karakter.');
  }
  const credential = await signInWithEmailAndPassword(auth, email, password);
  const loggedInUser = credential.user;
  await loggedInUser.getIdToken(true);

  const empRef = doc(db, 'verifiedEmployees', loggedInUser.uid);
  let empSnap;
  try {
    empSnap = await getDocFromServer(empRef);
  } catch {
    empSnap = await getDoc(empRef);
  }

  if (!empSnap.exists()) {
    await signOut(auth);
    throw new Error(
      'Akun NIP ini belum aktif sebagai Operator PTSP, Admin Satker, Admin Berita, atau Pimpinan. Hubungi Super Admin atau masuk melalui menu Login Pegawai (NIP).'
    );
  }

  const data = empSnap.data();
  const status = String(data.status ?? '');
  const role = String(data.operatorRole ?? 'pegawai');

  if (status !== 'active') {
    await signOut(auth);
    throw new Error(
      'Status kepegawaian akun ini sedang nonaktif atau dicabut oleh Super Admin.'
    );
  }

  if (
    role !== 'operator_ptsp' &&
    role !== 'operator_seksi' &&
    role !== 'admin_berita' &&
    role !== 'pimpinan'
  ) {
    await signOut(auth);
    throw new Error(
      'NIP ini berstatus Pegawai biasa (bukan Operator PTSP / Admin Satker / Admin Berita / Pimpinan). Silakan masuk melalui tombol Login > Login Pegawai (NIP).'
    );
  }

  await upsertGoogleUserProfile(loggedInUser);
  return {
    user: loggedInUser,
    operatorRole: role,
    assignedUnitTitle: data.assignedUnitTitle ? String(data.assignedUnitTitle) : undefined,
  };
}

export async function registerEmployeeNipRequest(params: {
  fullName: string;
  nip: string;
  password: string;
  jabatan: string;
  unitKerja: string;
  unitCategory: EmployeeUnitCategory;
}): Promise<User> {
  const { fullName, nip, password, jabatan, unitKerja, unitCategory } = params;
  const digits = sanitizeNipDigits(nip);
  const email = nipToEmployeeEmail(digits);
  const cleanFullName = clampStr(fullName, 120);

  if (cleanFullName.length < 2) {
    throw new Error('Nama lengkap wajib diisi.');
  }
  const passwordErr = validateStrongPassword(password);
  if (passwordErr) {
    throw new Error(passwordErr);
  }

  const credential = await createUserWithEmailAndPassword(auth, email, password);
  const user = credential.user;
  await updateProfile(user, { displayName: cleanFullName });
  await upsertGoogleUserProfile(user, cleanFullName);
  await submitEmployeeVerificationRequest({
    user,
    fullName: cleanFullName,
    nip: digits,
    jabatan,
    unitKerja,
    unitCategory,
  });
  return user;
}

export async function provisionEmployeeAccountByAdmin(params: {
  adminUser: User;
  fullName: string;
  nip: string;
  password: string;
  jabatan: string;
  unitKerja: string;
  unitCategory: EmployeeUnitCategory;
  operatorRole?: EmployeeOperatorRole;
  assignedUnitId?: OperatorUnitAssignment;
  assignedUnitTitle?: string;
}): Promise<{ uid: string; email: string }> {
  const {
    adminUser,
    fullName,
    nip,
    password,
    jabatan,
    unitKerja,
    unitCategory,
    operatorRole = 'pegawai',
    assignedUnitId,
    assignedUnitTitle,
  } = params;
  const digits = sanitizeNipDigits(nip);
  const email = nipToEmployeeEmail(digits);
  const cleanFullName = clampStr(fullName, 120);

  if (cleanFullName.length < 2) {
    throw new Error('Nama lengkap wajib diisi.');
  }
  const passwordErr = validateStrongPassword(password);
  if (passwordErr) {
    throw new Error(passwordErr);
  }

  const secName = 'kemenag-admin-emp-provisioner';
  const existingSec = getApps().find((a) => a.name === secName);
  const secApp = existingSec || initializeApp(firebaseConfig, secName);
  const secAuth = getAuth(secApp);

  try {
    const credential = await createUserWithEmailAndPassword(secAuth, email, password);
    const createdUser = credential.user;
    await updateProfile(createdUser, { displayName: cleanFullName });
    const uid = createdUser.uid;
    await signOut(secAuth);

    await approveEmployeeVerification({
      adminUser,
      targetUid: uid,
      email,
      fullName: cleanFullName,
      nip: digits,
      jabatan,
      unitKerja,
      unitCategory,
      operatorRole,
      assignedUnitId,
      assignedUnitTitle,
      adminNote: 'Akun didaftarkan dan diaktifkan langsung oleh Super Admin.',
    });

    return { uid, email };
  } finally {
    if (!existingSec) {
      await deleteApp(secApp).catch(() => {});
    }
  }
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

const inFlightProfileUpserts = new Map<string, Promise<void>>();

export async function upsertGoogleUserProfile(
  user: User,
  preferredDisplayName?: string
): Promise<void> {
  const existingTask = inFlightProfileUpserts.get(user.uid);
  if (existingTask) {
    return existingTask;
  }

  const task = (async () => {
    const path = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);
    const displayName = clampStr(
      preferredDisplayName || user.displayName || user.email?.split('@')[0],
      120,
      'Pengguna Portal'
    );
    const email = clampStr(user.email, 160);
    const rawPhotoUrl = clampStr(user.photoURL, 500);
    const photoURL = isSafeHttpsUrl(rawPhotoUrl) ? rawPhotoUrl : '';

    if (!email) return;

    try {
      await user.getIdToken();
      const detectedIp = await resolveClientIpAddress();
      let snap;
      try {
        snap = await getDocFromServer(userRef);
      } catch {
        snap = await getDoc(userRef);
      }

      if (!snap.exists()) {
        const payload: Record<string, unknown> = {
          uid: user.uid,
          displayName,
          email,
          createdAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
        };
        if (photoURL) {
          payload.photoURL = photoURL;
        }
        if (detectedIp) {
          payload.lastLoginIp = detectedIp;
        }
        await setDoc(userRef, payload);
      } else {
        const updatePayload: Record<string, unknown> = {
          displayName,
          lastLoginAt: serverTimestamp(),
        };
        if (photoURL) {
          updatePayload.photoURL = photoURL;
        }
        if (detectedIp) {
          updatePayload.lastLoginIp = detectedIp;
        }
        await updateDoc(userRef, updatePayload);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  })().finally(() => {
    inFlightProfileUpserts.delete(user.uid);
  });

  inFlightProfileUpserts.set(user.uid, task);
  return task;
}

export async function recordDocumentDownload(params: {
  user: User;
  documentId: string;
  documentTitle: string;
  category: 'zakat' | 'imsakiyah';
  year: number;
}): Promise<void> {
  const { user, documentId, documentTitle, category, year } = params;
  const safeDocId = documentId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
  const logId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `downloadLogs/${logId}`;

  const payload = {
    userId: user.uid,
    userName: clampStr(user.displayName || user.email?.split('@')[0], 120, 'Pengguna Google'),
    userEmail: clampStr(user.email, 160),
    documentId: safeDocId,
    documentTitle: clampStr(documentTitle, 200),
    category,
    year: Math.round(year),
    downloadedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'downloadLogs', logId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeUserDownloadLogs(
  user: User,
  isAdmin: boolean,
  onData: (logs: DownloadLogRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'downloadLogs';
  const colRef = collection(db, path);
  const q = isAdmin
    ? query(colRef, limit(100))
    : query(colRef, where('userId', '==', user.uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: DownloadLogRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId ?? ''),
          userName: String(data.userName ?? ''),
          userEmail: String(data.userEmail ?? ''),
          documentId: String(data.documentId ?? ''),
          documentTitle: String(data.documentTitle ?? ''),
          category: data.category === 'zakat' ? 'zakat' : 'imsakiyah',
          year: Number(data.year ?? 2026),
          downloadedAt: (data.downloadedAt as Timestamp | null) ?? null,
        };
      });

      rows.sort((a, b) => {
        const ta = a.downloadedAt?.toMillis?.() ?? Date.now();
        const tb = b.downloadedAt?.toMillis?.() ?? Date.now();
        return tb - ta;
      });
      onData(rows);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeAllGoogleUsers(
  onData: (users: UserProfileRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'users';
  const q = query(collection(db, path), limit(250));

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: UserProfileRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid ?? d.id),
          displayName: String(data.displayName ?? ''),
          email: String(data.email ?? ''),
          photoURL: data.photoURL ? String(data.photoURL) : undefined,
          lastLoginIp: data.lastLoginIp ? String(data.lastLoginIp) : undefined,
          createdAt: (data.createdAt as Timestamp | null) ?? null,
          lastLoginAt: (data.lastLoginAt as Timestamp | null) ?? null,
        };
      });

      rows.sort((a, b) => {
        const ta = a.lastLoginAt?.toMillis?.() ?? 0;
        const tb = b.lastLoginAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
      onData(rows);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

/* -------------------------------------------------------------------------- */
/* EMPLOYEE VERIFICATION & STRICT KEPEGAWAIAN ACCESS CONTROL                 */
/* -------------------------------------------------------------------------- */

function normalizeUnitCategory(raw: unknown): EmployeeUnitCategory {
  if (raw === 'kua_kecamatan' || raw === 'madrasah') return raw;
  return 'kankemenag';
}

function mapEmployeeRequest(uid: string, data: Record<string, unknown>): EmployeeRequestRecord {
  const statusRaw = String(data.status ?? 'pending');
  const status: EmployeeRequestRecord['status'] =
    statusRaw === 'approved' || statusRaw === 'rejected' ? statusRaw : 'pending';
  return {
    uid: String(data.uid ?? uid),
    email: String(data.email ?? ''),
    fullName: String(data.fullName ?? ''),
    nip: String(data.nip ?? ''),
    jabatan: String(data.jabatan ?? ''),
    unitKerja: String(data.unitKerja ?? ''),
    unitCategory: normalizeUnitCategory(data.unitCategory),
    status,
    adminNote: data.adminNote ? String(data.adminNote) : undefined,
    reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
    createdAt: (data.createdAt as Timestamp | null) ?? null,
    updatedAt: (data.updatedAt as Timestamp | null) ?? null,
  };
}

function normalizeOperatorRole(raw: unknown): EmployeeOperatorRole {
  if (
    raw === 'operator_ptsp' ||
    raw === 'operator_seksi' ||
    raw === 'admin_berita' ||
    raw === 'pimpinan'
  ) {
    return raw;
  }
  return 'pegawai';
}

function normalizeAssignedUnitId(raw: unknown): OperatorUnitAssignment | undefined {
  if (
    raw === 'all' ||
    raw === 'sekretariat' ||
    raw === 'bimas-islam' ||
    raw === 'pendis' ||
    raw === 'bimas-hindu' ||
    raw === 'bimas-kristen' ||
    raw === 'kepegawaian'
  ) {
    return raw;
  }
  return undefined;
}

function mapVerifiedEmployee(uid: string, data: Record<string, unknown>): VerifiedEmployeeRecord {
  return {
    uid: String(data.uid ?? uid),
    email: String(data.email ?? ''),
    fullName: String(data.fullName ?? ''),
    nip: String(data.nip ?? ''),
    jabatan: String(data.jabatan ?? ''),
    unitKerja: String(data.unitKerja ?? ''),
    unitCategory: normalizeUnitCategory(data.unitCategory),
    operatorRole: normalizeOperatorRole(data.operatorRole),
    assignedUnitId: normalizeAssignedUnitId(data.assignedUnitId),
    assignedUnitTitle: data.assignedUnitTitle ? String(data.assignedUnitTitle) : undefined,
    status: data.status === 'revoked' ? 'revoked' : 'active',
    verifiedBy: String(data.verifiedBy ?? ''),
    verifiedAt: (data.verifiedAt as Timestamp | null) ?? null,
    updatedAt: (data.updatedAt as Timestamp | null) ?? null,
  };
}

export function subscribeMyEmployeeRequest(
  uid: string,
  onData: (req: EmployeeRequestRecord | null) => void,
  onError: (err: unknown) => void
): () => void {
  const path = `employeeRequests/${uid}`;
  return onSnapshot(
    doc(db, 'employeeRequests', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapEmployeeRequest(snap.id, snap.data()));
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeMyVerifiedEmployee(
  uid: string,
  onData: (emp: VerifiedEmployeeRecord | null) => void,
  onError: (err: unknown) => void
): () => void {
  const path = `verifiedEmployees/${uid}`;
  return onSnapshot(
    doc(db, 'verifiedEmployees', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapVerifiedEmployee(snap.id, snap.data()));
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function submitEmployeeVerificationRequest(params: {
  user: User;
  fullName: string;
  nip: string;
  jabatan: string;
  unitKerja: string;
  unitCategory: EmployeeUnitCategory;
}): Promise<void> {
  const { user, fullName, nip, jabatan, unitKerja, unitCategory } = params;
  const path = `employeeRequests/${user.uid}`;
  const reqRef = doc(db, 'employeeRequests', user.uid);
  const cleanNip = clampStr(nip.replace(/[^0-9A-Za-z\-\s]/g, ''), 30);
  const cleanFullName = clampStr(fullName, 120);
  const cleanJabatan = clampStr(jabatan, 120);
  const cleanUnitKerja = clampStr(unitKerja, 150);
  const email = clampStr(user.email, 160);

  if (cleanNip.length < 8 || cleanFullName.length < 2 || cleanJabatan.length < 2 || cleanUnitKerja.length < 2) {
    throw new Error('Lengkapi Nama Lengkap, NIP (minimal 8 karakter), Jabatan, dan Unit Kerja.');
  }

  try {
    const snap = await getDoc(reqRef);
    if (!snap.exists()) {
      await setDoc(reqRef, {
        uid: user.uid,
        email,
        fullName: cleanFullName,
        nip: cleanNip,
        jabatan: cleanJabatan,
        unitKerja: cleanUnitKerja,
        unitCategory,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(reqRef, {
        fullName: cleanFullName,
        nip: cleanNip,
        jabatan: cleanJabatan,
        unitKerja: cleanUnitKerja,
        unitCategory,
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAllEmployeeRequests(
  onData: (rows: EmployeeRequestRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'employeeRequests';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => mapEmployeeRequest(d.id, d.data()));
      rows.sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0);
      });
      onData(rows);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeAllVerifiedEmployees(
  onData: (rows: VerifiedEmployeeRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'verifiedEmployees';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => mapVerifiedEmployee(d.id, d.data()));
      rows.sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
      onData(rows);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function approveEmployeeVerification(params: {
  adminUser: User;
  targetUid: string;
  email: string;
  fullName: string;
  nip: string;
  jabatan: string;
  unitKerja: string;
  unitCategory: EmployeeUnitCategory;
  operatorRole?: EmployeeOperatorRole;
  assignedUnitId?: OperatorUnitAssignment;
  assignedUnitTitle?: string;
  adminNote?: string;
}): Promise<void> {
  const {
    adminUser,
    targetUid,
    email,
    fullName,
    nip,
    jabatan,
    unitKerja,
    unitCategory,
    operatorRole = 'pegawai',
    assignedUnitId,
    assignedUnitTitle,
    adminNote,
  } = params;
  const adminEmail = clampStr(adminUser.email, 160);
  const empPath = `verifiedEmployees/${targetUid}`;
  const empRef = doc(db, 'verifiedEmployees', targetUid);
  const reqRef = doc(db, 'employeeRequests', targetUid);
  const cleanNip = clampStr(nip.replace(/[^0-9A-Za-z\-\s]/g, ''), 30);

  const resolvedUnitId: OperatorUnitAssignment =
    operatorRole === 'operator_seksi'
      ? assignedUnitId || 'sekretariat'
      : 'all';

  const resolvedUnitTitle =
    operatorRole === 'operator_ptsp'
      ? 'Semua Layanan PTSP'
      : operatorRole === 'pimpinan'
      ? 'Pimpinan (Pengesahan TTE)'
      : operatorRole === 'admin_berita'
      ? 'Admin Berita (Publikasi & Satker)'
      : operatorRole === 'operator_seksi'
      ? clampStr(assignedUnitTitle || resolvedUnitId, 100)
      : 'Pegawai Kemenag Mura';

  try {
    const existingEmp = await getDoc(empRef);
    if (!existingEmp.exists()) {
      await setDoc(empRef, {
        uid: targetUid,
        email: clampStr(email, 160),
        fullName: clampStr(fullName, 120),
        nip: cleanNip,
        jabatan: clampStr(jabatan, 120),
        unitKerja: clampStr(unitKerja, 150),
        unitCategory,
        operatorRole,
        assignedUnitId: resolvedUnitId,
        assignedUnitTitle: resolvedUnitTitle,
        status: 'active',
        verifiedBy: adminEmail,
        verifiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(empRef, {
        fullName: clampStr(fullName, 120),
        nip: cleanNip,
        jabatan: clampStr(jabatan, 120),
        unitKerja: clampStr(unitKerja, 150),
        unitCategory,
        operatorRole,
        assignedUnitId: resolvedUnitId,
        assignedUnitTitle: resolvedUnitTitle,
        status: 'active',
        verifiedBy: adminEmail,
        updatedAt: serverTimestamp(),
      });
    }

    const reqSnap = await getDoc(reqRef);
    if (reqSnap.exists()) {
      const note = clampStr(adminNote, 300, 'Disetujui Super Admin Kemenag Kab. Murung Raya.');
      await updateDoc(reqRef, {
        status: 'approved',
        unitCategory,
        adminNote: note,
        reviewedBy: adminEmail,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, empPath);
  }
}

export async function updateVerifiedEmployeeCategory(params: {
  adminUser: User;
  targetUid: string;
  unitCategory: EmployeeUnitCategory;
}): Promise<void> {
  const { adminUser, targetUid, unitCategory } = params;
  const path = `verifiedEmployees/${targetUid}`;
  const adminEmail = clampStr(adminUser.email, 160);

  try {
    await updateDoc(doc(db, 'verifiedEmployees', targetUid), {
      unitCategory,
      verifiedBy: adminEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateVerifiedEmployeeDetails(params: {
  adminUser: User;
  targetUid: string;
  fullName: string;
  nip: string;
  jabatan: string;
  unitKerja: string;
  unitCategory: EmployeeUnitCategory;
  operatorRole: EmployeeOperatorRole;
  assignedUnitId?: OperatorUnitAssignment;
  assignedUnitTitle?: string;
  status: 'active' | 'revoked';
}): Promise<void> {
  const {
    adminUser,
    targetUid,
    fullName,
    nip,
    jabatan,
    unitKerja,
    unitCategory,
    operatorRole,
    assignedUnitId,
    assignedUnitTitle,
    status,
  } = params;
  const path = `verifiedEmployees/${targetUid}`;
  const adminEmail = clampStr(adminUser.email, 160);
  const cleanNip = clampStr(nip.replace(/[^0-9A-Za-z\-\s]/g, ''), 30);

  const resolvedUnitId: OperatorUnitAssignment =
    operatorRole === 'operator_seksi'
      ? assignedUnitId || 'sekretariat'
      : 'all';

  const resolvedUnitTitle =
    operatorRole === 'operator_ptsp'
      ? 'Semua Layanan PTSP'
      : operatorRole === 'pimpinan'
      ? 'Pimpinan (Pengesahan TTE)'
      : operatorRole === 'admin_berita'
      ? 'Admin Berita (Publikasi & Satker)'
      : operatorRole === 'operator_seksi'
      ? clampStr(assignedUnitTitle || resolvedUnitId, 100)
      : 'Pegawai Kemenag Mura';

  try {
    await updateDoc(doc(db, 'verifiedEmployees', targetUid), {
      fullName: clampStr(fullName, 120),
      nip: cleanNip,
      jabatan: clampStr(jabatan, 120),
      unitKerja: clampStr(unitKerja, 150),
      unitCategory,
      operatorRole,
      assignedUnitId: resolvedUnitId,
      assignedUnitTitle: resolvedUnitTitle,
      status,
      verifiedBy: adminEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVerifiedEmployeeAccount(targetUid: string): Promise<void> {
  const path = `verifiedEmployees/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'verifiedEmployees', targetUid));
    const reqRef = doc(db, 'employeeRequests', targetUid);
    const reqSnap = await getDoc(reqRef).catch(() => null);
    if (reqSnap?.exists()) {
      await deleteDoc(reqRef).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function rejectEmployeeVerification(params: {
  adminUser: User;
  targetUid: string;
  adminNote: string;
}): Promise<void> {
  const { adminUser, targetUid, adminNote } = params;
  const path = `employeeRequests/${targetUid}`;
  const adminEmail = clampStr(adminUser.email, 160);
  const note = clampStr(
    adminNote,
    300,
    'Data NIP/Unit Kerja belum sesuai dengan database kepegawaian Kankemenag Murung Raya.'
  );

  try {
    await updateDoc(doc(db, 'employeeRequests', targetUid), {
      status: 'rejected',
      adminNote: note,
      reviewedBy: adminEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleVerifiedEmployeeStatus(params: {
  adminUser: User;
  targetUid: string;
  nextStatus: 'active' | 'revoked';
}): Promise<void> {
  const { adminUser, targetUid, nextStatus } = params;
  const path = `verifiedEmployees/${targetUid}`;
  const adminEmail = clampStr(adminUser.email, 160);

  try {
    await updateDoc(doc(db, 'verifiedEmployees', targetUid), {
      status: nextStatus,
      verifiedBy: adminEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/* -------------------------------------------------------------------------- */
/* CLOUD PTSP TICKETS (LINKED TO GOOGLE USER / VERIFIED EMPLOYEE)             */
/* -------------------------------------------------------------------------- */

const ALLOWED_ATTACHMENT_MIME_SET = new Set<TicketAttachmentMimeType>([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export async function createCloudPtspTicket(params: {
  user: User;
  accountTier: AccountTier;
  unitId: string;
  unitTitle: string;
  subServiceId: string;
  serviceTitle: string;
  applicantName: string;
  phone: string;
  recipientEmail?: string;
  institution?: string;
  nip?: string;
  notes?: string;
  totalDocsCount?: number;
  attachments?: TicketAttachmentDraft[];
}): Promise<CloudPtspTicketRecord> {
  const {
    user,
    accountTier,
    unitId,
    unitTitle,
    subServiceId,
    serviceTitle,
    applicantName,
    phone,
    recipientEmail,
    institution,
    nip,
    notes,
    totalDocsCount,
    attachments = [],
  } = params;

  const year = new Date().getFullYear();
  const num = Math.floor(1000 + Math.random() * 9000);
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const prefix = unitId === 'kepegawaian' ? 'KEP' : 'PTSP';
  const ticketNo = `${prefix}-MURA-${year}-${num}-${suffix}`.slice(0, 40);
  const id = `tk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `ptspTickets/${id}`;
  const submittedAtLabel = formatTodayLabel();

  const safeUnitId = unitId.toLowerCase().replace(/[^a-z0-9\-]/g, '-').slice(0, 40);
  const safeSubId = subServiceId.toLowerCase().replace(/[^a-z0-9\-]/g, '-').slice(0, 60);

  const validAttachments = attachments
    .filter(
      (att) =>
        att &&
        ALLOWED_ATTACHMENT_MIME_SET.has(att.mimeType) &&
        typeof att.dataUrl === 'string' &&
        att.dataUrl.length >= 20 &&
        att.dataUrl.length <= 960000 &&
        /^data:(application\/pdf|image\/jpeg|image\/png|image\/webp);base64,[A-Za-z0-9+/=]+$/.test(
          att.dataUrl
        )
    )
    .slice(0, 40);

  const payload: Record<string, unknown> = {
    id,
    ticketNo,
    userId: user.uid,
    userEmail: clampStr(user.email, 160),
    accountTier,
    unitId: safeUnitId,
    unitTitle: clampStr(unitTitle, 100),
    subServiceId: safeSubId,
    serviceTitle: clampStr(serviceTitle, 200),
    applicantName: clampStr(applicantName, 120),
    phone: clampStr(phone, 30),
    status: 'Diproses Verifikasi',
    uploadedDocsCount: validAttachments.length,
    submittedAtLabel,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (
    typeof totalDocsCount === 'number' &&
    Number.isFinite(totalDocsCount) &&
    totalDocsCount >= 0
  ) {
    payload.totalDocsCount = Math.max(0, Math.min(40, Math.trunc(totalDocsCount)));
    payload.verifiedDocsCount = 0;
  }

  const cleanRecipientEmail = clampStr(recipientEmail, 160).toLowerCase();
  const cleanInst = clampStr(institution, 160);
  const cleanNip = clampStr(nip, 30);
  const cleanNotes = clampStr(notes, 1000);
  if (cleanRecipientEmail && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanRecipientEmail)) {
    payload.recipientEmail = cleanRecipientEmail;
  }
  if (cleanInst) payload.institution = cleanInst;
  if (cleanNip) payload.nip = cleanNip;
  if (cleanNotes) payload.notes = cleanNotes;

  try {
    await user.getIdToken();
    await setDoc(doc(db, 'ptspTickets', id), payload);
    for (let i = 0; i < validAttachments.length; i += 1) {
      const att = validAttachments[i];
      const safeReqIdx = Math.max(0, Math.min(40, Math.trunc(att.requirementIndex)));
      const attId = `att_${safeReqIdx}_${Date.now()}_${i}`;
      const attPath = `ptspTickets/${id}/attachments/${attId}`;
      try {
        await setDoc(doc(db, 'ptspTickets', id, 'attachments', attId), {
          id: attId,
          ticketId: id,
          userId: user.uid,
          requirementIndex: safeReqIdx,
          requirementLabel: clampStr(att.requirementLabel, 300, `Berkas Persyaratan ${safeReqIdx + 1}`),
          fileName: clampStr(att.fileName, 180, `berkas-${safeReqIdx + 1}`),
          mimeType: att.mimeType,
          fileSize: Math.max(1, Math.min(10485760, Math.trunc(att.fileSize || 1))),
          dataUrl: att.dataUrl,
          createdAt: serverTimestamp(),
        });
      } catch (attErr) {
        handleFirestoreError(attErr, OperationType.CREATE, attPath);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id,
    ticketNo,
    userId: user.uid,
    userEmail: clampStr(user.email, 160),
    accountTier,
    unitId: safeUnitId,
    unitTitle: clampStr(unitTitle, 100),
    subServiceId: safeSubId,
    serviceTitle: clampStr(serviceTitle, 200),
    applicantName: clampStr(applicantName, 120),
    phone: clampStr(phone, 30),
    institution: cleanInst || undefined,
    nip: cleanNip || undefined,
    notes: cleanNotes || undefined,
    status: 'Diproses Verifikasi',
    totalDocsCount:
      typeof totalDocsCount === 'number'
        ? Math.max(0, Math.min(40, Math.trunc(totalDocsCount)))
        : undefined,
    verifiedDocsCount: typeof totalDocsCount === 'number' ? 0 : undefined,
    uploadedDocsCount: validAttachments.length,
    submittedAtLabel,
    createdAt: null,
    updatedAt: null,
  };
}

export async function fetchTicketAttachments(
  ticketId: string
): Promise<CloudPtspTicketAttachment[]> {
  const path = `ptspTickets/${ticketId}/attachments`;
  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    const q = query(collection(db, 'ptspTickets', ticketId, 'attachments'), limit(45));
    const snapshot = await getDocs(q);
    const rows: CloudPtspTicketAttachment[] = snapshot.docs.map((d) => {
      const data = d.data();
      const rawMime = String(data.mimeType ?? 'application/pdf') as TicketAttachmentMimeType;
      const mimeType: TicketAttachmentMimeType = ALLOWED_ATTACHMENT_MIME_SET.has(rawMime)
        ? rawMime
        : 'application/pdf';
      return {
        id: String(data.id ?? d.id),
        ticketId: String(data.ticketId ?? ticketId),
        userId: String(data.userId ?? ''),
        requirementIndex: Number(data.requirementIndex ?? 0),
        requirementLabel: String(data.requirementLabel ?? ''),
        fileName: String(data.fileName ?? 'berkas'),
        mimeType,
        fileSize: Number(data.fileSize ?? 0),
        dataUrl: String(data.dataUrl ?? ''),
        createdAt: (data.createdAt as Timestamp | null) ?? null,
      };
    });
    rows.sort((a, b) => a.requirementIndex - b.requirementIndex);
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export type TicketSubscriptionScope =
  | boolean
  | {
      mode: 'all' | 'unit' | 'mine';
      unitId?: string;
    };

const VALID_TICKET_STATUSES = new Set<PtspTicketStatus>([
  'Diproses Verifikasi',
  'Diterima PTSP',
  'Ditolak PTSP',
  'Disposisi ke Seksi',
  'Telaah Seksi',
  'Ditolak Seksi',
  'Perlu Revisi',
  'Siap TTE',
  'TTE Sah (Selesai)',
  'Menunggu Berkas',
  'Selesai',
]);

const VALID_SEKSI_UNITS = new Set<SeksiUnitId>([
  'sekretariat',
  'bimas-islam',
  'pendis',
  'bimas-hindu',
  'bimas-kristen',
  'kepegawaian',
]);

function normalizeTicketStatus(raw: unknown): PtspTicketStatus {
  const str = String(raw ?? 'Diproses Verifikasi') as PtspTicketStatus;
  return VALID_TICKET_STATUSES.has(str) ? str : 'Diproses Verifikasi';
}

function normalizeSeksiUnitId(raw: unknown): SeksiUnitId | undefined {
  const str = String(raw ?? '') as SeksiUnitId;
  return VALID_SEKSI_UNITS.has(str) ? str : undefined;
}

export function subscribePtspTickets(
  user: User,
  scope: TicketSubscriptionScope,
  onData: (tickets: CloudPtspTicketRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'ptspTickets';
  const colRef = collection(db, path);
  const resolved =
    typeof scope === 'boolean'
      ? { mode: scope ? ('all' as const) : ('mine' as const) }
      : scope;

  const q =
    resolved.mode === 'all'
      ? query(colRef, limit(100))
      : resolved.mode === 'unit' && resolved.unitId && VALID_SEKSI_UNITS.has(resolved.unitId as SeksiUnitId)
      ? query(
          colRef,
          where('dispatchedToSeksi', '==', true),
          where('dispatchedUnitId', '==', resolved.unitId),
          limit(100)
        )
      : query(colRef, where('userId', '==', user.uid), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: CloudPtspTicketRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const status = normalizeTicketStatus(data.status);
        const tierRaw = String(data.accountTier ?? 'masyarakat');
        const accountTier: AccountTier =
          tierRaw === 'pegawai' || tierRaw === 'admin' ? tierRaw : 'masyarakat';

        return {
          id: String(data.id ?? d.id),
          ticketNo: String(data.ticketNo ?? d.id),
          userId: String(data.userId ?? ''),
          userEmail: String(data.userEmail ?? ''),
          recipientEmail: data.recipientEmail ? String(data.recipientEmail) : undefined,
          accountTier,
          unitId: String(data.unitId ?? ''),
          unitTitle: String(data.unitTitle ?? ''),
          subServiceId: String(data.subServiceId ?? ''),
          serviceTitle: String(data.serviceTitle ?? ''),
          applicantName: String(data.applicantName ?? ''),
          phone: String(data.phone ?? ''),
          institution: data.institution ? String(data.institution) : undefined,
          nip: data.nip ? String(data.nip) : undefined,
          notes: data.notes ? String(data.notes) : undefined,
          status,
          adminNote: data.adminNote ? String(data.adminNote) : undefined,
          dispatchedToSeksi: Boolean(data.dispatchedToSeksi),
          dispatchedUnitId: normalizeSeksiUnitId(data.dispatchedUnitId),
          dispatchedUnitTitle: data.dispatchedUnitTitle
            ? String(data.dispatchedUnitTitle)
            : undefined,
          dispatchedBy: data.dispatchedBy ? String(data.dispatchedBy) : undefined,
          seksiReviewer: data.seksiReviewer ? String(data.seksiReviewer) : undefined,
          tteSentToLeader: Boolean(data.tteSentToLeader),
          tteLeaderNote: data.tteLeaderNote ? String(data.tteLeaderNote) : undefined,
          checkedDocsPattern: data.checkedDocsPattern
            ? String(data.checkedDocsPattern)
            : undefined,
          verifiedDocsCount:
            typeof data.verifiedDocsCount === 'number' ? data.verifiedDocsCount : undefined,
          totalDocsCount:
            typeof data.totalDocsCount === 'number' ? data.totalDocsCount : undefined,
          uploadedDocsCount:
            typeof data.uploadedDocsCount === 'number' ? data.uploadedDocsCount : undefined,
          tteDocNumber: data.tteDocNumber ? String(data.tteDocNumber) : undefined,
          tteSignerName: data.tteSignerName ? String(data.tteSignerName) : undefined,
          tteSignerTitle: data.tteSignerTitle ? String(data.tteSignerTitle) : undefined,
          tteSignerNip: data.tteSignerNip ? String(data.tteSignerNip) : undefined,
          tteSignedAtLabel: data.tteSignedAtLabel ? String(data.tteSignedAtLabel) : undefined,
          emailNotifiedTo: data.emailNotifiedTo ? String(data.emailNotifiedTo) : undefined,
          emailDeliveryStatus:
            data.emailDeliveryStatus === 'sent' ||
            data.emailDeliveryStatus === 'pending_smtp' ||
            data.emailDeliveryStatus === 'failed'
              ? data.emailDeliveryStatus
              : undefined,
          emailNotifiedAtLabel: data.emailNotifiedAtLabel
            ? String(data.emailNotifiedAtLabel)
            : undefined,
          submittedAtLabel: String(data.submittedAtLabel ?? ''),
          createdAt: (data.createdAt as Timestamp | null) ?? null,
          updatedAt: (data.updatedAt as Timestamp | null) ?? null,
        };
      });

      rows.sort((a, b) => {
        const ta = a.createdAt?.toMillis?.() ?? Date.now();
        const tb = b.createdAt?.toMillis?.() ?? Date.now();
        return tb - ta;
      });
      onData(rows);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function updateCloudTicketStatus(params: {
  ticketId: string;
  status: PtspTicketStatus;
  adminNote: string;
  tteLeaderNote?: string;
  tteDocNumber?: string;
  tteSignerName?: string;
  tteSignerTitle?: string;
  tteSignerNip?: string;
  tteSignedAtLabel?: string;
}): Promise<void> {
  const {
    ticketId,
    status,
    adminNote,
    tteLeaderNote,
    tteDocNumber,
    tteSignerName,
    tteSignerTitle,
    tteSignerNip,
    tteSignedAtLabel,
  } = params;
  const path = `ptspTickets/${ticketId}`;
  const cleanNote = clampStr(adminNote, 300);

  const payload: Record<string, unknown> = {
    status,
    adminNote: cleanNote,
    updatedAt: serverTimestamp(),
  };

  if (tteLeaderNote) payload.tteLeaderNote = clampStr(tteLeaderNote, 300);
  if (status === 'TTE Sah (Selesai)') {
    if (tteDocNumber) payload.tteDocNumber = clampStr(tteDocNumber, 100);
    if (tteSignerName) payload.tteSignerName = clampStr(tteSignerName, 120);
    if (tteSignerTitle) payload.tteSignerTitle = clampStr(tteSignerTitle, 120);
    if (tteSignerNip) payload.tteSignerNip = clampStr(tteSignerNip, 30);
    payload.tteSignedAtLabel = clampStr(tteSignedAtLabel, 50, formatTodayLabel());
  }

  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    await updateDoc(doc(db, 'ptspTickets', ticketId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function ptspVerifyAndDispatchTicket(params: {
  ticketId: string;
  status:
    | 'Diproses Verifikasi'
    | 'Diterima PTSP'
    | 'Ditolak PTSP'
    | 'Disposisi ke Seksi'
    | 'Menunggu Berkas'
    | 'Perlu Revisi';
  adminNote: string;
  operatorName: string;
  dispatchedToSeksi?: boolean;
  dispatchedUnitId?: SeksiUnitId;
  dispatchedUnitTitle?: string;
  checkedDocsPattern?: string;
  verifiedDocsCount?: number;
  totalDocsCount?: number;
}): Promise<void> {
  const {
    ticketId,
    status,
    adminNote,
    operatorName,
    dispatchedToSeksi,
    dispatchedUnitId,
    dispatchedUnitTitle,
    checkedDocsPattern,
    verifiedDocsCount,
    totalDocsCount,
  } = params;
  const path = `ptspTickets/${ticketId}`;
  const payload: Record<string, unknown> = {
    status,
    adminNote: clampStr(adminNote, 300),
    updatedAt: serverTimestamp(),
  };

  if (status === 'Disposisi ke Seksi' || (dispatchedToSeksi && dispatchedUnitId)) {
    const safeUnitId: SeksiUnitId =
      dispatchedUnitId && VALID_SEKSI_UNITS.has(dispatchedUnitId)
        ? dispatchedUnitId
        : 'sekretariat';
    payload.dispatchedToSeksi = true;
    payload.dispatchedUnitId = safeUnitId;
    payload.dispatchedUnitTitle = clampStr(dispatchedUnitTitle || safeUnitId, 100, safeUnitId);
    payload.dispatchedBy = clampStr(operatorName, 160, 'Operator PTSP');
  } else if (status === 'Ditolak PTSP') {
    payload.dispatchedToSeksi = false;
  }

  if (typeof checkedDocsPattern === 'string' && /^[01]{0,40}$/.test(checkedDocsPattern)) {
    payload.checkedDocsPattern = checkedDocsPattern;
  }
  if (
    typeof totalDocsCount === 'number' &&
    Number.isFinite(totalDocsCount) &&
    totalDocsCount >= 0
  ) {
    const safeTotal = Math.max(0, Math.min(40, Math.trunc(totalDocsCount)));
    payload.totalDocsCount = safeTotal;
    if (
      typeof verifiedDocsCount === 'number' &&
      Number.isFinite(verifiedDocsCount) &&
      verifiedDocsCount >= 0
    ) {
      payload.verifiedDocsCount = Math.max(0, Math.min(safeTotal, Math.trunc(verifiedDocsCount)));
    }
  } else if (
    typeof verifiedDocsCount === 'number' &&
    Number.isFinite(verifiedDocsCount) &&
    verifiedDocsCount >= 0
  ) {
    payload.verifiedDocsCount = Math.max(0, Math.min(40, Math.trunc(verifiedDocsCount)));
  }

  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    try {
      await updateDoc(doc(db, 'ptspTickets', ticketId), payload);
    } catch (firstErr) {
      const msg = firstErr instanceof Error ? firstErr.message : String(firstErr ?? '');
      if (
        auth.currentUser &&
        (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied'))
      ) {
        await auth.currentUser.getIdToken(true);
        await updateDoc(doc(db, 'ptspTickets', ticketId), payload);
      } else {
        throw firstErr;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function seksiInspectAndSendTteTicket(params: {
  ticketId: string;
  status: 'Telaah Seksi' | 'Ditolak Seksi' | 'Perlu Revisi' | 'Menunggu Berkas' | 'Siap TTE';
  seksiReviewer: string;
  adminNote: string;
  tteLeaderNote?: string;
  checkedDocsPattern: string;
  verifiedDocsCount: number;
  totalDocsCount: number;
}): Promise<void> {
  const {
    ticketId,
    status,
    seksiReviewer,
    adminNote,
    tteLeaderNote,
    checkedDocsPattern,
    verifiedDocsCount,
    totalDocsCount,
  } = params;
  const path = `ptspTickets/${ticketId}`;
  const safeTotal = Math.max(0, Math.min(40, Math.trunc(totalDocsCount)));
  const safeVerified = Math.max(0, Math.min(safeTotal, Math.trunc(verifiedDocsCount)));
  const safePattern = /^[01]{0,40}$/.test(checkedDocsPattern) ? checkedDocsPattern : '';

  const payload: Record<string, unknown> = {
    status,
    seksiReviewer: clampStr(seksiReviewer, 160, 'Operator Seksi'),
    adminNote: clampStr(adminNote, 300),
    checkedDocsPattern: safePattern,
    verifiedDocsCount: safeVerified,
    totalDocsCount: safeTotal,
    updatedAt: serverTimestamp(),
  };

  if (status === 'Siap TTE') {
    payload.tteSentToLeader = true;
    payload.tteLeaderNote = clampStr(
      tteLeaderNote || adminNote,
      300,
      'Kelengkapan berkas telah diperiksa Seksi dan diteruskan ke Pimpinan untuk TTE.'
    );
  }

  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    try {
      await updateDoc(doc(db, 'ptspTickets', ticketId), payload);
    } catch (firstErr) {
      const msg = firstErr instanceof Error ? firstErr.message : String(firstErr ?? '');
      if (
        auth.currentUser &&
        (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied'))
      ) {
        await auth.currentUser.getIdToken(true);
        await updateDoc(doc(db, 'ptspTickets', ticketId), payload);
      } else {
        throw firstErr;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resubmitRejectedPtspTicket(params: {
  user: User;
  ticket: CloudPtspTicketRecord;
  phone: string;
  institution?: string;
  notes?: string;
  attachments?: TicketAttachmentDraft[];
}): Promise<PtspTicketStatus> {
  const { user, ticket, phone, institution = '', notes = '', attachments = [] } = params;
  if (user.uid !== ticket.userId) {
    throw new Error('Hanya pemilik pengajuan yang dapat mengirim ulang perbaikan tiket ini.');
  }

  const cleanPhone = clampStr(phone, 30);
  if (cleanPhone.length < 6) {
    throw new Error('Nomor HP aktif minimal 6 karakter.');
  }

  const validAttachments = attachments
    .filter(
      (att) =>
        att &&
        ALLOWED_ATTACHMENT_MIME_SET.has(att.mimeType) &&
        typeof att.dataUrl === 'string' &&
        att.dataUrl.length >= 20 &&
        att.dataUrl.length <= 960000 &&
        /^data:(application\/pdf|image\/jpeg|image\/png|image\/webp);base64,[A-Za-z0-9+/=]+$/.test(
          att.dataUrl
        )
    )
    .slice(0, 40);

  const nextStatus: PtspTicketStatus = ticket.dispatchedToSeksi
    ? 'Disposisi ke Seksi'
    : 'Diproses Verifikasi';
  const path = `ptspTickets/${ticket.id}`;

  try {
    await user.getIdToken();
    const existingSnap = await getDocs(
      query(collection(db, 'ptspTickets', ticket.id, 'attachments'), limit(45))
    );
    const existingByReq = new Map<number, CloudPtspTicketAttachment[]>();
    existingSnap.docs.forEach((d) => {
      const data = d.data();
      const idx = Number(data.requirementIndex ?? 0);
      const list = existingByReq.get(idx) ?? [];
      list.push({
        id: String(data.id ?? d.id),
        ticketId: ticket.id,
        userId: String(data.userId ?? user.uid),
        requirementIndex: idx,
        requirementLabel: String(data.requirementLabel ?? ''),
        fileName: String(data.fileName ?? ''),
        mimeType: (String(data.mimeType ?? 'application/pdf') as TicketAttachmentMimeType),
        fileSize: Number(data.fileSize ?? 0),
        dataUrl: String(data.dataUrl ?? ''),
        createdAt: (data.createdAt as Timestamp | null) ?? null,
      });
      existingByReq.set(idx, list);
    });

    const newByReq = new Map<number, TicketAttachmentDraft>();
    validAttachments.forEach((att) => {
      const safeIdx = Math.max(0, Math.min(40, Math.trunc(att.requirementIndex)));
      newByReq.set(safeIdx, { ...att, requirementIndex: safeIdx });
    });

    const keptIndices = new Set<number>();
    for (const [idx, oldList] of existingByReq.entries()) {
      const replacement = newByReq.get(idx);
      const firstOld = oldList[0];
      const isIdenticalSingle =
        oldList.length === 1 &&
        replacement &&
        firstOld.fileName === clampStr(replacement.fileName, 180, `berkas-${idx + 1}`) &&
        firstOld.mimeType === replacement.mimeType &&
        firstOld.dataUrl === replacement.dataUrl;

      if (isIdenticalSingle) {
        keptIndices.add(idx);
      } else {
        for (const oldDoc of oldList) {
          await deleteDoc(doc(db, 'ptspTickets', ticket.id, 'attachments', oldDoc.id));
        }
      }
    }

    let uploadCounter = 0;
    for (const [idx, att] of newByReq.entries()) {
      if (keptIndices.has(idx)) continue;
      const attId = `att_${idx}_${Date.now()}_${uploadCounter}`;
      uploadCounter += 1;
      await setDoc(doc(db, 'ptspTickets', ticket.id, 'attachments', attId), {
        id: attId,
        ticketId: ticket.id,
        userId: user.uid,
        requirementIndex: idx,
        requirementLabel: clampStr(att.requirementLabel, 300, `Berkas Persyaratan ${idx + 1}`),
        fileName: clampStr(att.fileName, 180, `berkas-${idx + 1}`),
        mimeType: att.mimeType,
        fileSize: Math.max(1, Math.min(10485760, Math.trunc(att.fileSize || 1))),
        dataUrl: att.dataUrl,
        createdAt: serverTimestamp(),
      });
    }

    await updateDoc(doc(db, 'ptspTickets', ticket.id), {
      status: nextStatus,
      phone: cleanPhone,
      institution: clampStr(institution, 160),
      notes: clampStr(notes, 1000),
      uploadedDocsCount: newByReq.size,
      adminNote:
        'Perbaikan berkas dan keterangan telah dikirim ulang oleh pemohon. Menunggu pemeriksaan ulang petugas.',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  return nextStatus;
}

export async function pimpinanEndorseTteTicket(params: {
  ticketId: string;
  status: 'TTE Sah (Selesai)' | 'Perlu Revisi' | 'Siap TTE';
  adminNote: string;
  tteLeaderNote?: string;
  tteDocNumber?: string;
  tteSignerName?: string;
  tteSignerTitle?: string;
  tteSignerNip?: string;
  tteSignedAtLabel?: string;
}): Promise<void> {
  const {
    ticketId,
    status,
    adminNote,
    tteLeaderNote,
    tteDocNumber,
    tteSignerName,
    tteSignerTitle,
    tteSignerNip,
    tteSignedAtLabel,
  } = params;
  const path = `ptspTickets/${ticketId}`;
  const payload: Record<string, unknown> = {
    status,
    adminNote: clampStr(adminNote, 300),
    tteLeaderNote: clampStr(
      tteLeaderNote || adminNote,
      300,
      status === 'TTE Sah (Selesai)'
        ? 'Dokumen telah disahkan dengan Tanda Tangan Elektronik (TTE) Pimpinan.'
        : 'Dikembalikan oleh Pimpinan untuk perbaikan berkas.'
    ),
    updatedAt: serverTimestamp(),
  };

  if (status === 'TTE Sah (Selesai)') {
    if (tteDocNumber) payload.tteDocNumber = clampStr(tteDocNumber, 100);
    if (tteSignerName) payload.tteSignerName = clampStr(tteSignerName, 120);
    if (tteSignerTitle) payload.tteSignerTitle = clampStr(tteSignerTitle, 120);
    if (tteSignerNip) payload.tteSignerNip = clampStr(tteSignerNip, 30);
    payload.tteSignedAtLabel = clampStr(tteSignedAtLabel, 50, formatTodayLabel());
  }

  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    await updateDoc(doc(db, 'ptspTickets', ticketId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordTicketEmailDeliveryStatus(params: {
  ticketId: string;
  emailNotifiedTo: string;
  emailDeliveryStatus: TicketEmailDeliveryStatus;
  emailNotifiedAtLabel: string;
}): Promise<void> {
  const { ticketId, emailNotifiedTo, emailDeliveryStatus, emailNotifiedAtLabel } = params;
  const cleanEmail = clampStr(emailNotifiedTo, 160).toLowerCase();
  if (!cleanEmail) return;
  const path = `ptspTickets/${ticketId}`;
  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    await updateDoc(doc(db, 'ptspTickets', ticketId), {
      emailNotifiedTo: cleanEmail,
      emailDeliveryStatus,
      emailNotifiedAtLabel: clampStr(emailNotifiedAtLabel, 60, formatTodayLabel()),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/* -------------------------------------------------------------------------- */
/* NEWS ARTICLES CRUD (SUPER ADMIN CMS)                                       */
/* -------------------------------------------------------------------------- */

export const SATKER_NEWS_CLASSIFICATIONS: SatkerClassification[] = [
  'Umum',
  'Sekretariat',
  'Bimas Islam',
  'Pendidikan Madrasah',
  'Bimas Hindu',
  'Bimas Kristen',
  'Penyelenggara Zakat & Wakaf',
  'Kepegawaian',
];

const SATKER_CLASSIFICATION_SET = new Set<string>(SATKER_NEWS_CLASSIFICATIONS);

export function deriveSatkerClassification(
  category: string,
  explicit?: unknown
): SatkerClassification {
  if (typeof explicit === 'string' && SATKER_CLASSIFICATION_SET.has(explicit)) {
    return explicit as SatkerClassification;
  }
  const lower = category.toLowerCase();
  if (lower.includes('bimas islam') || lower.includes('kua') || lower.includes('nikah') || lower.includes('haji')) {
    return 'Bimas Islam';
  }
  if (lower.includes('madrasah') || lower.includes('pendis') || lower.includes('pendidikan')) {
    return 'Pendidikan Madrasah';
  }
  if (lower.includes('hindu')) return 'Bimas Hindu';
  if (lower.includes('kristen')) return 'Bimas Kristen';
  if (lower.includes('zakat') || lower.includes('wakaf')) return 'Penyelenggara Zakat & Wakaf';
  if (lower.includes('kepegawaian') || lower.includes('asn')) return 'Kepegawaian';
  if (lower.includes('sekretariat') || lower.includes('ptsp') || lower.includes('humas')) return 'Sekretariat';
  return 'Umum';
}

function titleToSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 180) || `berita-${Date.now()}`
  );
}

export function subscribeNewsArticles(
  onData: (rows: CloudNewsArticleRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'newsArticles';
  const q = query(collection(db, path), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: CloudNewsArticleRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const sectionRaw = String(data.section ?? 'kegiatan');
        const section: NewsArticle['section'] =
          sectionRaw === 'hari-ini' ||
          sectionRaw === 'nasional' ||
          sectionRaw === 'terpopuler'
            ? sectionRaw
            : 'kegiatan';

        const reactionsRaw =
          data.reactions && typeof data.reactions === 'object'
            ? (data.reactions as Record<string, unknown>)
            : {};

        const category = String(data.category ?? 'Kegiatan');
        const satkerClassification = deriveSatkerClassification(
          category,
          data.satkerClassification
        );

        return {
          id: String(data.id ?? d.id),
          slug: String(data.slug ?? d.id),
          title: String(data.title ?? ''),
          category,
          satkerClassification,
          section,
          date: String(data.date ?? formatTodayLabel()),
          readTime: String(data.readTime ?? '3 menit baca'),
          views: Number(data.views ?? 0),
          image: String(data.image ?? ''),
          excerpt: String(data.excerpt ?? ''),
          content: Array.isArray(data.content)
            ? data.content.map((c) => String(c)).filter(Boolean)
            : [],
          reactions: {
            bermanfaat: Number(reactionsRaw.bermanfaat ?? 0),
            informatif: Number(reactionsRaw.informatif ?? 0),
            inspiratif: Number(reactionsRaw.inspiratif ?? 0),
          },
          isDeleted: Boolean(data.isDeleted),
          createdBy: String(data.createdBy ?? ADMIN_EMAIL),
          createdAt: (data.createdAt as Timestamp | null) ?? null,
          updatedAt: (data.updatedAt as Timestamp | null) ?? null,
        };
      });

      rows.sort((a, b) => {
        const ta = a.updatedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0;
        const tb = b.updatedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
      onData(rows);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveNewsArticle(params: {
  adminUser: User;
  id?: string;
  title: string;
  category: string;
  satkerClassification?: SatkerClassification;
  section: NewsArticle['section'];
  date?: string;
  readTime?: string;
  views?: number;
  image: string;
  excerpt: string;
  content: string[];
  reactions?: NewsArticle['reactions'];
}): Promise<string> {
  const {
    adminUser,
    id,
    title,
    category,
    satkerClassification,
    section,
    date,
    readTime,
    views = 1,
    image,
    excerpt,
    content,
    reactions,
  } = params;

  const cleanTitle = clampStr(title, 220);
  const cleanCategory = clampStr(category, 80, 'Kegiatan');
  const resolvedSatker = deriveSatkerClassification(cleanCategory, satkerClassification);
  const cleanExcerpt = clampStr(excerpt, 600);
  const cleanImage = clampStr(image, 500);
  const cleanContent = content.map((p) => p.trim()).filter(Boolean).slice(0, 40);

  if (cleanTitle.length < 3 || cleanExcerpt.length < 5 || cleanContent.length === 0 || !cleanImage) {
    throw new Error('Judul, ringkasan, gambar, dan minimal 1 paragraf isi berita wajib diisi.');
  }
  if (
    !isSafeHttpOrRelativeUrl(cleanImage) ||
    !(cleanImage.startsWith('https://') || cleanImage.startsWith('/') || cleanImage.startsWith('assets/'))
  ) {
    throw new Error('URL gambar berita harus menggunakan tautan HTTPS yang valid atau aset lokal portal.');
  }

  const articleId =
    id && /^[a-zA-Z0-9_\-]+$/.test(id)
      ? id
      : `news_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const docRef = doc(db, 'newsArticles', articleId);
  const path = `newsArticles/${articleId}`;
  const adminEmail = clampStr(adminUser.email, 160, ADMIN_EMAIL);

  const estimatedMinutes = Math.max(2, Math.ceil(cleanContent.join(' ').split(/\s+/).length / 160));
  const cleanReadTime = clampStr(readTime, 40, `${estimatedMinutes} menit baca`);
  const cleanDate = clampStr(date, 60, formatTodayLabel());
  const safeViews = Math.max(0, Math.min(10000000, Math.round(views)));
  const safeReactions = {
    bermanfaat: Math.max(0, Math.round(reactions?.bermanfaat ?? 0)),
    informatif: Math.max(0, Math.round(reactions?.informatif ?? 0)),
    inspiratif: Math.max(0, Math.round(reactions?.inspiratif ?? 0)),
  };

  try {
    await adminUser.getIdToken();
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      await setDoc(docRef, {
        id: articleId,
        slug: titleToSlug(cleanTitle),
        title: cleanTitle,
        category: cleanCategory,
        satkerClassification: resolvedSatker,
        section,
        date: cleanDate,
        readTime: cleanReadTime,
        views: safeViews,
        image: cleanImage,
        excerpt: cleanExcerpt,
        content: cleanContent,
        reactions: safeReactions,
        isDeleted: false,
        createdBy: adminEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        slug: titleToSlug(cleanTitle),
        title: cleanTitle,
        category: cleanCategory,
        satkerClassification: resolvedSatker,
        section,
        date: cleanDate,
        readTime: cleanReadTime,
        views: safeViews,
        image: cleanImage,
        excerpt: cleanExcerpt,
        content: cleanContent,
        reactions: safeReactions,
        isDeleted: false,
        updatedAt: serverTimestamp(),
      });
    }
    return articleId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteNewsArticle(params: {
  adminUser: User;
  article: NewsArticle;
  isBuiltIn: boolean;
}): Promise<void> {
  const { adminUser, article, isBuiltIn } = params;
  const path = `newsArticles/${article.id}`;
  const docRef = doc(db, 'newsArticles', article.id);

  try {
    await adminUser.getIdToken();
    if (!isBuiltIn) {
      await deleteDoc(docRef);
      return;
    }

    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      await setDoc(docRef, {
        id: article.id,
        slug: clampStr(article.slug, 200, titleToSlug(article.title)),
        title: clampStr(article.title, 220),
        category: clampStr(article.category, 80, 'Kegiatan'),
        satkerClassification: deriveSatkerClassification(
          article.category,
          article.satkerClassification
        ),
        section: article.section,
        date: clampStr(article.date, 60, formatTodayLabel()),
        readTime: clampStr(article.readTime, 40, '3 menit baca'),
        views: Math.max(0, Math.round(article.views ?? 0)),
        image: clampStr(article.image, 500),
        excerpt: clampStr(article.excerpt, 600),
        content: article.content.length > 0 ? article.content.slice(0, 40) : ['-'],
        reactions: article.reactions || { bermanfaat: 0, informatif: 0, inspiratif: 0 },
        isDeleted: true,
        createdBy: clampStr(adminUser.email, 160, ADMIN_EMAIL),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        isDeleted: true,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function restoreBuiltInNewsArticle(articleId: string): Promise<void> {
  const path = `newsArticles/${articleId}`;
  try {
    await deleteDoc(doc(db, 'newsArticles', articleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function mergeNewsArticles(
  staticArticles: NewsArticle[],
  cloudArticles: CloudNewsArticleRecord[]
): NewsArticle[] {
  const staticIds = new Set(staticArticles.map((a) => a.id));
  const cloudById = new Map(cloudArticles.map((c) => [c.id, c]));

  const customCloud = cloudArticles
    .filter((c) => !staticIds.has(c.id) && !c.isDeleted)
    .map((c) => ({
      ...c,
      satkerClassification: deriveSatkerClassification(c.category, c.satkerClassification),
    }));

  const mergedStatic: NewsArticle[] = [];
  for (const s of staticArticles) {
    const override = cloudById.get(s.id);
    if (override) {
      if (override.isDeleted) continue;
      mergedStatic.push({
        id: override.id,
        slug: override.slug,
        title: override.title,
        category: override.category,
        satkerClassification: deriveSatkerClassification(
          override.category,
          override.satkerClassification || s.satkerClassification
        ),
        section: override.section,
        date: override.date,
        readTime: override.readTime,
        views: override.views,
        image: override.image || s.image,
        excerpt: override.excerpt,
        content: override.content.length > 0 ? override.content : s.content,
        reactions: override.reactions || s.reactions,
      });
    } else {
      mergedStatic.push({
        ...s,
        satkerClassification: deriveSatkerClassification(s.category, s.satkerClassification),
      });
    }
  }

  return [...customCloud, ...mergedStatic];
}

/* -------------------------------------------------------------------------- */
/* MENU INFORMASI DATA (SUPER ADMIN & OPERATOR SEKSI SESUAI KEWENANGAN)       */
/* -------------------------------------------------------------------------- */

function safeParseJsonArray<T>(raw: unknown): T[] | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : undefined;
  } catch {
    return undefined;
  }
}

export function subscribeInfoSectionData(
  onData: (rows: CloudInfoSectionRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'infoSectionData';
  const q = query(collection(db, path), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const records: CloudInfoSectionRecord[] = [];
      snapshot.docs.forEach((d) => {
        const data = d.data();
        const rawUnit = String(data.seksiUnitId ?? '');
        if (!VALID_SEKSI_UNITS.has(rawUnit as SeksiUnitId)) return;

        const parsedRows = safeParseJsonArray<string[]>(data.rowsJson) || [];
        const cleanRows = parsedRows.map((r) =>
          Array.isArray(r) ? r.map((cell) => String(cell ?? '')) : []
        );
        const cleanCols = Array.isArray(data.columns)
          ? data.columns.map((c) => String(c ?? '')).filter(Boolean).slice(0, 20)
          : ['No', 'Uraian'];

        records.push({
          id: String(data.id ?? d.id),
          seksiUnitId: rawUnit as SeksiUnitId,
          infoUnitId: String(data.infoUnitId ?? rawUnit),
          sectionId: String(data.sectionId ?? ''),
          sectionLabel: String(data.sectionLabel ?? ''),
          title: String(data.title ?? ''),
          subtitle: String(data.subtitle ?? ''),
          updatedAtLabel: String(data.updatedAtLabel ?? ''),
          columns: cleanCols.length > 0 ? cleanCols : ['No', 'Uraian'],
          rows: cleanRows,
          rowCount: typeof data.rowCount === 'number' ? data.rowCount : cleanRows.length,
          metrics: safeParseJsonArray<InfoMetric>(data.metricsJson),
          orgNodes: safeParseJsonArray<InfoOrgNode>(data.orgNodesJson),
          footnote: data.footnote ? String(data.footnote) : undefined,
          isDeleted: Boolean(data.isDeleted),
          updatedByName: String(data.updatedByName ?? 'Admin'),
          createdAt: (data.createdAt as Timestamp | null) ?? null,
          updatedAt: (data.updatedAt as Timestamp | null) ?? null,
        });
      });

      onData(records);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveInfoSectionData(params: {
  seksiUnitId: SeksiUnitId;
  infoUnitId: string;
  sectionId: string;
  sectionLabel: string;
  title: string;
  subtitle?: string;
  updatedAtLabel?: string;
  columns: string[];
  rows: string[][];
  metrics?: InfoMetric[];
  orgNodes?: InfoOrgNode[];
  footnote?: string;
  isDeleted?: boolean;
  updatedByName: string;
}): Promise<string> {
  const {
    seksiUnitId,
    infoUnitId,
    sectionId,
    sectionLabel,
    title,
    subtitle,
    updatedAtLabel,
    columns,
    rows,
    metrics,
    orgNodes,
    footnote,
    isDeleted,
    updatedByName,
  } = params;

  if (!VALID_SEKSI_UNITS.has(seksiUnitId)) {
    throw new Error('ID unit seksi tidak valid.');
  }

  const safeSectionId = sectionId.toLowerCase().replace(/[^a-z0-9\-]/g, '');
  const safeInfoUnitId = infoUnitId.toLowerCase().replace(/[^a-z0-9\-]/g, '');
  if (!safeSectionId || !safeInfoUnitId) {
    throw new Error('Identitas subbagian informasi tidak valid.');
  }

  const docId = `${seksiUnitId}__${safeSectionId}`;
  const path = `infoSectionData/${docId}`;
  const docRef = doc(db, 'infoSectionData', docId);

  const cleanColumns = columns
    .map((c) => clampStr(c, 80))
    .filter(Boolean)
    .slice(0, 20);
  if (cleanColumns.length === 0) {
    cleanColumns.push('No', 'Uraian');
  }

  const normalizedRows = rows.slice(0, 5000).map((row) =>
    cleanColumns.map((_, idx) => clampStr(row[idx] ?? '', 300))
  );

  const rowsJson = JSON.stringify(normalizedRows);
  if (rowsJson.length > 395000) {
    throw new Error(
      'Ukuran data tabel melebihi batas dokumen Firestore (maksimal ~395 KB). Kurangi jumlah baris atau ringkas teks.'
    );
  }

  const payload: Record<string, unknown> = {
    id: docId,
    seksiUnitId,
    infoUnitId: clampStr(safeInfoUnitId, 60),
    sectionId: clampStr(safeSectionId, 80),
    sectionLabel: clampStr(sectionLabel, 100, 'Data Informasi'),
    title: clampStr(title, 200, 'Data Satuan Kerja'),
    subtitle: clampStr(subtitle, 400),
    updatedAtLabel: clampStr(
      updatedAtLabel,
      80,
      `Diperbarui · ${formatTodayLabel()}`
    ),
    columns: cleanColumns,
    rowsJson,
    rowCount: normalizedRows.length,
    updatedByName: clampStr(updatedByName, 120, 'Operator Seksi'),
    updatedAt: serverTimestamp(),
  };

  if (metrics !== undefined) {
    if (metrics.length > 0) {
      const cleanMetrics = metrics.slice(0, 6).map((m) => ({
        label: clampStr(m.label, 80),
        value: clampStr(m.value, 80),
        ...(m.note ? { note: clampStr(m.note, 140) } : {}),
      }));
      const metricsJson = JSON.stringify(cleanMetrics);
      if (metricsJson.length <= 20000) {
        payload.metricsJson = metricsJson;
      }
    } else {
      payload.metricsJson = '';
    }
  }

  if (orgNodes !== undefined) {
    if (orgNodes.length > 0) {
      const cleanOrg = orgNodes.slice(0, 80).map((n) => ({
        role: clampStr(n.role, 120),
        name: clampStr(n.name, 120),
        level:
          n.level === 'pimpinan' || n.level === 'koordinator'
            ? n.level
            : ('pelaksana' as const),
        ...(n.nip ? { nip: clampStr(n.nip, 30) } : {}),
        ...(n.division ? { division: clampStr(n.division, 200) } : {}),
      }));
      const orgNodesJson = JSON.stringify(cleanOrg);
      if (orgNodesJson.length <= 60000) {
        payload.orgNodesJson = orgNodesJson;
      }
    } else {
      payload.orgNodesJson = '';
    }
  }

  if (footnote !== undefined) {
    payload.footnote = clampStr(footnote, 400);
  }

  if (typeof isDeleted === 'boolean') {
    payload.isDeleted = isDeleted;
  }

  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      const updatePayload: Record<string, unknown> = { ...payload };
      delete updatePayload.id;
      delete updatePayload.seksiUnitId;
      delete updatePayload.infoUnitId;
      delete updatePayload.sectionId;
      try {
        await updateDoc(docRef, updatePayload);
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr ?? '');
        if (
          auth.currentUser &&
          (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied'))
        ) {
          await auth.currentUser.getIdToken(true);
          await updateDoc(docRef, updatePayload);
        } else {
          throw firstErr;
        }
      }
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetInfoSectionData(
  seksiUnitId: SeksiUnitId,
  sectionId: string
): Promise<void> {
  const safeSectionId = sectionId.toLowerCase().replace(/[^a-z0-9\-]/g, '');
  const docId = `${seksiUnitId}__${safeSectionId}`;
  const path = `infoSectionData/${docId}`;
  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    await deleteDoc(doc(db, 'infoSectionData', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeInfoUnitConfigs(
  onData: (rows: CloudInfoUnitConfigRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'infoUnitConfigs';
  const q = query(collection(db, path), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const records: CloudInfoUnitConfigRecord[] = [];
      snapshot.docs.forEach((d) => {
        const data = d.data();
        const rawUnit = String(data.seksiUnitId ?? '');
        if (!VALID_SEKSI_UNITS.has(rawUnit as SeksiUnitId)) return;
        records.push({
          id: String(data.id ?? d.id),
          seksiUnitId: rawUnit as SeksiUnitId,
          infoUnitId: String(data.infoUnitId ?? d.id),
          title: String(data.title ?? ''),
          shortTitle: String(data.shortTitle ?? ''),
          description: String(data.description ?? ''),
          externalUrl: data.externalUrl ? String(data.externalUrl) : undefined,
          updatedByName: String(data.updatedByName ?? 'Admin'),
          createdAt: (data.createdAt as Timestamp | null) ?? null,
          updatedAt: (data.updatedAt as Timestamp | null) ?? null,
        });
      });
      onData(records);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveInfoUnitConfig(params: {
  seksiUnitId: SeksiUnitId;
  infoUnitId: string;
  title: string;
  shortTitle: string;
  description: string;
  externalUrl?: string;
  updatedByName: string;
}): Promise<string> {
  const { seksiUnitId, infoUnitId, title, shortTitle, description, externalUrl, updatedByName } = params;
  if (!VALID_SEKSI_UNITS.has(seksiUnitId)) {
    throw new Error('ID unit seksi tidak valid.');
  }
  const safeUnitId = infoUnitId.toLowerCase().replace(/[^a-z0-9\-]/g, '').slice(0, 60);
  if (!safeUnitId) {
    throw new Error('ID unit informasi tidak valid.');
  }

  const trimmedExt = (externalUrl ?? '').trim();
  if (trimmedExt && !isSafeHttpsUrl(trimmedExt)) {
    throw new Error('Tautan portal eksternal harus diawali dengan https:// yang valid.');
  }

  const path = `infoUnitConfigs/${safeUnitId}`;
  const docRef = doc(db, 'infoUnitConfigs', safeUnitId);
  const payload: Record<string, unknown> = {
    id: safeUnitId,
    seksiUnitId,
    infoUnitId: safeUnitId,
    title: clampStr(title, 160, 'Data Informasi'),
    shortTitle: clampStr(shortTitle, 60, 'Informasi'),
    description: clampStr(description, 500, 'Informasi layanan satuan kerja'),
    externalUrl: clampStr(trimmedExt, 300),
    updatedByName: clampStr(updatedByName, 120, 'Operator Seksi'),
    updatedAt: serverTimestamp(),
  };

  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      const updatePayload: Record<string, unknown> = { ...payload };
      delete updatePayload.id;
      delete updatePayload.seksiUnitId;
      delete updatePayload.infoUnitId;
      await updateDoc(docRef, updatePayload);
    }
    return safeUnitId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetInfoUnitConfig(infoUnitId: string): Promise<void> {
  const safeUnitId = infoUnitId.toLowerCase().replace(/[^a-z0-9\-]/g, '').slice(0, 60);
  const path = `infoUnitConfigs/${safeUnitId}`;
  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    await deleteDoc(doc(db, 'infoUnitConfigs', safeUnitId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function mergeInformasiUnits(
  baseUnits: InformasiUnitConfig[],
  cloudRecords: CloudInfoSectionRecord[],
  cloudUnitConfigs: CloudInfoUnitConfigRecord[] = []
): InformasiUnitConfig[] {
  if (cloudRecords.length === 0 && cloudUnitConfigs.length === 0) return baseUnits;

  const byKey = new Map<string, CloudInfoSectionRecord>();
  cloudRecords.forEach((rec) => {
    byKey.set(`${rec.seksiUnitId}__${rec.sectionId}`, rec);
  });

  const unitConfigById = new Map<string, CloudInfoUnitConfigRecord>();
  cloudUnitConfigs.forEach((cfg) => {
    unitConfigById.set(cfg.infoUnitId, cfg);
  });

  return baseUnits.map((unit) => {
    const unitCfg = unitConfigById.get(unit.id);
    const baseSectionIds = new Set(unit.sections.map((s) => s.id));

    const mergedExisting: InfoSection[] = [];
    unit.sections.forEach((sec) => {
      const cloud = byKey.get(`${unit.seksiUnitId}__${sec.id}`);
      if (!cloud) {
        mergedExisting.push(sec);
        return;
      }
      if (cloud.isDeleted) {
        return;
      }
      const useOrg = Boolean(cloud.orgNodes && cloud.orgNodes.length > 0);
      mergedExisting.push({
        ...sec,
        label: cloud.sectionLabel || sec.label,
        title: cloud.title || sec.title,
        subtitle: cloud.subtitle || sec.subtitle,
        updatedAt: cloud.updatedAtLabel || sec.updatedAt,
        metrics: cloud.metrics !== undefined ? cloud.metrics : sec.metrics,
        columns: useOrg ? sec.columns : cloud.columns,
        rows: useOrg ? sec.rows : cloud.rows,
        orgNodes: useOrg ? cloud.orgNodes : undefined,
        footnote: cloud.footnote !== undefined ? cloud.footnote || undefined : sec.footnote,
      });
    });

    const customSections: InfoSection[] = cloudRecords
      .filter(
        (rec) =>
          (rec.infoUnitId === unit.id || rec.seksiUnitId === unit.seksiUnitId) &&
          !baseSectionIds.has(rec.sectionId) &&
          !rec.isDeleted
      )
      .sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0))
      .map((rec) => {
        const useOrg = Boolean(rec.orgNodes && rec.orgNodes.length > 0);
        return {
          id: rec.sectionId,
          label: rec.sectionLabel || rec.title,
          title: rec.title,
          subtitle: rec.subtitle || '',
          updatedAt: rec.updatedAtLabel || 'Diperbarui Cloud',
          metrics: rec.metrics ?? [],
          columns: rec.columns,
          rows: useOrg ? [] : rec.rows,
          orgNodes: useOrg ? rec.orgNodes : undefined,
          footnote: rec.footnote || undefined,
        };
      });

    return {
      ...unit,
      title: unitCfg?.title || unit.title,
      shortTitle: unitCfg?.shortTitle || unit.shortTitle,
      description: unitCfg?.description || unit.description,
      externalUrl:
        unitCfg && unitCfg.externalUrl !== undefined
          ? unitCfg.externalUrl || undefined
          : unit.externalUrl,
      sections: [...mergedExisting, ...customSections],
    };
  });
}

/* -------------------------------------------------------------------------- */
/* KATALOG LAYANAN PTSP & ATURAN UNGGAHAN BERKAS (SUPER ADMIN)                */
/* -------------------------------------------------------------------------- */

function sanitizeSubServicesForCloud(subServices: SubService[]): SubService[] {
  return subServices.slice(0, 100).map((sub, idx) => {
    const safeId =
      sub.id
        .toLowerCase()
        .replace(/[^a-z0-9\-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60) || `layanan-${idx + 1}`;

    const rawConfigs: RequirementUploadConfig[] =
      Array.isArray(sub.requirementConfigs) && sub.requirementConfigs.length > 0
        ? sub.requirementConfigs
        : (sub.requirements || []).map((label) => ({
            label,
            required: false,
            allowedTypes: 'pdf_and_image' as RequirementFileType,
            maxSizeKb: 560,
          }));

    const cleanConfigs: RequirementUploadConfig[] = rawConfigs
      .slice(0, 30)
      .map((cfg) => ({
        label: clampStr(cfg.label, 280),
        required: Boolean(cfg.required),
        allowedTypes:
          cfg.allowedTypes === 'pdf_only' ||
          cfg.allowedTypes === 'image_only' ||
          cfg.allowedTypes === 'pdf_and_image'
            ? cfg.allowedTypes
            : ('pdf_and_image' as RequirementFileType),
        maxSizeKb: Math.min(700, Math.max(50, Math.round(Number(cfg.maxSizeKb) || 560))),
      }))
      .filter((cfg) => Boolean(cfg.label));

    return {
      id: safeId,
      title: clampStr(sub.title, 200, `Layanan ${idx + 1}`),
      sla: clampStr(sub.sla, 80, '1–3 Hari Kerja'),
      fee: clampStr(sub.fee, 80, 'Rp 0 (Gratis)'),
      output: clampStr(sub.output, 220, 'Surat Keterangan / Rekomendasi'),
      requirements: cleanConfigs.map((c) => c.label),
      requirementConfigs: cleanConfigs,
      ...(sub.restrictedScope === 'pegawai' || sub.restrictedScope === 'kua'
        ? { restrictedScope: sub.restrictedScope }
        : {}),
      ...(sub.isDisabled ? { isDisabled: true } : {}),
      ...(sub.isCustom ? { isCustom: true } : {}),
    };
  });
}

export function subscribeServiceUnitConfigs(
  onData: (rows: CloudServiceUnitConfigRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'serviceUnitConfigs';
  const q = query(collection(db, path), limit(20));

  return onSnapshot(
    q,
    (snapshot) => {
      const records: CloudServiceUnitConfigRecord[] = [];
      snapshot.docs.forEach((d) => {
        const data = d.data();
        const rawUnit = String(data.unitId ?? d.id);
        if (!VALID_SEKSI_UNITS.has(rawUnit as SeksiUnitId)) return;

        const parsedSubs = safeParseJsonArray<SubService>(data.subServicesJson) || [];
        records.push({
          id: String(data.id ?? d.id),
          unitId: rawUnit as SeksiUnitId,
          code: String(data.code ?? ''),
          title: String(data.title ?? ''),
          shortDesc: String(data.shortDesc ?? ''),
          officer: String(data.officer ?? ''),
          subServices: sanitizeSubServicesForCloud(parsedSubs),
          subServiceCount:
            typeof data.subServiceCount === 'number' ? data.subServiceCount : parsedSubs.length,
          updatedByName: String(data.updatedByName ?? 'Super Admin'),
          createdAt: (data.createdAt as Timestamp | null) ?? null,
          updatedAt: (data.updatedAt as Timestamp | null) ?? null,
        });
      });
      onData(records);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveServiceUnitConfig(params: {
  unitId: SeksiUnitId;
  code: string;
  title: string;
  shortDesc: string;
  officer: string;
  subServices: SubService[];
  updatedByName: string;
}): Promise<string> {
  const { unitId, code, title, shortDesc, officer, subServices, updatedByName } = params;
  if (!VALID_SEKSI_UNITS.has(unitId)) {
    throw new Error('ID satuan kerja layanan tidak valid.');
  }

  const sanitizedSubs = sanitizeSubServicesForCloud(subServices);
  const subServicesJson = JSON.stringify(sanitizedSubs);
  if (subServicesJson.length > 495000) {
    throw new Error(
      'Ukuran konfigurasi daftar layanan melebihi batas dokumen Firestore (maks ~495 KB).'
    );
  }

  const path = `serviceUnitConfigs/${unitId}`;
  const docRef = doc(db, 'serviceUnitConfigs', unitId);

  const payload: Record<string, unknown> = {
    id: unitId,
    unitId,
    code: clampStr(code, 20, 'PTSP'),
    title: clampStr(title, 120, 'Unit Layanan'),
    shortDesc: clampStr(shortDesc, 400, 'Pelayanan terpadu satu pintu'),
    officer: clampStr(officer, 120, 'Kepala Seksi / Penyelenggara'),
    subServicesJson,
    subServiceCount: sanitizedSubs.length,
    updatedByName: clampStr(updatedByName, 120, 'Super Admin'),
    updatedAt: serverTimestamp(),
  };

  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    const existingSnap = await getDoc(docRef);
    await setDoc(docRef, {
      ...payload,
      createdAt: existingSnap.exists()
        ? existingSnap.data().createdAt ?? serverTimestamp()
        : serverTimestamp(),
    });
    return unitId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetServiceUnitConfig(unitId: SeksiUnitId): Promise<void> {
  const path = `serviceUnitConfigs/${unitId}`;
  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    await deleteDoc(doc(db, 'serviceUnitConfigs', unitId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function mergeServiceUnits(
  baseUnits: ServiceUnit[],
  cloudConfigs: CloudServiceUnitConfigRecord[]
): ServiceUnit[] {
  if (cloudConfigs.length === 0) return baseUnits;
  const byUnitId = new Map<string, CloudServiceUnitConfigRecord>();
  cloudConfigs.forEach((cfg) => {
    byUnitId.set(cfg.unitId, cfg);
  });

  return baseUnits.map((unit) => {
    const cloud = byUnitId.get(unit.id);
    if (!cloud) return unit;

    const baseTemplatesById = new Map(
      unit.subServices.map((s) => [s.id, s.templates])
    );

    const activeMergedSubs = cloud.subServices
      .filter((sub) => !sub.isDisabled)
      .map((sub) => ({
        ...sub,
        templates: sub.templates ?? baseTemplatesById.get(sub.id),
      }));

    return {
      ...unit,
      code: cloud.code || unit.code,
      title: cloud.title || unit.title,
      shortDesc: cloud.shortDesc || unit.shortDesc,
      officer: cloud.officer || unit.officer,
      subServices: activeMergedSubs,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* GOOGLE-VERIFIED VISITOR PROFILE & E-PENGADUAN / SPAN LAPOR / SKM           */
/* -------------------------------------------------------------------------- */

export function subscribeMyUserProfile(
  uid: string,
  onData: (profile: UserProfileRecord | null) => void,
  onError: (err: unknown) => void
): () => void {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data();
      onData({
        uid: String(data.uid ?? snap.id),
        displayName: String(data.displayName ?? ''),
        email: String(data.email ?? ''),
        photoURL: data.photoURL ? String(data.photoURL) : undefined,
        lastLoginIp: data.lastLoginIp ? String(data.lastLoginIp) : undefined,
        createdAt: (data.createdAt as Timestamp | null) ?? null,
        lastLoginAt: (data.lastLoginAt as Timestamp | null) ?? null,
      });
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export interface CloudPublicComplaintRecord {
  id: string;
  ticketNo: string;
  userId: string;
  userEmail: string;
  category: string;
  subject: string;
  details: string;
  reporter: string;
  contact?: string;
  anonymous: boolean;
  submittedAtLabel: string;
  status: 'Diterima Inspektorat Internal';
  createdAt?: Timestamp | null;
}

export interface CloudSpanLaporRecord {
  id: string;
  trackingNo: string;
  userId: string;
  userEmail: string;
  userName: string;
  reportType: 'Pengaduan' | 'Aspirasi' | 'Permintaan Informasi';
  topic: string;
  summary: string;
  smsDraft: string;
  submittedAtLabel: string;
  createdAt?: Timestamp | null;
}

export interface CloudSkmResponseRecord {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  unitTitle: string;
  ageGroup: string;
  education: string;
  scores: Record<'U1' | 'U2' | 'U3' | 'U4' | 'U5' | 'U6' | 'U7' | 'U8' | 'U9', number>;
  ikmScore: number;
  grade: 'A' | 'B' | 'C' | 'D';
  feedback?: string;
  submittedAtLabel: string;
  createdAt?: Timestamp | null;
}

function assertRegisteredGoogleVisitor(user: User | null): User {
  if (!user || !isGoogleAuthUser(user) || !user.email) {
    throw new Error(
      'Hanya akun pengunjung yang sudah masuk dan terdaftar dengan Akun Google pada web Kemenag Murung Raya yang dapat mengirim.'
    );
  }
  return user;
}

export async function submitCloudPublicComplaint(params: {
  user: User;
  category: string;
  subject: string;
  details: string;
  reporter: string;
  contact?: string;
  anonymous: boolean;
}): Promise<CloudPublicComplaintRecord> {
  const validUser = assertRegisteredGoogleVisitor(params.user);
  await upsertGoogleUserProfile(validUser);

  const num = Math.floor(1000 + Math.random() * 9000);
  const id = `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const ticketNo = `ADUAN-MURA-2026-${num}`;
  const submittedAtLabel = formatTodayLabel();
  const path = `publicComplaints/${id}`;

  const cleanCategory = clampStr(params.category, 100, 'Pelayanan PTSP / KUA');
  const cleanSubject = clampStr(params.subject, 200);
  const cleanDetails = clampStr(params.details, 2000);
  const cleanReporter = params.anonymous
    ? 'Anonim (Dirahasiakan)'
    : clampStr(params.reporter || validUser.displayName || validUser.email?.split('@')[0], 120, 'Pengunjung Google');
  const cleanContact = params.anonymous ? '' : clampStr(params.contact, 120);

  if (cleanSubject.length < 3 || cleanDetails.length < 15) {
    throw new Error('Mohon isi judul laporan (min. 3 huruf) dan kronologi pengaduan minimal 15 karakter.');
  }

  const payload: Record<string, unknown> = {
    id,
    ticketNo,
    userId: validUser.uid,
    userEmail: validUser.email,
    category: cleanCategory,
    subject: cleanSubject,
    details: cleanDetails,
    reporter: cleanReporter,
    anonymous: Boolean(params.anonymous),
    submittedAtLabel,
    status: 'Diterima Inspektorat Internal',
    createdAt: serverTimestamp(),
  };

  if (cleanContact) {
    payload.contact = cleanContact;
  }

  try {
    await validUser.getIdToken();
    await setDoc(doc(db, 'publicComplaints', id), payload);
    return {
      id,
      ticketNo,
      userId: validUser.uid,
      userEmail: validUser.email ?? '',
      category: cleanCategory,
      subject: cleanSubject,
      details: cleanDetails,
      reporter: cleanReporter,
      contact: cleanContact || undefined,
      anonymous: Boolean(params.anonymous),
      submittedAtLabel,
      status: 'Diterima Inspektorat Internal',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribePublicComplaints(
  user: User,
  isAdmin: boolean,
  onData: (rows: CloudPublicComplaintRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'publicComplaints';
  const colRef = collection(db, path);
  const q = isAdmin
    ? query(colRef, limit(100))
    : query(colRef, where('userId', '==', user.uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: CloudPublicComplaintRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          ticketNo: String(data.ticketNo ?? ''),
          userId: String(data.userId ?? ''),
          userEmail: String(data.userEmail ?? ''),
          category: String(data.category ?? ''),
          subject: String(data.subject ?? ''),
          details: String(data.details ?? ''),
          reporter: String(data.reporter ?? ''),
          contact: data.contact ? String(data.contact) : undefined,
          anonymous: Boolean(data.anonymous),
          submittedAtLabel: String(data.submittedAtLabel ?? ''),
          status: 'Diterima Inspektorat Internal',
          createdAt: (data.createdAt as Timestamp | null) ?? null,
        };
      });
      rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? Date.now()) - (a.createdAt?.toMillis?.() ?? Date.now()));
      onData(rows);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function submitCloudSpanLapor(params: {
  user: User;
  reportType: 'Pengaduan' | 'Aspirasi' | 'Permintaan Informasi';
  topic: string;
  summary: string;
}): Promise<CloudSpanLaporRecord> {
  const validUser = assertRegisteredGoogleVisitor(params.user);
  await upsertGoogleUserProfile(validUser);

  const num = Math.floor(1000 + Math.random() * 9000);
  const id = `span_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const trackingNo = `SPAN-MURA-2026-${num}`;
  const submittedAtLabel = formatTodayLabel();
  const path = `spanLaporSubmissions/${id}`;

  const cleanTopic = clampStr(params.topic, 120, 'Pelayanan Publik PTSP');
  const cleanSummary = clampStr(params.summary, 2000);
  if (cleanSummary.length < 15) {
    throw new Error('Mohon tuliskan ringkasan laporan SPAN LAPOR minimal 15 karakter.');
  }

  const userName = clampStr(
    validUser.displayName || validUser.email?.split('@')[0],
    120,
    'Pengunjung Google'
  );
  const smsDraft = clampStr(
    `KEMENAG #MurungRaya [${params.reportType} - ${cleanTopic}] ${cleanSummary}`,
    2200
  );

  const payload = {
    id,
    trackingNo,
    userId: validUser.uid,
    userEmail: validUser.email,
    userName,
    reportType: params.reportType,
    topic: cleanTopic,
    summary: cleanSummary,
    smsDraft,
    submittedAtLabel,
    createdAt: serverTimestamp(),
  };

  try {
    await validUser.getIdToken();
    await setDoc(doc(db, 'spanLaporSubmissions', id), payload);
    return {
      id,
      trackingNo,
      userId: validUser.uid,
      userEmail: validUser.email ?? '',
      userName,
      reportType: params.reportType,
      topic: cleanTopic,
      summary: cleanSummary,
      smsDraft,
      submittedAtLabel,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeSpanLaporSubmissions(
  user: User,
  isAdmin: boolean,
  onData: (rows: CloudSpanLaporRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'spanLaporSubmissions';
  const colRef = collection(db, path);
  const q = isAdmin
    ? query(colRef, limit(100))
    : query(colRef, where('userId', '==', user.uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: CloudSpanLaporRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const rt = String(data.reportType ?? 'Pengaduan');
        const reportType: CloudSpanLaporRecord['reportType'] =
          rt === 'Aspirasi' || rt === 'Permintaan Informasi' ? rt : 'Pengaduan';
        return {
          id: String(data.id ?? d.id),
          trackingNo: String(data.trackingNo ?? ''),
          userId: String(data.userId ?? ''),
          userEmail: String(data.userEmail ?? ''),
          userName: String(data.userName ?? ''),
          reportType,
          topic: String(data.topic ?? ''),
          summary: String(data.summary ?? ''),
          smsDraft: String(data.smsDraft ?? ''),
          submittedAtLabel: String(data.submittedAtLabel ?? ''),
          createdAt: (data.createdAt as Timestamp | null) ?? null,
        };
      });
      rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? Date.now()) - (a.createdAt?.toMillis?.() ?? Date.now()));
      onData(rows);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function submitCloudSkmResponse(params: {
  user: User;
  unitTitle: string;
  ageGroup: string;
  education: string;
  scores: Record<string, number>;
  ikmScore: number;
  grade: 'A' | 'B' | 'C' | 'D';
  feedback?: string;
}): Promise<CloudSkmResponseRecord> {
  const validUser = assertRegisteredGoogleVisitor(params.user);
  await upsertGoogleUserProfile(validUser);

  const id = `skm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const submittedAtLabel = formatTodayLabel();
  const path = `skmResponses/${id}`;

  const clampRating = (val: unknown): number => {
    const num = Math.round(Number(val ?? 4));
    if (Number.isNaN(num)) return 4;
    return Math.min(4, Math.max(1, num));
  };

  const normalizedScores = {
    U1: clampRating(params.scores.U1),
    U2: clampRating(params.scores.U2),
    U3: clampRating(params.scores.U3),
    U4: clampRating(params.scores.U4),
    U5: clampRating(params.scores.U5),
    U6: clampRating(params.scores.U6),
    U7: clampRating(params.scores.U7),
    U8: clampRating(params.scores.U8),
    U9: clampRating(params.scores.U9),
  };

  const userName = clampStr(
    validUser.displayName || validUser.email?.split('@')[0],
    120,
    'Pengunjung Google'
  );
  const cleanUnit = clampStr(params.unitTitle, 120, 'Sekretariat / Subbag TU');
  const cleanAge = clampStr(params.ageGroup, 40, '26–40 Tahun');
  const cleanEdu = clampStr(params.education, 40, 'S1 / D-IV');
  const cleanFeedback = clampStr(params.feedback, 1000);
  const clampedIkm = Math.min(100, Math.max(25, Number(params.ikmScore.toFixed(2))));

  const payload: Record<string, unknown> = {
    id,
    userId: validUser.uid,
    userEmail: validUser.email,
    userName,
    unitTitle: cleanUnit,
    ageGroup: cleanAge,
    education: cleanEdu,
    scores: normalizedScores,
    ikmScore: clampedIkm,
    grade: params.grade,
    submittedAtLabel,
    createdAt: serverTimestamp(),
  };

  if (cleanFeedback) {
    payload.feedback = cleanFeedback;
  }

  try {
    await validUser.getIdToken();
    await setDoc(doc(db, 'skmResponses', id), payload);
    return {
      id,
      userId: validUser.uid,
      userEmail: validUser.email ?? '',
      userName,
      unitTitle: cleanUnit,
      ageGroup: cleanAge,
      education: cleanEdu,
      scores: normalizedScores,
      ikmScore: clampedIkm,
      grade: params.grade,
      feedback: cleanFeedback || undefined,
      submittedAtLabel,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeSkmResponses(
  user: User,
  isAdmin: boolean,
  onData: (rows: CloudSkmResponseRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'skmResponses';
  const colRef = collection(db, path);
  const q = isAdmin
    ? query(colRef, limit(100))
    : query(colRef, where('userId', '==', user.uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: CloudSkmResponseRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const rawScores = (data.scores as Record<string, unknown>) || {};
        const gradeRaw = String(data.grade ?? 'A');
        const grade: CloudSkmResponseRecord['grade'] =
          gradeRaw === 'B' || gradeRaw === 'C' || gradeRaw === 'D' ? gradeRaw : 'A';
        return {
          id: String(data.id ?? d.id),
          userId: String(data.userId ?? ''),
          userEmail: String(data.userEmail ?? ''),
          userName: String(data.userName ?? ''),
          unitTitle: String(data.unitTitle ?? ''),
          ageGroup: String(data.ageGroup ?? ''),
          education: String(data.education ?? ''),
          scores: {
            U1: Number(rawScores.U1 ?? 4),
            U2: Number(rawScores.U2 ?? 4),
            U3: Number(rawScores.U3 ?? 4),
            U4: Number(rawScores.U4 ?? 4),
            U5: Number(rawScores.U5 ?? 4),
            U6: Number(rawScores.U6 ?? 4),
            U7: Number(rawScores.U7 ?? 4),
            U8: Number(rawScores.U8 ?? 4),
            U9: Number(rawScores.U9 ?? 4),
          },
          ikmScore: Number(data.ikmScore ?? 100),
          grade,
          feedback: data.feedback ? String(data.feedback) : undefined,
          submittedAtLabel: String(data.submittedAtLabel ?? ''),
          createdAt: (data.createdAt as Timestamp | null) ?? null,
        };
      });
      rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? Date.now()) - (a.createdAt?.toMillis?.() ?? Date.now()));
      onData(rows);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

/* -------------------------------------------------------------------------- */
/* BUKU TAMU OTOMATIS (PUBLIC GOOGLE, PUBLIC SESEKALI & PEGAWAI)             */
/* -------------------------------------------------------------------------- */

export type GuestbookVisitorType = 'public_google' | 'public_tamu' | 'pegawai';

export interface GuestbookEntryRecord {
  id: string;
  visitorType: GuestbookVisitorType;
  userId: string;
  fullName: string;
  email?: string;
  nip?: string;
  originOrUnit: string;
  phone?: string;
  purpose: string;
  visitedDateKey: string;
  visitedAtLabel: string;
  ipAddress?: string;
  createdAt?: Timestamp | null;
}

export function getLocalDateKey(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatTodayDateTimeLabel(date = new Date()): string {
  const datePart = date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} · ${timePart}`.slice(0, 60);
}

export async function recordGuestbookEntry(params: {
  visitorType: GuestbookVisitorType;
  userId: string;
  fullName: string;
  email?: string;
  nip?: string;
  originOrUnit: string;
  phone?: string;
  purpose: string;
  ipAddress?: string;
  deterministicDaily?: boolean;
}): Promise<GuestbookEntryRecord> {
  const {
    visitorType,
    userId,
    fullName,
    email,
    nip,
    originOrUnit,
    phone,
    purpose,
    ipAddress,
    deterministicDaily = false,
  } = params;

  const safeUid = userId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64) || `tamu_${Date.now()}`;
  const visitedDateKey = getLocalDateKey();
  const visitedAtLabel = formatTodayDateTimeLabel();

  const id = deterministicDaily
    ? `gb_${visitorType}_${safeUid.slice(0, 50)}_${visitedDateKey}`
    : `gb_${visitorType}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const cleanName = clampStr(fullName, 120, 'Pengunjung Portal');
  const cleanEmail = clampStr(email, 160);
  const cleanNip = clampStr(nip, 30);
  const cleanOrigin = clampStr(originOrUnit, 160, 'Masyarakat Umum');
  const cleanPhone = clampStr(phone, 30);
  const cleanPurpose = clampStr(purpose, 220, 'Akses Layanan Portal PTSP');
  const resolvedIp = sanitizeIpAddress(ipAddress) || (await resolveClientIpAddress());

  const payload: Record<string, unknown> = {
    id,
    visitorType,
    userId: safeUid,
    fullName: cleanName,
    originOrUnit: cleanOrigin,
    purpose: cleanPurpose,
    visitedDateKey,
    visitedAtLabel,
    createdAt: serverTimestamp(),
  };

  if (cleanEmail) payload.email = cleanEmail;
  if (cleanNip) payload.nip = cleanNip;
  if (cleanPhone) payload.phone = cleanPhone;
  if (resolvedIp) payload.ipAddress = resolvedIp;

  const path = `guestbookEntries/${id}`;
  const docRef = doc(db, 'guestbookEntries', id);
  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    if (deterministicDaily) {
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        const existingIp = sanitizeIpAddress(existingSnap.data()?.ipAddress);
        if (resolvedIp && existingIp !== resolvedIp) {
          await updateDoc(docRef, {
            ipAddress: resolvedIp,
            visitedAtLabel,
          });
        }
      } else {
        await setDoc(docRef, payload);
      }
    } else {
      await setDoc(docRef, payload);
    }
  } catch (error) {
    // Non-admin repeat check-in for same daily deterministic doc ID is expected to skip quietly
    if (!deterministicDaily) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  return {
    id,
    visitorType,
    userId: safeUid,
    fullName: cleanName,
    email: cleanEmail || undefined,
    nip: cleanNip || undefined,
    originOrUnit: cleanOrigin,
    phone: cleanPhone || undefined,
    purpose: cleanPurpose,
    visitedDateKey,
    visitedAtLabel,
    ipAddress: resolvedIp || undefined,
    createdAt: null,
  };
}

export function subscribeGuestbookEntries(
  user: User | null,
  canReadAll: boolean,
  onData: (rows: GuestbookEntryRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'guestbookEntries';
  const colRef = collection(db, path);
  if (!canReadAll && !user) {
    onData([]);
    return () => {};
  }

  const q = canReadAll
    ? query(colRef, limit(250))
    : query(colRef, where('userId', '==', user!.uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: GuestbookEntryRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const vtRaw = String(data.visitorType ?? 'public_google');
        const visitorType: GuestbookVisitorType =
          vtRaw === 'public_google' || vtRaw === 'pegawai' ? vtRaw : 'public_tamu';
        return {
          id: String(data.id ?? d.id),
          visitorType,
          userId: String(data.userId ?? ''),
          fullName: String(data.fullName ?? ''),
          email: data.email ? String(data.email) : undefined,
          nip: data.nip ? String(data.nip) : undefined,
          originOrUnit: String(data.originOrUnit ?? ''),
          phone: data.phone ? String(data.phone) : undefined,
          purpose: String(data.purpose ?? ''),
          visitedDateKey: String(data.visitedDateKey ?? ''),
          visitedAtLabel: String(data.visitedAtLabel ?? ''),
          ipAddress: data.ipAddress ? String(data.ipAddress) : undefined,
          createdAt: (data.createdAt as Timestamp | null) ?? null,
        };
      });

      rows.sort(
        (a, b) =>
          (b.createdAt?.toMillis?.() ?? Date.now()) -
          (a.createdAt?.toMillis?.() ?? Date.now())
      );
      onData(rows);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function deleteGuestbookEntry(entryId: string): Promise<void> {
  const path = `guestbookEntries/${entryId}`;
  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    await deleteDoc(doc(db, 'guestbookEntries', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* -------------------------------------------------------------------------- */
/* SYSTEM SETTINGS & DATABASE BACKUP / RESTORE (SUPER ADMIN)                  */
/* -------------------------------------------------------------------------- */

export type IwiMascotVariant = 'default' | 'hijab';

export interface PortalSystemConfigRecord {
  id: 'portalConfig';
  autoGuestbookEnabled: boolean;
  allowOccasionalGuest: boolean;
  defaultViewAsEnabled: boolean;
  maintenanceNotice: string;
  iwiMascotVariant: IwiMascotVariant;
  updatedBy: string;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_PORTAL_CONFIG: PortalSystemConfigRecord = {
  id: 'portalConfig',
  autoGuestbookEnabled: true,
  allowOccasionalGuest: true,
  defaultViewAsEnabled: true,
  maintenanceNotice: '',
  iwiMascotVariant: 'default',
  updatedBy: ADMIN_EMAIL,
  updatedAt: null,
};

export function subscribePortalSystemConfig(
  onData: (config: PortalSystemConfigRecord) => void,
  onError?: (err: unknown) => void
): () => void {
  const docRef = doc(db, 'systemSettings', 'portalConfig');
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_PORTAL_CONFIG);
        return;
      }
      const data = snap.data();
      onData({
        id: 'portalConfig',
        autoGuestbookEnabled:
          typeof data.autoGuestbookEnabled === 'boolean' ? data.autoGuestbookEnabled : true,
        allowOccasionalGuest:
          typeof data.allowOccasionalGuest === 'boolean' ? data.allowOccasionalGuest : true,
        defaultViewAsEnabled:
          typeof data.defaultViewAsEnabled === 'boolean' ? data.defaultViewAsEnabled : true,
        maintenanceNotice: String(data.maintenanceNotice ?? ''),
        iwiMascotVariant: data.iwiMascotVariant === 'hijab' ? 'hijab' : 'default',
        updatedBy: String(data.updatedBy ?? ADMIN_EMAIL),
        updatedAt: (data.updatedAt as Timestamp | null) ?? null,
      });
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function savePortalSystemConfig(params: {
  adminUser: User;
  autoGuestbookEnabled: boolean;
  allowOccasionalGuest: boolean;
  defaultViewAsEnabled: boolean;
  maintenanceNotice: string;
  iwiMascotVariant?: IwiMascotVariant;
}): Promise<void> {
  const {
    adminUser,
    autoGuestbookEnabled,
    allowOccasionalGuest,
    defaultViewAsEnabled,
    maintenanceNotice,
    iwiMascotVariant,
  } = params;
  const path = 'systemSettings/portalConfig';
  const adminEmail = clampStr(adminUser.email, 160, ADMIN_EMAIL);

  try {
    await adminUser.getIdToken();
    await setDoc(doc(db, 'systemSettings', 'portalConfig'), {
      id: 'portalConfig',
      autoGuestbookEnabled: Boolean(autoGuestbookEnabled),
      allowOccasionalGuest: Boolean(allowOccasionalGuest),
      defaultViewAsEnabled: Boolean(defaultViewAsEnabled),
      maintenanceNotice: clampStr(maintenanceNotice, 300),
      iwiMascotVariant: iwiMascotVariant === 'hijab' ? 'hijab' : 'default',
      updatedBy: adminEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveIwiMascotVariant(params: {
  actorUser: User;
  variant: IwiMascotVariant;
  fallbackConfig?: PortalSystemConfigRecord;
}): Promise<void> {
  const { actorUser, variant, fallbackConfig } = params;
  const normalizedVariant: IwiMascotVariant = variant === 'hijab' ? 'hijab' : 'default';
  const path = 'systemSettings/portalConfig';
  const actorEmail = clampStr(actorUser.email, 160, ADMIN_EMAIL);
  const docRef = doc(db, 'systemSettings', 'portalConfig');

  try {
    await actorUser.getIdToken();
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        iwiMascotVariant: normalizedVariant,
        updatedBy: actorEmail,
        updatedAt: serverTimestamp(),
      });
    } else {
      const base = fallbackConfig ?? DEFAULT_PORTAL_CONFIG;
      await setDoc(docRef, {
        id: 'portalConfig',
        autoGuestbookEnabled: Boolean(base.autoGuestbookEnabled),
        allowOccasionalGuest: Boolean(base.allowOccasionalGuest),
        defaultViewAsEnabled: Boolean(base.defaultViewAsEnabled),
        maintenanceNotice: clampStr(base.maintenanceNotice, 300),
        iwiMascotVariant: normalizedVariant,
        updatedBy: actorEmail,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export type BsreEnvironment = 'production' | 'sandbox';
export type BsreSigningMode = 'bsre_api_gateway' | 'portal_qr_bsre';
export type BsreConnectionStatus = 'untested' | 'ready' | 'error';

export interface BsreTteConfigRecord {
  id: 'bsreTteConfig';
  enabled: boolean;
  environment: BsreEnvironment;
  signingMode: BsreSigningMode;
  apiBaseUrl: string;
  clientId: string;
  unitCode: string;
  signerName: string;
  signerTitle: string;
  signerNip: string;
  signerNik: string;
  certificateCommonName: string;
  certificateOrganization: string;
  certificateCountry: string;
  certificateSerial: string;
  certificateDescription: string;
  certificateValidUntil: string;
  connectionStatus: BsreConnectionStatus;
  lastTestedAtLabel: string;
  lastTestMessage: string;
  updatedBy: string;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_BSRE_TTE_CONFIG: BsreTteConfigRecord = {
  id: 'bsreTteConfig',
  enabled: true,
  environment: 'production',
  signingMode: 'portal_qr_bsre',
  apiBaseUrl: 'https://tte.kemenag.go.id',
  clientId: 'ptsp-kemenag-mura',
  unitCode: '417811',
  signerName: 'H. Maslan, S.Ag., M.Pd.',
  signerTitle: 'Kepala Kantor Kementerian Agama Kab. Murung Raya',
  signerNip: '197005121998031004',
  signerNik: '',
  certificateCommonName: 'MASLAN',
  certificateOrganization: 'Kementerian Agama',
  certificateCountry: 'ID',
  certificateSerial: '6cf60b11f8efcd7467e96e21305a26cd62362fb4',
  certificateDescription: '5170259S5OZALQ4X_Tanda Tangan Elektronik',
  certificateValidUntil: '',
  connectionStatus: 'ready',
  lastTestedAtLabel: '',
  lastTestMessage:
    'Sertifikat Elektronik BSrE (CN=MASLAN, O=Kementerian Agama, C=ID · SN 6cf60b11f8efcd7467e96e21305a26cd62362fb4) terkonfigurasi dan siap digunakan.',
  updatedBy: ADMIN_EMAIL,
  updatedAt: null,
};

export function subscribeBsreTteConfig(
  onData: (config: BsreTteConfigRecord) => void,
  onError?: (err: unknown) => void
): () => void {
  const docRef = doc(db, 'systemSettings', 'bsreTteConfig');
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_BSRE_TTE_CONFIG);
        return;
      }
      const data = snap.data();
      const env: BsreEnvironment = data.environment === 'production' ? 'production' : 'sandbox';
      const mode: BsreSigningMode =
        data.signingMode === 'bsre_api_gateway' ? 'bsre_api_gateway' : 'portal_qr_bsre';
      const conn: BsreConnectionStatus =
        data.connectionStatus === 'ready' || data.connectionStatus === 'error'
          ? data.connectionStatus
          : 'untested';
      onData({
        id: 'bsreTteConfig',
        enabled: typeof data.enabled === 'boolean' ? data.enabled : DEFAULT_BSRE_TTE_CONFIG.enabled,
        environment: env,
        signingMode: mode,
        apiBaseUrl: String(data.apiBaseUrl ?? DEFAULT_BSRE_TTE_CONFIG.apiBaseUrl),
        clientId: String(data.clientId ?? DEFAULT_BSRE_TTE_CONFIG.clientId),
        unitCode: String(data.unitCode ?? DEFAULT_BSRE_TTE_CONFIG.unitCode),
        signerName: String(data.signerName ?? DEFAULT_BSRE_TTE_CONFIG.signerName),
        signerTitle: String(data.signerTitle ?? DEFAULT_BSRE_TTE_CONFIG.signerTitle),
        signerNip: String(data.signerNip ?? DEFAULT_BSRE_TTE_CONFIG.signerNip),
        signerNik: String(data.signerNik ?? ''),
        certificateCommonName: String(
          data.certificateCommonName || DEFAULT_BSRE_TTE_CONFIG.certificateCommonName
        ),
        certificateOrganization: String(
          data.certificateOrganization || DEFAULT_BSRE_TTE_CONFIG.certificateOrganization
        ),
        certificateCountry: String(
          data.certificateCountry || DEFAULT_BSRE_TTE_CONFIG.certificateCountry
        ),
        certificateSerial: String(
          data.certificateSerial || DEFAULT_BSRE_TTE_CONFIG.certificateSerial
        ),
        certificateDescription: String(
          data.certificateDescription || DEFAULT_BSRE_TTE_CONFIG.certificateDescription
        ),
        certificateValidUntil: String(data.certificateValidUntil ?? ''),
        connectionStatus: conn,
        lastTestedAtLabel: String(data.lastTestedAtLabel ?? ''),
        lastTestMessage: String(data.lastTestMessage ?? ''),
        updatedBy: String(data.updatedBy ?? ADMIN_EMAIL),
        updatedAt: (data.updatedAt as Timestamp | null) ?? null,
      });
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function saveBsreTteConfig(params: {
  actorUser: User;
  config: Omit<BsreTteConfigRecord, 'id' | 'updatedBy' | 'updatedAt'>;
}): Promise<void> {
  const { actorUser, config } = params;
  const path = 'systemSettings/bsreTteConfig';
  const actorEmail = clampStr(actorUser.email, 160, ADMIN_EMAIL);
  const rawUrl = config.apiBaseUrl.trim();

  if (rawUrl && !/^https:\/\/[a-zA-Z0-9.-]+/.test(rawUrl)) {
    throw new Error('URL Endpoint BSrE harus menggunakan protokol HTTPS yang valid (https://...).');
  }

  try {
    await actorUser.getIdToken();
    await setDoc(doc(db, 'systemSettings', 'bsreTteConfig'), {
      id: 'bsreTteConfig',
      enabled: Boolean(config.enabled),
      environment: config.environment === 'production' ? 'production' : 'sandbox',
      signingMode:
        config.signingMode === 'bsre_api_gateway' ? 'bsre_api_gateway' : 'portal_qr_bsre',
      apiBaseUrl: clampStr(rawUrl, 300),
      clientId: clampStr(config.clientId, 120),
      unitCode: clampStr(config.unitCode, 60),
      signerName: clampStr(config.signerName, 120),
      signerTitle: clampStr(config.signerTitle, 140),
      signerNip: clampStr(config.signerNip, 30),
      signerNik: clampStr(config.signerNik, 30),
      certificateCommonName: clampStr(config.certificateCommonName, 120),
      certificateOrganization: clampStr(config.certificateOrganization, 140),
      certificateCountry: clampStr(config.certificateCountry.toUpperCase(), 10),
      certificateSerial: clampStr(config.certificateSerial, 120),
      certificateDescription: clampStr(config.certificateDescription, 200),
      certificateValidUntil: clampStr(config.certificateValidUntil, 40),
      connectionStatus:
        config.connectionStatus === 'ready' || config.connectionStatus === 'error'
          ? config.connectionStatus
          : 'untested',
      lastTestedAtLabel: clampStr(config.lastTestedAtLabel, 60),
      lastTestMessage: clampStr(config.lastTestMessage, 300),
      updatedBy: actorEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function testBsreGatewayConnection(
  config: Pick<
    BsreTteConfigRecord,
    | 'signingMode'
    | 'environment'
    | 'apiBaseUrl'
    | 'clientId'
    | 'unitCode'
    | 'signerName'
    | 'signerNip'
    | 'certificateCommonName'
    | 'certificateOrganization'
    | 'certificateCountry'
    | 'certificateSerial'
    | 'certificateDescription'
    | 'certificateValidUntil'
  >
): Promise<{
  ok: boolean;
  status: BsreConnectionStatus;
  message: string;
  testedAtLabel: string;
}> {
  const testedAtLabel = formatTodayDateTimeLabel();
  const baseUrl = config.apiBaseUrl.trim();

  if (!config.signerName.trim() || !config.signerNip.trim()) {
    return {
      ok: false,
      status: 'error',
      testedAtLabel,
      message: 'Nama dan NIP Pimpinan penandatangan wajib diisi sebelum validasi TTE BSrE.',
    };
  }

  if (!config.certificateCommonName.trim() || !config.certificateSerial.trim()) {
    return {
      ok: false,
      status: 'error',
      testedAtLabel,
      message: 'Common Name (CN) dan Serial Number Sertifikat Elektronik BSrE wajib diisi.',
    };
  }

  if (config.certificateValidUntil.trim()) {
    const expMs = Date.parse(config.certificateValidUntil.trim());
    if (!Number.isNaN(expMs) && expMs < Date.now() - 86400000) {
      return {
        ok: false,
        status: 'error',
        testedAtLabel,
        message: 'Masa berlaku Sertifikat Elektronik BSrE telah kedaluwarsa. Perbarui sertifikat di portal BSrE BSSN.',
      };
    }
  }

  const certLabel = `CN=${config.certificateCommonName.trim()}, O=${config.certificateOrganization.trim() || 'Kementerian Agama'}, C=${config.certificateCountry.trim() || 'ID'} · SN ${config.certificateSerial.trim()}`;

  if (config.signingMode === 'portal_qr_bsre') {
    return {
      ok: true,
      status: 'ready',
      testedAtLabel,
      message: `Mode Pengesahan QR TTE Portal + Referensi BSrE (${config.environment.toUpperCase()}) siap digunakan [${certLabel}].`,
    };
  }

  if (!/^https:\/\/[a-zA-Z0-9.-]+/.test(baseUrl)) {
    return {
      ok: false,
      status: 'error',
      testedAtLabel,
      message: 'URL Gateway API BSrE wajib diawali https:// (contoh: https://tte.kemenag.go.id).',
    };
  }

  if (!config.clientId.trim() || !config.unitCode.trim()) {
    return {
      ok: false,
      status: 'error',
      testedAtLabel,
      message: 'Client ID dan Kode Satker/Instansi Kemenag wajib diisi untuk koneksi BSrE Gateway.',
    };
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);
    await fetch(baseUrl, {
      method: 'HEAD',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    return {
      ok: true,
      status: 'ready',
      testedAtLabel,
      message: `Endpoint HTTPS ${baseUrl} (${config.environment.toUpperCase()}) merespons jaringan. Pastikan passphrase diinput saat penandatanganan di gateway BSrE.`,
    };
  } catch {
    return {
      ok: false,
      status: 'error',
      testedAtLabel,
      message: `Gagal menjangkau ${baseUrl} dari jaringan peramban (periksa URL gateway, firewall/VPN instansi, atau gunakan Mode QR BSrE Internal).`,
    };
  }
}

export interface TteVerificationRecord {
  id: string;
  verificationCode: string;
  ticketId: string;
  ticketNo: string;
  docNumber: string;
  docHeading: string;
  serviceTitle: string;
  unitSectionName: string;
  applicantName: string;
  signerName: string;
  signerTitle: string;
  signerNip: string;
  signedAtLabel: string;
  certificateCommonName: string;
  certificateOrganization: string;
  certificateCountry: string;
  certificateSerial: string;
  certificateDescription: string;
  status: 'valid' | 'revoked';
  createdBy: string;
  createdAt?: Timestamp | null;
}

export function buildTteVerificationUrl(verificationCode: string): string {
  const cleanCode = verificationCode.trim();
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://kemenag-murungraya.go.id';
  return `${origin}/?verify_tte=${encodeURIComponent(cleanCode)}`;
}

export async function registerTteVerificationRecord(params: {
  actorUser: User;
  record: Omit<TteVerificationRecord, 'id' | 'status' | 'createdBy' | 'createdAt'>;
}): Promise<TteVerificationRecord> {
  const { actorUser, record } = params;
  const code = clampStr(record.verificationCode.replace(/[^a-zA-Z0-9_\-]/g, ''), 80);
  if (!code || code.length < 4) {
    throw new Error('Kode verifikasi TTE tidak valid.');
  }
  const path = `tteVerifications/${code}`;
  const createdBy = clampStr(actorUser.email, 160, ADMIN_EMAIL);

  const payload = {
    id: code,
    verificationCode: code,
    ticketId: clampStr(record.ticketId, 128, 'ticket'),
    ticketNo: clampStr(record.ticketNo, 60, 'PTSP'),
    docNumber: clampStr(record.docNumber, 140, 'B-001/Kk.15.13/2026'),
    docHeading: clampStr(record.docHeading, 200, 'DOKUMEN RESMI TTE PTSP'),
    serviceTitle: clampStr(record.serviceTitle, 220, 'Layanan PTSP'),
    unitSectionName: clampStr(record.unitSectionName, 180, 'Kankemenag Kab. Murung Raya'),
    applicantName: clampStr(record.applicantName, 120, 'Pemohon Layanan'),
    signerName: clampStr(record.signerName, 120, DEFAULT_BSRE_TTE_CONFIG.signerName),
    signerTitle: clampStr(record.signerTitle, 180, DEFAULT_BSRE_TTE_CONFIG.signerTitle),
    signerNip: clampStr(record.signerNip, 30, DEFAULT_BSRE_TTE_CONFIG.signerNip),
    signedAtLabel: clampStr(record.signedAtLabel, 60, formatTodayDateTimeLabel()),
    certificateCommonName: clampStr(
      record.certificateCommonName,
      120,
      DEFAULT_BSRE_TTE_CONFIG.certificateCommonName
    ),
    certificateOrganization: clampStr(
      record.certificateOrganization,
      140,
      DEFAULT_BSRE_TTE_CONFIG.certificateOrganization
    ),
    certificateCountry: clampStr(
      record.certificateCountry.toUpperCase(),
      10,
      DEFAULT_BSRE_TTE_CONFIG.certificateCountry
    ),
    certificateSerial: clampStr(
      record.certificateSerial,
      120,
      DEFAULT_BSRE_TTE_CONFIG.certificateSerial
    ),
    certificateDescription: clampStr(
      record.certificateDescription,
      200,
      DEFAULT_BSRE_TTE_CONFIG.certificateDescription
    ),
    status: 'valid' as const,
    createdBy,
    createdAt: serverTimestamp(),
  };

  try {
    await actorUser.getIdToken();
    await setDoc(doc(db, 'tteVerifications', code), payload);
    return {
      ...payload,
      createdAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function lookupTteVerificationByCode(
  rawCode: string
): Promise<TteVerificationRecord | null> {
  const cleanCode = rawCode.trim().replace(/[^a-zA-Z0-9_\-]/g, '');
  if (!cleanCode || cleanCode.length < 4 || cleanCode.length > 128) {
    return null;
  }
  const path = `tteVerifications/${cleanCode}`;
  try {
    const snap = await getDoc(doc(db, 'tteVerifications', cleanCode));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: String(data.id ?? snap.id),
      verificationCode: String(data.verificationCode ?? snap.id),
      ticketId: String(data.ticketId ?? ''),
      ticketNo: String(data.ticketNo ?? ''),
      docNumber: String(data.docNumber ?? ''),
      docHeading: String(data.docHeading ?? ''),
      serviceTitle: String(data.serviceTitle ?? ''),
      unitSectionName: String(data.unitSectionName ?? ''),
      applicantName: String(data.applicantName ?? ''),
      signerName: String(data.signerName ?? DEFAULT_BSRE_TTE_CONFIG.signerName),
      signerTitle: String(data.signerTitle ?? DEFAULT_BSRE_TTE_CONFIG.signerTitle),
      signerNip: String(data.signerNip ?? DEFAULT_BSRE_TTE_CONFIG.signerNip),
      signedAtLabel: String(data.signedAtLabel ?? ''),
      certificateCommonName: String(
        data.certificateCommonName ?? DEFAULT_BSRE_TTE_CONFIG.certificateCommonName
      ),
      certificateOrganization: String(
        data.certificateOrganization ?? DEFAULT_BSRE_TTE_CONFIG.certificateOrganization
      ),
      certificateCountry: String(
        data.certificateCountry ?? DEFAULT_BSRE_TTE_CONFIG.certificateCountry
      ),
      certificateSerial: String(
        data.certificateSerial ?? DEFAULT_BSRE_TTE_CONFIG.certificateSerial
      ),
      certificateDescription: String(
        data.certificateDescription ?? DEFAULT_BSRE_TTE_CONFIG.certificateDescription
      ),
      status: data.status === 'revoked' ? 'revoked' : 'valid',
      createdBy: String(data.createdBy ?? ADMIN_EMAIL),
      createdAt: (data.createdAt as Timestamp | null) ?? null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/* -------------------------------------------------------------------------- */
/* PROFIL KANTOR, STRUKTUR ORGANISASI & MEDIA CENTER (ADMIN BERITA & ADMIN)   */
/* -------------------------------------------------------------------------- */

export interface PortalOfficeProfileRecord {
  id: 'officeProfile';
  heroKicker: string;
  heroTitle: string;
  heroDescription: string;
  historyTitle: string;
  historyText: string;
  buildingImage: string;
  visionText: string;
  missionText: string;
  statsKecamatan: string;
  statsKua: string;
  statsFee: string;
  leaderTitle: string;
  leaderName: string;
  leaderNip: string;
  leaderSummary: string;
  orgChartNote: string;
  updatedBy: string;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_OFFICE_PROFILE: PortalOfficeProfileRecord = {
  id: 'officeProfile',
  heroKicker: 'Profil Resmi Instansi',
  heroTitle: 'Kantor Kementerian Agama Kabupaten Murung Raya',
  heroDescription:
    'Instansi vertikal Kementerian Agama Republik Indonesia di Provinsi Kalimantan Tengah yang berkomitmen menghadirkan pelayanan keagamaan dan pendidikan yang transparan, humanis, dan digital.',
  historyTitle: 'Sejarah & Kedudukan di Bumi Tana Malai Tolung Lingu',
  historyText:
    'Kantor Kementerian Agama Kabupaten Murung Raya berkedudukan di ibu kota kabupaten, Puruk Cahu, tepatnya di Jl. KH. Ahmad Dahlan, Kel. Beriwit, Kec. Murung. Sejak pemekaran Kabupaten Murung Raya pada tahun 2002, Kemenag hadir sebagai garda terdepan dalam membina kehidupan beragama yang rukun, harmonis, dan inklusif di wilayah utara Kalimantan Tengah.\n\nMelalui penguatan Pelayanan Terpadu Satu Pintu (PTSP) dengan nilai layanan PRIMA (Profesional, Responsif, Integritas, Modern, Akuntabel), seluruh pelayanan publik dari Subbagian Tata Usaha, Bimas Islam, Pendidikan Islam, Bimas Kristen, Bimas Hindu, hingga KUA di kecamatan terintegrasi secara akuntabel dan bebas pungutan liar.',
  buildingImage: '',
  visionText:
    '"Kementerian Agama yang profesional dan andal dalam membangun masyarakat yang saleh, moderat, cerdas dan unggul untuk mewujudkan Indonesia maju yang berdaulat, mandiri, dan berkepribadian berdasarkan gotong royong."',
  missionText:
    'Meningkatkan kualitas kesalehan umat beragama dan penguatan moderasi beragama di Murung Raya.\nMeningkatkan layanan keagamaan yang adil, mudah, dan merata hingga kecamatan pedalaman.\nMeningkatkan kualitas pendidikan madrasah dan pendidikan agama yang unggul dan adaptif.\nMewujudkan tata kelola pemerintahan yang bersih, akuntabel, dan terpercaya berbasis digital (PTSP).',
  statsKecamatan: '10',
  statsKua: '9+',
  statsFee: 'Rp 0',
  leaderTitle: 'Kepala Kantor Kementerian Agama Kab. Murung Raya',
  leaderName: 'H. Maslan, S.Ag., M.Pd.',
  leaderNip: '197005121998031004',
  leaderSummary:
    'Memimpin penyelenggaraan tugas dan fungsi Kementerian Agama di Kabupaten Murung Raya dalam membina kerukunan umat beragama, pendidikan keagamaan, serta transformasi layanan publik PTSP berbasis digital.',
  orgChartNote:
    'Bagan struktur organisasi dan daftar pejabat definitif/pelaksana diperbarui secara berkala oleh Admin Berita / Humas sesuai Keputusan Menteri Agama dan penetapan satker terbaru.',
  updatedBy: ADMIN_EMAIL,
  updatedAt: null,
};

export function subscribePortalOfficeProfile(
  onData: (profile: PortalOfficeProfileRecord) => void,
  onError?: (err: unknown) => void
): () => void {
  const docRef = doc(db, 'portalProfiles', 'officeProfile');
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_OFFICE_PROFILE);
        return;
      }
      const data = snap.data();
      onData({
        id: 'officeProfile',
        heroKicker: String(data.heroKicker || DEFAULT_OFFICE_PROFILE.heroKicker),
        heroTitle: String(data.heroTitle || DEFAULT_OFFICE_PROFILE.heroTitle),
        heroDescription: String(data.heroDescription || DEFAULT_OFFICE_PROFILE.heroDescription),
        historyTitle: String(data.historyTitle || DEFAULT_OFFICE_PROFILE.historyTitle),
        historyText: String(data.historyText || DEFAULT_OFFICE_PROFILE.historyText),
        buildingImage: String(data.buildingImage ?? ''),
        visionText: String(data.visionText || DEFAULT_OFFICE_PROFILE.visionText),
        missionText: String(data.missionText || DEFAULT_OFFICE_PROFILE.missionText),
        statsKecamatan: String(data.statsKecamatan || DEFAULT_OFFICE_PROFILE.statsKecamatan),
        statsKua: String(data.statsKua || DEFAULT_OFFICE_PROFILE.statsKua),
        statsFee: String(data.statsFee || DEFAULT_OFFICE_PROFILE.statsFee),
        leaderTitle: String(data.leaderTitle || DEFAULT_OFFICE_PROFILE.leaderTitle),
        leaderName: String(data.leaderName || DEFAULT_OFFICE_PROFILE.leaderName),
        leaderNip: String(data.leaderNip ?? DEFAULT_OFFICE_PROFILE.leaderNip),
        leaderSummary: String(data.leaderSummary ?? DEFAULT_OFFICE_PROFILE.leaderSummary),
        orgChartNote: String(data.orgChartNote ?? DEFAULT_OFFICE_PROFILE.orgChartNote),
        updatedBy: String(data.updatedBy || ADMIN_EMAIL),
        updatedAt: (data.updatedAt as Timestamp | null) ?? null,
      });
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function savePortalOfficeProfile(params: {
  actorUser: User;
  profile: Omit<PortalOfficeProfileRecord, 'id' | 'updatedBy' | 'updatedAt'>;
}): Promise<void> {
  const { actorUser, profile } = params;
  const path = 'portalProfiles/officeProfile';
  const actorEmail = clampStr(actorUser.email, 160, ADMIN_EMAIL);

  const cleanBuildingImage = clampStr(profile.buildingImage, 500);
  if (
    cleanBuildingImage &&
    (!isSafeHttpOrRelativeUrl(cleanBuildingImage) ||
      !(
        cleanBuildingImage.startsWith('https://') ||
        cleanBuildingImage.startsWith('/') ||
        cleanBuildingImage.startsWith('assets/')
      ))
  ) {
    throw new Error('URL foto gedung harus berupa tautan HTTPS yang valid atau aset lokal portal.');
  }

  const cleanHistory = clampStr(profile.historyText, 4000);
  const cleanVision = clampStr(profile.visionText, 1000);
  const cleanMission = clampStr(profile.missionText, 3000);
  if (cleanHistory.length < 10 || cleanVision.length < 5 || cleanMission.length < 5) {
    throw new Error('Sejarah kantor, visi, dan misi wajib diisi secara lengkap.');
  }

  try {
    await actorUser.getIdToken();
    await setDoc(doc(db, 'portalProfiles', 'officeProfile'), {
      id: 'officeProfile',
      heroKicker: clampStr(profile.heroKicker, 120, DEFAULT_OFFICE_PROFILE.heroKicker),
      heroTitle: clampStr(profile.heroTitle, 180, DEFAULT_OFFICE_PROFILE.heroTitle),
      heroDescription: clampStr(
        profile.heroDescription,
        600,
        DEFAULT_OFFICE_PROFILE.heroDescription
      ),
      historyTitle: clampStr(profile.historyTitle, 160, DEFAULT_OFFICE_PROFILE.historyTitle),
      historyText: cleanHistory,
      buildingImage: cleanBuildingImage,
      visionText: cleanVision,
      missionText: cleanMission,
      statsKecamatan: clampStr(profile.statsKecamatan, 40, DEFAULT_OFFICE_PROFILE.statsKecamatan),
      statsKua: clampStr(profile.statsKua, 40, DEFAULT_OFFICE_PROFILE.statsKua),
      statsFee: clampStr(profile.statsFee, 40, DEFAULT_OFFICE_PROFILE.statsFee),
      leaderTitle: clampStr(profile.leaderTitle, 160, DEFAULT_OFFICE_PROFILE.leaderTitle),
      leaderName: clampStr(profile.leaderName, 120, DEFAULT_OFFICE_PROFILE.leaderName),
      leaderNip: clampStr(profile.leaderNip, 40),
      leaderSummary: clampStr(profile.leaderSummary, 800),
      orgChartNote: clampStr(profile.orgChartNote, 500),
      updatedBy: actorEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetPortalOfficeProfile(): Promise<void> {
  const path = 'portalProfiles/officeProfile';
  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    await deleteDoc(doc(db, 'portalProfiles', 'officeProfile'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export type OrgStructureLevel = 'pimpinan' | 'eselon_iv' | 'koordinator' | 'staf';

export interface OrgStructureItemRecord {
  id: string;
  positionTitle: string;
  officialName: string;
  nip: string;
  unitName: string;
  level: OrgStructureLevel;
  parentId: string;
  photoUrl: string;
  duties: string;
  orderIndex: number;
  isDeleted: boolean;
  updatedBy?: string;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_ORG_STRUCTURE_ITEMS: OrgStructureItemRecord[] = [
  {
    id: 'org-kepala-kantor',
    positionTitle: 'Kepala Kantor Kementerian Agama',
    officialName: 'H. Maslan, S.Ag., M.Pd.',
    nip: '197005121998031004',
    unitName: 'Kankemenag Kab. Murung Raya',
    level: 'pimpinan',
    parentId: '',
    photoUrl: '',
    duties:
      'Memimpin, mengoordinasikan, dan bertanggung jawab penuh atas penyelenggaraan tugas dan fungsi Kementerian Agama di Kabupaten Murung Raya.',
    orderIndex: 1,
    isDeleted: false,
  },
  {
    id: 'org-kasubbag-tu',
    positionTitle: 'Kepala Sub Bagian Tata Usaha',
    officialName: 'Pejabat Kasubbag Tata Usaha',
    nip: '',
    unitName: 'Sub Bagian Tata Usaha / Sekretariat',
    level: 'eselon_iv',
    parentId: 'org-kepala-kantor',
    photoUrl: '',
    duties:
      'Mengoordinasikan urusan perencanaan, keuangan, kepegawaian, ortala, umum, humas, kerukunan umat beragama, serta operasional PTSP.',
    orderIndex: 2,
    isDeleted: false,
  },
  {
    id: 'org-kasi-bimas-islam',
    positionTitle: 'Kepala Seksi Bimbingan Masyarakat Islam',
    officialName: 'Pejabat Kasi Bimas Islam',
    nip: '',
    unitName: 'Seksi Bimas Islam',
    level: 'eselon_iv',
    parentId: 'org-kepala-kantor',
    photoUrl: '',
    duties:
      'Melaksanakan pelayanan urusan agama Islam, pembinaan KUA kecamatan, kepenghuluan, penyuluhan agama, kemasjidan, dan hisab rukyat.',
    orderIndex: 3,
    isDeleted: false,
  },
  {
    id: 'org-kasi-pendis',
    positionTitle: 'Kepala Seksi Pendidikan Islam',
    officialName: 'Pejabat Kasi Pendidikan Islam',
    nip: '',
    unitName: 'Seksi Pendidikan Islam (Pendis)',
    level: 'eselon_iv',
    parentId: 'org-kepala-kantor',
    photoUrl: '',
    duties:
      'Membina penyelenggaraan pendidikan madrasah (RA/MI/MTs/MA), pendidikan agama Islam di sekolah umum, pendidikan diniyah, dan pondok pesantren.',
    orderIndex: 4,
    isDeleted: false,
  },
  {
    id: 'org-peny-kristen',
    positionTitle: 'Penyelenggara Bimbingan Masyarakat Kristen',
    officialName: 'Pejabat Penyelenggara Bimas Kristen',
    nip: '',
    unitName: 'Penyelenggara Bimas Kristen',
    level: 'eselon_iv',
    parentId: 'org-kepala-kantor',
    photoUrl: '',
    duties:
      'Melaksanakan layanan pendaftaran lembaga keagamaan Kristen, rekomendasi bantuan rumah ibadah, pembinaan penyuluh, dan pendidikan agama Kristen.',
    orderIndex: 5,
    isDeleted: false,
  },
  {
    id: 'org-peny-hindu',
    positionTitle: 'Penyelenggara Bimbingan Masyarakat Hindu',
    officialName: 'Pejabat Penyelenggara Bimas Hindu',
    nip: '',
    unitName: 'Penyelenggara Bimas Hindu',
    level: 'eselon_iv',
    parentId: 'org-kepala-kantor',
    photoUrl: '',
    duties:
      'Melaksanakan layanan keagamaan Hindu/Kaharingan, pembinaan pasraman, rekomendasi rumah ibadah/Balai Basarah, dan pendataan umat.',
    orderIndex: 6,
    isDeleted: false,
  },
  {
    id: 'org-peny-zawa',
    positionTitle: 'Penyelenggara Zakat dan Wakaf',
    officialName: 'Pejabat Penyelenggara Zakat & Wakaf',
    nip: '',
    unitName: 'Penyelenggara Zakat & Wakaf',
    level: 'eselon_iv',
    parentId: 'org-kepala-kantor',
    photoUrl: '',
    duties:
      'Melaksanakan pembinaan pengelolaan zakat, sertifikasi tanah wakaf bersama BPN/KUA, pemberdayaan wakaf produktif, dan pendataan nazhir.',
    orderIndex: 7,
    isDeleted: false,
  },
  {
    id: 'org-koor-kua',
    positionTitle: 'Kepala KUA Kecamatan Se-Kabupaten Murung Raya',
    officialName: 'Koordinator KUA (9 Kecamatan)',
    nip: '',
    unitName: 'Kantor Urusan Agama (KUA)',
    level: 'koordinator',
    parentId: 'org-kasi-bimas-islam',
    photoUrl: '',
    duties:
      'Pelaksana layanan pencatatan nikah & rujuk, bimbingan perkawinan, layanan zakat/wakaf tingkat kecamatan, dan bimbingan keagamaan masyarakat.',
    orderIndex: 8,
    isDeleted: false,
  },
  {
    id: 'org-koor-madrasah',
    positionTitle: 'Kepala Madrasah Negeri (MIN, MTsN, MAN)',
    officialName: 'Satuan Pendidikan Madrasah Negeri',
    nip: '',
    unitName: 'Madrasah Negeri Murung Raya',
    level: 'koordinator',
    parentId: 'org-kasi-pendis',
    photoUrl: '',
    duties:
      'Menyelenggarakan pendidikan formal berciri khas Islam secara profesional di bawah koordinasi Seksi Pendidikan Islam.',
    orderIndex: 9,
    isDeleted: false,
  },
];

export function subscribeOrgStructureItems(
  onData: (rows: OrgStructureItemRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'orgStructureItems';
  const q = query(collection(db, path), limit(150));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: OrgStructureItemRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const rawLevel = String(data.level ?? 'staf');
        const level: OrgStructureLevel =
          rawLevel === 'pimpinan' ||
          rawLevel === 'eselon_iv' ||
          rawLevel === 'koordinator' ||
          rawLevel === 'staf'
            ? rawLevel
            : 'staf';

        return {
          id: String(data.id ?? d.id),
          positionTitle: String(data.positionTitle ?? ''),
          officialName: String(data.officialName ?? ''),
          nip: String(data.nip ?? ''),
          unitName: String(data.unitName ?? ''),
          level,
          parentId: String(data.parentId ?? ''),
          photoUrl: String(data.photoUrl ?? ''),
          duties: String(data.duties ?? ''),
          orderIndex: typeof data.orderIndex === 'number' ? data.orderIndex : 99,
          isDeleted: Boolean(data.isDeleted),
          updatedBy: String(data.updatedBy ?? ADMIN_EMAIL),
          updatedAt: (data.updatedAt as Timestamp | null) ?? null,
        };
      });
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export const MAX_ORG_PHOTO_DATA_URL_CHARS = 260000;

function sanitizeOrgPhotoUrl(raw?: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  if (isSafePortraitImageDataUrl(trimmed, MAX_ORG_PHOTO_DATA_URL_CHARS)) {
    return trimmed;
  }
  if (
    trimmed.length <= 500 &&
    isSafeHttpOrRelativeUrl(trimmed) &&
    (trimmed.startsWith('https://') || trimmed.startsWith('/') || trimmed.startsWith('assets/'))
  ) {
    return trimmed;
  }
  throw new Error(
    'Foto pejabat harus berupa gambar unggahan (JPG/PNG/WebP) yang valid atau tautan HTTPS yang aman.'
  );
}

export async function saveOrgStructureItem(params: {
  actorUser: User;
  id?: string;
  positionTitle: string;
  officialName: string;
  nip?: string;
  unitName: string;
  level: OrgStructureLevel;
  parentId?: string;
  photoUrl?: string;
  duties?: string;
  orderIndex?: number;
}): Promise<string> {
  const {
    actorUser,
    id,
    positionTitle,
    officialName,
    nip,
    unitName,
    level,
    parentId,
    photoUrl,
    duties,
    orderIndex = 10,
  } = params;

  const cleanPos = clampStr(positionTitle, 160);
  const cleanName = clampStr(officialName, 120);
  const cleanUnit = clampStr(unitName, 140);
  const cleanPhoto = sanitizeOrgPhotoUrl(photoUrl);

  if (cleanPos.length < 2 || cleanName.length < 2 || cleanUnit.length < 2) {
    throw new Error('Nama jabatan, nama pejabat, dan satuan kerja wajib diisi.');
  }

  const itemId =
    id && /^[a-zA-Z0-9_\-]+$/.test(id)
      ? id
      : `org_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `orgStructureItems/${itemId}`;
  const actorEmail = clampStr(actorUser.email, 160, ADMIN_EMAIL);
  const safeOrder = Math.max(0, Math.min(500, Math.round(Number(orderIndex) || 0)));

  try {
    await actorUser.getIdToken();
    await setDoc(doc(db, 'orgStructureItems', itemId), {
      id: itemId,
      positionTitle: cleanPos,
      officialName: cleanName,
      nip: clampStr(nip, 40),
      unitName: cleanUnit,
      level,
      parentId: clampStr(parentId, 128),
      photoUrl: cleanPhoto,
      duties: clampStr(duties, 400),
      orderIndex: safeOrder,
      isDeleted: false,
      updatedBy: actorEmail,
      updatedAt: serverTimestamp(),
    });
    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteOrgStructureItem(params: {
  actorUser: User;
  item: OrgStructureItemRecord;
  isBuiltIn: boolean;
}): Promise<void> {
  const { actorUser, item, isBuiltIn } = params;
  const path = `orgStructureItems/${item.id}`;
  const docRef = doc(db, 'orgStructureItems', item.id);
  const actorEmail = clampStr(actorUser.email, 160, ADMIN_EMAIL);

  try {
    await actorUser.getIdToken();
    if (!isBuiltIn) {
      await deleteDoc(docRef);
      return;
    }
    await setDoc(docRef, {
      id: item.id,
      positionTitle: clampStr(item.positionTitle, 160, 'Jabatan'),
      officialName: clampStr(item.officialName, 120, 'Pejabat'),
      nip: clampStr(item.nip, 40),
      unitName: clampStr(item.unitName, 140, 'Kankemenag Murung Raya'),
      level: item.level,
      parentId: clampStr(item.parentId, 128),
      photoUrl: (() => {
        try {
          return sanitizeOrgPhotoUrl(item.photoUrl);
        } catch {
          return '';
        }
      })(),
      duties: clampStr(item.duties, 400),
      orderIndex: Math.max(0, Math.min(500, Math.round(Number(item.orderIndex) || 0))),
      isDeleted: true,
      updatedBy: actorEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function restoreBuiltInOrgStructureItem(itemId: string): Promise<void> {
  const path = `orgStructureItems/${itemId}`;
  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    await deleteDoc(doc(db, 'orgStructureItems', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function mergeOrgStructureItems(
  staticItems: OrgStructureItemRecord[],
  cloudItems: OrgStructureItemRecord[]
): OrgStructureItemRecord[] {
  const staticIds = new Set(staticItems.map((i) => i.id));
  const cloudById = new Map(cloudItems.map((c) => [c.id, c]));

  const mergedStatic: OrgStructureItemRecord[] = [];
  for (const s of staticItems) {
    const override = cloudById.get(s.id);
    if (override) {
      if (override.isDeleted) continue;
      mergedStatic.push(override);
    } else {
      mergedStatic.push(s);
    }
  }

  const customCloud = cloudItems.filter((c) => !staticIds.has(c.id) && !c.isDeleted);
  const combined = [...mergedStatic, ...customCloud];
  const levelRank: Record<OrgStructureLevel, number> = {
    pimpinan: 0,
    eselon_iv: 1,
    koordinator: 2,
    staf: 3,
  };
  combined.sort((a, b) => {
    if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
    return levelRank[a.level] - levelRank[b.level];
  });
  return combined;
}

export type MediaCenterType = 'foto' | 'video';

export interface MediaCenterItemRecord {
  id: string;
  mediaType: MediaCenterType;
  title: string;
  category: string;
  date: string;
  location: string;
  imageUrl: string;
  youtubeUrl: string;
  duration: string;
  description: string;
  isDeleted: boolean;
  updatedBy?: string;
  updatedAt?: Timestamp | null;
}

export function subscribeMediaCenterItems(
  onData: (rows: MediaCenterItemRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'mediaCenterItems';
  const q = query(collection(db, path), limit(150));

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: MediaCenterItemRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const mediaType: MediaCenterType = data.mediaType === 'video' ? 'video' : 'foto';
        return {
          id: String(data.id ?? d.id),
          mediaType,
          title: String(data.title ?? ''),
          category: String(data.category ?? 'Kegiatan'),
          date: String(data.date ?? ''),
          location: String(data.location ?? ''),
          imageUrl: String(data.imageUrl ?? ''),
          youtubeUrl: String(data.youtubeUrl ?? ''),
          duration: String(data.duration ?? ''),
          description: String(data.description ?? ''),
          isDeleted: Boolean(data.isDeleted),
          updatedBy: String(data.updatedBy ?? ADMIN_EMAIL),
          updatedAt: (data.updatedAt as Timestamp | null) ?? null,
        };
      });
      rows.sort(
        (a, b) =>
          (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0)
      );
      onData(rows);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function saveMediaCenterItem(params: {
  actorUser: User;
  id?: string;
  mediaType: MediaCenterType;
  title: string;
  category: string;
  date?: string;
  location?: string;
  imageUrl: string;
  youtubeUrl?: string;
  duration?: string;
  description?: string;
}): Promise<string> {
  const {
    actorUser,
    id,
    mediaType,
    title,
    category,
    date,
    location,
    imageUrl,
    youtubeUrl,
    duration,
    description,
  } = params;

  const cleanTitle = clampStr(title, 180);
  const cleanCategory = clampStr(category, 80, mediaType === 'video' ? 'Video' : 'Kegiatan');
  const cleanImage = clampStr(imageUrl, 500);
  const cleanYoutube = clampStr(youtubeUrl, 500);

  if (cleanTitle.length < 2) {
    throw new Error('Judul media wajib diisi minimal 2 karakter.');
  }
  if (!cleanImage) {
    throw new Error('Gambar/thumbnail media wajib diisi.');
  }
  if (
    !isSafeHttpOrRelativeUrl(cleanImage) ||
    !(cleanImage.startsWith('https://') || cleanImage.startsWith('/') || cleanImage.startsWith('assets/'))
  ) {
    throw new Error('URL gambar/thumbnail harus menggunakan HTTPS yang valid atau aset lokal portal.');
  }
  if (mediaType === 'video' && (!cleanYoutube || !isSafeHttpsUrl(cleanYoutube))) {
    throw new Error('Tautan video YouTube wajib diawali dengan https:// yang valid.');
  }
  if (cleanYoutube && !isSafeHttpsUrl(cleanYoutube)) {
    throw new Error('Tautan YouTube harus diawali dengan https:// yang valid.');
  }

  const itemId =
    id && /^[a-zA-Z0-9_\-]+$/.test(id)
      ? id
      : `mc_${mediaType}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `mediaCenterItems/${itemId}`;
  const actorEmail = clampStr(actorUser.email, 160, ADMIN_EMAIL);

  try {
    await actorUser.getIdToken();
    await setDoc(doc(db, 'mediaCenterItems', itemId), {
      id: itemId,
      mediaType,
      title: cleanTitle,
      category: cleanCategory,
      date: clampStr(date, 60, formatTodayLabel()),
      location: clampStr(location, 140),
      imageUrl: cleanImage,
      youtubeUrl: mediaType === 'video' ? cleanYoutube : '',
      duration: mediaType === 'video' ? clampStr(duration, 30, '03:30') : '',
      description: clampStr(description, 600),
      isDeleted: false,
      updatedBy: actorEmail,
      updatedAt: serverTimestamp(),
    });
    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteMediaCenterItem(params: {
  actorUser: User;
  item: {
    id: string;
    mediaType: MediaCenterType;
    title: string;
    category: string;
    date: string;
    location?: string;
    imageUrl: string;
    youtubeUrl?: string;
    duration?: string;
    description?: string;
  };
  isBuiltIn: boolean;
}): Promise<void> {
  const { actorUser, item, isBuiltIn } = params;
  const path = `mediaCenterItems/${item.id}`;
  const docRef = doc(db, 'mediaCenterItems', item.id);
  const actorEmail = clampStr(actorUser.email, 160, ADMIN_EMAIL);

  try {
    await actorUser.getIdToken();
    if (!isBuiltIn) {
      await deleteDoc(docRef);
      return;
    }
    await setDoc(docRef, {
      id: item.id,
      mediaType: item.mediaType,
      title: clampStr(item.title, 180, 'Media'),
      category: clampStr(item.category, 80, 'Kegiatan'),
      date: clampStr(item.date, 60, formatTodayLabel()),
      location: clampStr(item.location, 140),
      imageUrl: clampStr(item.imageUrl, 500),
      youtubeUrl: item.mediaType === 'video' ? clampStr(item.youtubeUrl, 500) : '',
      duration: item.mediaType === 'video' ? clampStr(item.duration, 30) : '',
      description: clampStr(item.description, 600),
      isDeleted: true,
      updatedBy: actorEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function restoreBuiltInMediaCenterItem(itemId: string): Promise<void> {
  const path = `mediaCenterItems/${itemId}`;
  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    await deleteDoc(doc(db, 'mediaCenterItems', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function mergeGalleryItems(
  staticPhotos: GalleryItem[],
  cloudItems: MediaCenterItemRecord[]
): GalleryItem[] {
  const cloudPhotos = cloudItems.filter((c) => c.mediaType === 'foto');
  const staticIds = new Set(staticPhotos.map((p) => p.id));
  const cloudById = new Map(cloudPhotos.map((c) => [c.id, c]));

  const customCloud: GalleryItem[] = cloudPhotos
    .filter((c) => !staticIds.has(c.id) && !c.isDeleted)
    .map((c) => ({
      id: c.id,
      title: c.title,
      category: c.category,
      date: c.date,
      location: c.location || 'Puruk Cahu, Murung Raya',
      image: c.imageUrl,
    }));

  const mergedStatic: GalleryItem[] = [];
  for (const s of staticPhotos) {
    const override = cloudById.get(s.id);
    if (override) {
      if (override.isDeleted) continue;
      mergedStatic.push({
        id: override.id,
        title: override.title,
        category: override.category,
        date: override.date,
        location: override.location || s.location,
        image: override.imageUrl || s.image,
      });
    } else {
      mergedStatic.push(s);
    }
  }

  return [...customCloud, ...mergedStatic];
}

export function mergeVideoItems(
  staticVideos: VideoItem[],
  cloudItems: MediaCenterItemRecord[]
): VideoItem[] {
  const cloudVideos = cloudItems.filter((c) => c.mediaType === 'video');
  const staticIds = new Set(staticVideos.map((v) => v.id));
  const cloudById = new Map(cloudVideos.map((c) => [c.id, c]));

  const customCloud: VideoItem[] = cloudVideos
    .filter((c) => !staticIds.has(c.id) && !c.isDeleted)
    .map((c) => ({
      id: c.id,
      title: c.title,
      category: c.category,
      date: c.date,
      duration: c.duration || '03:00',
      thumbnail: c.imageUrl,
      youtubeUrl: c.youtubeUrl || 'https://www.youtube.com/',
      description: c.description || '',
    }));

  const mergedStatic: VideoItem[] = [];
  for (const s of staticVideos) {
    const override = cloudById.get(s.id);
    if (override) {
      if (override.isDeleted) continue;
      mergedStatic.push({
        id: override.id,
        title: override.title,
        category: override.category,
        date: override.date,
        duration: override.duration || s.duration,
        thumbnail: override.imageUrl || s.thumbnail,
        youtubeUrl: override.youtubeUrl || s.youtubeUrl,
        description: override.description || s.description,
      });
    } else {
      mergedStatic.push(s);
    }
  }

  return [...customCloud, ...mergedStatic];
}

export const BACKUPABLE_COLLECTIONS = [
  'users',
  'verifiedEmployees',
  'employeeRequests',
  'ptspTickets',
  'tteVerifications',
  'newsArticles',
  'portalProfiles',
  'orgStructureItems',
  'mediaCenterItems',
  'serviceUnitConfigs',
  'infoSectionData',
  'infoUnitConfigs',
  'guestbookEntries',
  'publicComplaints',
  'spanLaporSubmissions',
  'skmResponses',
  'downloadLogs',
  'systemSettings',
] as const;

export type BackupableCollectionName = (typeof BACKUPABLE_COLLECTIONS)[number];

export interface DatabaseBackupPayload {
  version: number;
  appName: string;
  exportedAtIso: string;
  exportedAtLabel: string;
  exportedBy: string;
  totalRecords: number;
  counts: Record<string, number>;
  collections: Record<string, Record<string, Record<string, unknown>>>;
}

export interface DatabaseBackupRecord {
  id: string;
  title: string;
  createdBy: string;
  createdAtLabel: string;
  totalRecords: number;
  collectionCounts: Record<string, number>;
  payloadJson: string;
  createdAt?: Timestamp | null;
}

function serializeFirestoreValue(val: unknown): unknown {
  if (val instanceof Timestamp) {
    return { __fsTimestamp: val.toMillis() };
  }
  if (Array.isArray(val)) {
    return val.map((item) => serializeFirestoreValue(item));
  }
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.toMillis === 'function') {
      return { __fsTimestamp: Number((obj.toMillis as () => number)()) };
    }
    const out: Record<string, unknown> = {};
    Object.entries(obj).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = serializeFirestoreValue(v);
      }
    });
    return out;
  }
  return val;
}

function deserializeFirestoreValue(val: unknown): unknown {
  if (Array.isArray(val)) {
    return val.map((item) => deserializeFirestoreValue(item));
  }
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (
      '__fsTimestamp' in obj &&
      typeof obj.__fsTimestamp === 'number' &&
      Object.keys(obj).length === 1
    ) {
      return Timestamp.fromMillis(obj.__fsTimestamp);
    }
    const out: Record<string, unknown> = {};
    Object.entries(obj).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = deserializeFirestoreValue(v);
      }
    });
    return out;
  }
  return val;
}

export async function getDatabaseCollectionStats(): Promise<Record<BackupableCollectionName, number>> {
  const counts = {} as Record<BackupableCollectionName, number>;
  await Promise.all(
    BACKUPABLE_COLLECTIONS.map(async (colName) => {
      try {
        const snap = await getDocs(query(collection(db, colName), limit(1000)));
        counts[colName] = snap.size;
      } catch {
        counts[colName] = 0;
      }
    })
  );
  return counts;
}

export async function exportFullDatabaseBackup(
  adminUser: User,
  selectedCollections: readonly BackupableCollectionName[] = BACKUPABLE_COLLECTIONS
): Promise<DatabaseBackupPayload> {
  await adminUser.getIdToken();
  const collectionsData: Record<string, Record<string, Record<string, unknown>>> = {};
  const counts: Record<string, number> = {};
  let totalRecords = 0;

  for (const colName of selectedCollections) {
    const snap = await getDocs(query(collection(db, colName), limit(1000)));
    const docsMap: Record<string, Record<string, unknown>> = {};
    snap.docs.forEach((d) => {
      docsMap[d.id] = serializeFirestoreValue(d.data()) as Record<string, unknown>;
    });
    collectionsData[colName] = docsMap;
    counts[colName] = snap.size;
    totalRecords += snap.size;
  }

  return {
    version: 1,
    appName: 'Kemenag Murung Raya PTSP & Layanan Digital',
    exportedAtIso: new Date().toISOString(),
    exportedAtLabel: formatTodayDateTimeLabel(),
    exportedBy: clampStr(adminUser.email, 160, ADMIN_EMAIL),
    totalRecords,
    counts,
    collections: collectionsData,
  };
}

export async function createCloudBackupSnapshot(params: {
  adminUser: User;
  title: string;
}): Promise<DatabaseBackupRecord> {
  const { adminUser, title } = params;
  const payload = await exportFullDatabaseBackup(adminUser);
  const payloadJson = JSON.stringify(payload);

  if (payloadJson.length > 880000) {
    throw new Error(
      'Ukuran snapshot cloud melebihi batas dokumen 880 KB. Gunakan tombol "Unduh Cadangan JSON Lengkap" untuk menyimpan ke file lokal.'
    );
  }

  const id = `bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const cleanTitle = clampStr(
    title,
    150,
    `Cadangan Otomatis · ${payload.exportedAtLabel}`
  );
  const createdBy = clampStr(adminUser.email, 160, ADMIN_EMAIL);
  const collectionCountsJson = JSON.stringify(payload.counts);

  try {
    await setDoc(doc(db, 'databaseBackups', id), {
      id,
      title: cleanTitle,
      createdBy,
      createdAtLabel: payload.exportedAtLabel,
      totalRecords: payload.totalRecords,
      collectionCountsJson,
      payloadJson,
      createdAt: serverTimestamp(),
    });
    return {
      id,
      title: cleanTitle,
      createdBy,
      createdAtLabel: payload.exportedAtLabel,
      totalRecords: payload.totalRecords,
      collectionCounts: payload.counts,
      payloadJson,
      createdAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `databaseBackups/${id}`);
  }
}

export function subscribeCloudBackups(
  onData: (rows: DatabaseBackupRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'databaseBackups';
  const q = query(collection(db, path), limit(30));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: DatabaseBackupRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        let parsedCounts: Record<string, number> = {};
        try {
          parsedCounts = JSON.parse(String(data.collectionCountsJson ?? '{}')) as Record<
            string,
            number
          >;
        } catch {
          parsedCounts = {};
        }
        return {
          id: String(data.id ?? d.id),
          title: String(data.title ?? 'Snapshot Cadangan'),
          createdBy: String(data.createdBy ?? ADMIN_EMAIL),
          createdAtLabel: String(data.createdAtLabel ?? ''),
          totalRecords: Number(data.totalRecords ?? 0),
          collectionCounts: parsedCounts,
          payloadJson: String(data.payloadJson ?? ''),
          createdAt: (data.createdAt as Timestamp | null) ?? null,
        };
      });
      rows.sort(
        (a, b) =>
          (b.createdAt?.toMillis?.() ?? Date.now()) -
          (a.createdAt?.toMillis?.() ?? Date.now())
      );
      onData(rows);
    },
    (error) => {
      onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function deleteCloudBackupSnapshot(backupId: string): Promise<void> {
  const path = `databaseBackups/${backupId}`;
  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken();
    }
    await deleteDoc(doc(db, 'databaseBackups', backupId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function restoreDatabaseFromBackup(params: {
  adminUser: User;
  backup: DatabaseBackupPayload;
  mode: 'merge' | 'replace';
  collectionsToRestore?: BackupableCollectionName[];
}): Promise<{
  restoredCounts: Record<string, number>;
  totalRestored: number;
  failedDocs: number;
}> {
  const { adminUser, backup, mode, collectionsToRestore } = params;
  await adminUser.getIdToken();

  if (!backup || typeof backup !== 'object' || !backup.collections) {
    throw new Error('Format file cadangan JSON tidak valid.');
  }

  const targetCollections = collectionsToRestore && collectionsToRestore.length > 0
    ? collectionsToRestore
    : BACKUPABLE_COLLECTIONS.filter((c) => c in backup.collections);

  const restoredCounts: Record<string, number> = {};
  let totalRestored = 0;
  let failedDocs = 0;

  for (const colName of targetCollections) {
    const colDocs = backup.collections[colName];
    if (!colDocs || typeof colDocs !== 'object') continue;

    if (mode === 'replace') {
      const existingSnap = await getDocs(query(collection(db, colName), limit(1000)));
      for (const existingDoc of existingSnap.docs) {
        await deleteDoc(doc(db, colName, existingDoc.id)).catch(() => {});
      }
    }

    let colRestored = 0;
    for (const [docId, rawDoc] of Object.entries(colDocs)) {
      if (!rawDoc || typeof rawDoc !== 'object' || !/^[a-zA-Z0-9_\-]+$/.test(docId)) {
        failedDocs += 1;
        continue;
      }
      try {
        const rehydrated = deserializeFirestoreValue(rawDoc) as Record<string, unknown>;
        await setDoc(doc(db, colName, docId), rehydrated);
        colRestored += 1;
        totalRestored += 1;
      } catch {
        failedDocs += 1;
      }
    }
    restoredCounts[colName] = colRestored;
  }

  return { restoredCounts, totalRestored, failedDocs };
}

export async function purgeCollectionRecords(params: {
  adminUser: User;
  collectionName: BackupableCollectionName;
  predicate?: (id: string, data: Record<string, unknown>) => boolean;
}): Promise<number> {
  const { adminUser, collectionName, predicate } = params;
  await adminUser.getIdToken();
  const snap = await getDocs(query(collection(db, collectionName), limit(1000)));
  let deleted = 0;
  for (const d of snap.docs) {
    const data = d.data() as Record<string, unknown>;
    if (!predicate || predicate(d.id, data)) {
      await deleteDoc(doc(db, collectionName, d.id));
      deleted += 1;
    }
  }
  return deleted;
}


