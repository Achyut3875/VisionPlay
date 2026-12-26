import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Compass,
  Crosshair,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { renderPaperSketchPreview, SAMPLE_LEVELS } from '../engine/samples';
import { soundFX } from '../engine/sound';
import type { LevelData, ModePreference } from '../engine/types';
import { analyzeSketchWithApi } from '../vision/localSketchAnalyzer';

interface ScannerModalProps {
  open: boolean;
  modePreference: ModePreference;
  onClose: () => void;
  onLevelReady: (level: LevelData) => void;
}

const SCAN_STAGES = [
  'Scanning paper ink contours...',
  'Detecting platforms, hazards & coins...',
  'Checking for weapon / blaster silhouettes...',
  'Building 60fps playable arena...',
];

export const ScannerModal: React.FC<ScannerModalProps> = ({
  open,
  modePreference,
  onClose,
  onLevelReady,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [tab, setTab] = useState<'upload' | 'camera'>('upload');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [draggingFile, setDraggingFile] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [scanPreview, setScanPreview] = useState<string | null>(null);
  const [scanStageIdx, setScanStageIdx] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraReady(false);
  };

  // Sync native <dialog> showModal() / close()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setErrorMsg(null);
      setScanning(false);
      setScanPreview(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      stopCamera();
      dialog.close();
    }
  }, [open]);

  // Fallback click-outside dismissal for browsers without native closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      stopCamera();
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e) && !scanning) {
          dialog.close();
        }
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      return () => {
        dialog.removeEventListener('close', handleClose);
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, [onClose, scanning]);

  // Manage getUserMedia stream when Camera tab is active
  useEffect(() => {
    if (!open || tab !== 'camera' || scanning) {
      stopCamera();
      return;
    }

    let cancelled = false;
    setCameraError(null);
    setCameraReady(false);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is unavailable in this browser. Upload an image instead.');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setCameraError('Could not access camera. Check permissions or upload a sketch photo.');
        }
      });

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, tab, facingMode, scanning]);

  const runScanPipeline = async (
    dataUrl: string,
    mimeType: string,
    overrideSample?: LevelData
  ) => {
    stopCamera();
    setErrorMsg(null);
    setScanPreview(dataUrl);
    setScanning(true);
    setScanStageIdx(0);
    soundFX.playScanTick();

    const startTime = performance.now();
    const stageInterval = window.setInterval(() => {
      setScanStageIdx((prev) => {
        const next = Math.min(SCAN_STAGES.length - 1, prev + 1);
        if (next !== prev) soundFX.playScanTick();
        return next;
      });
    }, 480);

    try {
      const apiPromise = overrideSample
        ? Promise.resolve({
            ...structuredClone(overrideSample),
            previewDataUrl: dataUrl,
          })
        : analyzeSketchWithApi(dataUrl, mimeType, modePreference);

      const level = await apiPromise;

      // Guarantee crisp ~2-second scanning animation so user sees live detection feedback
      const elapsed = performance.now() - startTime;
      const remaining = Math.max(0, 1950 - elapsed);
      if (remaining > 0) {
        await new Promise((resolve) => setTimeout(resolve, remaining));
      }

      window.clearInterval(stageInterval);
      soundFX.playScanDone();
      setScanning(false);
      onLevelReady(level);
      dialogRef.current?.close();
    } catch (err) {
      window.clearInterval(stageInterval);
      setScanning(false);
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not scan sketch. Try another photo or sample.'
      );
    }
  };

  const handleFile = (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a PNG, JPG, or WebP sketch image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        runScanPipeline(reader.result, file.type || 'image/jpeg');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCameraCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    const maxW = 1024;
    const scale = Math.min(1, maxW / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    runScanPipeline(dataUrl, 'image/jpeg');
  };

  const handleDemoSampleScan = (sampleIndex: number) => {
    const sample = SAMPLE_LEVELS[sampleIndex] || SAMPLE_LEVELS[0];
    const preview = renderPaperSketchPreview(sample);
    runScanPipeline(preview, 'image/png', sample);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="scanner-dialog-title"
      {...({ closedby: scanning ? 'none' : 'any' } as Record<string, string>)}
      className="w-full overflow-hidden"
    >
      <div className="flex flex-col gap-3 p-4 sm:p-5">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 id="scanner-dialog-title" className="text-base font-bold text-white sm:text-lg">
              Scan or Upload Paper Sketch
            </h1>
            <p className="text-xs text-slate-400">
              Snap a drawing — VisionPlay detects platforms, hazards, coins, and blasters automatically.
            </p>
          </div>
          <button
            type="button"
            disabled={scanning}
            onClick={() => dialogRef.current?.close()}
            aria-label="Close sketch scanner"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 text-slate-300 transition hover:bg-slate-700 hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Source tabs */}
        {!scanning && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('upload')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'upload'
                  ? 'bg-sky-500 text-slate-950'
                  : 'border border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Upload Image
            </button>
            <button
              type="button"
              onClick={() => setTab('camera')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'camera'
                  ? 'bg-sky-500 text-slate-950'
                  : 'border border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              Live Camera
            </button>
            <div className="ml-auto flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => handleDemoSampleScan(0)}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Demo Platformer
              </button>
              <button
                type="button"
                onClick={() => handleDemoSampleScan(1)}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
              >
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                Demo Blaster
              </button>
              <button
                type="button"
                onClick={() => handleDemoSampleScan(2)}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1.5 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/20"
              >
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                Demo 360° 3D
              </button>
            </div>
          </div>
        )}

        {/* Frame with embedded compact Drawing Legend */}
        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950">
          {scanning && scanPreview ? (
            <>
              <img
                src={scanPreview}
                alt="Sketch being scanned"
                className="h-full w-full object-contain opacity-85"
              />
              {/* Animated laser scanline */}
              <div
                aria-hidden="true"
                className="animate-scan-sweep pointer-events-none absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-sky-400 to-transparent shadow-[0_0_18px_4px_rgba(56,189,248,0.85)]"
              />
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/45 p-4 text-center">
                <div className="rounded-xl border border-sky-400/40 bg-slate-900/90 px-4 py-3 shadow-xl backdrop-blur">
                  <div className="flex items-center justify-center gap-2 text-sm font-bold text-sky-300">
                    <span className="h-2.5 w-2.5 animate-ping rounded-full bg-sky-400" />
                    VisionPlay AI Scanning...
                  </div>
                  <p className="mt-1 text-xs text-slate-200">{SCAN_STAGES[scanStageIdx]}</p>
                </div>
              </div>
            </>
          ) : tab === 'camera' ? (
            <div className="relative flex h-full w-full items-center justify-center bg-slate-950">
              {cameraError ? (
                <div className="max-w-sm px-4 text-center text-xs text-rose-300">
                  <p>{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => setTab('upload')}
                    className="mt-3 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                  >
                    Switch to Image Upload
                  </button>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="h-full w-full object-cover"
                  />
                  {/* Corner alignment frame guides */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-4 rounded-lg border-2 border-dashed border-sky-400/50"
                  />
                  <div className="absolute right-3 top-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                      }
                      aria-label="Flip camera"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/80 text-white backdrop-blur hover:bg-slate-800"
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="absolute bottom-11 left-1/2 -translate-x-1/2">
                    <button
                      type="button"
                      disabled={!cameraReady}
                      onClick={handleCameraCapture}
                      className="inline-flex items-center gap-2 rounded-full bg-sky-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg transition hover:bg-sky-400 disabled:opacity-40"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      Snap &amp; Play
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDraggingFile(true);
              }}
              onDragLeave={() => setDraggingFile(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDraggingFile(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              className={`flex h-full w-full flex-col items-center justify-center gap-3 p-5 text-center transition ${
                draggingFile ? 'bg-sky-500/15' : 'bg-slate-950/90'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-700 bg-slate-900 text-sky-400">
                <Upload className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">
                  Drop a hand-drawn sketch photo here
                </p>
                <p className="mt-0.5 text-xs text-slate-400">
                  PNG, JPG, or phone camera snapshot · Draw a gun/blaster to auto-launch Shooter Mode
                </p>
              </div>
              <button
                type="button"
                autoFocus
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-400"
              >
                Choose Sketch Photo
              </button>
            </div>
          )}

          {/* Tiny visual drawing legend embedded inside the frame */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-slate-950/85 px-3 py-1.5 text-[11px] font-medium text-slate-200 backdrop-blur-sm">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-3.5 rounded-xs border border-slate-400 bg-slate-900" />
              Black: Platform
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" />
              Red: Hazard
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
              Blue/S: Spawn
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="text-emerald-400">★</span>
              Green: Goal
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-yellow-400" />
              Yellow: Coin
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              Gun → Shooter
            </span>
            <span className="inline-flex items-center gap-1 text-indigo-300">
              Maze → 360° 3D
            </span>
          </div>
        </div>

        {errorMsg && (
          <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {errorMsg}
          </p>
        )}
      </div>
    </dialog>
  );
};
