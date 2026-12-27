export type Category = 'Pets' | 'Birds' | 'Ocean_Animals' | 'Other';

export type DescriptionLength = 'short' | 'medium' | 'detailed';

export type ThemeMode = 'dark' | 'light';

export type NavTab = 'analyze' | 'compare' | 'tools' | 'history' | 'settings' | 'about';

export type LanguageCode =
  | 'English'
  | 'Spanish'
  | 'French'
  | 'German'
  | 'Portuguese'
  | 'Italian'
  | 'Japanese'
  | 'Chinese (Simplified)'
  | 'Arabic'
  | 'Hindi';

export type ModelSource = 'gemini' | 'mcp' | 'custom_http';

export interface AppSettings {
  theme: ThemeMode;
  descriptionLength: DescriptionLength;
  language: LanguageCode;
  confidenceThreshold: number;
  modelSource: ModelSource;
  mcpServerUrl: string;
  customModelEnabled: boolean;
  customModelUrl: string;
}

export interface McpStatusResponse {
  configured: boolean;
  host?: string;
  toolName?: string;
  hasAuth: boolean;
}

export interface McpTestResponse {
  ok: boolean;
  transport?: 'streamable_http' | 'sse' | 'webhook_http';
  tools?: Array<{ name: string; description: string }>;
  selectedTool?: string | null;
  message?: string;
  error?: string;
}

export interface AnalysisResult {
  category: Category;
  rawCategory: Category;
  belowThreshold: boolean;
  subject: string;
  confidence: number;
  confidenceSource: 'gemini' | 'mcp' | 'custom_model';
  unsure: boolean;
  uncertaintyNote: string;
  containsPerson: boolean;
  distinguishingFeatures: string[];
  description: string;
  colors: string[];
  setting: string;
  tags: string[];
  altText?: string;
  caption?: string;
  modelNote?: string;
}

export interface HistoryEntry {
  id: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  thumbnailDataUrl: string;
  analyzedAt: string;
  language: string;
  descriptionLength: DescriptionLength;
  thresholdApplied: number;
  result: AnalysisResult;
}

export interface CompareInputImage {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  previewUrl: string;
  base64: string;
}

export interface CompareItemSummary {
  index: number;
  name: string;
  category: Category;
  rawCategory: Category;
  belowThreshold: boolean;
  subject: string;
  confidence: number;
  description: string;
  colors: string[];
  setting: string;
  unsure: boolean;
}

export interface CompareResult {
  summary: string;
  items: CompareItemSummary[];
  similarities: Array<{ aspect: string; detail: string }>;
  differences: Array<{ aspect: string; values: string[] }>;
}

export interface BatchItem {
  id: string;
  file: File;
  name: string;
  mimeType: string;
  sizeBytes: number;
  previewUrl: string;
  status: 'queued' | 'analyzing' | 'done' | 'error';
  result?: AnalysisResult;
  error?: string;
}

export interface CopyToolsResult {
  altText: string;
  caption: string;
}

export const CATEGORIES: Category[] = ['Pets', 'Birds', 'Ocean_Animals', 'Other'];

export const CATEGORY_LABELS: Record<Category, string> = {
  Pets: 'Pets',
  Birds: 'Birds',
  Ocean_Animals: 'Ocean Animals',
  Other: 'Other',
};

export const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  descriptionLength: 'medium',
  language: 'English',
  confidenceThreshold: 55,
  modelSource: 'gemini',
  mcpServerUrl: '',
  customModelEnabled: false,
  customModelUrl: '',
};

export const SUPPORTED_LANGUAGES: LanguageCode[] = [
  'English',
  'Spanish',
  'French',
  'German',
  'Portuguese',
  'Italian',
  'Japanese',
  'Chinese (Simplified)',
  'Arabic',
  'Hindi',
];
