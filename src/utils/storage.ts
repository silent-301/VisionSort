import { DEFAULT_SETTINGS, SUPPORTED_LANGUAGES } from '../types';
import type { AppSettings, HistoryEntry, LanguageCode } from '../types';

const SETTINGS_KEY = 'visionsort_settings_v1';
const HISTORY_KEY = 'visionsort_history_v1';
const MAX_HISTORY_ITEMS = 50;

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const language: LanguageCode = SUPPORTED_LANGUAGES.includes(parsed.language as LanguageCode)
      ? (parsed.language as LanguageCode)
      : DEFAULT_SETTINGS.language;
    const threshold =
      typeof parsed.confidenceThreshold === 'number' && Number.isFinite(parsed.confidenceThreshold)
        ? Math.max(0, Math.min(100, Math.round(parsed.confidenceThreshold)))
        : DEFAULT_SETTINGS.confidenceThreshold;
    const modelSource =
      parsed.modelSource === 'mcp' || parsed.modelSource === 'custom_http' || parsed.modelSource === 'gemini'
        ? parsed.modelSource
        : parsed.customModelEnabled === true
          ? 'custom_http'
          : 'gemini';
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      descriptionLength:
        parsed.descriptionLength === 'short' ||
        parsed.descriptionLength === 'detailed' ||
        parsed.descriptionLength === 'medium'
          ? parsed.descriptionLength
          : DEFAULT_SETTINGS.descriptionLength,
      language,
      confidenceThreshold: threshold,
      modelSource,
      mcpServerUrl: typeof parsed.mcpServerUrl === 'string' ? parsed.mcpServerUrl : '',
      customModelEnabled: modelSource === 'custom_http',
      customModelUrl: typeof parsed.customModelUrl === 'string' ? parsed.customModelUrl : '',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota or private-browsing storage restrictions
  }
}

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_HISTORY_ITEMS) as HistoryEntry[];
  } catch {
    return [];
  }
}

export function saveHistory(entries: HistoryEntry[]): HistoryEntry[] {
  let list = entries.slice(0, MAX_HISTORY_ITEMS);
  while (list.length >= 0) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
      return list;
    } catch {
      if (list.length === 0) return list;
      list = list.slice(0, list.length - 1);
    }
  }
  return list;
}

export function clearHistoryStorage(): void {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // Ignore storage errors
  }
}
