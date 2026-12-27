import { useRef, useState } from 'react';
import type { DragEvent } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  FolderArchive,
  Play,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { CATEGORIES, CATEGORY_LABELS } from '../types';
import type { AppSettings, BatchItem, Category, HistoryEntry } from '../types';
import { analyzeImageApi, generateCopyApi } from '../utils/api';
import {
  copyTextToClipboard,
  createThumbnailDataUrl,
  downloadSortedZip,
  exportBatchCsv,
  exportBatchJson,
  extractBase64,
  formatFileSize,
  generateId,
  readFileAsDataUrl,
  validateImageFile,
} from '../utils/fileUtils';

interface ToolsViewProps {
  settings: AppSettings;
  onSaveHistory: (entry: HistoryEntry) => void;
}

type FilterOption = 'All' | Category;

export function ToolsView({ settings, onSaveHistory }: ToolsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<BatchItem[]>([]);
  const [filter, setFilter] = useState<FilterOption>('All');
  const [dragActive, setDragActive] = useState(false);
  const [running, setRunning] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyLoadingId, setCopyLoadingId] = useState<string | null>(null);

  const addFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    setGlobalError(null);
    const added: BatchItem[] = [];
    const errors: string[] = [];

    for (const file of incoming) {
      const validationError = validateImageFile(file);
      if (validationError) {
        errors.push(validationError);
        continue;
      }
      try {
        const previewUrl = await readFileAsDataUrl(file);
        added.push({
          id: generateId(),
          file,
          name: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          previewUrl,
          status: 'queued',
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Could not read "${file.name}".`);
      }
    }

    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
    }
    if (errors.length > 0) {
      setGlobalError(errors[0]);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files) {
      void addFiles(e.dataTransfer.files);
    }
  };

  const classifySingleItem = async (item: BatchItem) => {
    setItems((prev) =>
      prev.map((row) => (row.id === item.id ? { ...row, status: 'analyzing', error: undefined } : row))
    );

    try {
      const result = await analyzeImageApi({
        imageBase64: extractBase64(item.previewUrl),
        mimeType: item.mimeType,
        settings,
      });
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, status: 'done', result, error: undefined } : row))
      );

      const thumbnail = await createThumbnailDataUrl(item.file);
      onSaveHistory({
        id: generateId(),
        fileName: item.name,
        mimeType: item.mimeType,
        fileSizeBytes: item.sizeBytes,
        thumbnailDataUrl: thumbnail,
        analyzedAt: new Date().toISOString(),
        language: settings.language,
        descriptionLength: settings.descriptionLength,
        thresholdApplied: settings.confidenceThreshold,
        result,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Classification failed.';
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, status: 'error', error: msg } : row))
      );
    }
  };

  const handleClassifyAll = async () => {
    const pending = items.filter((i) => i.status === 'queued' || i.status === 'error');
    if (pending.length === 0) return;

    setRunning(true);
    setGlobalError(null);

    // Run sequentially with small batches of 2 to keep responsiveness high
    for (let i = 0; i < pending.length; i += 2) {
      const slice = pending.slice(i, i + 2);
      await Promise.all(slice.map((item) => classifySingleItem(item)));
    }
    setRunning(false);
  };

  const handleGenerateCopy = async (item: BatchItem) => {
    if (!item.result) return;
    setCopyLoadingId(item.id);
    setGlobalError(null);
    try {
      const copy = await generateCopyApi({
        imageBase64: extractBase64(item.previewUrl),
        mimeType: item.mimeType,
        language: settings.language,
        description: item.result.description,
      });
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id && row.result
            ? { ...row, result: { ...row.result, altText: copy.altText, caption: copy.caption } }
            : row
        )
      );
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Could not generate alt text and caption.');
    } finally {
      setCopyLoadingId(null);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    }
  };

  const handleZipDownload = async () => {
    setZipping(true);
    setGlobalError(null);
    try {
      await downloadSortedZip(items);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Could not create sorted ZIP archive.');
    } finally {
      setZipping(false);
    }
  };

  const handleRemove = (id: string) => {
    setItems((prev) => prev.filter((row) => row.id !== id));
  };

  const completedItems = items.filter((i) => i.status === 'done' && i.result);
  const pendingCount = items.filter((i) => i.status === 'queued' || i.status === 'error').length;

  const countsByCategory: Record<Category, number> = {
    Pets: 0,
    Birds: 0,
    Ocean_Animals: 0,
    Other: 0,
  };
  for (const item of completedItems) {
    countsByCategory[item.result!.category] += 1;
  }

  const visibleItems = items.filter((item) => {
    if (filter === 'All') return true;
    return item.status === 'done' && item.result?.category === filter;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">
            Batch tools
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Classify multiple images at once, generate alt text and captions, export CSV or JSON, and download a ZIP sorted into category folders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={running}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Upload className="h-4 w-4" />
            Add images
          </button>
          <button
            type="button"
            onClick={() => void handleClassifyAll()}
            disabled={running || pendingCount === 0}
            className="accent-gradient inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white shadow-sm transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4" />
            {running ? 'Classifying...' : `Classify all${pendingCount > 0 ? ` (${pendingCount})` : ''}`}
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

      {/* Export bar & category filters */}
      {items.length > 0 && (
        <div className="glass-panel flex flex-col gap-4 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-900/70"
            role="tablist"
            aria-label="Filter batch results by category"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'All'}
              onClick={() => setFilter('All')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filter === 'All'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-50'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              All <span className="font-mono-tabular ml-1 opacity-70">{items.length}</span>
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={filter === cat}
                onClick={() => setFilter(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  filter === cat
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {CATEGORY_LABELS[cat]}{' '}
                <span className="font-mono-tabular ml-1 opacity-70">{countsByCategory[cat]}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportBatchCsv(items)}
              disabled={completedItems.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => exportBatchJson(items)}
              disabled={completedItems.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileJson className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => void handleZipDownload()}
              disabled={completedItems.length === 0 || zipping}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FolderArchive className="h-3.5 w-3.5" />
              {zipping ? 'Building ZIP...' : 'Download sorted ZIP'}
            </button>
            <button
              type="button"
              onClick={() => setItems([])}
              disabled={running}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-rose-600 disabled:opacity-45 whitespace-nowrap shrink-0 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
            >
              Clear queue
            </button>
          </div>
        </div>
      )}

      {globalError && (
        <div
          className="glass-panel flex items-start gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-sm text-rose-800 dark:text-rose-200"
          role="alert"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{globalError}</span>
        </div>
      )}

      {items.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`glass-panel flex min-h-[300px] flex-col items-center justify-center rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
            dragActive
              ? 'border-violet-500 bg-violet-500/10'
              : 'border-slate-300/90 hover:border-violet-400/70 dark:border-slate-700/80 dark:hover:border-cyan-400/60'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-200/80 text-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
            <Download className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-medium text-slate-900 dark:text-slate-100">
            Drop a batch of images to sort
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Add JPG, PNG, or WEBP files up to 10 MB each. Classify them together, then export CSV, JSON, or a ZIP organized by category folder.
          </p>
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="glass-panel-subtle rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No classified images match the {CATEGORY_LABELS[filter as Category]} filter yet.
        </div>
      ) : (
        <div className="space-y-3">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              className="glass-panel flex flex-col gap-4 rounded-2xl p-4 sm:flex-row sm:items-start"
            >
              <div className="h-24 w-28 shrink-0 overflow-hidden rounded-xl bg-slate-200/70 dark:bg-slate-900">
                <img
                  src={item.previewUrl}
                  alt={item.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="truncate max-w-[240px] font-medium text-slate-700 dark:text-slate-300">
                        {item.name}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{formatFileSize(item.sizeBytes)}</span>
                      {item.status === 'done' && item.result && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-violet-600 dark:text-cyan-400">
                            {CATEGORY_LABELS[item.result.category]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{item.result.confidence}% est.</span>
                        </>
                      )}
                      {item.status === 'queued' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Queued</span>
                        </>
                      )}
                      {item.status === 'analyzing' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-violet-600 dark:text-cyan-400">Analyzing...</span>
                        </>
                      )}
                    </div>

                    {item.status === 'done' && item.result && (
                      <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                        {item.result.subject}
                      </h3>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.status === 'error' && (
                      <button
                        type="button"
                        onClick={() => void classifySingleItem(item)}
                        disabled={running}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Retry
                      </button>
                    )}
                    {item.status === 'done' && item.result && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleCopy(`desc-${item.id}`, item.result!.description)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          {copiedKey === `desc-${item.id}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedKey === `desc-${item.id}` ? 'Copied' : 'Copy desc'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleGenerateCopy(item)}
                          disabled={copyLoadingId === item.id}
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          {copyLoadingId === item.id ? 'Generating...' : 'Alt & caption'}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemove(item.id)}
                      aria-label={`Remove ${item.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {item.status === 'analyzing' && (
                  <div className="space-y-2 pt-1">
                    <div className="skeleton h-4 w-48 rounded" />
                    <div className="skeleton h-3.5 w-full rounded" />
                  </div>
                )}

                {item.status === 'error' && item.error && (
                  <p className="text-xs text-rose-700 dark:text-rose-300">{item.error}</p>
                )}

                {item.status === 'done' && item.result && (
                  <>
                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {item.result.description}
                    </p>
                    {(item.result.altText || item.result.caption) && (
                      <div className="mt-2 space-y-2 border-t border-slate-200 pt-2.5 text-xs dark:border-slate-800/80">
                        {item.result.altText && (
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-slate-600 dark:text-slate-300">
                              <span className="font-medium text-slate-800 dark:text-slate-200">Alt text: </span>
                              {item.result.altText}
                            </p>
                            <button
                              type="button"
                              onClick={() => void handleCopy(`alt-${item.id}`, item.result!.altText!)}
                              className="font-medium text-violet-600 hover:underline shrink-0 dark:text-cyan-400"
                            >
                              {copiedKey === `alt-${item.id}` ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        )}
                        {item.result.caption && (
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-slate-600 dark:text-slate-300">
                              <span className="font-medium text-slate-800 dark:text-slate-200">Caption: </span>
                              {item.result.caption}
                            </p>
                            <button
                              type="button"
                              onClick={() => void handleCopy(`cap-${item.id}`, item.result!.caption!)}
                              className="font-medium text-violet-600 hover:underline shrink-0 dark:text-cyan-400"
                            >
                              {copiedKey === `cap-${item.id}` ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
