const IP_CHARS_RE = /^[0-9a-fA-F:.]{3,64}$/;
const LOOPBACK_IPS = new Set(['127.0.0.1', '::1', '0:0:0:0:0:0:0:1', 'localhost']);

let cachedIp = '';
let cachedAtMs = 0;
let inFlightIpPromise: Promise<string> | null = null;

export function sanitizeIpAddress(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let clean = raw.trim();
  if (clean.startsWith('::ffff:')) {
    clean = clean.slice(7).trim();
  }
  if (!clean || !IP_CHARS_RE.test(clean)) return '';
  return clean.slice(0, 64);
}

function isUsefulPublicIp(ip: string): boolean {
  if (!ip) return false;
  if (LOOPBACK_IPS.has(ip)) return false;
  if (ip.startsWith('127.')) return false;
  return true;
}

async function fetchServerDetectedIp(): Promise<string> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1800);
    try {
      const res = await fetch('/api/client-ip', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) return '';
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) return '';
      const data = (await res.json()) as { ip?: unknown };
      return sanitizeIpAddress(data?.ip);
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return '';
  }
}

async function fetchPublicIpFallback(): Promise<string> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2000);
    try {
      const res = await fetch('https://api.ipify.org?format=json', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) return '';
      const data = (await res.json()) as { ip?: unknown };
      return sanitizeIpAddress(data?.ip);
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return '';
  }
}

export async function resolveClientIpAddress(forceRefresh = false): Promise<string> {
  if (typeof window === 'undefined') return '';

  const now = Date.now();
  if (!forceRefresh && cachedIp && now - cachedAtMs < 5 * 60 * 1000) {
    return cachedIp;
  }

  if (inFlightIpPromise) {
    return inFlightIpPromise;
  }

  inFlightIpPromise = (async () => {
    const serverIp = await fetchServerDetectedIp();
    if (isUsefulPublicIp(serverIp)) {
      cachedIp = serverIp;
      cachedAtMs = Date.now();
      return serverIp;
    }

    const publicIp = await fetchPublicIpFallback();
    const finalIp = publicIp || serverIp || '';
    if (finalIp) {
      cachedIp = finalIp;
      cachedAtMs = Date.now();
    }
    return finalIp;
  })().finally(() => {
    inFlightIpPromise = null;
  });

  return inFlightIpPromise;
}
