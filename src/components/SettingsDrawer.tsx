import { useEffect } from 'react';
import { Monitor, Moon, Sun, X } from 'lucide-react';
import { requestMotionPermissionIfNeeded } from '../hooks/useDeviceRotation';
import { DEFAULT_SETTINGS, QrSettings, ThemeMode } from '../types/qr';

interface SettingsDrawerProps {
  open: boolean;
  settings: QrSettings;
  devices: MediaDeviceInfo[];
  historyCount: number;
  onClose: () => void;
  onChange: (next: QrSettings) => void;
  onClearHistory: () => void;
}

interface ToggleRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
}

function ToggleRow({ id, label, description, checked, onToggle }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <label
          htmlFor={id}
          className="block text-sm font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
        >
          {label}
        </label>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {description}
        </p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onToggle(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
          checked ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-150 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
];

export function SettingsDrawer({
  open,
  settings,
  devices,
  historyCount,
  onClose,
  onChange,
  onClearHistory,
}: SettingsDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const update = <K extends keyof QrSettings>(key: K, value: QrSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  const handleToggleAutoRotate = async (next: boolean) => {
    if (next) {
      await requestMotionPermissionIfNeeded();
    }
    update('autoRotate', next);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center bg-slate-950/45 backdrop-blur-[2px] p-0 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="animate-sheet-in flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141922] shadow-xl">
        {/* Grab handle on mobile */}
        <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-6 py-4">
          <h2
            id="settings-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            Configuración
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración"
            className="-mr-2 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto px-6 py-4 flex flex-col gap-5">
          {/* Theme selector */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Apariencia
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 dark:bg-[#0d1117] p-1">
              {THEME_OPTIONS.map((option) => {
                const Icon = option.icon;
                const active = settings.theme === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => update('theme', option.value)}
                    className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Camera selector */}
          <div className="flex flex-col gap-2">
            <label
              htmlFor="camera-select"
              className="text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Cámara preferida
            </label>
            <select
              id="camera-select"
              value={settings.cameraPreference}
              onChange={(e) => update('cameraPreference', e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
            >
              <option value="environment">Cámara trasera (recomendada)</option>
              <option value="user">Cámara frontal</option>
              {devices.map((device, index) => (
                <option key={device.deviceId || `cam-${index}`} value={device.deviceId}>
                  {device.label || `Cámara ${index + 1}`}
                </option>
              ))}
            </select>
          </div>

          {/* Toggles */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border-y border-slate-100 dark:border-slate-800">
            <ToggleRow
              id="opt-autorotate"
              label="Girar según posición del celular"
              description="Adapta el visor y mantiene los controles derechos al girar el teléfono."
              checked={settings.autoRotate}
              onToggle={(v) => void handleToggleAutoRotate(v)}
            />
            <ToggleRow
              id="opt-sound"
              label="Sonido al escanear"
              description="Reproduce un tono breve cuando se detecta un código QR."
              checked={settings.soundEnabled}
              onToggle={(v) => update('soundEnabled', v)}
            />
            <ToggleRow
              id="opt-vibration"
              label="Vibración al escanear"
              description="Activa una respuesta háptica en dispositivos compatibles."
              checked={settings.vibrationEnabled}
              onToggle={(v) => update('vibrationEnabled', v)}
            />
            <ToggleRow
              id="opt-autocopy"
              label="Copiar automáticamente"
              description="Copia el contenido al portapapeles apenas se lea el código."
              checked={settings.autoCopy}
              onToggle={(v) => update('autoCopy', v)}
            />
            <ToggleRow
              id="opt-continuous"
              label="Escaneo continuo"
              description="Mantiene la cámara activa en lugar de pausarla tras leer un código."
              checked={settings.continuousScan}
              onToggle={(v) => update('continuousScan', v)}
            />
            <ToggleRow
              id="opt-security"
              label="Avisos de seguridad"
              description="Resalta conexiones HTTP, enlaces acortados o direcciones IP."
              checked={settings.securityWarnings}
              onToggle={(v) => update('securityWarnings', v)}
            />
            <ToggleRow
              id="opt-history"
              label="Guardar historial local"
              description="Registra tus escaneos recientes solo en este navegador."
              checked={settings.saveHistory}
              onToggle={(v) => update('saveHistory', v)}
            />
          </div>

          {/* Data management */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
            <button
              type="button"
              onClick={onClearHistory}
              disabled={historyCount === 0}
              className="min-h-[44px] rounded-xl px-3 text-sm font-medium text-rose-600 dark:text-rose-400 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/35 disabled:opacity-40 disabled:hover:bg-transparent whitespace-nowrap"
            >
              Borrar historial ({historyCount})
            </button>
            <button
              type="button"
              onClick={() => onChange(DEFAULT_SETTINGS)}
              className="min-h-[44px] rounded-xl px-3 text-sm font-medium text-slate-600 dark:text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap"
            >
              Restablecer ajustes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
