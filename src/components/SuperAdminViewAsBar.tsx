import { Eye, LayoutDashboard, RotateCcw, ShieldCheck } from 'lucide-react';
import {
  useAuthRole,
  type SuperAdminViewAsRole,
} from '@/src/context/AuthRoleContext';
import type { EmployeeUnitCategory, SeksiUnitId } from '@/src/firebase';

const VIEW_AS_OPTIONS: { value: SuperAdminViewAsRole; label: string }[] = [
  { value: 'super_admin', label: 'Super Admin (Penuh)' },
  { value: 'pimpinan', label: 'Admin Pimpinan (Monitoring & TTE)' },
  { value: 'operator_ptsp', label: 'Admin Layanan PTSP (Verifikasi)' },
  { value: 'operator_seksi', label: 'Admin Satker (Proses Bidang)' },
  { value: 'admin_berita', label: 'Admin Berita (Publikasi Satker & Umum)' },
  { value: 'pegawai', label: 'User Pegawai (Menu Pegawai + Umum)' },
  { value: 'public', label: 'User Public (Layanan Umum)' },
];

const SATKER_OPTIONS: { value: SeksiUnitId; label: string }[] = [
  { value: 'sekretariat', label: 'Subbag TU / Sekretariat' },
  { value: 'bimas-islam', label: 'Seksi Bimas Islam' },
  { value: 'pendis', label: 'Seksi Pendidikan Madrasah' },
  { value: 'bimas-hindu', label: 'Penyelenggara Bimas Hindu' },
  { value: 'bimas-kristen', label: 'Penyelenggara Bimas Kristen' },
  { value: 'kepegawaian', label: 'Unit Kepegawaian' },
];

const EMP_CATEGORY_OPTIONS: { value: EmployeeUnitCategory; label: string }[] = [
  { value: 'kankemenag', label: 'Pegawai Kankemenag' },
  { value: 'kua_kecamatan', label: 'Pegawai KUA Kecamatan (Termasuk Wali Hakim)' },
  { value: 'madrasah', label: 'Pegawai Madrasah Negeri' },
];

interface SuperAdminViewAsBarProps {
  onOpenRoleWorkspace?: (targetPage?: 'layanan' | 'berita') => void;
}

export function SuperAdminViewAsBar({ onOpenRoleWorkspace }: SuperAdminViewAsBarProps) {
  const {
    isRealSuperAdmin,
    isSimulatingRole,
    viewAsConfig,
    setViewAsConfig,
    resetViewAs,
    portalConfig,
    requestOpenAdminConsole,
    requestOpenOperatorConsole,
  } = useAuthRole();

  if (!isRealSuperAdmin) return null;
  if (!portalConfig.defaultViewAsEnabled && !isSimulatingRole) return null;

  const activeLabel =
    VIEW_AS_OPTIONS.find((opt) => opt.value === viewAsConfig.role)?.label || 'Super Admin';

  const handleRoleChange = (nextRole: SuperAdminViewAsRole) => {
    setViewAsConfig({ role: nextRole });
    if (onOpenRoleWorkspace) {
      if (nextRole === 'admin_berita') {
        onOpenRoleWorkspace('layanan');
      } else if (nextRole !== 'super_admin') {
        onOpenRoleWorkspace('layanan');
      }
    }
  };

  return (
    <div
      className={`border-b transition-colors ${
        isSimulatingRole
          ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800'
          : 'bg-slate-100/90 dark:bg-slate-900/90 border-slate-200 dark:border-slate-800'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-extrabold text-[11px] ${
              isSimulatingRole
                ? 'bg-amber-600 text-white'
                : 'bg-slate-900 text-white dark:bg-amber-600'
            }`}
          >
            {isSimulatingRole ? <Eye className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            <span>{isSimulatingRole ? 'Simulasi Uji Coba' : 'Super Admin · Lihat Sebagai'}</span>
          </span>

          <select
            aria-label="Lihat portal sebagai peran"
            value={viewAsConfig.role}
            onChange={(e) => handleRoleChange(e.target.value as SuperAdminViewAsRole)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            {VIEW_AS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {viewAsConfig.role === 'operator_seksi' && (
            <select
              aria-label="Pilih satuan kerja simulasi"
              value={viewAsConfig.satkerUnitId}
              onChange={(e) => setViewAsConfig({ satkerUnitId: e.target.value as SeksiUnitId })}
              className="px-2.5 py-1.5 rounded-lg border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-950 text-xs font-bold text-teal-900 dark:text-teal-200"
            >
              {SATKER_OPTIONS.map((sat) => (
                <option key={sat.value} value={sat.value}>
                  Satker: {sat.label}
                </option>
              ))}
            </select>
          )}

          {viewAsConfig.role === 'pegawai' && (
            <select
              aria-label="Pilih kategori pegawai simulasi"
              value={viewAsConfig.employeeUnitCategory}
              onChange={(e) =>
                setViewAsConfig({
                  employeeUnitCategory: e.target.value as EmployeeUnitCategory,
                })
              }
              className="px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-950 text-xs font-bold text-indigo-900 dark:text-indigo-200"
            >
              {EMP_CATEGORY_OPTIONS.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          )}

          {isSimulatingRole && (
            <span className="text-[11px] font-medium text-amber-900 dark:text-amber-200">
              Sedang melihat antarmuka sebagai <strong>{activeLabel}</strong>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {viewAsConfig.role === 'super_admin' ? (
            <button
              type="button"
              onClick={() => {
                onOpenRoleWorkspace?.('layanan');
                requestOpenAdminConsole();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
            >
              <LayoutDashboard className="w-3 h-3" />
              <span>Buka Konsol Super Admin</span>
            </button>
          ) : (
            <>
              {(viewAsConfig.role === 'pimpinan' ||
                viewAsConfig.role === 'operator_ptsp' ||
                viewAsConfig.role === 'operator_seksi' ||
                viewAsConfig.role === 'admin_berita') && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenRoleWorkspace?.('layanan');
                    requestOpenOperatorConsole();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold"
                >
                  <LayoutDashboard className="w-3 h-3" />
                  <span>Buka Konsol Peran Ini</span>
                </button>
              )}
              <button
                type="button"
                onClick={resetViewAs}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-950 hover:bg-amber-100 text-amber-900 dark:text-amber-200 text-[11px] font-bold"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Kembali ke Super Admin</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
