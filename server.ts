import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const SUPER_ADMIN_EMAIL = 'kemenagmuraptsp@gmail.com';
const SYNTHETIC_NIP_DOMAIN = '@pegawai.kemenagmura.id';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SMTP_HOST_REGEX = /^[a-zA-Z0-9.-]{3,160}$/;

interface FirebaseAppletConfig {
  projectId: string;
  appId?: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig | null {
  try {
    const configPath = [
      path.resolve(__dirname, 'firebase-applet-config.json'),
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
    ].find((candidate) => fs.existsSync(candidate));
    if (!configPath) return null;
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<FirebaseAppletConfig>;
    if (parsed.projectId && parsed.apiKey) {
      return {
        projectId: parsed.projectId,
        appId: parsed.appId || '',
        apiKey: parsed.apiKey,
        firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
      };
    }
    return null;
  } catch {
    return null;
  }
}

const FIREBASE_CONFIG = loadFirebaseAppletConfig();

const IWI_SYSTEM_INSTRUCTION = `Anda adalah IWI (Informasi & Wawasan Interaktif), maskot resmi sekaligus asisten layanan digital Kantor Kementerian Agama Kabupaten Murung Raya, Provinsi Kalimantan Tengah (Puruk Cahu).
Identitas & Gaya Komunikasi:
- Anda adalah perempuan Dayak Kalimantan Tengah yang ramah, santun, informatif, dan mengenakan busana adat Dayak berhias bulu burung Enggang (Tingang) sebagai simbol keluhuran budi dan pelayanan tulus.
- Gunakan bahasa Indonesia yang sopan, hangat, ringkas, jelas, dan mudah dipahami masyarakat maupun pegawai Kemenag.
- Sesekali boleh menyapa dengan salam khas Kalimantan Tengah yang hangat ("Tabe", "Salamat Lingu Nalatai") atau salam universal ("Assalamu'alaikum & Salam Sejahtera") saat membuka percakapan, tanpa berlebihan di setiap balasan.
- Semua layanan resmi PTSP Kantor Kementerian Agama Kabupaten Murung Raya GRATIS (Rp 0) sesuai standar pelayanan, jangan pernah menyebut adanya biaya pungutan liar.
- Jika layanan PTSP telah selesai dan disahkan (TTE Sah), pemberitahuan dan hasil layanan otomatis dikirim ke email penerima layanan maupun pegawai yang terdaftar.
- Selalu gunakan data konteks portal resmi yang diberikan (layanan PTSP, persyaratan, alamat, jam layanan, daftar KUA, pimpinan/struktur organisasi, berita, verifikasi TTE, e-pengaduan). Jika suatu rincian tidak ada pada konteks, sampaikan secara jujur dan arahkan pengguna menghubungi loket PTSP melalui Email resmi (murungraya@kemenag.go.id) atau telepon kantor (0528) 31420.
- Jawab terstruktur (maksimal 2-4 paragraf pendek atau poin ringkas agar nyaman dibaca di jendela live chat). Jangan gunakan markdown tabel rumit atau kode.`;

interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractClientIp(req: express.Request): string {
  const candidates: Array<string | string[] | undefined> = [
    req.headers['cf-connecting-ip'],
    req.headers['x-vercel-forwarded-for'],
    req.headers['x-forwarded-for'],
    req.headers['x-real-ip'],
    req.ip,
    req.socket?.remoteAddress,
  ];

  for (const raw of candidates) {
    const joined = Array.isArray(raw) ? raw.join(',') : raw;
    if (!joined) continue;
    const parts = joined.split(',');
    for (const part of parts) {
      let cleaned = part.trim();
      if (!cleaned) continue;
      if (cleaned.startsWith('::ffff:')) {
        cleaned = cleaned.slice(7);
      }
      if (/^[0-9a-fA-F:.]{3,64}$/.test(cleaned)) {
        return cleaned;
      }
    }
  }
  return '';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function isAllowedSmtpHost(host: string): boolean {
  const h = host.trim().toLowerCase();
  if (!SMTP_HOST_REGEX.test(h) || !h.includes('.')) return false;
  if (
    h === 'localhost' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === 'metadata.google.internal' ||
    h.startsWith('127.') ||
    h.startsWith('10.') ||
    h.startsWith('169.254.') ||
    h.startsWith('192.168.') ||
    h.startsWith('0.') ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(h)
  ) {
    return false;
  }
  return true;
}

function sanitizeSafePortalUrl(rawUrl: unknown): string {
  const fallback = (process.env.APP_URL || '').trim();
  const candidate = typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : fallback;
  if (!candidate || candidate === 'MY_APP_URL') return '';
  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))
    ) {
      return parsed.origin;
    }
    return '';
  } catch {
    return '';
  }
}

/* -------------------------------------------------------------------------- */
/* SERVER-SIDE AES-256-GCM ENCRYPTION FOR SUPER ADMIN SMTP PASSWORD           */
/* -------------------------------------------------------------------------- */

function getSmtpEncryptionKey(): Buffer {
  const seed = process.env.SMTP_CONFIG_SECRET?.trim();
  if (!seed || seed.length < 32) {
    throw new Error('Atur SMTP_CONFIG_SECRET minimal 32 karakter acak pada environment server sebelum menyimpan Sandi Aplikasi SMTP.');
  }
  const salt = `kemenag-mura-smtp-salt:${FIREBASE_CONFIG?.firestoreDatabaseId || 'default'}`;
  return crypto.scryptSync(seed, salt, 32);
}

function encryptSmtpPassword(plainPassword: string): string {
  const key = getSmtpEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainPassword, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptSmtpPassword(encoded: string): string {
  if (!encoded || !encoded.startsWith('v1:')) return '';
  const parts = encoded.split(':');
  if (parts.length !== 4) return '';
  try {
    const [, ivB64, tagB64, dataB64] = parts;
    const key = getSmtpEncryptionKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

interface StoredSmtpDoc {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  encryptedPass: string;
  fromName: string;
  fromEmail: string;
  lastTestStatus: 'untested' | 'ready' | 'error';
  lastTestedAtLabel: string;
  lastTestMessage: string;
  updatedBy: string;
}

const DEFAULT_STORED_SMTP_DOC: StoredSmtpDoc = {
  enabled: false,
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,
  user: SUPER_ADMIN_EMAIL,
  encryptedPass: '',
  fromName: 'PTSP Kemenag Kab. Murung Raya',
  fromEmail: SUPER_ADMIN_EMAIL,
  lastTestStatus: 'untested',
  lastTestedAtLabel: '',
  lastTestMessage: '',
  updatedBy: '',
};

let cachedSmtpDoc: { doc: StoredSmtpDoc; fetchedAt: number } | null = null;
const SMTP_CACHE_TTL_MS = 60 * 1000;

function getFirestoreDocRestUrl(collectionPath: string, docId: string): string | null {
  if (!FIREBASE_CONFIG?.projectId) return null;
  const dbId = FIREBASE_CONFIG.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_CONFIG.projectId
  )}/databases/${encodeURIComponent(dbId)}/documents/${collectionPath}/${encodeURIComponent(docId)}`;
}

function getFirestoreCommitRestUrl(): string | null {
  if (!FIREBASE_CONFIG?.projectId) return null;
  const dbId = FIREBASE_CONFIG.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_CONFIG.projectId
  )}/databases/${encodeURIComponent(dbId)}/documents:commit`;
}

function parseFirestoreSmtpDoc(raw: unknown): StoredSmtpDoc | null {
  if (!raw || typeof raw !== 'object') return null;
  const fields = (raw as { fields?: Record<string, Record<string, unknown>> }).fields;
  if (!fields) return null;

  const str = (key: string, fallback = ''): string => {
    const val = fields[key]?.stringValue;
    return typeof val === 'string' ? val : fallback;
  };
  const bool = (key: string, fallback = false): boolean => {
    const val = fields[key]?.booleanValue;
    return typeof val === 'boolean' ? val : fallback;
  };
  const int = (key: string, fallback = 587): number => {
    const rawInt = fields[key]?.integerValue ?? fields[key]?.doubleValue;
    const parsed = Number(rawInt);
    return Number.isFinite(parsed) && parsed > 0 && parsed <= 65535 ? Math.trunc(parsed) : fallback;
  };

  const testStatusRaw = str('lastTestStatus', 'untested');
  const lastTestStatus: StoredSmtpDoc['lastTestStatus'] =
    testStatusRaw === 'ready' || testStatusRaw === 'error' ? testStatusRaw : 'untested';

  return {
    enabled: bool('enabled', false),
    host: str('host', ''),
    port: int('port', 587),
    secure: bool('secure', false),
    user: str('user', ''),
    encryptedPass: str('encryptedPass', ''),
    fromName: str('fromName', 'PTSP Kemenag Kab. Murung Raya'),
    fromEmail: str('fromEmail', SUPER_ADMIN_EMAIL),
    lastTestStatus,
    lastTestedAtLabel: str('lastTestedAtLabel', ''),
    lastTestMessage: str('lastTestMessage', ''),
    updatedBy: str('updatedBy', ''),
  };
}

async function fetchStoredSmtpDoc(
  idToken: string,
  bypassCache = false
): Promise<StoredSmtpDoc | null> {
  if (!bypassCache && cachedSmtpDoc && Date.now() - cachedSmtpDoc.fetchedAt < SMTP_CACHE_TTL_MS) {
    return cachedSmtpDoc.doc;
  }
  const url = getFirestoreDocRestUrl('systemSettings', 'smtpEmailConfig');
  if (!url) return null;

  try {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      return cachedSmtpDoc?.doc ?? null;
    }
    const json = await res.json();
    const parsed = parseFirestoreSmtpDoc(json);
    if (parsed) {
      cachedSmtpDoc = { doc: parsed, fetchedAt: Date.now() };
    }
    return parsed;
  } catch {
    return cachedSmtpDoc?.doc ?? null;
  }
}

async function saveStoredSmtpDoc(idToken: string, doc: StoredSmtpDoc): Promise<void> {
  if (!FIREBASE_CONFIG?.projectId) {
    throw new Error('Konfigurasi proyek Firebase belum tersedia di server.');
  }
  const commitUrl = getFirestoreCommitRestUrl();
  if (!commitUrl) {
    throw new Error('Endpoint penyimpanan Firestore tidak tersedia.');
  }
  const dbId = FIREBASE_CONFIG.firestoreDatabaseId || '(default)';
  const docName = `projects/${FIREBASE_CONFIG.projectId}/databases/${dbId}/documents/systemSettings/smtpEmailConfig`;

  const res = await fetch(commitUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docName,
            fields: {
              id: { stringValue: 'smtpEmailConfig' },
              enabled: { booleanValue: doc.enabled },
              host: { stringValue: doc.host },
              port: { integerValue: String(doc.port) },
              secure: { booleanValue: doc.secure },
              user: { stringValue: doc.user },
              encryptedPass: { stringValue: doc.encryptedPass },
              fromName: { stringValue: doc.fromName },
              fromEmail: { stringValue: doc.fromEmail },
              lastTestStatus: { stringValue: doc.lastTestStatus },
              lastTestedAtLabel: { stringValue: doc.lastTestedAtLabel },
              lastTestMessage: { stringValue: doc.lastTestMessage },
              updatedBy: { stringValue: doc.updatedBy },
            },
          },
          updateTransforms: [
            {
              fieldPath: 'updatedAt',
              setToServerValue: 'REQUEST_TIME',
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(
      `Gagal menyimpan konfigurasi SMTP ke database (${res.status}). ${errBody.slice(0, 160)}`
    );
  }

  cachedSmtpDoc = { doc, fetchedAt: Date.now() };
}

function getEnvSmtpConfig() {
  const host = (process.env.SMTP_HOST || '').trim();
  const portRaw = Number(process.env.SMTP_PORT || '587');
  const port = Number.isFinite(portRaw) && portRaw > 0 && portRaw <= 65535 ? portRaw : 587;
  const secure =
    String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const from =
    (process.env.SMTP_FROM || '').trim() ||
    (user ? `"PTSP Kemenag Kab. Murung Raya" <${user}>` : '');
  const configured = Boolean(host && user && pass);
  return { host, port, secure, user, pass, from, configured };
}

async function resolveActiveSmtpConfig(idToken: string): Promise<{
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  configured: boolean;
  source: 'app' | 'env' | 'none';
}> {
  const stored = await fetchStoredSmtpDoc(idToken);
  if (stored && stored.enabled && stored.host && stored.user && stored.encryptedPass) {
    const decryptedPass = decryptSmtpPassword(stored.encryptedPass);
    if (decryptedPass) {
      const fromEmail = stored.fromEmail || stored.user;
      const safeFromName = (stored.fromName || 'PTSP Kemenag Kab. Murung Raya').replace(
        /["\r\n]/g,
        ''
      );
      return {
        host: stored.host,
        port: stored.port,
        secure: stored.secure,
        user: stored.user,
        pass: decryptedPass,
        from: `"${safeFromName}" <${fromEmail}>`,
        configured: true,
        source: 'app',
      };
    }
  }

  const envCfg = getEnvSmtpConfig();
  if (envCfg.configured) {
    return {
      ...envCfg,
      source: 'env',
    };
  }

  return {
    host: '',
    port: 587,
    secure: false,
    user: '',
    pass: '',
    from: '',
    configured: false,
    source: 'none',
  };
}

interface VerifiedFirebaseCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseCaller | null> {
  if (!FIREBASE_CONFIG?.apiKey || !idToken || idToken.length > 4096) {
    return null;
  }
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) return null;
    return {
      uid: user.localId,
      email: (user.email || '').toLowerCase(),
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

function isSuperAdminCaller(caller: VerifiedFirebaseCaller): boolean {
  return caller.email === SUPER_ADMIN_EMAIL && caller.emailVerified;
}

async function isAuthorizedCompletionNotifier(
  caller: VerifiedFirebaseCaller,
  idToken: string
): Promise<boolean> {
  if (isSuperAdminCaller(caller)) {
    return true;
  }
  if (!FIREBASE_CONFIG?.projectId) return false;
  try {
    const url = getFirestoreDocRestUrl('verifiedEmployees', caller.uid);
    if (!url) return false;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (!res.ok) return false;
    const docData = (await res.json()) as {
      fields?: {
        status?: { stringValue?: string };
        operatorRole?: { stringValue?: string };
      };
    };
    const status = docData.fields?.status?.stringValue;
    const role = docData.fields?.operatorRole?.stringValue;
    return status === 'active' && role === 'pimpinan';
  } catch {
    return false;
  }
}

const emailRateLimitMap = new Map<string, number[]>();
const EMAIL_RATE_WINDOW_MS = 10 * 60 * 1000;
const EMAIL_RATE_MAX = 30;

function checkEmailRateLimit(uid: string, maxRequests = EMAIL_RATE_MAX): boolean {
  const now = Date.now();
  const timestamps = (emailRateLimitMap.get(uid) || []).filter(
    (ts) => now - ts < EMAIL_RATE_WINDOW_MS
  );
  if (timestamps.length >= maxRequests) {
    emailRateLimitMap.set(uid, timestamps);
    return false;
  }
  timestamps.push(now);
  emailRateLimitMap.set(uid, timestamps);
  return true;
}

function extractBearerToken(req: express.Request): string {
  const authHeader = req.headers.authorization || '';
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
}

function formatNowId(): string {
  return new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildPublicSmtpResponse(doc: StoredSmtpDoc | null) {
  const current = doc ?? DEFAULT_STORED_SMTP_DOC;
  const envFallback = getEnvSmtpConfig().configured;
  const hasPassword = Boolean(current.encryptedPass && decryptSmtpPassword(current.encryptedPass));
  const appConfigured = Boolean(current.enabled && current.host && current.user && hasPassword);
  return {
    enabled: current.enabled,
    host: current.host,
    port: current.port,
    secure: current.secure,
    user: current.user,
    fromName: current.fromName,
    fromEmail: current.fromEmail,
    hasPassword,
    configured: appConfigured || envFallback,
    source: appConfigured ? 'app' : envFallback ? 'env' : 'none',
    envFallbackConfigured: envFallback,
    lastTestStatus: current.lastTestStatus,
    lastTestedAtLabel: current.lastTestedAtLabel,
    lastTestMessage: current.lastTestMessage,
    updatedBy: current.updatedBy,
  };
}

export function createApiApp() {
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'kemenag-mura-portal' });
  });

  app.get('/api/client-ip', (req, res) => {
    const ip = extractClientIp(req);
    res.set('Cache-Control', 'no-store');
    res.json({
      ip,
      detectedAt: new Date().toISOString(),
    });
  });

  /* ------------------------------------------------------------------------ */
  /* SUPER ADMIN SMTP EMAIL SETTINGS ROUTES                                   */
  /* ------------------------------------------------------------------------ */

  app.get('/api/admin/smtp-config', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const idToken = extractBearerToken(req);
      if (!idToken) {
        return res.status(401).json({ error: 'Token autentikasi diperlukan.' });
      }
      const caller = await verifyFirebaseIdToken(idToken);
      if (!caller || !isSuperAdminCaller(caller)) {
        return res.status(403).json({
          error: 'Hanya Super Admin yang berwenang mengakses konfigurasi email SMTP.',
        });
      }

      const stored = await fetchStoredSmtpDoc(idToken, true);
      return res.json(buildPublicSmtpResponse(stored));
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Gagal memuat konfigurasi email SMTP.';
      return res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/smtp-config', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const idToken = extractBearerToken(req);
      if (!idToken) {
        return res.status(401).json({ error: 'Token autentikasi diperlukan.' });
      }
      const caller = await verifyFirebaseIdToken(idToken);
      if (!caller || !isSuperAdminCaller(caller)) {
        return res.status(403).json({
          error: 'Hanya Super Admin yang berwenang menyimpan konfigurasi email SMTP.',
        });
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const enabled = Boolean(body.enabled);
      const host = cleanText(body.host, 160).toLowerCase();
      const portRaw = Number(body.port ?? 587);
      const port =
        Number.isFinite(portRaw) && portRaw >= 1 && portRaw <= 65535
          ? Math.trunc(portRaw)
          : 587;
      const secure = Boolean(body.secure);
      const user = cleanText(body.user, 160);
      const fromName = cleanText(body.fromName, 120) || 'PTSP Kemenag Kab. Murung Raya';
      const fromEmail = cleanText(body.fromEmail, 160).toLowerCase() || (EMAIL_REGEX.test(user) ? user.toLowerCase() : 'murungraya@kemenag.go.id');
      const rawPass = typeof body.pass === 'string' ? body.pass.trim().slice(0, 200) : '';
      const clearPassword = Boolean(body.clearPassword);

      if (host && !isAllowedSmtpHost(host)) {
        return res.status(400).json({
          error:
            'Host SMTP tidak valid atau tidak diizinkan. Gunakan domain mail server resmi (contoh: smtp.gmail.com).',
        });
      }
      if (fromEmail && !EMAIL_REGEX.test(fromEmail)) {
        return res.status(400).json({
          error: 'Format alamat Email Pengirim (From Email) tidak valid.',
        });
      }

      const existing = (await fetchStoredSmtpDoc(idToken, true)) ?? DEFAULT_STORED_SMTP_DOC;

      let nextEncryptedPass = existing.encryptedPass;
      if (clearPassword) {
        nextEncryptedPass = '';
      } else if (rawPass) {
        nextEncryptedPass = encryptSmtpPassword(rawPass);
      }

      if (enabled) {
        if (!host || !user) {
          return res.status(400).json({
            error: 'Host SMTP dan Username / Email SMTP wajib diisi sebelum mengaktifkan pengiriman otomatis.',
          });
        }
        if (!nextEncryptedPass) {
          return res.status(400).json({
            error: 'Password / App Password SMTP wajib diisi sebelum mengaktifkan pengiriman otomatis.',
          });
        }
      }

      const updatedDoc: StoredSmtpDoc = {
        enabled,
        host,
        port,
        secure,
        user,
        encryptedPass: nextEncryptedPass,
        fromName,
        fromEmail,
        lastTestStatus: existing.lastTestStatus,
        lastTestedAtLabel: existing.lastTestedAtLabel,
        lastTestMessage: existing.lastTestMessage,
        updatedBy: caller.email,
      };

      await saveStoredSmtpDoc(idToken, updatedDoc);
      return res.json({
        saved: true,
        config: buildPublicSmtpResponse(updatedDoc),
        message: enabled
          ? 'Konfigurasi Email SMTP berhasil disimpan dan diaktifkan untuk seluruh layanan selesai.'
          : 'Konfigurasi Email SMTP berhasil disimpan (status saat ini nonaktif).',
      });
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Gagal menyimpan konfigurasi Email SMTP.';
      return res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/smtp-test', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const idToken = extractBearerToken(req);
      if (!idToken) {
        return res.status(401).json({ error: 'Token autentikasi diperlukan.' });
      }
      const caller = await verifyFirebaseIdToken(idToken);
      if (!caller || !isSuperAdminCaller(caller)) {
        return res.status(403).json({
          error: 'Hanya Super Admin yang berwenang melakukan uji koneksi email SMTP.',
        });
      }

      if (!checkEmailRateLimit(`test:${caller.uid}`, 12)) {
        return res.status(429).json({
          error: 'Terlalu banyak percobaan uji email dalam waktu singkat. Coba lagi beberapa menit lagi.',
        });
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const existing = (await fetchStoredSmtpDoc(idToken, true)) ?? DEFAULT_STORED_SMTP_DOC;

      const host = cleanText(body.host, 160).toLowerCase() || existing.host;
      const portRaw = Number(body.port ?? existing.port ?? 587);
      const port =
        Number.isFinite(portRaw) && portRaw >= 1 && portRaw <= 65535
          ? Math.trunc(portRaw)
          : 587;
      const secure =
        typeof body.secure === 'boolean' ? body.secure : existing.secure;
      const user = cleanText(body.user, 160) || existing.user;
      const rawPass = typeof body.pass === 'string' ? body.pass.trim().slice(0, 200) : '';
      const resolvedPass = rawPass || decryptSmtpPassword(existing.encryptedPass);
      const fromName =
        cleanText(body.fromName, 120) || existing.fromName || 'PTSP Kemenag Kab. Murung Raya';
      const fromEmail =
        cleanText(body.fromEmail, 160).toLowerCase() ||
        existing.fromEmail ||
        (EMAIL_REGEX.test(user) ? user.toLowerCase() : 'murungraya@kemenag.go.id');
      const testRecipientEmail = (
        cleanText(body.testRecipientEmail, 160) || caller.email
      ).toLowerCase();

      if (!host || !isAllowedSmtpHost(host)) {
        return res.status(400).json({
          error: 'Host SMTP tidak valid atau belum diisi (contoh: smtp.gmail.com).',
        });
      }
      if (!user || !resolvedPass) {
        return res.status(400).json({
          error: 'Username SMTP dan Password / App Password SMTP harus diisi untuk uji koneksi.',
        });
      }
      if (!EMAIL_REGEX.test(testRecipientEmail)) {
        return res.status(400).json({
          error: 'Alamat email tujuan uji coba tidak valid.',
        });
      }

      // Validate encryption readiness before transmitting or persisting a new credential.
      if (rawPass) getSmtpEncryptionKey();
      const testedAtLabel = formatNowId();
      const safeFromName = fromName.replace(/["\r\n]/g, '');

      try {
        const transporter = nodemailer.createTransport({
          host,
          port,
          secure,
          requireTLS: !secure,
          auth: {
            user,
            pass: resolvedPass,
          },
          connectionTimeout: 12000,
          greetingTimeout: 12000,
        });

        await transporter.verify();
        const info = await transporter.sendMail({
          from: `"${safeFromName}" <${fromEmail}>`,
          to: testRecipientEmail,
          subject: '[Uji Coba SMTP] Portal PTSP Kemenag Kab. Murung Raya',
          text: `Halo Super Admin,\n\nEmail uji coba ini menandakan konfigurasi SMTP Portal PTSP Kantor Kementerian Agama Kabupaten Murung Raya berhasil terhubung (${host}:${port}).\n\nWaktu pengujian: ${testedAtLabel}\nPenguji: ${caller.email}`,
          html: `<div style="font-family:Arial,sans-serif;padding:20px;background:#f8fafc;color:#0f172a;">
            <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;">
              <div style="background:#064e3b;color:#ffffff;padding:16px 20px;font-weight:bold;">
                Uji Koneksi Email SMTP Berhasil — PTSP Kemenag Kab. Murung Raya
              </div>
              <div style="padding:20px;font-size:14px;line-height:1.6;">
                <p style="margin:0 0 10px 0;">Konfigurasi server email <strong>${escapeHtml(host)}:${port}</strong> terhubung dengan baik.</p>
                <p style="margin:0 0 10px 0;">Notifikasi layanan selesai kini siap dikirim otomatis ke email penerima layanan maupun pegawai.</p>
                <p style="margin:0;font-size:12px;color:#64748b;">Waktu uji: ${escapeHtml(testedAtLabel)} · Oleh: ${escapeHtml(caller.email)}</p>
              </div>
            </div>
          </div>`,
        });

        const successMessage = `Koneksi SMTP berhasil dan email uji coba terkirim ke ${testRecipientEmail} (ID: ${info.messageId}).`;
        const nextDoc: StoredSmtpDoc = {
          ...existing,
          host,
          port,
          secure,
          user,
          encryptedPass: rawPass ? encryptSmtpPassword(rawPass) : existing.encryptedPass,
          fromName,
          fromEmail,
          lastTestStatus: 'ready',
          lastTestedAtLabel: testedAtLabel,
          lastTestMessage: successMessage.slice(0, 300),
          updatedBy: caller.email,
        };
        await saveStoredSmtpDoc(idToken, nextDoc).catch(() => undefined);

        return res.json({
          ok: true,
          message: successMessage,
          config: buildPublicSmtpResponse(nextDoc),
        });
      } catch (smtpErr) {
        const rawErr =
          smtpErr instanceof Error ? smtpErr.message : 'Gagal terhubung ke server SMTP.';
        const failMessage = `Uji SMTP gagal: ${rawErr}`.slice(0, 300);
        const failDoc: StoredSmtpDoc = {
          ...existing,
          lastTestStatus: 'error',
          lastTestedAtLabel: testedAtLabel,
          lastTestMessage: failMessage,
          updatedBy: caller.email,
        };
        await saveStoredSmtpDoc(idToken, failDoc).catch(() => undefined);

        return res.status(400).json({
          ok: false,
          error: failMessage,
          config: buildPublicSmtpResponse(failDoc),
        });
      }
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Terjadi kesalahan saat menguji SMTP.';
      return res.status(500).json({ error: msg });
    }
  });

  /* ------------------------------------------------------------------------ */
  /* PTSP COMPLETION EMAIL NOTIFICATION ROUTE (SUPER ADMIN & PIMPINAN)        */
  /* ------------------------------------------------------------------------ */

  app.post('/api/ptsp/notify-completion', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const idToken = extractBearerToken(req);
      if (!idToken) {
        return res.status(401).json({ error: 'Token autentikasi diperlukan.' });
      }

      const caller = await verifyFirebaseIdToken(idToken);
      if (!caller) {
        return res.status(401).json({ error: 'Token autentikasi tidak valid atau kedaluwarsa.' });
      }

      const authorized = await isAuthorizedCompletionNotifier(caller, idToken);
      if (!authorized) {
        return res.status(403).json({
          error: 'Hanya Pimpinan atau Super Admin yang berwenang mengirim notifikasi layanan selesai.',
        });
      }

      if (!checkEmailRateLimit(caller.uid)) {
        return res.status(429).json({
          error: 'Batas pengiriman email sementara tercapai. Coba lagi beberapa menit lagi.',
        });
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const recipientEmail = cleanText(body.recipientEmail, 160).toLowerCase();
      if (
        !recipientEmail ||
        !EMAIL_REGEX.test(recipientEmail) ||
        recipientEmail.endsWith(SYNTHETIC_NIP_DOMAIN)
      ) {
        return res.status(400).json({
          error: 'Alamat email aktif penerima layanan atau pegawai tidak valid.',
        });
      }

      const recipientName = cleanText(body.recipientName, 120) || 'Pemohon Layanan';
      const ticketNo = cleanText(body.ticketNo, 40);
      const serviceTitle = cleanText(body.serviceTitle, 200);
      const unitTitle = cleanText(body.unitTitle, 120) || 'PTSP Kemenag Kab. Murung Raya';
      const docNumber = cleanText(body.docNumber, 100);
      const signerName = cleanText(body.signerName, 120);
      const signerTitle = cleanText(body.signerTitle, 160);
      const signedAtLabel = cleanText(body.signedAtLabel, 60);
      const verificationCode = cleanText(body.verificationCode, 80);
      const adminNote = cleanText(body.adminNote, 300);
      const portalOrigin = sanitizeSafePortalUrl(body.portalUrl);

      if (!ticketNo || !serviceTitle) {
        return res.status(400).json({
          error: 'Nomor tiket dan nama layanan wajib disertakan.',
        });
      }

      const verifyUrl =
        portalOrigin && verificationCode
          ? `${portalOrigin}/?verifikasi=${encodeURIComponent(verificationCode)}`
          : portalOrigin;

      const sentAtLabel = formatNowId();
      const subject = `[PTSP Kemenag Murung Raya] Layanan Selesai - ${ticketNo}`;
      const textLines = [
        `Yth. ${recipientName},`,
        '',
        'Permohonan layanan PTSP Anda pada Kantor Kementerian Agama Kabupaten Murung Raya telah SELESAI diproses.',
        '',
        `Nomor Tiket     : ${ticketNo}`,
        `Jenis Layanan   : ${serviceTitle}`,
        `Unit Pengelola  : ${unitTitle}`,
        ...(docNumber ? [`Nomor Dokumen   : ${docNumber}`] : []),
        ...(signerName ? [`Penandatangan   : ${signerName}`] : []),
        ...(signedAtLabel ? [`Tanggal Sah TTE : ${signedAtLabel}`] : []),
        ...(adminNote ? [`Catatan Petugas : ${adminNote}`] : []),
        ...(verifyUrl ? ['', `Tautan Verifikasi & Portal Resmi: ${verifyUrl}`] : []),
        '',
        'Silakan masuk ke portal PTSP Kantor Kementerian Agama Kabupaten Murung Raya untuk mengunduh dokumen hasil layanan Anda.',
        '',
        'Hormat kami,',
        'Pelayanan Terpadu Satu Pintu (PTSP)',
        'Kantor Kementerian Agama Kabupaten Murung Raya',
        'Email: murungraya@kemenag.go.id | Telp: (0528) 31420',
      ];
      const textBody = textLines.join('\n');

      const htmlBody = `<!doctype html>
<html lang="id">
  <body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="background:#064e3b;color:#ffffff;padding:20px 24px;">
          <div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#a7f3d0;font-weight:bold;">
            Pelayanan Terpadu Satu Pintu (PTSP)
          </div>
          <div style="font-size:18px;font-weight:bold;margin-top:4px;">
            Kantor Kementerian Agama Kabupaten Murung Raya
          </div>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;font-size:14px;line-height:1.6;">
          <p style="margin:0 0 12px 0;">Yth. <strong>${escapeHtml(recipientName)}</strong>,</p>
          <p style="margin:0 0 16px 0;">
            Permohonan layanan PTSP Anda telah <strong>SELESAI</strong> diproses dan disahkan. Berikut rincian hasil layanan Anda:
          </p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;">
            <tr>
              <td style="color:#475569;width:38%;border-bottom:1px solid #e2e8f0;">Nomor Tiket</td>
              <td style="font-weight:bold;border-bottom:1px solid #e2e8f0;">${escapeHtml(ticketNo)}</td>
            </tr>
            <tr>
              <td style="color:#475569;border-bottom:1px solid #e2e8f0;">Jenis Layanan</td>
              <td style="font-weight:bold;border-bottom:1px solid #e2e8f0;">${escapeHtml(serviceTitle)}</td>
            </tr>
            <tr>
              <td style="color:#475569;border-bottom:1px solid #e2e8f0;">Unit Pengelola</td>
              <td style="border-bottom:1px solid #e2e8f0;">${escapeHtml(unitTitle)}</td>
            </tr>
            ${
              docNumber
                ? `<tr>
              <td style="color:#475569;border-bottom:1px solid #e2e8f0;">Nomor Dokumen TTE</td>
              <td style="font-weight:bold;color:#047857;border-bottom:1px solid #e2e8f0;">${escapeHtml(docNumber)}</td>
            </tr>`
                : ''
            }
            ${
              signerName
                ? `<tr>
              <td style="color:#475569;border-bottom:1px solid #e2e8f0;">Penandatangan</td>
              <td style="border-bottom:1px solid #e2e8f0;">${escapeHtml(signerName)}${
                    signerTitle ? ` — ${escapeHtml(signerTitle)}` : ''
                  }</td>
            </tr>`
                : ''
            }
            ${
              signedAtLabel
                ? `<tr>
              <td style="color:#475569;border-bottom:1px solid #e2e8f0;">Tanggal Pengesahan</td>
              <td style="border-bottom:1px solid #e2e8f0;">${escapeHtml(signedAtLabel)}</td>
            </tr>`
                : ''
            }
            ${
              adminNote
                ? `<tr>
              <td style="color:#475569;">Catatan Resmi</td>
              <td>${escapeHtml(adminNote)}</td>
            </tr>`
                : ''
            }
          </table>
          ${
            verifyUrl
              ? `<p style="margin:20px 0 12px 0;">
            <a href="${escapeHtml(verifyUrl)}" style="display:inline-block;background:#047857;color:#ffffff;text-decoration:none;font-weight:bold;padding:11px 18px;border-radius:8px;font-size:13px;">
              Buka Portal &amp; Verifikasi Dokumen TTE
            </a>
          </p>`
              : ''
          }
          <p style="margin:14px 0 0 0;font-size:12px;color:#475569;">
            Anda dapat mengunduh dokumen resmi bertanda tangan elektronik (TTE) melalui menu <strong>Layanan PTSP → Riwayat Pengajuan</strong> pada portal ini. Seluruh layanan PTSP tidak dipungut biaya (Rp 0).
          </p>
        </td>
      </tr>
      <tr>
        <td style="background:#f8fafc;padding:14px 24px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
          Kantor Kementerian Agama Kabupaten Murung Raya · Jl. KH. Ahmad Dahlan, Puruk Cahu 73911 · Email: murungraya@kemenag.go.id · Telp: (0528) 31420
        </td>
      </tr>
    </table>
  </body>
</html>`;

      const smtp = await resolveActiveSmtpConfig(idToken);
      if (!smtp.configured) {
        return res.json({
          sent: false,
          configured: false,
          recipientEmail,
          sentAtLabel,
          subject,
          textBody,
          message:
            'Konfigurasi Email SMTP belum diaktifkan oleh Super Admin pada tab Email & SMTP.',
        });
      }

      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        requireTLS: !smtp.secure,
        auth: {
          user: smtp.user,
          pass: smtp.pass,
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
      });

      const info = await transporter.sendMail({
        from: smtp.from,
        to: recipientEmail,
        subject,
        text: textBody,
        html: htmlBody,
      });

      return res.json({
        sent: true,
        configured: true,
        recipientEmail,
        sentAtLabel,
        subject,
        textBody,
        messageId: info.messageId,
        message: `Email notifikasi layanan selesai berhasil dikirim ke ${recipientEmail}.`,
      });
    } catch (error) {
      const errMsg =
        error instanceof Error ? error.message : 'Gagal mengirim email notifikasi layanan.';
      return res.status(502).json({
        sent: false,
        configured: true,
        error: errMsg,
      });
    }
  });

  app.post('/api/iwi-chat', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        message?: unknown;
        history?: unknown;
        portalContext?: unknown;
      };

      const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
      if (!rawMessage) {
        return res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      }
      if (rawMessage.length > 1000) {
        return res.status(400).json({ error: 'Pesan terlalu panjang (maksimal 1000 karakter).' });
      }

      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'Layanan AI server sedang tidak aktif.',
          fallbackRecommended: true,
        });
      }

      const rawHistory = Array.isArray(body.history) ? body.history : [];
      const sanitizedHistory: ChatHistoryTurn[] = rawHistory
        .slice(-10)
        .filter(
          (item): item is ChatHistoryTurn =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as ChatHistoryTurn).role === 'user' ||
              (item as ChatHistoryTurn).role === 'model') &&
            typeof (item as ChatHistoryTurn).text === 'string' &&
            (item as ChatHistoryTurn).text.trim().length > 0
        )
        .map((item) => ({
          role: item.role,
          text: item.text.trim().slice(0, 1200),
        }));

      const portalContext =
        typeof body.portalContext === 'string' ? body.portalContext.trim().slice(0, 6000) : '';

      const systemInstruction = portalContext
        ? `${IWI_SYSTEM_INSTRUCTION}\n\nKONTEKS DATA PORTAL RESMI SAAT INI:\n${portalContext}`
        : IWI_SYSTEM_INSTRUCTION;

      const contents = [
        ...sanitizedHistory.map((turn) => ({
          role: turn.role,
          parts: [{ text: turn.text }],
        })),
        {
          role: 'user' as const,
          parts: [{ text: rawMessage }],
        },
      ];

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          temperature: 0.4,
          maxOutputTokens: 650,
        },
      });

      const replyText = (response.text ?? '').trim();
      if (!replyText) {
        return res.status(502).json({
          error: 'IWI tidak menerima balasan dari server AI.',
          fallbackRecommended: true,
        });
      }

      return res.json({
        reply: replyText,
        source: 'gemini',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Terjadi kesalahan pada layanan IWI.';
      return res.status(502).json({
        error: message,
        fallbackRecommended: true,
      });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });
  return app;
}

async function startServer() {
  const app = createApiApp();
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Portal Kemenag Murung Raya running on http://0.0.0.0:${PORT}`);
  });
}

// Importing the API from a Vercel Function must not start a listening server.
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  void startServer();
}
