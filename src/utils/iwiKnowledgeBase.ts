import { KUA_BRANCHES, OFFICE_INFO } from '@/src/data/kemenagData';
import type { OrgStructureItemRecord, PortalOfficeProfileRecord } from '@/src/firebase';
import type { NewsArticle, PageView, ServiceUnit } from '@/src/types';

export const IWI_PROFILE = {
  shortName: 'IWI',
  fullName: 'Informasi & Wawasan Interaktif',
  roleTitle: 'Asisten Layanan Digital Kemenag Kab. Murung Raya',
  culturalNote:
    'Maskot Putri Dayak Murung Raya berbusana adat Dayak Kalimantan Tengah & bulu burung Enggang (Tingang) sebagai lambang keluhuran budi, kerukunan, dan pelayanan tulus.',
  welcomeGreeting:
    'Tabe Salamat Lingu Nalatai! Assalamu\'alaikum & Salam Sejahtera. Saya IWI (Informasi & Wawasan Interaktif), asisten digital Kantor Kementerian Agama Kabupaten Murung Raya. Ada informasi layanan PTSP, KUA, Madrasah, atau keagamaan yang bisa IWI bantu hari ini?',
} as const;

export const IWI_QUICK_PROMPTS = [
  'Apa saja layanan PTSP yang tersedia?',
  'Jam layanan & alamat Kemenag Murung Raya',
  'Daftar KUA di Kabupaten Murung Raya',
  'Siapa Kepala Kantor & struktur organisasi?',
  'Cara cek keaslian dokumen TTE',
] as const;

export interface IwiActionLink {
  label: string;
  page?: PageView;
  serviceUnitId?: string;
  openServiceSidebar?: boolean;
}

export interface IwiPortalSnapshot {
  officeProfile: PortalOfficeProfileRecord;
  serviceUnits: ServiceUnit[];
  orgStructureItems: OrgStructureItemRecord[];
  newsArticles: NewsArticle[];
  isMasyarakatLogin: boolean;
}

export function buildIwiPortalContext(snapshot: IwiPortalSnapshot): string {
  const { officeProfile, serviceUnits, orgStructureItems, newsArticles, isMasyarakatLogin } =
    snapshot;

  const visibleUnits = isMasyarakatLogin
    ? serviceUnits.filter((u) => u.id !== 'kepegawaian')
    : serviceUnits;

  const unitsSummary = visibleUnits
    .map((u) => {
      const subs = u.subServices
        .slice(0, 8)
        .map((s) => `${s.title} (SLA: ${s.sla}, Biaya: ${s.fee})`)
        .join('; ');
      return `- [${u.code}] ${u.title}: ${u.shortDesc} | Layanan: ${subs}`;
    })
    .join('\n');

  const orgSummary = orgStructureItems
    .slice(0, 12)
    .map(
      (item) =>
        `- ${item.positionTitle}: ${item.officialName} (${item.unitName}${item.nip ? `, NIP ${item.nip}` : ''})`
    )
    .join('\n');

  const kuaSummary = KUA_BRANCHES.map(
    (k) =>
      `- KUA Kec. ${k.kecamatan}: ${k.address}${k.head ? `, Kepala: ${k.head}` : ''}${k.hours ? ` (${k.hours})` : ''}`
  ).join('\n');

  const latestNews = newsArticles
    .slice(0, 4)
    .map((n) => `- ${n.title} (${n.date}, ${n.category})`)
    .join('\n');

  return [
    `KANTOR: ${OFFICE_INFO.officialName}, ${OFFICE_INFO.province}`,
    `MOTTO: ${OFFICE_INFO.mottoAcronym} (${OFFICE_INFO.serviceValues.map((v) => v.word).join(', ')})`,
    `ALAMAT: ${OFFICE_INFO.address}`,
    `JAM LAYANAN: ${OFFICE_INFO.hoursWeekday} | ${OFFICE_INFO.hoursFriday}`,
    `KONTAK: Telp ${OFFICE_INFO.phone}, Email ${OFFICE_INFO.email} (hasil layanan PTSP selesai dikirim otomatis ke email penerima layanan/pegawai)`,
    `PIMPINAN: ${officeProfile.leaderTitle} — ${officeProfile.leaderName}${officeProfile.leaderNip ? ` (NIP ${officeProfile.leaderNip})` : ''}`,
    `CAKUPAN: ${officeProfile.statsKecamatan} Kecamatan, ${officeProfile.statsKua} KUA, Biaya Layanan ${officeProfile.statsFee}`,
    `UNIT LAYANAN PTSP:\n${unitsSummary}`,
    `STRUKTUR ORGANISASI:\n${orgSummary}`,
    `KUA KECAMATAN:\n${kuaSummary}`,
    `BERITA TERBARU:\n${latestNews}`,
  ].join('\n\n');
}

export function detectIwiActionLinks(
  userQuery: string,
  replyText: string,
  isMasyarakatLogin: boolean
): IwiActionLink[] {
  const combined = `${userQuery} ${replyText}`.toLowerCase();
  const actions: IwiActionLink[] = [];
  const addedKeys = new Set<string>();

  const pushUnique = (key: string, action: IwiActionLink) => {
    if (addedKeys.has(key) || actions.length >= 3) return;
    addedKeys.add(key);
    actions.push(action);
  };

  if (/magang|pkl|legalisir|rohaniwan|aula|sekretariat|surat/.test(combined)) {
    pushUnique('unit-sekretariat', {
      label: 'Layanan Sekretariat',
      serviceUnitId: 'sekretariat',
    });
  }
  if (/nikah|kua|wakaf|zakat|masjid|bimas islam|imsakiyah|kiblat/.test(combined)) {
    pushUnique('unit-bimas-islam', {
      label: 'Layanan Bimas Islam',
      serviceUnitId: 'bimas-islam',
    });
  }
  if (/madrasah|pendis|pesantren|pip|emis|ijazah|sekolah|pai/.test(combined)) {
    pushUnique('unit-pendis', {
      label: 'Layanan Pendis / Madrasah',
      serviceUnitId: 'pendis',
    });
  }
  if (/kristen|gereja|penyuluh kristen/.test(combined)) {
    pushUnique('unit-kristen', {
      label: 'Layanan Bimas Kristen',
      serviceUnitId: 'bimas-kristen',
    });
  }
  if (/hindu|kaharingan|pasraman|balai basarah/.test(combined)) {
    pushUnique('unit-hindu', {
      label: 'Layanan Bimas Hindu',
      serviceUnitId: 'bimas-hindu',
    });
  }
  if (!isMasyarakatLogin && /kepegawaian|cuti|pangkat|kgb|karis|karsu|satyalancana|nip/.test(combined)) {
    pushUnique('unit-kepegawaian', {
      label: 'Layanan Kepegawaian',
      serviceUnitId: 'kepegawaian',
    });
  }
  if (/tte|tanda tangan elektronik|qr|verifikasi surat|keaslian/.test(combined)) {
    pushUnique('page-tte', {
      label: 'Verifikasi TTE',
      page: 'verifikasi-tte',
    });
  }
  if (/struktur|kepala kantor|pejabat|profil|visi|misi|sejarah/.test(combined)) {
    pushUnique('page-profil', {
      label: 'Profil & Struktur Organisasi',
      page: 'profil',
    });
  }
  if (/kua|alamat|jam|kontak|telepon|email|lokasi/.test(combined)) {
    pushUnique('page-kontak', {
      label: 'Kontak & Daftar KUA',
      page: 'kontak',
    });
  }
  if (/aduan|pengaduan|lapor|keluhan|pungli|gratifikasi/.test(combined)) {
    pushUnique('page-pengaduan', {
      label: 'Buka E-Pengaduan',
      page: 'e-pengaduan',
    });
  }
  if (/sop|alur|panduan|syarat|ptsp|layanan/.test(combined)) {
    pushUnique('sidebar-ptsp', {
      label: 'Katalog Layanan PTSP',
      openServiceSidebar: true,
    });
  }
  if (/berita|kegiatan|artikel|pengumuman/.test(combined)) {
    pushUnique('page-berita', {
      label: 'Berita Terbaru',
      page: 'berita',
    });
  }

  return actions;
}

export function generateLocalIwiReply(
  query: string,
  snapshot: IwiPortalSnapshot
): string {
  const q = query.trim().toLowerCase();
  const { officeProfile, serviceUnits, orgStructureItems, newsArticles, isMasyarakatLogin } =
    snapshot;

  const visibleUnits = isMasyarakatLogin
    ? serviceUnits.filter((u) => u.id !== 'kepegawaian')
    : serviceUnits;

  if (/^(halo|hai|hi|assalam|selamat|tabe|salam|pagi|siang|sore|malam)\b/.test(q) && q.length < 40) {
    return `Tabe Salamat Lingu Nalatai! Halo, saya ${IWI_PROFILE.shortName} (${IWI_PROFILE.fullName}), asisten virtual Kantor Kementerian Agama Kabupaten Murung Raya.\n\nSilakan tanyakan seputar layanan PTSP, persyaratan berkas, lokasi KUA Kecamatan, struktur organisasi, jam layanan, atau verifikasi dokumen TTE. IWI siap membantu Anda!`;
  }

  if (/siapa kamu|nama kamu|kepanjangan|arti iwi|maskot|dayak|enggang/.test(q)) {
    return `Saya adalah ${IWI_PROFILE.shortName}, kepanjangan dari ${IWI_PROFILE.fullName} — asisten virtual resmi ${OFFICE_INFO.officialName}.\n\nIWI mengenakan busana adat Dayak Kalimantan Tengah dengan hiasan bulu burung Enggang (Tingang) di kepala sebagai wujud kebanggaan budaya Bumi Tana Malai Tolung Lingu serta komitmen pelayanan PRIMA (Profesional, Responsif, Integritas, Modern, Akuntabel).`;
  }

  if (/jam|buka|tutup|alamat|lokasi|dimana|di mana|kontak|telepon|telp|email/.test(q)) {
    return `Berikut informasi resmi ${OFFICE_INFO.officialName}:\n• Alamat: ${OFFICE_INFO.address}\n• Jam Layanan: ${OFFICE_INFO.hoursWeekday} | ${OFFICE_INFO.hoursFriday}\n• Telepon: ${OFFICE_INFO.phone}\n• Email Resmi: ${OFFICE_INFO.email}\n\nNotifikasi & hasil layanan PTSP yang telah selesai otomatis dikirim ke email penerima layanan maupun pegawai. Seluruh layanan PTSP tidak dipungut biaya (${officeProfile.statsFee}).`;
  }

  if (/kua|kecamatan/.test(q)) {
    const matchedKua = KUA_BRANCHES.filter((k) =>
      q.includes(k.kecamatan.toLowerCase())
    );
    if (matchedKua.length > 0) {
      const details = matchedKua
        .map(
          (k) =>
            `• KUA Kec. ${k.kecamatan}\n  Alamat: ${k.address}${k.head ? `\n  Kepala KUA: ${k.head}` : ''}${k.hours ? `\n  Jam Layanan: ${k.hours}` : ''}`
        )
        .join('\n');
      return `Berikut informasi KUA yang Anda cari:\n${details}`;
    }
    const list = KUA_BRANCHES.slice(0, 10)
      .map((k, idx) => `${idx + 1}. KUA Kec. ${k.kecamatan} — ${k.address}`)
      .join('\n');
    return `Di Kabupaten Murung Raya terdapat ${KUA_BRANCHES.length} KUA Kecamatan:\n${list}\n\nAnda dapat melihat rincian kontak lengkap pada halaman Kontak & KUA.`;
  }

  if (/struktur|kepala kantor|pejabat|pimpinan|kasubbag|kasi|penyelenggara/.test(q)) {
    const leader =
      orgStructureItems.find((i) => i.level === 'pimpinan') ?? orgStructureItems[0];
    const eselonList = orgStructureItems
      .filter((i) => i.level === 'eselon_iv')
      .slice(0, 6)
      .map((i) => `• ${i.positionTitle}: ${i.officialName}`)
      .join('\n');
    return `Pimpinan ${OFFICE_INFO.officialName}:\n• ${leader?.positionTitle || officeProfile.leaderTitle}: ${leader?.officialName || officeProfile.leaderName}${leader?.nip ? ` (NIP. ${leader.nip})` : ''}\n\nUnsur Subbagian TU, Seksi & Penyelenggara:\n${eselonList}\n\nBagan lengkap Struktur Organisasi dapat dilihat pada halaman Profil.`;
  }

  if (/tte|tanda tangan elektronik|qr|verifikasi|keaslian/.test(q)) {
    return `Dokumen resmi yang diterbitkan melalui PTSP Kemenag Kab. Murung Raya dilengkapi Tanda Tangan Elektronik (TTE) dan QR Code verifikasi.\n\nCara mengecek keaslian:\n1. Pindai QR Code yang tertera pada sudut dokumen resmi, atau\n2. Buka menu Verifikasi TTE di portal ini lalu masukkan kode verifikasi dokumen.\n\nSistem akan langsung menampilkan status keabsahan, nomor surat, nama penandatangan, dan waktu penandatanganan.`;
  }

  if (/aduan|pengaduan|lapor|pungli|gratifikasi|keluhan/.test(q)) {
    return `Anda dapat menyampaikan laporan, saran, atau pengaduan pelayanan secara aman melalui menu E-Pengaduan (termasuk kanal WBS Inspektorat dan SP4N-LAPOR!).\n\nIdentitas pelapor dilindungi (tersedia opsi anonim), dan seluruh layanan PTSP Kemenag Murung Raya berkomitmen bebas pungutan (Rp 0 / Gratis).`;
  }

  if (/berita|kegiatan|terbaru|info terkini/.test(q)) {
    const topNews = newsArticles
      .slice(0, 3)
      .map((n, idx) => `${idx + 1}. ${n.title} (${n.date} · ${n.category})`)
      .join('\n');
    return `Berikut berita terbaru dari ${OFFICE_INFO.shortName}:\n${topNews}\n\nSilakan buka halaman Berita untuk membaca liputan selengkapnya.`;
  }

  // Match specific sub-service by keyword
  for (const unit of visibleUnits) {
    for (const sub of unit.subServices) {
      const tokens = sub.title
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 4 && !['permohonan', 'layanan', 'surat', 'pengajuan'].includes(t));
      if (tokens.some((tok) => q.includes(tok))) {
        const reqs = sub.requirements.map((r, i) => `${i + 1}. ${r}`).join('\n');
        return `Informasi Layanan: ${sub.title}\n• Unit Pengelola: ${unit.title}\n• Estimasi Waktu (SLA): ${sub.sla}\n• Biaya: ${sub.fee}\n• Output: ${sub.output}\n\nPersyaratan Berkas:\n${reqs}\n\nAnda dapat mengajukan layanan ini secara daring melalui menu Layanan PTSP.`;
      }
    }
  }

  if (/ptsp|layanan|syarat|daftar|ajukan|gratis|biaya|sop/.test(q)) {
    const list = visibleUnits
      .map((u) => `• [${u.code}] ${u.title} (${u.subServices.length} jenis layanan): ${u.shortDesc}`)
      .join('\n');
    return `Pelayanan Terpadu Satu Pintu (PTSP) ${OFFICE_INFO.officialName} melayani secara daring & tatap muka dengan biaya Rp 0 (Gratis):\n${list}\n\nKlik tombol Katalog Layanan PTSP di bawah untuk memilih layanan dan mengunggah berkas persyaratan.`;
  }

  return `Terima kasih telah menghubungi IWI (${IWI_PROFILE.fullName}). Saat ini IWI dapat membantu menjawab pertanyaan mengenai:\n• Katalog & syarat layanan PTSP (Sekretariat, Bimas Islam, Pendis/Madrasah, Bimas Kristen, Bimas Hindu)\n• Jam layanan, alamat kantor, dan daftar 10 KUA Kecamatan Murung Raya\n• Profil pimpinan & Struktur Organisasi\n• Verifikasi keaslian dokumen TTE & kanal E-Pengaduan\n\nHasil layanan PTSP yang selesai akan otomatis dikirim ke email penerima layanan/pegawai. Untuk konsultasi resmi, silakan hubungi Email ${OFFICE_INFO.email} atau Telp ${OFFICE_INFO.phone}.`;
}
