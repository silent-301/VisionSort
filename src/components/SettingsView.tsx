import { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Moon, Plug, RotateCcw, Sun } from 'lucide-react';
import { DEFAULT_SETTINGS, SUPPORTED_LANGUAGES } from '../types';
import type {
  AppSettings,
  DescriptionLength,
  LanguageCode,
  McpStatusResponse,
  McpTestResponse,
  ModelSource,
} from '../types';
import { getMcpStatusApi, testMcpConnectionApi } from '../utils/api';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdate: (next: AppSettings) => void;
}

const LENGTH_OPTIONS: Array<{ value: DescriptionLength; label: string; hint: string }> = [
  { value: 'short', label: 'Short', hint: '1 to 2 tight sentences' },
  { value: 'medium', label: 'Medium', hint: '2 to 3 balanced sentences' },
  { value: 'detailed', label: 'Detailed', hint: '3 to 4 observational sentences' },
];

const MODEL_SOURCE_OPTIONS: Array<{ value: ModelSource; label: string; hint: string }> = [
  { value: 'gemini', label: 'Gemini (default)', hint: 'Classifies and describes images' },
  { value: 'mcp', label: 'MCP / n8n webhook', hint: 'Paste URL or use .env' },
  { value: 'custom_http', label: 'Custom /predict URL', hint: 'Posts multipart field "file"' },
];

export function SettingsView({ settings, onUpdate }: SettingsViewProps) {
  const [mcpStatus, setMcpStatus] = useState<McpStatusResponse | null>(null);
  const [testingMcp, setTestingMcp] = useState(false);
  const [mcpTestResult, setMcpTestResult] = useState<McpTestResponse | null>(null);

  useEffect(() => {
    let active = true;
    void getMcpStatusApi().then((status) => {
      if (active) setMcpStatus(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const updateField = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onUpdate({ ...settings, [key]: value });
  };

  const handleModelSourceChange = (source: ModelSource) => {
    onUpdate({
      ...settings,
      modelSource: source,
      customModelEnabled: source === 'custom_http',
    });
  };

  const handleTestMcp = async () => {
    setTestingMcp(true);
    setMcpTestResult(null);
    try {
      const res = await testMcpConnectionApi(settings.mcpServerUrl);
      setMcpTestResult(res);
    } catch (err) {
      setMcpTestResult({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to test MCP / webhook connection.',
      });
    } finally {
      setTestingMcp(false);
    }
  };

  const mcpUrlLooksInvalid =
    settings.modelSource === 'mcp' &&
    settings.mcpServerUrl.trim().length > 0 &&
    !/^https?:\/\/.+/i.test(settings.mcpServerUrl.trim());

  const urlLooksInvalid =
    settings.modelSource === 'custom_http' &&
    settings.customModelUrl.trim().length > 0 &&
    !/^https?:\/\/.+/i.test(settings.customModelUrl.trim());

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">
            Settings
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Preferences are saved automatically in this browser.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onUpdate(DEFAULT_SETTINGS)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset defaults
        </button>
      </div>

      {/* Appearance */}
      <section className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Appearance</h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              Choose between the deep navy dark theme and light mode.
            </p>
          </div>

          <div
            className="inline-flex items-center gap-1 rounded-xl bg-slate-200/80 p-1 dark:bg-slate-900/80"
            role="radiogroup"
            aria-label="Theme mode"
          >
            <button
              type="button"
              role="radio"
              aria-checked={settings.theme === 'dark'}
              onClick={() => updateField('theme', 'dark')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                settings.theme === 'dark'
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Dark
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={settings.theme === 'light'}
              onClick={() => updateField('theme', 'light')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                settings.theme === 'light'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Light
            </button>
          </div>
        </div>
      </section>

      {/* Output preferences */}
      <section className="glass-panel rounded-2xl p-6 space-y-6">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Output preferences</h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            Adjust how descriptions and classifications are formatted.
          </p>
        </div>

        <div className="space-y-2.5">
          <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
            Description length
          </span>
          <div className="grid gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="Description length">
            {LENGTH_OPTIONS.map((opt) => {
              const active = settings.descriptionLength === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => updateField('descriptionLength', opt.value)}
                  className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                    active
                      ? 'border-violet-500 bg-violet-500/10 text-slate-900 dark:border-cyan-400/70 dark:bg-cyan-500/10 dark:text-slate-50'
                      : 'border-slate-200 bg-white/40 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-300 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="text-sm font-medium">{opt.label}</div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{opt.hint}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-slate-200 pt-5 dark:border-slate-800/80">
          <label
            htmlFor="language-select"
            className="block text-sm font-medium text-slate-900 dark:text-slate-100"
          >
            Response language
          </label>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Category identifiers remain Pets, Birds, Ocean_Animals, and Other for consistent sorting.
          </p>
          <select
            id="language-select"
            value={settings.language}
            onChange={(e) => updateField('language', e.target.value as LanguageCode)}
            className="mt-2.5 w-full max-w-xs rounded-xl border border-slate-300 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-100"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>

        <div className="border-t border-slate-200 pt-5 dark:border-slate-800/80">
          <div className="flex items-center justify-between gap-4">
            <label
              htmlFor="threshold-slider"
              className="text-sm font-medium text-slate-900 dark:text-slate-100"
            >
              Confidence threshold
            </label>
            <span className="font-mono-tabular text-sm font-semibold text-violet-600 dark:text-cyan-400">
              {settings.confidenceThreshold}%
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            If the estimated confidence falls below this threshold, the image is automatically filed as Other.
          </p>
          <input
            id="threshold-slider"
            type="range"
            min={0}
            max={95}
            step={5}
            value={settings.confidenceThreshold}
            onChange={(e) => updateField('confidenceThreshold', Number(e.target.value))}
            className="accent-range mt-3 w-full"
          />
          <div className="font-mono-tabular mt-1 flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>0%</span>
            <span>50%</span>
            <span>95%</span>
          </div>
        </div>
      </section>

      {/* Classification model source */}
      <section className="glass-panel rounded-2xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Classification model source
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Choose whether Gemini classifies images directly, or whether your trained model (via an n8n webhook / MCP server URL) provides the category and confidence while Gemini writes the description.
          </p>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="Classification model source">
          {MODEL_SOURCE_OPTIONS.map((opt) => {
            const active = settings.modelSource === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleModelSourceChange(opt.value)}
                className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                  active
                    ? 'border-violet-500 bg-violet-500/10 text-slate-900 dark:border-cyan-400/70 dark:bg-cyan-500/10 dark:text-slate-50'
                    : 'border-slate-200 bg-white/40 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-300 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="text-sm font-medium">{opt.label}</div>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{opt.hint}</div>
              </button>
            );
          })}
        </div>

        {settings.modelSource === 'mcp' && (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-100/60 p-4 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="space-y-2">
              <label
                htmlFor="mcp-server-url"
                className="block text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                n8n webhook or MCP server URL
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="mcp-server-url"
                  type="url"
                  value={settings.mcpServerUrl}
                  onChange={(e) => {
                    updateField('mcpServerUrl', e.target.value);
                    setMcpTestResult(null);
                  }}
                  placeholder="https://your-n8n.example.com/webhook/your-mcp-id"
                  className="flex-1 rounded-xl border border-slate-300 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => void handleTestMcp()}
                  disabled={testingMcp}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white/80 px-4 py-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <Plug className="h-3.5 w-3.5" />
                  {testingMcp ? 'Testing...' : 'Test URL'}
                </button>
              </div>
              {mcpUrlLooksInvalid && (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  URL should start with https:// or http://.
                </p>
              )}
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {mcpStatus?.configured
                  ? `Leave blank to use MCP_SERVER_URL from .env (${mcpStatus.host}).`
                  : 'Paste your public n8n webhook or MCP Server Trigger URL here (or set MCP_SERVER_URL in .env).'}
              </p>
            </div>

            {mcpTestResult && (
              <div
                className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs ${
                  mcpTestResult.ok
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                }`}
              >
                {mcpTestResult.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                )}
                <div className="space-y-1">
                  {mcpTestResult.ok ? (
                    mcpTestResult.transport === 'webhook_http' ? (
                      <span>{mcpTestResult.message}</span>
                    ) : (
                      <>
                        <div className="font-medium">
                          Connected via {mcpTestResult.transport === 'streamable_http' ? 'Streamable HTTP' : 'SSE'}
                          {mcpTestResult.selectedTool ? ` · Selected tool: ${mcpTestResult.selectedTool}` : ''}
                        </div>
                        <div className="opacity-85">
                          Available tools: {mcpTestResult.tools?.length ? mcpTestResult.tools.map((t) => t.name).join(', ') : 'none'}
                        </div>
                      </>
                    )
                  ) : (
                    <span>{mcpTestResult.error}</span>
                  )}
                </div>
              </div>
            )}

            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Works with both <strong>n8n MCP Server Trigger</strong> URLs (Streamable HTTP / SSE) and standard <strong>n8n Webhook</strong> URLs (sends multipart <code className="font-mono-tabular">file</code> or JSON base64). Return JSON like <code className="font-mono-tabular">{"{\"category\": \"Pets\", \"confidence\": 0.94}"}</code>.
            </p>
          </div>
        )}

        {settings.modelSource === 'custom_http' && (
          <div className="space-y-2 pt-1">
            <label
              htmlFor="custom-model-url"
              className="block text-sm font-medium text-slate-900 dark:text-slate-100"
            >
              Prediction endpoint URL
            </label>
            <input
              id="custom-model-url"
              type="url"
              value={settings.customModelUrl}
              onChange={(e) => updateField('customModelUrl', e.target.value)}
              placeholder="https://your-model-server.example.com/predict"
              className="w-full rounded-xl border border-slate-300 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-100"
            />
            {urlLooksInvalid && (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                URL should start with https:// or http://.
              </p>
            )}
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Sends the image as multipart field <code className="font-mono-tabular">file</code>. Expected JSON response: <code className="font-mono-tabular">{"{\"category\": \"Pets\", \"confidence\": 0.94}"}</code>. Private or localhost addresses are blocked; use a publicly reachable URL.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
