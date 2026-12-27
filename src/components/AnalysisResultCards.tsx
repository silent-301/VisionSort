import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { CATEGORY_LABELS } from '../types';
import type { AnalysisResult } from '../types';
import { approximateColorHex, copyTextToClipboard } from '../utils/fileUtils';

interface AnalysisResultCardsProps {
  result: AnalysisResult;
  thresholdApplied: number;
  onGenerateCopy?: () => void;
  generatingCopy?: boolean;
}

export function AnalysisResultCards({
  result,
  thresholdApplied,
  onGenerateCopy,
  generatingCopy = false,
}: AnalysisResultCardsProps) {
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showJson, setShowJson] = useState(false);

  const handleCopy = async (label: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedField(label);
      setTimeout(() => setCopiedField((prev) => (prev === label ? null : prev)), 1800);
    }
  };

  const jsonPayload = JSON.stringify(
    {
      category: result.category,
      rawCategory: result.rawCategory,
      subject: result.subject,
      confidence: result.confidence,
      confidenceSource: result.confidenceSource,
      unsure: result.unsure,
      distinguishingFeatures: result.distinguishingFeatures,
      description: result.description,
      colors: result.colors,
      setting: result.setting,
      tags: result.tags,
      ...(result.altText ? { altText: result.altText } : {}),
      ...(result.caption ? { caption: result.caption } : {}),
    },
    null,
    2
  );

  const sourceLabel =
    result.confidenceSource === 'mcp'
      ? "MCP model's estimate"
      : result.confidenceSource === 'custom_model'
        ? "Your trained model's estimate"
        : "Model's estimate";

  return (
    <div className="space-y-4 animate-fade-up">
      {/* Primary classification card */}
      <div className="glass-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
              <span>{CATEGORY_LABELS[result.category]}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {result.category}
              </span>
              {result.belowThreshold && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-600 dark:text-amber-400">
                    Filed as Other (originally {CATEGORY_LABELS[result.rawCategory]})
                  </span>
                </>
              )}
            </div>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              {result.subject}
            </h2>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <div className="font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-50">
              {result.confidence}%
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">{sourceLabel}</div>
          </div>
        </div>

        <div className="mt-4">
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
            role="progressbar"
            aria-valuenow={result.confidence}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${sourceLabel}: ${result.confidence}%`}
          >
            <div
              className="accent-gradient h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.max(2, result.confidence)}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Confidence threshold: {thresholdApplied}%</span>
            <span>{result.confidence >= thresholdApplied ? 'Above threshold' : 'Below threshold'}</span>
          </div>
        </div>

        {(result.unsure || result.uncertaintyNote) && (
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <span className="font-medium">Uncertain identification. </span>
              <span>
                {result.uncertaintyNote ||
                  'The model could not identify this subject with high confidence. Avoid relying on specifics without checking the image directly.'}
              </span>
            </div>
          </div>
        )}

        {result.containsPerson && (
          <div className="mt-3 flex items-start gap-3 rounded-xl border border-slate-300/70 bg-slate-100/70 px-4 py-3 text-sm text-slate-700 dark:border-slate-700/70 dark:bg-slate-800/40 dark:text-slate-300">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
            <span>
              Real people are never identified by name or personal details. People in this image are described generically.
            </span>
          </div>
        )}

        {result.modelNote && (
          <div className="mt-3 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{result.modelNote}</span>
          </div>
        )}
      </div>

      {/* Description card */}
      <div className="glass-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Description</h3>
          <div className="flex items-center gap-2">
            {onGenerateCopy && (
              <button
                type="button"
                onClick={onGenerateCopy}
                disabled={generatingCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {generatingCopy ? 'Generating...' : 'Alt text & caption'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopy('description', result.description)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedField === 'description' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>
        <p className="mt-3 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
          {result.description}
        </p>

        {(result.altText || result.caption) && (
          <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800/80">
            {result.altText && (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Alt text</div>
                  <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">{result.altText}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy('alt', result.altText!)}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 shrink-0 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {copiedField === 'alt' ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
            {result.caption && (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Caption</div>
                  <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">{result.caption}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy('caption', result.caption!)}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 shrink-0 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {copiedField === 'caption' ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Distinguishing features & Visual metadata */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="glass-panel rounded-2xl p-6">
          <div className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-slate-500 dark:text-slate-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Distinguishing visible features
            </h3>
          </div>
          {result.distinguishingFeatures.length > 0 ? (
            <ul className="mt-3 space-y-2.5">
              {result.distinguishingFeatures.map((feature, index) => (
                <li
                  key={`${feature}-${index}`}
                  className="flex items-start gap-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
                >
                  <span className="font-mono-tabular mt-0.5 text-xs text-violet-600 dark:text-cyan-400">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              No clear distinguishing features noted.
            </p>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-6 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Dominant colors</h3>
            {result.colors.length > 0 ? (
              <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-2">
                {result.colors.map((color, idx) => (
                  <span
                    key={`${color}-${idx}`}
                    className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300"
                  >
                    <span
                      className="h-3 w-3 rounded-full border border-slate-400/40 shrink-0"
                      style={{ backgroundColor: approximateColorHex(color) }}
                      aria-hidden="true"
                    />
                    {color}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Not determined</p>
            )}
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800/80">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Setting</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {result.setting}
            </p>
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800/80">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Tags</h3>
            {result.tags.length > 0 ? (
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                {result.tags.join('  ·  ')}
              </p>
            ) : (
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">None</p>
            )}
          </div>
        </div>
      </div>

      {/* Structured JSON toggle */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5">
          <button
            type="button"
            onClick={() => setShowJson((prev) => !prev)}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 transition-colors hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
            aria-expanded={showJson}
          >
            {showJson ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            Structured JSON output
          </button>
          <button
            type="button"
            onClick={() => void handleCopy('json', jsonPayload)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedField === 'json' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                Copied JSON
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy JSON
              </>
            )}
          </button>
        </div>

        {showJson && (
          <div className="border-t border-slate-200 bg-slate-900/95 p-5 dark:border-slate-800/80 dark:bg-[#05080F]">
            <pre className="font-mono-tabular overflow-x-auto text-xs leading-relaxed text-slate-200">
              {jsonPayload}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
