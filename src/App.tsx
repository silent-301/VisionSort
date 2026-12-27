/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import {
  Clock,
  Columns2,
  Info,
  Layers,
  Moon,
  ScanEye,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { ComponentType } from 'react';
import type { AppSettings, HistoryEntry, NavTab } from './types';
import {
  clearHistoryStorage,
  loadHistory,
  loadSettings,
  saveHistory,
  saveSettings,
} from './utils/storage';
import { AboutView } from './components/AboutView';
import { AnalyzeView } from './components/AnalyzeView';
import { CompareView } from './components/CompareView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { ToolsView } from './components/ToolsView';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  { id: 'analyze', label: 'Analyze', icon: ScanEye },
  { id: 'compare', label: 'Compare', icon: Columns2 },
  { id: 'tools', label: 'Tools', icon: Layers },
  { id: 'history', label: 'History', icon: Clock },
  { id: 'settings', label: 'Settings', icon: SlidersHorizontal },
  { id: 'about', label: 'About', icon: Info },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('analyze');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [restoredEntry, setRestoredEntry] = useState<HistoryEntry | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveSettings(settings);
  }, [settings]);

  const handleToggleTheme = () => {
    setSettings((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  };

  const handleSaveHistory = (entry: HistoryEntry) => {
    setHistory((prev) => {
      const next = saveHistory([entry, ...prev]);
      return next;
    });
  };

  const handleDeleteHistoryEntry = (id: string) => {
    setHistory((prev) => saveHistory(prev.filter((item) => item.id !== id)));
  };

  const handleDeleteAllHistory = () => {
    clearHistoryStorage();
    setHistory([]);
  };

  const handleOpenHistoryEntry = (entry: HistoryEntry) => {
    setRestoredEntry(entry);
    setActiveTab('analyze');
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 transition-colors duration-200 dark:bg-[#070B14] dark:text-slate-100">
      {/* Subtle violet-to-cyan ambient background accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -left-40 -top-40 h-[520px] w-[520px] rounded-full bg-violet-600/10 blur-[120px] dark:bg-violet-600/15" />
        <div className="absolute -right-40 top-1/3 h-[480px] w-[480px] rounded-full bg-cyan-500/10 blur-[120px] dark:bg-cyan-500/12" />
      </div>

      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-slate-200/80 bg-white/80 backdrop-blur-xl md:flex dark:border-slate-800/70 dark:bg-[#0A101E]/85">
        <div className="flex h-16 items-center gap-3 px-5">
          <div className="accent-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm">
            <ScanEye className="h-5 w-5" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-50">
            VisionSort AI
          </span>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-white shadow-sm dark:bg-white/10 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-100'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? 'text-cyan-300'
                      : 'text-slate-500 group-hover:text-slate-800 dark:text-slate-400 dark:group-hover:text-slate-200'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200/80 p-3 dark:border-slate-800/70">
          <button
            type="button"
            onClick={handleToggleTheme}
            className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-100"
            aria-label={`Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            <span className="inline-flex items-center gap-2.5">
              {settings.theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
              {settings.theme === 'dark' ? 'Light mode' : 'Dark mode'}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-h-screen flex-col md:pl-60">
        {/* Top bar (mobile wordmark + theme toggle; desktop breadcrumb + theme toggle) */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/80 px-4 backdrop-blur-xl sm:px-6 lg:px-8 md:h-16 dark:border-slate-800/70 dark:bg-[#070B14]/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="accent-gradient flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white md:hidden">
              <ScanEye className="h-4 w-4" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 md:hidden dark:text-slate-50">
              VisionSort AI
            </span>
            <div className="hidden items-center gap-2 text-sm md:flex">
              <span className="text-slate-500 dark:text-slate-400">Workspace</span>
              <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 dark:text-slate-100">{activeNav.label}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleTheme}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300/80 text-slate-700 transition-colors hover:bg-slate-200/70 md:hidden dark:border-slate-700/80 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label={`Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <div className="hidden items-center gap-3 md:flex text-xs text-slate-500 dark:text-slate-400">
            <span>{settings.language}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">Threshold {settings.confidenceThreshold}%</span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 md:py-8 md:pb-12">
          {activeTab === 'analyze' && (
            <AnalyzeView
              settings={settings}
              onSaveHistory={handleSaveHistory}
              restoredEntry={restoredEntry}
              onClearRestored={() => setRestoredEntry(null)}
            />
          )}
          {activeTab === 'compare' && <CompareView settings={settings} />}
          {activeTab === 'tools' && (
            <ToolsView settings={settings} onSaveHistory={handleSaveHistory} />
          )}
          {activeTab === 'history' && (
            <HistoryView
              entries={history}
              onOpenEntry={handleOpenHistoryEntry}
              onDeleteEntry={handleDeleteHistoryEntry}
              onDeleteAll={handleDeleteAllHistory}
              onGoAnalyze={() => setActiveTab('analyze')}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsView settings={settings} onUpdate={setSettings} />
          )}
          {activeTab === 'about' && <AboutView />}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/90 backdrop-blur-xl md:hidden dark:border-slate-800/80 dark:bg-[#0A101E]/95"
      >
        <div className="grid grid-cols-6">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-medium transition-colors ${
                  isActive
                    ? 'text-violet-600 dark:text-cyan-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
