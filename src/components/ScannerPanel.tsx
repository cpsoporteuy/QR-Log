import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  ImageUp,
  RotateCcw,
  ScanLine,
  SwitchCamera,
} from 'lucide-react';
import { CameraPreference } from '../types/qr';
import { decodeQrFromImage } from '../utils/decodeImage';

type CameraStatus = 'idle' | 'requesting' | 'active' | 'paused' | 'error';

interface ScannerPanelProps {
  cameraPreference: CameraPreference;
  continuousScan: boolean;
  isLandscapeViewport: boolean;
  controlRotation: 0 | 90 | -90 | 180;
  onScanSuccess: (data: string, source: 'camera' | 'image') => void;
  onCameraPreferenceChange: (pref: CameraPreference) => void;
  onDevicesDetected: (devices: MediaDeviceInfo[]) => void;
  resumeSignal: number;
  pausedAfterScan: boolean;
  onResumeRequest: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

export function ScannerPanel({
  cameraPreference,
  continuousScan,
  isLandscapeViewport,
  controlRotation,
  onScanSuccess,
  onCameraPreferenceChange,
  onDevicesDetected,
  resumeSignal,
  pausedAfterScan,
  onResumeRequest,
  fileInputRef,
}: ScannerPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ value: string; time: number }>({ value: '', time: 0 });
  const isMountedRef = useRef(true);
  const didAutoStartRef = useRef(false);
  const onScanSuccessRef = useRef(onScanSuccess);
  const continuousScanRef = useRef(continuousScan);
  const pausedAfterScanRef = useRef(pausedAfterScan);

  const [status, setStatus] = useState<CameraStatus>('requesting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scanHint, setScanHint] = useState<string | null>(null);
  const [imageFeedback, setImageFeedback] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isDecodingImage, setIsDecodingImage] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [canSwitchCamera, setCanSwitchCamera] = useState(true);

  useEffect(() => {
    onScanSuccessRef.current = onScanSuccess;
  }, [onScanSuccess]);

  useEffect(() => {
    continuousScanRef.current = continuousScan;
  }, [continuousScan]);

  useEffect(() => {
    pausedAfterScanRef.current = pausedAfterScan;
  }, [pausedAfterScan]);

  const stopRaf = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopStream = useCallback(() => {
    stopRaf();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchSupported(false);
    setTorchOn(false);
  }, [stopRaf]);

  const scanFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video || !canvas || !streamRef.current) return;

    if (!pausedAfterScanRef.current && video.readyState >= video.HAVE_ENOUGH_DATA) {
      const vw = video.videoWidth;
      const vh = video.videoHeight;

      if (vw > 0 && vh > 0) {
        const maxSide = 720;
        const scale = Math.max(vw, vh) > maxSide ? maxSide / Math.max(vw, vh) : 1;
        const cw = Math.round(vw * scale);
        const ch = Math.round(vh * scale);

        if (canvas.width !== cw || canvas.height !== ch) {
          canvas.width = cw;
          canvas.height = ch;
        }

        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, cw, ch);
          const imageData = ctx.getImageData(0, 0, cw, ch);
          const result = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'dontInvert',
          });

          if (result && result.data) {
            const now = Date.now();
            const isDuplicate =
              result.data === lastScanRef.current.value &&
              now - lastScanRef.current.time < 2200;

            if (!isDuplicate) {
              lastScanRef.current = { value: result.data, time: now };
              setScanHint(null);
              onScanSuccessRef.current(result.data, 'camera');
              if (!continuousScanRef.current) {
                setStatus('paused');
                return;
              }
            }
          }
        }
      }
    }

    rafRef.current = requestAnimationFrame(scanFrame);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = all.filter((d) => d.kind === 'videoinput');
      onDevicesDetected(videoInputs);
      if (videoInputs.length > 0) {
        setCanSwitchCamera(videoInputs.length > 1);
      }
    } catch {
      // Ignore enumeration errors
    }
  }, [onDevicesDetected]);

  const startCamera = useCallback(
    async (prefOverride?: CameraPreference) => {
      const pref = prefOverride ?? cameraPreference;
      setErrorMessage(null);
      setImageFeedback(null);
      setScanHint(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('error');
        setErrorMessage(
          'Tu navegador no permite acceder a la cámara. Usa el botón "Subir imagen" abajo.',
        );
        return;
      }

      stopStream();
      setStatus('requesting');

      const videoConstraints: MediaTrackConstraints =
        pref === 'environment' || pref === 'user'
          ? { facingMode: { ideal: pref }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { deviceId: { exact: pref }, width: { ideal: 1280 }, height: { ideal: 720 } };

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        if (!isMountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.setAttribute('playsinline', 'true');
          await video.play();
        }

        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === 'function') {
          const capabilities = track.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
          };
          setTorchSupported(Boolean(capabilities.torch));
        } else {
          setTorchSupported(false);
        }

        setTorchOn(false);
        setStatus('active');
        pausedAfterScanRef.current = false;
        void refreshDevices();
        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        const domErr = err as DOMException;
        if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
          setErrorMessage(
            'Permiso de cámara denegado. Habilítalo en tu navegador o usa "Subir imagen" abajo.',
          );
        } else if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
          setErrorMessage(
            'No se encontró una cámara disponible. Puedes usar "Subir imagen" abajo.',
          );
        } else if (
          domErr?.name === 'OverconstrainedError' &&
          pref !== 'environment' &&
          pref !== 'user'
        ) {
          onCameraPreferenceChange('environment');
          await startCamera('environment');
          return;
        } else {
          setErrorMessage(
            'No se pudo activar la cámara automáticamente. Pulsa el botón de escaneo para reintentar.',
          );
        }
        setStatus('error');
      }
    },
    [cameraPreference, onCameraPreferenceChange, refreshDevices, scanFrame, stopStream],
  );

  // Auto-activate camera on app open
  useEffect(() => {
    if (didAutoStartRef.current) return;
    didAutoStartRef.current = true;
    void startCamera();
  }, [startCamera]);

  // Manual high-resolution capture scan triggered by the big scan button
  const handleManualScanClick = () => {
    if (status === 'paused') {
      setScanHint(null);
      onResumeRequest();
      return;
    }

    if (status !== 'active') {
      void startCamera();
      return;
    }

    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < video.HAVE_ENOUGH_DATA) {
      setScanHint('Espera un instante a que la imagen esté lista.');
      return;
    }

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (vw === 0 || vh === 0) return;

    canvas.width = vw;
    canvas.height = vh;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, vw, vh);
    const imageData = ctx.getImageData(0, 0, vw, vh);
    const result = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: 'attemptBoth',
    });

    if (result && result.data) {
      lastScanRef.current = { value: result.data, time: Date.now() };
      setScanHint(null);
      onScanSuccessRef.current(result.data, 'camera');
      if (!continuousScanRef.current) {
        stopRaf();
        setStatus('paused');
      }
    } else {
      setScanHint('No se detectó ningún código QR. Acércalo o céntralo en el recuadro.');
      window.setTimeout(() => setScanHint(null), 2600);
    }
  };

  // Resume scanning loop when user clicks "Escanear otro"
  useEffect(() => {
    if (resumeSignal === 0) return;
    setScanHint(null);
    if (streamRef.current) {
      lastScanRef.current = { value: '', time: 0 };
      pausedAfterScanRef.current = false;
      setStatus('active');
      stopRaf();
      rafRef.current = requestAnimationFrame(scanFrame);
    } else {
      void startCamera();
    }
  }, [resumeSignal, scanFrame, startCamera, stopRaf]);

  // Restart camera seamlessly if user changes preferred camera while active
  const prevPrefRef = useRef(cameraPreference);
  useEffect(() => {
    if (prevPrefRef.current === cameraPreference) return;
    prevPrefRef.current = cameraPreference;
    if (streamRef.current && (status === 'active' || status === 'paused')) {
      void startCamera(cameraPreference);
    }
  }, [cameraPreference, startCamera, status]);

  // Sync paused state when parent pauses after scan
  useEffect(() => {
    if (pausedAfterScan && status === 'active') {
      stopRaf();
      setStatus('paused');
    }
  }, [pausedAfterScan, status, stopRaf]);

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopStream();
    };
  }, [stopStream]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleSwitchCamera = () => {
    const next: CameraPreference = cameraPreference === 'user' ? 'environment' : 'user';
    onCameraPreferenceChange(next);
  };

  const processImageFile = useCallback(async (file: File | Blob) => {
    setImageFeedback(null);
    setScanHint(null);
    if (!file.type.startsWith('image/')) {
      setImageFeedback('Selecciona una imagen válida (PNG, JPG o WebP).');
      return;
    }

    setIsDecodingImage(true);
    try {
      const decoded = await decodeQrFromImage(file);
      if (decoded) {
        onScanSuccessRef.current(decoded, 'image');
      } else {
        setImageFeedback('No se detectó ningún código QR legible en esa imagen.');
      }
    } catch {
      setImageFeedback('Ocurrió un error al leer la imagen. Prueba con otra foto.');
    } finally {
      setIsDecodingImage(false);
    }
  }, []);

  // Global clipboard paste listener for QR screenshots
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            event.preventDefault();
            void processImageFile(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [processImageFile]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processImageFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processImageFile(file);
    }
  };

  const isLive = status === 'active' || status === 'paused';

  return (
    <section
      aria-label="Visor de escaneo QR"
      className="flex flex-col gap-4 w-full"
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragging) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDrop={handleDrop}
    >
      {/* Hidden image input controlled from bottom bar */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Camera Viewfinder */}
      <div
        className={`relative w-full overflow-hidden rounded-3xl border transition-colors ${
          isLandscapeViewport
            ? 'aspect-[16/9] max-h-[58vh]'
            : 'aspect-[4/4] sm:aspect-[16/10]'
        } ${
          isDragging
            ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
            : isLive
              ? 'border-slate-800 bg-slate-950'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141922]'
        }`}
      >
        <video
          ref={videoRef}
          muted
          playsInline
          className={`h-full w-full object-cover transition-opacity duration-200 ${
            isLive ? 'opacity-100' : 'opacity-0 pointer-events-none'
          } ${cameraPreference === 'user' ? 'scale-x-[-1]' : ''}`}
        />
        <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

        {/* Live viewfinder overlay */}
        {isLive && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8">
            <div className="relative h-56 w-56 sm:h-64 sm:w-64 max-w-[78%] max-h-[78%] overflow-hidden">
              <span className="absolute left-0 top-0 h-9 w-9 border-l-3 border-t-3 border-white/95 rounded-tl-xl" />
              <span className="absolute right-0 top-0 h-9 w-9 border-r-3 border-t-3 border-white/95 rounded-tr-xl" />
              <span className="absolute bottom-0 left-0 h-9 w-9 border-b-3 border-l-3 border-white/95 rounded-bl-xl" />
              <span className="absolute bottom-0 right-0 h-9 w-9 border-b-3 border-r-3 border-white/95 rounded-br-xl" />

              {status === 'active' && (
                <div className="animate-scan-sweep absolute inset-x-2 top-1/2 h-0.5 bg-gradient-to-r from-transparent via-blue-400 to-transparent" />
              )}
            </div>
          </div>
        )}

        {/* Scrim + floating hardware controls while live */}
        {isLive && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/70 via-black/25 to-transparent p-4">
            <p className="text-xs sm:text-sm font-medium text-white/95">
              {status === 'paused'
                ? 'Código detectado'
                : isDecodingImage
                  ? 'Analizando imagen…'
                  : 'Apunta hacia el código QR'}
            </p>
            <div className="pointer-events-auto flex items-center gap-2">
              {torchSupported && (
                <button
                  type="button"
                  onClick={() => void handleToggleTorch()}
                  aria-label={torchOn ? 'Apagar linterna' : 'Encender linterna'}
                  style={{ transform: `rotate(${controlRotation}deg)` }}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-black/50 text-white backdrop-blur-sm transition-transform duration-200 hover:bg-black/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  {torchOn ? <FlashlightOff className="h-5 w-5" /> : <Flashlight className="h-5 w-5" />}
                </button>
              )}
              {canSwitchCamera && (
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  aria-label="Cambiar cámara"
                  style={{ transform: `rotate(${controlRotation}deg)` }}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-black/50 text-white backdrop-blur-sm transition-transform duration-200 hover:bg-black/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <SwitchCamera className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Dragging or non-live placeholder */}
        {(!isLive || isDragging) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center bg-white/95 dark:bg-[#141922]/95">
            {isDragging ? (
              <>
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                  <ImageUp className="h-7 w-7" />
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Suelta la imagen aquí
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Leeremos el código QR al instante
                </p>
              </>
            ) : status === 'error' ? (
              <>
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
                  <CameraOff className="h-7 w-7" />
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Cámara no disponible
                </h2>
                <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {errorMessage}
                </p>
              </>
            ) : (
              <>
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <Camera className="h-7 w-7 animate-pulse" />
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Activando cámara…
                </h2>
                <p className="mt-1 max-w-xs text-sm text-slate-600 dark:text-slate-400">
                  Acepta el permiso en tu navegador si te lo solicita.
                </p>
              </>
            )}
          </div>
        )}
      </div>

      {/* Large Prominent Scan Button Below Camera */}
      <button
        type="button"
        onClick={handleManualScanClick}
        disabled={status === 'requesting'}
        className="flex min-h-[60px] w-full items-center justify-center gap-2.5 rounded-2xl bg-blue-600 px-6 py-4 text-base font-semibold text-white shadow-sm transition-all hover:bg-blue-700 active:scale-[0.99] disabled:opacity-60 whitespace-nowrap"
      >
        {status === 'paused' ? (
          <>
            <RotateCcw className="h-5 w-5" />
            Escanear otro código
          </>
        ) : status === 'active' ? (
          <>
            <ScanLine className="h-5 w-5" />
            Escanear
          </>
        ) : status === 'requesting' ? (
          <>
            <Camera className="h-5 w-5" />
            Iniciando cámara…
          </>
        ) : (
          <>
            <Camera className="h-5 w-5" />
            Activar cámara y escanear
          </>
        )}
      </button>

      {/* Brief subtle feedback below button */}
      {(scanHint || imageFeedback || isDecodingImage) && (
        <p
          role="status"
          className={`text-center text-sm ${
            imageFeedback
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          {isDecodingImage ? 'Leyendo código QR de la imagen…' : imageFeedback || scanHint}
        </p>
      )}
    </section>
  );
}
