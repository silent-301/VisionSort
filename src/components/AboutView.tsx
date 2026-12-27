import { CATEGORY_LABELS, CATEGORIES } from '../types';
import type { Category } from '../types';

const CATEGORY_DESCRIPTIONS: Record<Category, string> = {
  Pets: 'Domestic companion animals such as dogs, cats, rabbits, hamsters, and pet fish or reptiles kept at home.',
  Birds: 'Wild and domestic avian species including songbirds, parrots, waterfowl, raptors, owls, and penguins.',
  Ocean_Animals: 'Wild marine fauna such as dolphins, whales, sharks, sea turtles, octopuses, jellyfish, rays, and reef fish.',
  Other: 'Everyday objects, landscapes, food, architecture, vehicles, plants, people, non-pet land wildlife, or low-confidence images.',
};

export function AboutView() {
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">
          About VisionSort AI
        </h1>
        <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-slate-600 dark:text-slate-400">
          VisionSort AI identifies, compares, and describes photos into structured JSON records so you can organize collections quickly without manual tagging.
        </p>
      </div>

      {/* Categories */}
      <section className="glass-panel rounded-2xl p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          The four categories
        </h2>
        <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800/80">
          {CATEGORIES.map((cat) => (
            <div key={cat} className="grid gap-1 py-3.5 sm:grid-cols-[190px_1fr] sm:gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {CATEGORY_LABELS[cat]}
                </div>
                <div className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                  {cat}
                </div>
              </div>
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {CATEGORY_DESCRIPTIONS[cat]}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="glass-panel rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          How it works
        </h2>
        <ol className="space-y-3.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <li className="flex gap-3">
            <span className="font-mono-tabular text-xs font-semibold text-violet-600 dark:text-cyan-400 mt-0.5">
              01
            </span>
            <span>
              Your browser validates the image format (JPG, PNG, or WEBP) and 10 MB size limit, then uploads it to this app’s server route.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="font-mono-tabular text-xs font-semibold text-violet-600 dark:text-cyan-400 mt-0.5">
              02
            </span>
            <span>
              The server keeps the Gemini API key private and requests structured JSON (category, subject, confidence estimate, distinguishing visible features, description, colors, setting, and tags).
            </span>
          </li>
          <li className="flex gap-3">
            <span className="font-mono-tabular text-xs font-semibold text-violet-600 dark:text-cyan-400 mt-0.5">
              03
            </span>
            <span>
              If you enable <strong>MCP server (.env)</strong> or <strong>Custom /predict URL</strong> in Settings, the server first requests a category and confidence from your configured model server (using <code className="font-mono-tabular text-xs">MCP_SERVER_URL</code> or multipart field <code className="font-mono-tabular text-xs">file</code>), then uses Gemini only for the description and visual traits.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="font-mono-tabular text-xs font-semibold text-violet-600 dark:text-cyan-400 mt-0.5">
              04
            </span>
            <span>
              Confidence values below your configured threshold are automatically filed under Other, and recent results are saved only inside your browser’s local storage.
            </span>
          </li>
        </ol>
      </section>

      {/* Privacy & Limitations */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="glass-panel rounded-2xl p-6 space-y-2.5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Privacy</h2>
          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            Images you analyze, compare, or generate captions for are sent from this app’s server to Google’s Gemini API for processing with stateless calls (not stored server-side by default).
          </p>
          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            If you enable MCP server mode or a custom <code className="font-mono-tabular text-xs">/predict</code> URL, uploaded images are also sent to the endpoint you configure. Recent results and settings stay in your browser’s local storage and can be deleted at any time from History.
          </p>
        </section>

        <section className="glass-panel rounded-2xl p-6 space-y-2.5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Limitations</h2>
          <ul className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <li>Confidence numbers are model estimates, not calibrated statistical probabilities.</li>
            <li>Blurry, heavily cropped, dark, or ambiguous photos may be misclassified or marked uncertain.</li>
            <li>Real people are intentionally never identified by name or personal attributes.</li>
            <li>Custom model URLs must be publicly accessible HTTP(S) endpoints; local-network servers cannot be reached from the cloud host.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
