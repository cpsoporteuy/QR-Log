import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  User,
  Wifi,
  X,
} from 'lucide-react';
import { ParsedQr, QrKind, UrlSafetyReport } from '../types/qr';

interface LinkConfirmModalProps {
  parsed: ParsedQr | null;
  source: 'camera' | 'image' | null;
  safetyReport: UrlSafetyReport | null;
  isCheckingSafety: boolean;
  securityWarnings: boolean;
  copiedToast: boolean;
  onCopy: (text: string) => void;
  onClose: () => void;
}

function getKindIcon(kind: QrKind) {
  switch (kind) {
    case 'url':
      return Globe;
    case 'email':
      return Mail;
    case 'phone':
      return Phone;
    case 'sms':
      return MessageSquare;
    case 'wifi':
      return Wifi;
    case 'geo':
      return MapPin;
    case 'vcard':
      return User;
    case 'unsafe':
      return ShieldAlert;
    default:
      return FileText;
  }
}

export function LinkConfirmModal({
  parsed,
  source,
  safetyReport,
  isCheckingSafety,
  securityWarnings,
  copiedToast,
  onCopy,
  onClose,
}: LinkConfirmModalProps) {
  const [showWifiPassword, setShowWifiPassword] = useState(false);
  const [riskAccepted, setRiskAccepted] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setRiskAccepted(false);
    setShowWifiPassword(false);
  }, [parsed?.raw]);

  useEffect(() => {
    if (!parsed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [parsed, onClose]);

  if (!parsed) return null;

  const KindIcon = getKindIcon(parsed.kind);
  const isWebUrl =
    parsed.kind === 'url' ||
    (parsed.kind === 'vcard' && Boolean(parsed.openHref));
  const isUnsafeScheme = parsed.kind === 'unsafe';
  const isDangerous = isUnsafeScheme || safetyReport?.verdict === 'danger';
  const canOpen =
    Boolean(parsed.openHref && parsed.openLabel) &&
    !isUnsafeScheme &&
    (!isDangerous || riskAccepted);

  const handleCopyField = (key: string, value: string) => {
    onCopy(value);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  // Combine server warnings if available, otherwise fall back to local parsed warnings
  const visibleNotices = (
    safetyReport && safetyReport.warnings.length > 0
      ? safetyReport.warnings
      : parsed.securityNotices
  ).filter((notice) => securityWarnings || notice.level === 'danger');

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center bg-slate-950/55 backdrop-blur-[2px] p-0 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="animate-sheet-in flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141922] shadow-xl">
        {/* Mobile drag handle */}
        <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 px-6 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <KindIcon className="h-3.5 w-3.5 shrink-0" />
              <span>{parsed.kindLabel}</span>
              {parsed.protocol && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{parsed.protocol}</span>
                </>
              )}
              {source && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{source === 'camera' ? 'Cámara' : 'Imagen'}</span>
                </>
              )}
            </div>
            <h2
              id="confirm-modal-title"
              className="mt-1 text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50 break-words"
            >
              {parsed.openHref ? '¿Abrir este enlace?' : 'Código QR detectado'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="-mr-2 -mt-1 flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto px-6 py-5 flex flex-col gap-4">
          {/* Primary Destination */}
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              A dónde lleva
            </p>
            <p className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-50 break-words">
              {parsed.title}
            </p>
            {parsed.subtitle && parsed.kind !== 'text' && (
              <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400 break-all">
                {parsed.subtitle}
              </p>
            )}
          </div>

          {/* Open Safe-Web Database Verification Card */}
          {isWebUrl && (
            <div className="flex flex-col gap-2.5">
              {isCheckingSafety ? (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] px-4 py-3 text-sm text-slate-700 dark:text-slate-300">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
                  <span>Consultando bases abiertas de webs seguras…</span>
                </div>
              ) : safetyReport ? (
                <div
                  className={`rounded-xl border px-4 py-3 text-sm ${
                    safetyReport.verdict === 'safe'
                      ? 'border-emerald-200 bg-emerald-50/85 text-emerald-950 dark:border-emerald-900/70 dark:bg-emerald-950/35 dark:text-emerald-200'
                      : safetyReport.verdict === 'danger'
                        ? 'border-rose-200 bg-rose-50/90 text-rose-950 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200'
                        : safetyReport.verdict === 'warning'
                          ? 'border-amber-200 bg-amber-50/90 text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/35 dark:text-amber-200'
                          : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-[#0d1117] dark:text-slate-200'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {safetyReport.verdict === 'safe' ? (
                      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                    ) : safetyReport.verdict === 'danger' ? (
                      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-700 dark:text-rose-400" />
                    ) : safetyReport.verdict === 'warning' ? (
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
                    ) : (
                      <ShieldQuestion className="mt-0.5 h-5 w-5 shrink-0 text-slate-500 dark:text-slate-400" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-snug">
                        {safetyReport.verdict === 'safe'
                          ? 'Sitio aparentemente seguro'
                          : safetyReport.verdict === 'danger'
                            ? 'Sitio reportado como peligroso'
                            : safetyReport.verdict === 'warning'
                              ? 'Revisar antes de abrir'
                              : 'No se pudo verificar completamente'}
                      </p>
                      <p className="mt-0.5 text-xs opacity-90 leading-relaxed">
                        {safetyReport.summary}
                      </p>
                    </div>
                  </div>

                  {safetyReport.checkedSources.length > 0 && (
                    <div className="mt-3 flex flex-col gap-1.5 border-t border-current/10 pt-2.5 text-xs">
                      {safetyReport.checkedSources.map((src) => (
                        <div
                          key={src.id}
                          className="flex items-center justify-between gap-3"
                        >
                          <span className="font-medium">{src.name}</span>
                          <span className="opacity-85 text-right">
                            {src.status === 'clean'
                              ? 'Sin amenazas'
                              : src.status === 'flagged'
                                ? 'Reportado'
                                : 'No disponible'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          )}

          {/* Extra local warnings (only show non-safe ones here to avoid repeating safe HTTPS notice unnecessarily) */}
          {visibleNotices
            .filter((n) => n.level !== 'safe' || !isWebUrl)
            .map((notice) => {
              const isWarn = notice.level === 'warning';
              const isSafe = notice.level === 'safe';
              const colorClass = isSafe
                ? 'bg-emerald-50/80 text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200 border-emerald-200/80 dark:border-emerald-900/60'
                : isWarn
                  ? 'bg-amber-50/90 text-amber-950 dark:bg-amber-950/35 dark:text-amber-200 border-amber-200/80 dark:border-amber-900/60'
                  : 'bg-rose-50/90 text-rose-950 dark:bg-rose-950/40 dark:text-rose-200 border-rose-200/80 dark:border-rose-900/60';
              const Icon = isSafe ? ShieldCheck : isWarn ? AlertTriangle : ShieldAlert;

              return (
                <div
                  key={notice.title}
                  className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${colorClass}`}
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold">{notice.title}</p>
                    <p className="mt-0.5 opacity-85 leading-relaxed">{notice.detail}</p>
                  </div>
                </div>
              );
            })}

          {/* Wi-Fi structured details */}
          {parsed.kind === 'wifi' && parsed.wifi && (
            <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800 border-y border-slate-100 dark:border-slate-800 text-sm">
              <div className="flex items-center justify-between py-2.5 gap-3">
                <span className="text-slate-500 dark:text-slate-400">Nombre de red</span>
                <span className="font-medium text-slate-900 dark:text-slate-100 break-all text-right">
                  {parsed.wifi.ssid}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5 gap-3">
                <span className="text-slate-500 dark:text-slate-400">Seguridad</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {parsed.wifi.security === 'nopass' ? 'Abierta' : parsed.wifi.security}
                </span>
              </div>
              {parsed.wifi.password && (
                <div className="flex items-center justify-between py-2.5 gap-3">
                  <span className="text-slate-500 dark:text-slate-400">Contraseña</span>
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-slate-900 dark:text-slate-100">
                      {showWifiPassword ? parsed.wifi.password : '••••••••'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowWifiPassword((v) => !v)}
                      aria-label={showWifiPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {showWifiPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyField('wifi', parsed.wifi!.password)}
                      aria-label="Copiar contraseña"
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {copiedKey === 'wifi' ? (
                        <Check className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Raw destination URL / text */}
          {(parsed.kind === 'url' ||
            parsed.kind === 'text' ||
            parsed.kind === 'unsafe' ||
            parsed.kind === 'email' ||
            parsed.kind === 'sms' ||
            parsed.kind === 'geo') && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {parsed.kind === 'url' ? 'Dirección completa' : 'Contenido completo'}
              </span>
              <p className="rounded-xl bg-slate-50 dark:bg-[#0d1117] px-3.5 py-3 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 break-all select-all">
                {parsed.displayTarget}
              </p>
            </div>
          )}

          {/* Explicit confirmation checkbox when flagged dangerous */}
          {isDangerous && !isUnsafeScheme && parsed.openHref && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/50 dark:bg-rose-950/25 px-3.5 py-2.5 text-xs text-rose-900 dark:text-rose-200">
              <input
                type="checkbox"
                checked={riskAccepted}
                onChange={(e) => setRiskAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-rose-600"
              />
              <span>
                Entiendo que este sitio presenta riesgos de seguridad y deseo abrirlo bajo mi responsabilidad.
              </span>
            </label>
          )}
        </div>

        {/* Footer Confirmation Actions */}
        <div className="border-t border-slate-100 dark:border-slate-800 px-6 py-4 flex flex-col gap-2.5">
          {parsed.openHref && !isUnsafeScheme && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Se abrirá en el navegador predeterminado de tu sistema.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            {parsed.openHref && parsed.openLabel && !isUnsafeScheme && (
              canOpen ? (
                <a
                  href={parsed.openHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onClose}
                  className={`flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 ${
                    isDangerous
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  <ExternalLink className="h-4 w-4" />
                  {isDangerous ? 'Abrir igual' : 'Confirmar y abrir'}
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600/40 px-5 py-2.5 text-sm font-semibold text-white cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  <ShieldAlert className="h-4 w-4" />
                  Bloqueado por seguridad
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => handleCopyField('main', parsed.raw)}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#141922] px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/80 whitespace-nowrap shrink-0"
            >
              {copiedKey === 'main' || copiedToast ? (
                <>
                  <Check className="h-4 w-4" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Copiar
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[48px] items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
