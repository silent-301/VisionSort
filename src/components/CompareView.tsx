import { useRef, useState } from 'react';
import type { DragEvent } from 'react';
import {
  AlertCircle,
  Columns2,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { CATEGORY_LABELS } from '../types';
import type { AppSettings, CompareInputImage, CompareResult } from '../types';
import { compareImagesApi } from '../utils/api';
import {
  formatFileSize,
  generateId,
  resizeImageForPayload,
  validateImageFile,
} from '../utils/fileUtils';

interface CompareViewProps {
  settings: AppSettings;
}

const MIN_IMAGES = 2;
const MAX_IMAGES = 6;

export function CompareView({ settings }: CompareViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [images, setImages] = useState<CompareInputImage[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompareResult | null>(null);

  const addFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    setError(null);
    const remainingSlots = MAX_IMAGES - images.length;
    if (remainingSlots <= 0) {
      setError(`You can compare up to ${MAX_IMAGES} images at a time. Remove one to add another.`);
      return;
    }

    const toProcess = incoming.slice(0, remainingSlots);
    const skippedCount = incoming.length - toProcess.length;

    const loaded: CompareInputImage[] = [];
    const errors: string[] = [];

    for (const file of toProcess) {
      const validationError = validateImageFile(file);
      if (validationError) {
        errors.push(validationError);
        continue;
      }
      try {
        const processed = await resizeImageForPayload(file, 1200, 0.84);
        loaded.push({
          id: generateId(),
          name: file.name,
          mimeType: processed.mimeType,
          sizeBytes: file.size,
          previewUrl: processed.previewUrl,
          base64: processed.base64,
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Could not read "${file.name}".`);
      }
    }

    if (loaded.length > 0) {
      setImages((prev) => [...prev, ...loaded]);
      setResult(null);
    }

    if (errors.length > 0) {
      setError(errors[0]);
    } else if (skippedCount > 0) {
      setError(`Added the first ${toProcess.length} image(s). Maximum is ${MAX_IMAGES} images.`);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files) {
      void addFiles(e.dataTransfer.files);
    }
  };

  const handleRemove = (id: string) => {
    setImages((prev) => prev.filter((img) => img.id !== id));
    setResult(null);
    setError(null);
  };

  const handleClearAll = () => {
    setImages([]);
    setResult(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleCompare = async () => {
    if (images.length < MIN_IMAGES) {
      setError(`Add at least ${MIN_IMAGES} images to compare.`);
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const data = await compareImagesApi({
        images: images.map((img) => ({
          name: img.name,
          mimeType: img.mimeType,
          imageBase64: img.base64,
        })),
        settings,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">
            Compare images
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Upload 2 to 6 images to inspect their categories and descriptions side by side, plus a table of similarities and differences.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {images.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-4 w-4" />
              Clear all
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCompare()}
            disabled={loading || images.length < MIN_IMAGES}
            className="accent-gradient inline-flex items-center gap-2 rounded-lg px-5 py-2 text-sm font-medium text-white shadow-sm transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Columns2 className="h-4 w-4" />
            {loading ? 'Comparing...' : `Compare (${images.length}/${MAX_IMAGES})`}
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            void addFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Upload tray */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`glass-panel rounded-2xl p-5 transition-colors ${
          dragActive ? 'ring-2 ring-violet-500/70' : ''
        }`}
      >
        {images.length === 0 ? (
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className="flex min-h-[210px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300/90 p-8 text-center transition-colors hover:border-violet-400/70 dark:border-slate-700/80 dark:hover:border-cyan-400/60"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-200/80 text-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
              <Plus className="h-5 w-5" />
            </div>
            <p className="mt-3 text-base font-medium text-slate-900 dark:text-slate-100">
              Add 2 to 6 images to compare
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Drag and drop multiple files, or click to select · JPG, PNG, WEBP up to 10 MB each
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {images.map((img, idx) => (
              <div
                key={img.id}
                className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="aspect-[4/3] w-full overflow-hidden">
                  <img
                    src={img.previewUrl}
                    alt={img.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(img.id)}
                  aria-label={`Remove ${img.name}`}
                  className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950/70 text-white transition-colors hover:bg-rose-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                <div className="px-2.5 py-2">
                  <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <span className="font-mono-tabular">#{idx + 1}</span>
                    <span className="font-mono-tabular">{formatFileSize(img.sizeBytes)}</span>
                  </div>
                  <p className="mt-0.5 truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                    {img.name}
                  </p>
                </div>
              </div>
            ))}

            {images.length < MAX_IMAGES && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex aspect-[4/3] min-h-[120px] flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 text-xs font-medium text-slate-600 transition-colors hover:border-violet-400 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:border-cyan-400/70 dark:hover:text-slate-100"
              >
                <Plus className="h-4 w-4" />
                Add image
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div
          className="glass-panel flex items-start gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-sm text-rose-800 dark:text-rose-200"
          role="alert"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <div className="flex-1 flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            {images.length >= MIN_IMAGES && (
              <button
                type="button"
                onClick={() => void handleCompare()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-medium hover:bg-rose-500/15"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry
              </button>
            )}
          </div>
        </div>
      )}

      {/* Loading skeletons */}
      {loading && (
        <div className="space-y-4" aria-busy="true" aria-label="Comparing images">
          <div className="glass-panel rounded-2xl p-6 space-y-2">
            <div className="skeleton h-4 w-32 rounded" />
            <div className="skeleton h-4 w-full rounded" />
            <div className="skeleton h-4 w-2/3 rounded" />
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {images.map((img) => (
              <div key={img.id} className="glass-panel rounded-2xl p-5 space-y-3">
                <div className="skeleton aspect-[4/3] w-full rounded-xl" />
                <div className="skeleton h-4 w-28 rounded" />
                <div className="skeleton h-5 w-2/3 rounded" />
                <div className="skeleton h-3.5 w-full rounded" />
                <div className="skeleton h-3.5 w-5/6 rounded" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Results */}
      {result && !loading && (
        <div className="space-y-6 animate-fade-up">
          {result.summary && (
            <div className="glass-panel rounded-2xl p-6">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Overview</h2>
              <p className="mt-2 max-w-4xl text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
                {result.summary}
              </p>
            </div>
          )}

          {/* Side-by-side image cards */}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {result.items.map((item) => {
              const sourceImg = images[item.index];
              return (
                <article key={item.index} className="glass-panel flex flex-col overflow-hidden rounded-2xl">
                  {sourceImg && (
                    <div className="aspect-[4/3] w-full bg-slate-200/70 dark:bg-slate-900">
                      <img
                        src={sourceImg.previewUrl}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        #{item.index + 1} · {CATEGORY_LABELS[item.category]}
                      </span>
                      <span className="font-mono-tabular">
                        {item.confidence}% est.
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-slate-50">
                      {item.subject}
                    </h3>
                    {item.belowThreshold && (
                      <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                        Filed as Other (originally {CATEGORY_LABELS[item.rawCategory]})
                      </p>
                    )}
                    <p className="mt-2.5 flex-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {item.description}
                    </p>
                    <div className="mt-4 border-t border-slate-200 pt-3 text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
                      <span>Setting: {item.setting}</span>
                      {item.colors.length > 0 && (
                        <>
                          <span className="mx-2" aria-hidden="true">·</span>
                          <span>Colors: {item.colors.join(', ')}</span>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Similarities */}
          <div className="glass-panel rounded-2xl p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Similarities</h2>
            {result.similarities.length > 0 ? (
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800/80">
                {result.similarities.map((row, idx) => (
                  <div
                    key={`${row.aspect}-${idx}`}
                    className="grid gap-1 py-3 sm:grid-cols-[200px_1fr] sm:gap-4"
                  >
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {row.aspect}
                    </span>
                    <span className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {row.detail}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                No notable shared visual traits were detected across all images.
              </p>
            )}
          </div>

          {/* Differences table */}
          <div className="glass-panel overflow-hidden rounded-2xl">
            <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800/80">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Differences</h2>
            </div>
            {result.differences.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100/70 dark:border-slate-800/80 dark:bg-slate-900/60">
                      <th className="px-6 py-3 font-medium text-slate-700 dark:text-slate-300 w-44">
                        Aspect
                      </th>
                      {result.items.map((item) => (
                        <th
                          key={item.index}
                          className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100"
                        >
                          <span className="font-mono-tabular mr-1.5 text-xs text-slate-500 dark:text-slate-400">
                            #{item.index + 1}
                          </span>
                          <span className="truncate max-w-[180px] inline-block align-bottom">
                            {item.subject}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                    {result.differences.map((row, rIdx) => (
                      <tr
                        key={`${row.aspect}-${rIdx}`}
                        className="transition-colors hover:bg-slate-100/50 dark:hover:bg-slate-800/30"
                      >
                        <td className="px-6 py-3.5 font-medium text-slate-900 dark:text-slate-100 align-top">
                          {row.aspect}
                        </td>
                        {row.values.map((val, cIdx) => (
                          <td
                            key={cIdx}
                            className="px-4 py-3.5 text-slate-700 dark:text-slate-300 align-top"
                          >
                            {val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
                No distinct differences were listed.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
