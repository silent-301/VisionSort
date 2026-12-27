import { useMemo, useState } from 'react';
import { ArrowUpRight, Clock, Search, Trash2, X } from 'lucide-react';
import { CATEGORIES, CATEGORY_LABELS } from '../types';
import type { Category, HistoryEntry } from '../types';
import { formatFileSize, formatRelativeDate } from '../utils/fileUtils';

interface HistoryViewProps {
  entries: HistoryEntry[];
  onOpenEntry: (entry: HistoryEntry) => void;
  onDeleteEntry: (id: string) => void;
  onDeleteAll: () => void;
  onGoAnalyze: () => void;
}

type FilterOption = 'All' | Category;

export function HistoryView({
  entries,
  onOpenEntry,
  onDeleteEntry,
  onDeleteAll,
  onGoAnalyze,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterOption>('All');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (filter !== 'All' && entry.result.category !== filter) return false;
      if (!q) return true;
      return (
        entry.fileName.toLowerCase().includes(q) ||
        entry.result.subject.toLowerCase().includes(q) ||
        entry.result.description.toLowerCase().includes(q) ||
        entry.result.tags.some((t) => t.toLowerCase().includes(q)) ||
        CATEGORY_LABELS[entry.result.category].toLowerCase().includes(q)
      );
    });
  }, [entries, filter, query]);

  const countsByCat = useMemo(() => {
    const map: Record<Category, number> = {
      Pets: 0,
      Birds: 0,
      Ocean_Animals: 0,
      Other: 0,
    };
    for (const e of entries) {
      map[e.result.category] += 1;
    }
    return map;
  }, [entries]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">
            History
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Recent classifications saved locally in this browser. Search, filter by category, reopen results, or clear everything at any time.
          </p>
        </div>

        {entries.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <span className="text-xs text-slate-600 dark:text-slate-400">Delete all {entries.length} entries?</span>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteAll();
                    setConfirmClear(false);
                  }}
                  className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-rose-700 whitespace-nowrap shrink-0"
                >
                  Confirm delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-rose-400/70 hover:text-rose-600 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:border-rose-500/50 dark:hover:text-rose-400"
              >
                <Trash2 className="h-4 w-4" />
                Delete all
              </button>
            )}
          </div>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="glass-panel-subtle flex min-h-[300px] flex-col items-center justify-center rounded-2xl p-10 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-200/70 text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
            <Clock className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-medium text-slate-900 dark:text-slate-100">
            No history yet
          </h2>
          <p className="mt-1.5 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            Images you analyze or classify in Tools will be stored privately in your browser here.
          </p>
          <button
            type="button"
            onClick={onGoAnalyze}
            className="accent-gradient mt-6 rounded-lg px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-opacity hover:opacity-95"
          >
            Analyze your first image
          </button>
        </div>
      ) : (
        <>
          <div className="glass-panel flex flex-col gap-4 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search subject, filename, description, or tag..."
                aria-label="Search history"
                className="w-full rounded-xl border border-slate-300 bg-white/80 py-2 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-100"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div
              className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-900/70"
              role="tablist"
              aria-label="Filter history by category"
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
                All <span className="font-mono-tabular ml-1 opacity-70">{entries.length}</span>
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
                  <span className="font-mono-tabular ml-1 opacity-70">{countsByCat[cat]}</span>
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="glass-panel-subtle rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No saved results match your search and filter.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filtered.map((entry) => (
                <article
                  key={entry.id}
                  className="glass-panel flex flex-col gap-4 rounded-2xl p-4 sm:flex-row sm:items-start transition-colors hover:border-violet-400/50 dark:hover:border-cyan-400/40"
                >
                  <button
                    type="button"
                    onClick={() => onOpenEntry(entry)}
                    className="h-24 w-28 shrink-0 overflow-hidden rounded-xl bg-slate-200/70 dark:bg-slate-900"
                    aria-label={`Open ${entry.result.subject}`}
                  >
                    <img
                      src={entry.thumbnailDataUrl}
                      alt={entry.fileName}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </button>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-violet-600 dark:text-cyan-400">
                        {CATEGORY_LABELS[entry.result.category]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{entry.result.confidence}% est.</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{formatRelativeDate(entry.analyzedAt)}</span>
                    </div>

                    <h3 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                      {entry.result.subject}
                    </h3>

                    <p className="line-clamp-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {entry.result.description}
                    </p>

                    <div className="flex items-center justify-between gap-2 pt-1.5">
                      <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {entry.fileName} · <span className="font-mono-tabular">{formatFileSize(entry.fileSizeBytes)}</span>
                      </span>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenEntry(entry)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Open
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteEntry(entry.id)}
                          aria-label={`Delete ${entry.fileName} from history`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
