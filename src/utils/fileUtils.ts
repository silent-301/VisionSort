import JSZip from 'jszip';
import {
  ACCEPTED_MIME_TYPES,
  CATEGORY_LABELS,
  MAX_FILE_SIZE_BYTES,
} from '../types';
import type { BatchItem, Category } from '../types';

export function validateImageFile(file: File): string | null {
  if (!ACCEPTED_MIME_TYPES.includes(file.type as (typeof ACCEPTED_MIME_TYPES)[number])) {
    return `"${file.name}" is not a supported format. Use JPG, PNG, or WEBP.`;
  }
  if (file.size === 0) {
    return `"${file.name}" appears to be empty.`;
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `"${file.name}" is ${formatFileSize(file.size)}, which exceeds the 10 MB limit.`;
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file data.'));
      }
    };
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export function extractBase64(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });
}

export async function createThumbnailDataUrl(
  file: File,
  maxDimension = 280,
  quality = 0.72
): Promise<string> {
  const dataUrl = await readFileAsDataUrl(file);
  try {
    const img = await loadHtmlImage(dataUrl);
    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return dataUrl;
  }
}

export async function resizeImageForPayload(
  file: File,
  maxDimension = 1400,
  quality = 0.86
): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  const dataUrl = await readFileAsDataUrl(file);
  try {
    const img = await loadHtmlImage(dataUrl);
    const needsResize = Math.max(img.width, img.height) > maxDimension || file.size > 1.8 * 1024 * 1024;
    if (!needsResize) {
      return {
        base64: extractBase64(dataUrl),
        mimeType: file.type,
        previewUrl: dataUrl,
      };
    }
    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { base64: extractBase64(dataUrl), mimeType: file.type, previewUrl: dataUrl };
    }
    ctx.drawImage(img, 0, 0, width, height);
    const targetMime = file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const resized = canvas.toDataURL(targetMime, quality);
    return {
      base64: extractBase64(resized),
      mimeType: targetMime,
      previewUrl: dataUrl,
    };
  } catch {
    return { base64: extractBase64(dataUrl), mimeType: file.type, previewUrl: dataUrl };
  }
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function sanitizeZipFileName(name: string): string {
  const base = name.replace(/[/\\?%*:|"<>]/g, '_').replace(/\.\.+/g, '.').trim();
  return base || 'image';
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/\r?\n/g, ' ');
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportBatchCsv(items: BatchItem[]): void {
  const headers = [
    'File Name',
    'Category',
    'Original Category',
    'Subject',
    'Confidence (%)',
    'Source',
    'Description',
    'Features',
    'Colors',
    'Setting',
    'Tags',
    'Alt Text',
    'Caption',
  ];

  const rows = items
    .filter((i) => i.status === 'done' && i.result)
    .map((item) => {
      const r = item.result!;
      return [
        item.name,
        r.category,
        r.rawCategory,
        r.subject,
        String(r.confidence),
        r.confidenceSource === 'mcp'
          ? 'MCP Server'
          : r.confidenceSource === 'custom_model'
            ? 'Custom Model'
            : 'Gemini',
        r.description,
        r.distinguishingFeatures.join('; '),
        r.colors.join('; '),
        r.setting,
        r.tags.join('; '),
        r.altText ?? '',
        r.caption ?? '',
      ]
        .map(escapeCsvCell)
        .join(',');
    });

  const csv = [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  triggerBlobDownload(blob, `visionsort-results-${new Date().toISOString().slice(0, 10)}.csv`);
}

export function exportBatchJson(items: BatchItem[]): void {
  const data = items
    .filter((i) => i.status === 'done' && i.result)
    .map((item) => ({
      fileName: item.name,
      mimeType: item.mimeType,
      sizeBytes: item.sizeBytes,
      ...item.result,
    }));

  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  triggerBlobDownload(blob, `visionsort-results-${new Date().toISOString().slice(0, 10)}.json`);
}

export async function downloadSortedZip(items: BatchItem[]): Promise<void> {
  const classified = items.filter((i) => i.status === 'done' && i.result);
  if (classified.length === 0) return;

  const zip = new JSZip();
  const usedNames = new Map<string, number>();

  for (const item of classified) {
    const folderName: Category = item.result!.category;
    const cleanName = sanitizeZipFileName(item.name);
    const key = `${folderName}/${cleanName}`.toLowerCase();
    const count = usedNames.get(key) ?? 0;
    usedNames.set(key, count + 1);

    let finalName = cleanName;
    if (count > 0) {
      const dotIdx = cleanName.lastIndexOf('.');
      if (dotIdx > 0) {
        finalName = `${cleanName.slice(0, dotIdx)}_${count}${cleanName.slice(dotIdx)}`;
      } else {
        finalName = `${cleanName}_${count}`;
      }
    }

    const buffer = await item.file.arrayBuffer();
    zip.folder(folderName)?.file(finalName, buffer);
  }

  const manifest = classified.map((item) => ({
    folder: item.result!.category,
    label: CATEGORY_LABELS[item.result!.category],
    fileName: item.name,
    subject: item.result!.subject,
    confidence: item.result!.confidence,
    description: item.result!.description,
  }));
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `visionsort-sorted-${new Date().toISOString().slice(0, 10)}.zip`);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

const COLOR_HEX_MAP: Record<string, string> = {
  black: '#1e293b',
  charcoal: '#334155',
  white: '#f8fafc',
  ivory: '#fefce8',
  cream: '#fef3c7',
  beige: '#d6c5a3',
  tan: '#c29b6c',
  brown: '#7c4a21',
  chocolate: '#5c3317',
  auburn: '#92400e',
  golden: '#eab308',
  gold: '#d97706',
  yellow: '#facc15',
  amber: '#f59e0b',
  orange: '#f97316',
  coral: '#fb7185',
  red: '#ef4444',
  crimson: '#dc2626',
  pink: '#f472b6',
  purple: '#9333ea',
  violet: '#7c3aed',
  indigo: '#4f46e5',
  blue: '#3b82f6',
  navy: '#1e3a8a',
  cobalt: '#2563eb',
  cyan: '#06b6d4',
  turquoise: '#14b8a6',
  teal: '#0d9488',
  green: '#22c55e',
  emerald: '#10b981',
  olive: '#65a30d',
  silver: '#cbd5e1',
  gray: '#94a3b8',
  grey: '#94a3b8',
  slate: '#64748b',
};

export function approximateColorHex(colorName: string): string {
  const lower = colorName.toLowerCase();
  for (const [key, hex] of Object.entries(COLOR_HEX_MAP)) {
    if (lower.includes(key)) return hex;
  }
  return '#64748b';
}
