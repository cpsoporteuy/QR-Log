import { useEffect, useState } from 'react';
import {
  FileText,
  Globe,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldAlert,
  Trash2,
  User,
  Wifi,
  X,
} from 'lucide-react';
import { QrKind, ScanHistoryItem } from '../types/qr';
import { formatRelativeTime, parseQrContent } from '../utils/qrParser';

interface HistoryDrawerProps {
  open: boolean;
  items: ScanHistoryItem[];
  onClose: () => void;
  onSelect: (item: ScanHistoryItem) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
}

function getIcon(kind: QrKind) {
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

export function HistoryDrawer({
  open,
  items,
  onClose,
  onSelect,
  onRemove,
  onClearAll,
}: HistoryDrawerProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center bg-slate-950/45 backdrop-blur-[2px] p-0 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-title"
    >
      <div className="animate-sheet-in flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141922] shadow-xl">
        <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-6 py-4">
          <h2
            id="history-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            Historial reciente
          </h2>
          <div className="flex items-center gap-2">
            {items.length > 0 && (
              confirmClear ? (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                    }}
                    className="font-semibold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap"
                  >
                    Confirmar
                  </button>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 whitespace-nowrap"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="text-xs font-medium text-slate-500 transition-colors hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 whitespace-nowrap"
                >
                  Borrar todo
                </button>
              )
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar historial"
              className="-mr-2 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto px-4 py-3">
          {items.length === 0 ? (
            <p className="px-2 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Aún no hay códigos guardados. Los escaneos se almacenan únicamente en este dispositivo.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => {
                const parsed = parseQrContent(item.raw);
                const Icon = getIcon(parsed.kind);

                return (
                  <li key={item.id} className="flex items-center gap-1 py-1">
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(item);
                        onClose();
                      }}
                      className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {parsed.title}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>{parsed.kindLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeTime(item.timestamp)}</span>
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemove(item.id)}
                      aria-label="Eliminar del historial"
                      className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
