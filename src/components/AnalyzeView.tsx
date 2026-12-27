import { useCallback, useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import {
  AlertCircle,
  Camera,
  ClipboardPaste,
  Image as ImageIcon,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AnalysisResult, AppSettings, HistoryEntry } from '../types';
import { analyzeImageApi, generateCopyApi } from '../utils/api';
import {
  createThumbnailDataUrl,
  extractBase64,
  formatFileSize,
  generateId,
  readFileAsDataUrl,
  validateImageFile,
} from '../utils/fileUtils';
import { AnalysisResultCards } from './AnalysisResultCards';
import { CameraModal } from './CameraModal';

interface AnalyzeViewProps {
  settings: AppSettings;
  onSaveHistory: (entry: HistoryEntry) => void;
  restoredEntry: HistoryEntry | null;
  onClearRestored: () => void;
}

export function AnalyzeView({
  settings,
  onSaveHistory,
  restoredEntry,
  onClearRestored,
}: AnalyzeViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileMeta, setFileMeta] = useState<{ name: string; sizeBytes: number; mimeType: string } | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [generatingCopy, setGeneratingCopy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [appliedThreshold, setAppliedThreshold] = useState(settings.confidenceThreshold);

  useEffect(() => {
    if (!restoredEntry) return;
    setSelectedFile(null);
    setPreviewUrl(restoredEntry.thumbnailDataUrl);
    setFileMeta({
      name: restoredEntry.fileName,
      sizeBytes: restoredEntry.fileSizeBytes,
      mimeType: restoredEntry.mimeType,
    });
    setResult(restoredEntry.result);
    setAppliedThreshold(restoredEntry.thresholdApplied);
    setError(null);
    onClearRestored();
  }, [restoredEntry, onClearRestored]);

  const loadFile = useCallback(async (file: File) => {
    const validationError = validateImageFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setSelectedFile(file);
      setPreviewUrl(dataUrl);
      setFileMeta({ name: file.name, sizeBytes: file.size, mimeType: file.type });
      setResult(null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load image file.');
    }
  }, []);

  // Support Ctrl+V / Cmd+V image paste while Analyze view is mounted
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
            const pastedFile = new File([blob], `pasted-image.${ext}`, { type: blob.type });
            void loadFile(pastedFile);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadFile]);

  const handlePasteButton = async () => {
    setError(null);
    if (!navigator.clipboard || !navigator.clipboard.read) {
      setError('Press Ctrl+V (or Cmd+V on Mac) to paste an image directly onto the page.');
      return;
    }
    try {
      const clipItems = await navigator.clipboard.read();
      for (const clipItem of clipItems) {
        const imgType = clipItem.types.find((t) =>
          ['image/png', 'image/jpeg', 'image/webp'].includes(t)
        );
        if (imgType) {
          const blob = await clipItem.getType(imgType);
          const ext = imgType === 'image/png' ? 'png' : imgType === 'image/webp' ? 'webp' : 'jpg';
          const file = new File([blob], `clipboard-image.${ext}`, { type: imgType });
          await loadFile(file);
          return;
        }
      }
      setError('No JPG, PNG, or WEBP image was found in your clipboard.');
    } catch {
      setError('Clipboard read was blocked by your browser. Press Ctrl+V (or Cmd+V) to paste instead.');
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void loadFile(file);
    }
  };

  const handleAnalyze = async () => {
    if (!previewUrl || !fileMeta) return;
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const base64 = extractBase64(previewUrl);
      const data = await analyzeImageApi({
        imageBase64: base64,
        mimeType: fileMeta.mimeType,
        settings,
      });
      setResult(data);
      setAppliedThreshold(settings.confidenceThreshold);

      const thumbnail = selectedFile
        ? await createThumbnailDataUrl(selectedFile)
        : previewUrl;

      onSaveHistory({
        id: generateId(),
        fileName: fileMeta.name,
        mimeType: fileMeta.mimeType,
        fileSizeBytes: fileMeta.sizeBytes,
        thumbnailDataUrl: thumbnail,
        analyzedAt: new Date().toISOString(),
        language: settings.language,
        descriptionLength: settings.descriptionLength,
        thresholdApplied: settings.confidenceThreshold,
        result: data,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateCopy = async () => {
    if (!previewUrl || !fileMeta || !result) return;
    setGeneratingCopy(true);
    setError(null);
    try {
      const copy = await generateCopyApi({
        imageBase64: extractBase64(previewUrl),
        mimeType: fileMeta.mimeType,
        language: settings.language,
        description: result.description,
      });
      setResult({ ...result, altText: copy.altText, caption: copy.caption });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate alt text and caption.');
    } finally {
      setGeneratingCopy(false);
    }
  };

  const handleClear = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setFileMeta(null);
    setResult(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">
            Analyze an image
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Upload, paste, or capture a photo to sort it into Pets, Birds, Ocean Animals, or Other with structured visual notes.
          </p>
        </div>
        {settings.modelSource === 'mcp' && (
          <div className="text-xs text-slate-600 dark:text-slate-400">
            Mode: <span className="font-medium text-violet-600 dark:text-cyan-400">MCP / n8n webhook + Gemini description</span>
          </div>
        )}
        {settings.modelSource === 'custom_http' && (
          <div className="text-xs text-slate-600 dark:text-slate-400">
            Mode: <span className="font-medium text-violet-600 dark:text-cyan-400">Custom /predict model + Gemini description</span>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void loadFile(file);
        }}
      />

      <div className="grid gap-6 xl:grid-cols-12 items-start">
        {/* Upload & preview column */}
        <div className="xl:col-span-5 space-y-4">
          {!previewUrl ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`glass-panel group flex min-h-[320px] flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
                dragActive
                  ? 'border-violet-500 bg-violet-500/10'
                  : 'border-slate-300/90 hover:border-violet-400/70 dark:border-slate-700/80 dark:hover:border-cyan-400/60'
              }`}
              aria-label="Drop an image here or click to choose a file"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-200/80 text-slate-700 transition-transform duration-200 group-hover:scale-105 dark:bg-slate-800/80 dark:text-slate-200">
                <Upload className="h-5 w-5" />
              </div>
              <p className="mt-4 text-base font-medium text-slate-900 dark:text-slate-100">
                Drop an image here, or browse
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                JPG, PNG, or WEBP up to 10 MB · Paste with Ctrl+V / Cmd+V
              </p>

              <div
                className="mt-6 flex flex-wrap items-center justify-center gap-2.5"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="accent-gradient inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white shadow-sm transition-opacity hover:opacity-95 whitespace-nowrap shrink-0"
                >
                  <ImageIcon className="h-4 w-4" />
                  Choose file
                </button>
                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white/70 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Camera className="h-4 w-4" />
                  Camera
                </button>
                <button
                  type="button"
                  onClick={() => void handlePasteButton()}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white/70 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ClipboardPaste className="h-4 w-4" />
                  Paste
                </button>
              </div>
            </div>
          ) : (
            <div className="glass-panel overflow-hidden rounded-2xl">
              <div className="relative aspect-[4/3] w-full bg-slate-200/60 dark:bg-slate-900/70">
                <img
                  src={previewUrl}
                  alt={fileMeta?.name ?? 'Selected image preview'}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>

              <div className="space-y-4 border-t border-slate-200 p-5 dark:border-slate-800/80">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {fileMeta?.name}
                    </p>
                    <p className="font-mono-tabular mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {fileMeta ? `${fileMeta.mimeType.replace('image/', '').toUpperCase()} · ${formatFileSize(fileMeta.sizeBytes)}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleClear}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                    aria-label="Remove selected image"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleAnalyze()}
                    disabled={loading}
                    className="accent-gradient flex-1 min-w-[140px] rounded-lg px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
                  >
                    {loading ? 'Analyzing...' : result ? 'Analyze again' : 'Analyze image'}
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={loading}
                    className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    disabled={loading}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    aria-label="Capture another photo with camera"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div
              className="glass-panel flex items-start gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-sm text-rose-800 dark:text-rose-200"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div className="flex-1 space-y-2.5">
                <p>{error}</p>
                {previewUrl && (
                  <button
                    type="button"
                    onClick={() => void handleAnalyze()}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-800 transition-colors hover:bg-rose-500/15 dark:text-rose-200"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retry analysis
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Results column */}
        <div className="xl:col-span-7">
          {loading ? (
            <div className="space-y-4" aria-busy="true" aria-label="Analyzing image">
              <div className="glass-panel rounded-2xl p-6 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="skeleton h-3.5 w-32 rounded" />
                    <div className="skeleton h-7 w-2/3 rounded" />
                  </div>
                  <div className="space-y-2 w-20">
                    <div className="skeleton h-7 w-full rounded" />
                    <div className="skeleton h-3 w-full rounded" />
                  </div>
                </div>
                <div className="skeleton h-2 w-full rounded-full" />
              </div>

              <div className="glass-panel rounded-2xl p-6 space-y-2.5">
                <div className="skeleton h-4 w-24 rounded" />
                <div className="skeleton h-4 w-full rounded" />
                <div className="skeleton h-4 w-11/12 rounded" />
                <div className="skeleton h-4 w-3/4 rounded" />
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="glass-panel rounded-2xl p-6 space-y-3">
                  <div className="skeleton h-4 w-44 rounded" />
                  <div className="skeleton h-4 w-full rounded" />
                  <div className="skeleton h-4 w-5/6 rounded" />
                  <div className="skeleton h-4 w-4/5 rounded" />
                </div>
                <div className="glass-panel rounded-2xl p-6 space-y-3">
                  <div className="skeleton h-4 w-32 rounded" />
                  <div className="skeleton h-4 w-3/4 rounded" />
                  <div className="skeleton h-4 w-2/3 rounded" />
                </div>
              </div>
            </div>
          ) : result ? (
            <AnalysisResultCards
              result={result}
              thresholdApplied={appliedThreshold}
              onGenerateCopy={selectedFile || previewUrl ? () => void handleGenerateCopy() : undefined}
              generatingCopy={generatingCopy}
            />
          ) : (
            <div className="glass-panel-subtle flex min-h-[320px] flex-col items-center justify-center rounded-2xl p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-200/70 text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                <ImageIcon className="h-5 w-5" />
              </div>
              <h2 className="mt-4 text-base font-medium text-slate-900 dark:text-slate-100">
                Results will appear here
              </h2>
              <p className="mt-1.5 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                {previewUrl
                  ? 'Click "Analyze image" to classify the subject and view distinguishing features, colors, setting, and structured JSON.'
                  : 'Select an image on the left to inspect its category, model confidence estimate, visible traits, and description.'}
              </p>
            </div>
          )}
        </div>
      </div>

      <CameraModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => void loadFile(file)}
      />
    </div>
  );
}
