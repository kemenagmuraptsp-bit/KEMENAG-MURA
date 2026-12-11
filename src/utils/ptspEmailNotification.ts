import { auth, type CloudPtspTicketRecord } from '@/src/firebase';

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const SYNTHETIC_NIP_DOMAIN = '@pegawai.kemenagmura.id';

export function isSyntheticNipEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase().endsWith(SYNTHETIC_NIP_DOMAIN);
}

export function isValidRealEmail(email?: string | null): boolean {
  if (!email) return false;
  const cleaned = email.trim().toLowerCase();
  if (cleaned.length < 5 || cleaned.length > 160) return false;
  if (isSyntheticNipEmail(cleaned)) return false;
  return SIMPLE_EMAIL_REGEX.test(cleaned);
}

export function resolveTicketRecipientEmail(
  ticket: Pick<CloudPtspTicketRecord, 'recipientEmail' | 'userEmail'>
): string {
  if (isValidRealEmail(ticket.recipientEmail)) {
    return ticket.recipientEmail!.trim().toLowerCase();
  }
  if (isValidRealEmail(ticket.userEmail)) {
    return ticket.userEmail.trim().toLowerCase();
  }
  return '';
}

export interface PtspCompletionEmailPayload {
  recipientEmail: string;
  recipientName: string;
  ticketNo: string;
  serviceTitle: string;
  unitTitle: string;
  docNumber?: string;
  signerName?: string;
  signerTitle?: string;
  signedAtLabel?: string;
  verificationCode?: string;
  adminNote?: string;
  accountTier?: string;
  portalUrl?: string;
}

export interface PtspCompletionEmailResult {
  sent: boolean;
  configured: boolean;
  recipientEmail: string;
  sentAtLabel: string;
  subject: string;
  textBody: string;
  message: string;
}

export function buildCompletionMailtoHref(params: {
  recipientEmail: string;
  subject: string;
  textBody: string;
}): string {
  const safeEmail = params.recipientEmail.trim();
  const q = new URLSearchParams({
    subject: params.subject,
    body: params.textBody,
  });
  return `mailto:${encodeURIComponent(safeEmail)}?${q.toString()}`;
}

export async function notifyPtspCompletionByEmail(
  payload: PtspCompletionEmailPayload
): Promise<PtspCompletionEmailResult> {
  const recipientEmail = payload.recipientEmail.trim().toLowerCase();
  const fallbackDate = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const fallbackSubject = `[PTSP Kemenag Murung Raya] Layanan Selesai - ${payload.ticketNo}`;
  const portalUrl =
    payload.portalUrl ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const verifyLink =
    portalUrl && payload.verificationCode
      ? `${portalUrl.replace(/\/$/, '')}/?verifikasi=${encodeURIComponent(payload.verificationCode)}`
      : portalUrl;

  const fallbackTextBody = [
    `Yth. ${payload.recipientName},`,
    '',
    `Permohonan layanan PTSP Anda pada Kantor Kementerian Agama Kabupaten Murung Raya telah SELESAI diproses.`,
    '',
    `Nomor Tiket   : ${payload.ticketNo}`,
    `Jenis Layanan : ${payload.serviceTitle}`,
    `Unit Pengelola: ${payload.unitTitle}`,
    ...(payload.docNumber ? [`Nomor Dokumen : ${payload.docNumber}`] : []),
    ...(payload.signerName ? [`Penandatangan : ${payload.signerName}`] : []),
    ...(payload.signedAtLabel ? [`Tanggal Sah   : ${payload.signedAtLabel}`] : []),
    ...(payload.adminNote ? [`Catatan       : ${payload.adminNote}`] : []),
    ...(verifyLink ? ['', `Tautan Portal & Verifikasi TTE: ${verifyLink}`] : []),
    '',
    'Silakan masuk ke portal PTSP Kemenag Kab. Murung Raya untuk mengunduh dokumen resmi bertanda tangan elektronik (TTE).',
    '',
    'Hormat kami,',
    'Pelayanan Terpadu Satu Pintu (PTSP)',
    'Kantor Kementerian Agama Kabupaten Murung Raya',
  ].join('\n');

  if (!isValidRealEmail(recipientEmail)) {
    return {
      sent: false,
      configured: false,
      recipientEmail,
      sentAtLabel: fallbackDate,
      subject: fallbackSubject,
      textBody: fallbackTextBody,
      message:
        'Alamat email aktif penerima layanan/pegawai belum tersedia pada tiket ini (akun NIP tidak mengisi email aktif).',
    };
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    return {
      sent: false,
      configured: false,
      recipientEmail,
      sentAtLabel: fallbackDate,
      subject: fallbackSubject,
      textBody: fallbackTextBody,
      message: 'Sesi autentikasi tidak ditemukan untuk mengirim email notifikasi.',
    };
  }

  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/ptsp/notify-completion', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        ...payload,
        recipientEmail,
        portalUrl,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as Partial<PtspCompletionEmailResult> & {
      error?: string;
    };

    if (!res.ok) {
      return {
        sent: false,
        configured: Boolean(data.configured),
        recipientEmail,
        sentAtLabel: data.sentAtLabel || fallbackDate,
        subject: data.subject || fallbackSubject,
        textBody: data.textBody || fallbackTextBody,
        message:
          data.error ||
          data.message ||
          `Pengiriman email notifikasi belum berhasil (HTTP ${res.status}).`,
      };
    }

    return {
      sent: Boolean(data.sent),
      configured: Boolean(data.configured),
      recipientEmail: data.recipientEmail || recipientEmail,
      sentAtLabel: data.sentAtLabel || fallbackDate,
      subject: data.subject || fallbackSubject,
      textBody: data.textBody || fallbackTextBody,
      message:
        data.message ||
        (data.sent
          ? `Notifikasi layanan selesai berhasil dikirim ke ${recipientEmail}.`
          : `Konfigurasi SMTP belum aktif; draf notifikasi email untuk ${recipientEmail} telah disiapkan.`),
    };
  } catch {
    return {
      sent: false,
      configured: false,
      recipientEmail,
      sentAtLabel: fallbackDate,
      subject: fallbackSubject,
      textBody: fallbackTextBody,
      message: 'Gagal menghubungi server email portal. Anda dapat mengirim ulang nanti.',
    };
  }
}
