import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  BadgeCheck,
  Check,
  Copy,
  ExternalLink,
  FileCheck2,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { KemenagEmblem } from '@/src/components/KemenagEmblem';
import { OFFICE_INFO } from '@/src/data/kemenagData';
import {
  buildTteVerificationUrl,
  type BsreTteConfigRecord,
  type CloudPtspTicketRecord,
} from '@/src/firebase';
import { buildOfficialTteDocument } from '@/src/utils/serviceDocumentTemplates';
import { useAuthRole } from '@/src/context/AuthRoleContext';

function ScannableTteQrCode({
  url,
  isEndorsed,
}: {
  url: string;
  isEndorsed: boolean;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: isEndorsed ? '#064e3b' : '#78350f',
        light: '#ffffff',
      },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [url, isEndorsed]);

  if (!qrDataUrl) {
    return (
      <div
        className="w-20 h-20 shrink-0 rounded bg-white border border-slate-300 flex items-center justify-center text-[9px] font-mono text-slate-400"
        aria-label="Memuat Kode QR Verifikasi TTE"
      >
        QR TTE
      </div>
    );
  }

  return (
    <img
      src={qrDataUrl}
      alt="Kode QR Verifikasi Keaslian TTE BSrE"
      className="w-20 h-20 shrink-0 rounded bg-white p-1 border border-slate-300 object-contain"
    />
  );
}

export function OfficialTteDocumentModal({
  ticket,
  mode,
  bsreCertInfo,
  canEndorseNow = false,
  endorsingNow = false,
  onEndorseNow,
  onClose,
}: {
  ticket: CloudPtspTicketRecord | null;
  mode: 'resi' | 'tte';
  bsreCertInfo?: Pick<
    BsreTteConfigRecord,
    | 'certificateCommonName'
    | 'certificateOrganization'
    | 'certificateCountry'
    | 'certificateSerial'
    | 'certificateDescription'
  >;
  canEndorseNow?: boolean;
  endorsingNow?: boolean;
  onEndorseNow?: () => void | Promise<void>;
  onClose: () => void;
}) {
  const { serviceUnits } = useAuthRole();
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!ticket) return null;

  void bsreCertInfo;
  const docData = buildOfficialTteDocument(ticket, serviceUnits);
  const verificationUrl = buildTteVerificationUrl(docData.verificationCode);
  const displayStatus =
    ticket.status === 'Diproses Verifikasi' ? 'Menunggu Verifikasi' : ticket.status;

  const handleCopyVerifyLink = () => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(verificationUrl).then(() => {
        setCopiedUrl(true);
        window.setTimeout(() => setCopiedUrl(false), 2000);
      });
    }
  };

  const handleOpenInAppVerification = () => {
    onClose();
    window.dispatchEvent(
      new CustomEvent('kemenag:open-tte-verify', { detail: docData.verificationCode })
    );
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-xs flex items-start justify-center p-3 sm:p-6 overflow-y-auto print-tte-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={
        mode === 'tte'
          ? `Dokumen TTE ${docData.docHeading}`
          : `Resi Tiket ${ticket.ticketNo}`
      }
    >
      <div
        className={`w-full ${
          mode === 'tte' ? 'max-w-4xl' : 'max-w-xl'
        } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-4 print-tte-shell`}
      >
        {/* Modal Toolbar (Hidden when printing) */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2 min-w-0">
            {mode === 'tte' ? (
              <FileCheck2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            ) : (
              <Printer className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0" />
            )}
            <div className="min-w-0">
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                {mode === 'tte'
                  ? docData.isEndorsed
                    ? 'Dokumen Resmi Bertanda Tangan Elektronik (TTE Sah)'
                    : 'Pratinjau Draf Dokumen TTE Pimpinan'
                  : 'Tanda Terima / Resi Permohonan PTSP'}
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {ticket.ticketNo} · {ticket.serviceTitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {mode === 'tte' && !docData.isEndorsed && canEndorseNow && onEndorseNow && (
              <button
                type="button"
                disabled={endorsingNow}
                onClick={() => void onEndorseNow()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap shrink-0 shadow-xs"
              >
                <BadgeCheck className="w-3.5 h-3.5" />
                <span>{endorsingNow ? 'Mengesahkan TTE...' : 'Sahkan TTE Sekarang'}</span>
              </button>
            )}
            {mode === 'tte' && docData.isEndorsed && (
              <>
                {canEndorseNow && onEndorseNow && (
                  <button
                    type="button"
                    disabled={endorsingNow}
                    onClick={() => void onEndorseNow()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-teal-600 text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 disabled:opacity-60 text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    <BadgeCheck className="w-3.5 h-3.5" />
                    <span>{endorsingNow ? 'Menyinkronkan...' : 'Sinkronkan TTE & QR'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopyVerifyLink}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold whitespace-nowrap shrink-0"
                >
                  {copiedUrl ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedUrl ? 'Link Disalin' : 'Salin Link QR'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenInAppVerification}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-600 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-xs font-bold whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Cek Verifikasi TTE</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak / Simpan PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Tutup dokumen"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Sheet */}
        <div className="p-4 sm:p-7 bg-slate-100 dark:bg-slate-950/60 print:p-0 print:bg-white">
          {mode === 'resi' ? (
            <div className="print-tte-sheet bg-white text-slate-900 border-2 border-slate-800 rounded-xl p-6 space-y-4 text-xs shadow-sm print:shadow-none">
              <div className="border-b-2 border-slate-900 pb-3 flex items-center gap-4">
                <KemenagEmblem className="w-12 h-12 shrink-0" />
                <div className="text-center flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-800">
                    Kementerian Agama Republik Indonesia
                  </p>
                  <p className="text-sm font-extrabold uppercase text-slate-900">
                    {OFFICE_INFO.officialName}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Pelayanan Terpadu Satu Pintu (PTSP) · {OFFICE_INFO.shortAddress}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <span className="text-slate-500 block">Nomor Resi PTSP</span>
                  <span className="font-mono-tabular font-extrabold text-sm text-emerald-800">
                    {ticket.ticketNo}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Tanggal Pengajuan</span>
                  <span className="font-semibold text-slate-900">{ticket.submittedAtLabel}</span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-500 block">Jenis Layanan Dipilih</span>
                  <span className="font-bold text-slate-900">{ticket.serviceTitle}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Unit / Seksi Tujuan</span>
                  <span className="font-semibold text-slate-900">
                    {ticket.dispatchedUnitTitle || ticket.unitTitle}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Kelengkapan Berkas</span>
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {ticket.verifiedDocsCount ?? 0} dari {ticket.totalDocsCount ?? docData.verifiedRequirements.length} valid
                    {typeof ticket.uploadedDocsCount === 'number'
                      ? ` · ${ticket.uploadedDocsCount} berkas terunggah`
                      : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Nama Pemohon</span>
                  <span className="font-semibold text-slate-900">
                    {ticket.applicantName}
                    {ticket.nip ? ` (NIP ${ticket.nip})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Instansi / Kontak</span>
                  <span className="font-semibold text-slate-900">
                    {ticket.institution || ticket.phone}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-500 block">Status Terakhir</span>
                  <span className="font-bold text-emerald-800">{displayStatus}</span>
                </div>
                {ticket.adminNote && (
                  <div className="sm:col-span-2 pt-2 border-t border-slate-200">
                    <span className="text-slate-500 block">Catatan Petugas</span>
                    <span className="text-slate-800">{ticket.adminNote}</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="print-tte-sheet bg-white text-slate-900 border border-slate-300 rounded-xl p-6 sm:p-10 space-y-6 shadow-sm print:border-0 print:rounded-none print:shadow-none font-serif-editorial">
              {/* Banner status draf jika belum TTE Sah */}
              {!docData.isEndorsed && (
                <div className="font-sans rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2 print:hidden">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0 text-amber-700" />
                    <span>
                      <strong>Draf Pratinjau Sebelum Pengesahan TTE:</strong> Tekan{' '}
                      <strong>Sahkan TTE Sekarang</strong> agar QR Code otomatis terdaftar aktif
                      di sistem verifikasi publik.
                    </span>
                  </div>
                </div>
              )}

              {/* KOP SURAT RESMI KEMENTERIAN AGAMA */}
              <header className="border-b-[3px] border-double border-slate-900 pb-4 flex items-center gap-4">
                <KemenagEmblem className="w-16 h-16 sm:w-20 sm:h-20 shrink-0" />
                <div className="flex-1 text-center space-y-0.5 font-sans">
                  <p className="text-xs sm:text-sm font-bold uppercase tracking-wide text-slate-900">
                    Kementerian Agama Republik Indonesia
                  </p>
                  <p className="text-sm sm:text-base font-extrabold uppercase tracking-tight text-slate-950">
                    {OFFICE_INFO.officialName}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    {OFFICE_INFO.address} · Telp. {OFFICE_INFO.phone}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Email Resmi: {OFFICE_INFO.email}
                  </p>
                </div>
              </header>

              {/* JUDUL & NOMOR SURAT RESMI */}
              <section className="text-center space-y-1 pt-1">
                <h1 className="font-sans text-base sm:text-lg font-extrabold uppercase tracking-wide underline underline-offset-4 text-slate-950">
                  {docData.docHeading}
                </h1>
                <p className="font-mono-tabular text-xs font-bold text-slate-800">
                  Nomor: {docData.docNumber}
                </p>
              </section>

              {/* DASAR HUKUM & PEMBUKA */}
              <section className="space-y-3 text-[13px] leading-relaxed text-slate-900">
                <div className="space-y-1">
                  <p className="font-sans text-xs font-bold uppercase tracking-wider text-slate-700">
                    Dasar &amp; Referensi Verifikasi:
                  </p>
                  <ol className="list-decimal pl-5 space-y-1 text-xs sm:text-[13px]">
                    {docData.legalBasis.map((basis, idx) => (
                      <li key={idx}>{basis}</li>
                    ))}
                  </ol>
                </div>

                <p className="text-justify pt-1">{docData.openingParagraph}</p>
              </section>

              {/* TABEL DATA IDENTITAS PEMOHON & LAYANAN */}
              <section className="border border-slate-300 rounded-lg overflow-hidden font-sans text-xs">
                <table className="w-full border-collapse">
                  <tbody className="divide-y divide-slate-200">
                    {docData.detailRows.map((row) => (
                      <tr key={row.label} className="align-top">
                        <td className="w-1/3 sm:w-56 px-3.5 py-2.5 bg-slate-50 font-semibold text-slate-700">
                          {row.label}
                        </td>
                        <td className="px-3.5 py-2.5 font-medium text-slate-950">
                          {row.value}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              {/* DIKTUM / KETENTUAN LAYANAN */}
              <section className="space-y-2 text-[13px] leading-relaxed text-slate-900">
                <p className="font-sans text-xs font-bold uppercase tracking-wider text-slate-800">
                  {docData.decisionTitle}
                </p>
                <ol className="list-decimal pl-5 space-y-1.5">
                  {docData.decisionClauses.map((clause, idx) => (
                    <li key={idx} className="text-justify">
                      {clause}
                    </li>
                  ))}
                </ol>
              </section>

              {/* PENUTUP & BLOK TANDA TANGAN ELEKTRONIK (TTE) */}
              <section className="space-y-5 text-[13px] leading-relaxed text-slate-900">
                <p className="text-justify">{docData.closingParagraph}</p>

                <div className="flex justify-end pt-2 font-sans">
                  <div className="w-full sm:w-96 space-y-2">
                    <div className="text-xs space-y-0.5">
                      <p>Puruk Cahu, {docData.signedAtLabel}</p>
                      <p className="font-bold text-slate-950 whitespace-pre-line">
                        {docData.signerTitle}
                      </p>
                    </div>

                    {/* Kotak Stempel TTE BSrE + QR Code Standar Asli */}
                    <div
                      className={`rounded-lg border-2 p-2.5 flex items-center gap-3 ${
                        docData.isEndorsed
                          ? 'border-emerald-700 bg-emerald-50/70'
                          : 'border-dashed border-amber-500 bg-amber-50/60'
                      }`}
                    >
                      <ScannableTteQrCode
                        url={verificationUrl}
                        isEndorsed={docData.isEndorsed}
                      />
                      <div className="min-w-0 space-y-0.5 text-[11px]">
                        <div
                          className={`flex items-center gap-1 font-extrabold uppercase tracking-wide ${
                            docData.isEndorsed ? 'text-emerald-900' : 'text-amber-900'
                          }`}
                        >
                          <BadgeCheck
                            className={`w-4 h-4 shrink-0 ${
                              docData.isEndorsed ? 'text-emerald-700' : 'text-amber-600'
                            }`}
                          />
                          <span>
                            {docData.isEndorsed
                              ? 'Ditandatangani Secara Elektronik'
                              : 'Draf Menunggu TTE Pimpinan'}
                          </span>
                        </div>
                        <p className="font-bold text-slate-900 truncate">{docData.signerName}</p>
                        <p className="font-mono-tabular text-slate-600">NIP. {docData.signerNip}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* FOOTER UU ITE */}
              <footer className="font-sans border-t border-slate-300 pt-3 text-[10px] text-slate-500">
                <span>
                  Sesuai UU ITE No. 11 Tahun 2008 Pasal 5 Ayat (1), dokumen elektronik ini
                  merupakan alat bukti hukum yang sah.
                </span>
              </footer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
