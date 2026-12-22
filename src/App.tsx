/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { History, ImageUp, Settings } from 'lucide-react';
import { HistoryDrawer } from './components/HistoryDrawer';
import { LinkConfirmModal } from './components/LinkConfirmModal';
import { ScannerPanel } from './components/ScannerPanel';
import { SettingsDrawer } from './components/SettingsDrawer';
import { useDeviceRotation } from './hooks/useDeviceRotation';
import { QrSettings, ScanHistoryItem, UrlSafetyReport } from './types/qr';
import { playScanBeep, triggerScanVibration } from './utils/feedback';
import { parseQrContent } from './utils/qrParser';
import { checkUrlSafety } from './utils/safetyCheck';
import {
  clearHistoryStorage,
  loadHistory,
  loadSettings,
  saveHistory,
  saveSettings,
} from './utils/storage';

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const safetyAbortRef = useRef<AbortController | null>(null);

  const [settings, setSettings] = useState<QrSettings>(() => loadSettings());
  const [history, setHistory] = useState<ScanHistoryItem[]>(() => loadHistory());
  const [activeRaw, setActiveRaw] = useState<string | null>(null);
  const [activeSource, setActiveSource] = useState<'camera' | 'image' | null>(null);
  const [safetyReport, setSafetyReport] = useState<UrlSafetyReport | null>(null);
  const [isCheckingSafety, setIsCheckingSafety] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [pausedAfterScan, setPausedAfterScan] = useState(false);
  const [resumeSignal, setResumeSignal] = useState(0);
  const [copiedToast, setCopiedToast] = useState(false);

  const { isLandscapeViewport, relativeControlRotation } = useDeviceRotation(
    settings.autoRotate,
  );

  // Sync Tailwind v4 dark class with user theme preference
  useEffect(() => {
    const root = document.documentElement;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const shouldUseDark =
        settings.theme === 'dark' ||
        (settings.theme === 'system' && mediaQuery.matches);
      root.classList.toggle('dark', shouldUseDark);
    };

    applyTheme();
    mediaQuery.addEventListener('change', applyTheme);
    return () => mediaQuery.removeEventListener('change', applyTheme);
  }, [settings.theme]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (settings.saveHistory) {
      saveHistory(history);
    }
  }, [history, settings.saveHistory]);

  const parsedResult = useMemo(
    () => (activeRaw ? parseQrContent(activeRaw) : null),
    [activeRaw],
  );

  // Query open safe-web databases whenever a web URL QR is displayed
  useEffect(() => {
    safetyAbortRef.current?.abort();
    setSafetyReport(null);

    if (!parsedResult) {
      setIsCheckingSafety(false);
      return;
    }

    const isWebUrl =
      parsedResult.kind === 'url' ||
      (parsedResult.kind === 'vcard' && Boolean(parsedResult.openHref));

    if (!isWebUrl || !parsedResult.openHref) {
      setIsCheckingSafety(false);
      return;
    }

    const controller = new AbortController();
    safetyAbortRef.current = controller;
    setIsCheckingSafety(true);

    void checkUrlSafety(parsedResult.openHref, controller.signal).then((report) => {
      if (controller.signal.aborted) return;
      setSafetyReport(report);
      setIsCheckingSafety(false);
    });

    return () => {
      controller.abort();
    };
  }, [parsedResult]);

  const handleCopy = useCallback(async (text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedToast(true);
      window.setTimeout(() => setCopiedToast(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  }, []);

  const handleScanSuccess = useCallback(
    (data: string, source: 'camera' | 'image') => {
      setActiveRaw(data);
      setActiveSource(source);

      if (settings.soundEnabled) {
        playScanBeep();
      }
      if (settings.vibrationEnabled) {
        triggerScanVibration();
      }
      if (settings.autoCopy) {
        void handleCopy(data);
      }
      if (source === 'camera' && !settings.continuousScan) {
        setPausedAfterScan(true);
      }
      if (settings.saveHistory) {
        setHistory((prev) => {
          const filtered = prev.filter((item) => item.raw !== data);
          const nextItem: ScanHistoryItem = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            raw: data,
            timestamp: Date.now(),
            source,
          };
          return [nextItem, ...filtered].slice(0, 30);
        });
      }
    },
    [
      handleCopy,
      settings.autoCopy,
      settings.continuousScan,
      settings.saveHistory,
      settings.soundEnabled,
      settings.vibrationEnabled,
    ],
  );

  const handleResumeScan = useCallback(() => {
    setPausedAfterScan(false);
    setResumeSignal((prev) => prev + 1);
  }, []);

  const handleCloseConfirm = useCallback(() => {
    setActiveRaw(null);
    setActiveSource(null);
    setSafetyReport(null);
    setIsCheckingSafety(false);
    if (pausedAfterScan) {
      setPausedAfterScan(false);
      setResumeSignal((prev) => prev + 1);
    }
  }, [pausedAfterScan]);

  const handleSelectHistory = useCallback((item: ScanHistoryItem) => {
    setActiveRaw(item.raw);
    setActiveSource(item.source);
    setPausedAfterScan(true);
  }, []);

  const handleRemoveHistory = useCallback((id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    clearHistoryStorage();
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#f5f6f8] text-slate-900 dark:bg-[#0d1117] dark:text-slate-100 transition-colors">
      {/* Minimal Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 dark:border-slate-800/70 bg-white/85 dark:bg-[#0d1117]/85 backdrop-blur-md">
        <div className="mx-auto flex h-13 max-w-3xl items-center justify-between px-4 sm:px-6">
          <a
            href="#top"
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0"
          >
            QRlog
          </a>
        </div>
      </header>

      {/* Main Camera & Large Scan Button */}
      <main
        id="top"
        className={`mx-auto flex w-full flex-1 flex-col items-center justify-center px-4 py-4 sm:px-6 sm:py-8 ${
          isLandscapeViewport ? 'max-w-4xl' : 'max-w-3xl'
        }`}
      >
        <ScannerPanel
          cameraPreference={settings.cameraPreference}
          continuousScan={settings.continuousScan}
          isLandscapeViewport={isLandscapeViewport}
          controlRotation={relativeControlRotation}
          onScanSuccess={handleScanSuccess}
          onCameraPreferenceChange={(pref) =>
            setSettings((prev) => ({ ...prev, cameraPreference: pref }))
          }
          onDevicesDetected={setDevices}
          resumeSignal={resumeSignal}
          pausedAfterScan={pausedAfterScan}
          onResumeRequest={handleResumeScan}
          fileInputRef={fileInputRef}
        />
      </main>

      {/* Compact Bottom Utility Bar: Subir imagen · Configuración · Historial */}
      <footer className="mt-auto border-t border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-[#0d1117]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-center gap-2 sm:gap-4 px-4 py-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141922] px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <ImageUp className="h-4 w-4" />
            Subir imagen
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Abrir configuración"
            title="Configuración"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141922] text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
          >
            <History className="h-4 w-4" />
            <span>Historial</span>
            {history.length > 0 && (
              <span className="tabular-nums text-xs text-slate-500 dark:text-slate-400">
                ({history.length})
              </span>
            )}
          </button>
        </div>
      </footer>

      {/* Link Destination & Safety Confirmation Modal */}
      <LinkConfirmModal
        parsed={parsedResult}
        source={activeSource}
        safetyReport={safetyReport}
        isCheckingSafety={isCheckingSafety}
        securityWarnings={settings.securityWarnings}
        copiedToast={copiedToast}
        onCopy={(text) => void handleCopy(text)}
        onClose={handleCloseConfirm}
      />

      {/* History Drawer */}
      <HistoryDrawer
        open={historyOpen}
        items={history}
        onClose={() => setHistoryOpen(false)}
        onSelect={handleSelectHistory}
        onRemove={handleRemoveHistory}
        onClearAll={handleClearHistory}
      />

      {/* Settings Drawer */}
      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        devices={devices}
        historyCount={history.length}
        onClose={() => setSettingsOpen(false)}
        onChange={setSettings}
        onClearHistory={handleClearHistory}
      />
    </div>
  );
}
