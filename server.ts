import 'dotenv/config';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';

type Category = 'Pets' | 'Birds' | 'Ocean_Animals' | 'Other';
type DescriptionLength = 'short' | 'medium' | 'detailed';
type ModelSource = 'gemini' | 'mcp' | 'custom_http';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_CATEGORIES = new Set<Category>(['Pets', 'Birds', 'Ocean_Animals', 'Other']);
const VALID_LENGTHS = new Set<DescriptionLength>(['short', 'medium', 'detailed']);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_TIMEOUT_MS = 35000;
const CUSTOM_MODEL_TIMEOUT_MS = 12000;
const MCP_TIMEOUT_MS = 20000;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Route-scoped JSON body limits
const analyzeJsonParser = express.json({ limit: '16mb' });
const compareJsonParser = express.json({ limit: '45mb' });

function isValidImageBuffer(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function decodeValidatedImage(
  rawBase64: unknown,
  rawMimeType: unknown
): { buffer: Buffer; base64: string; mimeType: string } | { error: string } {
  if (typeof rawMimeType !== 'string' || !ALLOWED_MIME_TYPES.has(rawMimeType)) {
    return { error: 'Only JPG, PNG, and WEBP images are supported.' };
  }
  if (typeof rawBase64 !== 'string' || rawBase64.trim().length === 0) {
    return { error: 'Image data is missing or empty.' };
  }

  // Strip optional data URL prefix safely
  const cleaned = rawBase64.includes(',') ? rawBase64.slice(rawBase64.indexOf(',') + 1) : rawBase64;
  const normalized = cleaned.replace(/\s+/g, '');

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)) {
    return { error: 'Image data is not valid base64.' };
  }

  const approxBytes = Math.floor((normalized.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES + 4) {
    return { error: 'Image exceeds the 10 MB size limit.' };
  }

  const buffer = Buffer.from(normalized, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    return { error: 'Image exceeds the 10 MB size limit.' };
  }

  if (!isValidImageBuffer(buffer, rawMimeType)) {
    return { error: 'File contents do not match the declared JPG, PNG, or WEBP image format.' };
  }

  return { buffer, base64: normalized, mimeType: rawMimeType };
}

function normalizeCategory(raw: unknown): Category {
  if (typeof raw !== 'string') return 'Other';
  const trimmed = raw.trim();
  if (VALID_CATEGORIES.has(trimmed as Category)) return trimmed as Category;
  const lower = trimmed.toLowerCase().replace(/[\s-]+/g, '_');
  if (lower === 'pet' || lower === 'pets' || lower === 'dog' || lower === 'cat') return 'Pets';
  if (lower === 'bird' || lower === 'birds' || lower === 'avian') return 'Birds';
  if (
    lower === 'ocean_animal' ||
    lower === 'ocean_animals' ||
    lower === 'marine' ||
    lower === 'marine_animal' ||
    lower === 'marine_animals' ||
    lower === 'sea_animal' ||
    lower === 'sea_animals' ||
    lower === 'fish'
  ) {
    return 'Ocean_Animals';
  }
  return 'Other';
}

function normalizeConfidence(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
  if (!Number.isFinite(num)) return 0;
  // Convert 0..1 probabilities to 0..100 percentages
  const scaled = num >= 0 && num <= 1 ? num * 100 : num;
  return Math.max(0, Math.min(100, Math.round(scaled)));
}

function clampThreshold(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return 55;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function sanitizeLanguage(raw: unknown): string {
  if (typeof raw !== 'string') return 'English';
  const trimmed = raw.trim().slice(0, 40);
  if (!trimmed || !/^[A-Za-z0-9 ()-]+$/.test(trimmed)) return 'English';
  return trimmed;
}

function sanitizeDescriptionLength(raw: unknown): DescriptionLength {
  if (typeof raw === 'string' && VALID_LENGTHS.has(raw as DescriptionLength)) {
    return raw as DescriptionLength;
  }
  return 'medium';
}

function lengthGuidance(length: DescriptionLength): string {
  if (length === 'short') {
    return 'Keep the description concise: 1 to 2 tight, factual sentences.';
  }
  if (length === 'detailed') {
    return 'Provide a thorough description: 3 to 4 rich, purely observational sentences covering posture, texture, lighting, and context.';
  }
  return 'Provide a clear 2 to 3 sentence description covering the subject, visible traits, and context.';
}

function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // Unique local
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true; // Link-local
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function validateCustomModelUrl(rawUrl: unknown): Promise<{ url: URL } | { error: string }> {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return { error: 'Enter a valid /predict URL in Settings, or disable "My trained model" mode.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { error: 'The custom model URL is not a valid URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { error: 'The custom model URL must start with http:// or https://.' };
  }
  if (parsed.username || parsed.password) {
    return { error: 'The custom model URL must not include embedded credentials.' };
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname === 'metadata.google.internal' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    return {
      error:
        'Local or private hostnames cannot be reached from the app server. Provide a publicly accessible https://.../predict URL.',
    };
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      return {
        error:
          'Private or loopback IP addresses are blocked. Provide a publicly accessible https://.../predict URL.',
      };
    }
    return { url: parsed };
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records.length) {
      return { error: `Could not resolve hostname "${hostname}". Check your model URL and try again.` };
    }
    for (const record of records) {
      if (isPrivateOrReservedIp(record.address)) {
        return {
          error:
            'The custom model URL resolves to a private or reserved network address and cannot be called.',
        };
      }
    }
  } catch {
    return { error: `Your custom model server ("${hostname}") could not be reached or resolved.` };
  }

  return { url: parsed };
}

function extensionForMime(mimeType: string): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

async function callCustomModel(
  modelUrl: URL,
  imageBuffer: Buffer,
  mimeType: string
): Promise<{ category: Category; confidence: number; rawLabel: string }> {
  const form = new FormData();
  const ext = extensionForMime(mimeType);
  const blob = new Blob([new Uint8Array(imageBuffer)], { type: mimeType });
  form.append('file', blob, `upload.${ext}`);

  let response: globalThis.Response;
  try {
    response = await fetch(modelUrl.toString(), {
      method: 'POST',
      body: form,
      redirect: 'error',
      signal: AbortSignal.timeout(CUSTOM_MODEL_TIMEOUT_MS),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    if (isTimeout) {
      throw Object.assign(
        new Error(`Your custom model server at ${modelUrl.origin} timed out after 12 seconds.`),
        { statusCode: 504 }
      );
    }
    throw Object.assign(
      new Error(
        `Your custom model server at ${modelUrl.origin} appears to be offline or unreachable. Verify the URL and make sure the server is running.`
      ),
      { statusCode: 502 }
    );
  }

  if (!response.ok) {
    throw Object.assign(
      new Error(
        `Your custom model server returned HTTP ${response.status} (${response.statusText || 'Error'}). Check the /predict endpoint.`
      ),
      { statusCode: 502 }
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    throw Object.assign(
      new Error('Your custom model server did not return valid JSON. Expected fields like "category" and "confidence".'),
      { statusCode: 502 }
    );
  }

  const rawCategoryValue =
    payload.category ??
    payload.label ??
    payload.class ??
    payload.prediction ??
    payload.predicted_class;
  const rawConfidenceValue =
    payload.confidence ?? payload.score ?? payload.probability ?? payload.prob;

  if (rawCategoryValue === undefined || rawCategoryValue === null) {
    throw Object.assign(
      new Error(
        'Your custom model response is missing a category/label field. Return JSON such as {"category": "Pets", "confidence": 0.94}.'
      ),
      { statusCode: 502 }
    );
  }

  const rawLabel = String(rawCategoryValue).trim();
  const category = normalizeCategory(rawLabel);
  const confidence = rawConfidenceValue !== undefined ? normalizeConfidence(rawConfidenceValue) : 0;

  return { category, confidence, rawLabel };
}

interface McpToolSummary {
  name: string;
  description?: string;
  inputSchema?: {
    type?: string;
    properties?: Record<string, { type?: string; description?: string }>;
    required?: string[];
  };
}

function getValidatedEnvMcpUrl(): { url: URL; hasAuth: boolean; authToken?: string; toolName?: string } | { error: string } {
  const rawUrl = process.env.MCP_SERVER_URL?.trim() ?? '';
  if (!rawUrl) {
    return {
      error: 'MCP_SERVER_URL is not set in your .env file (or Settings > Secrets). Add your MCP server URL and restart the server.',
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { error: 'MCP_SERVER_URL in .env is not a valid URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { error: 'MCP_SERVER_URL in .env must start with http:// or https://.' };
  }
  if (parsed.username || parsed.password) {
    return { error: 'MCP_SERVER_URL must not contain embedded credentials. Use MCP_AUTH_TOKEN instead.' };
  }
  const authToken = process.env.MCP_AUTH_TOKEN?.trim() || undefined;
  const toolName = process.env.MCP_TOOL_NAME?.trim() || undefined;
  return { url: parsed, hasAuth: Boolean(authToken), authToken, toolName };
}

async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(Object.assign(new Error(message), { statusCode: 504 }));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function connectMcpClient(
  url: URL,
  authToken?: string
): Promise<{ client: Client; transport: 'streamable_http' | 'sse' }> {
  const headers: Record<string, string> = {};
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  // Try Streamable HTTP transport first (modern MCP spec)
  const streamableClient = new Client(
    { name: 'visionsort-ai', version: '1.0.0' },
    { capabilities: {} }
  );
  try {
    const streamableTransport = new StreamableHTTPClientTransport(url, {
      requestInit: { headers },
    });
    await withTimeout(
      streamableClient.connect(streamableTransport),
      10000,
      `Timed out connecting to MCP server at ${url.origin}.`
    );
    return { client: streamableClient, transport: 'streamable_http' };
  } catch (streamableErr) {
    try {
      await streamableClient.close();
    } catch {
      // Ignore close error
    }

    // Fallback to legacy SSE transport
    const sseClient = new Client(
      { name: 'visionsort-ai', version: '1.0.0' },
      { capabilities: {} }
    );
    try {
      const sseTransport = new SSEClientTransport(url, {
        requestInit: { headers },
      });
      await withTimeout(
        sseClient.connect(sseTransport),
        10000,
        `Timed out connecting to MCP server at ${url.origin}.`
      );
      return { client: sseClient, transport: 'sse' };
    } catch {
      try {
        await sseClient.close();
      } catch {
        // Ignore close error
      }
      const detail =
        streamableErr instanceof Error && streamableErr.message
          ? ` (${streamableErr.message.slice(0, 140)})`
          : '';
      throw Object.assign(
        new Error(
          `Could not connect to your MCP server at ${url.origin}. Verify MCP_SERVER_URL in .env and ensure the server is running and publicly reachable${detail}.`
        ),
        { statusCode: 502 }
      );
    }
  }
}

function selectMcpTool(tools: McpToolSummary[], preferredName?: string): McpToolSummary | null {
  if (tools.length === 0) return null;
  if (preferredName) {
    const exact = tools.find((t) => t.name === preferredName);
    if (exact) return exact;
    return null;
  }
  const keywordRegex = /predict|classify|classifier|vision|image|detect|sort|label|analyze|species|animal/i;
  const matched = tools.find(
    (t) => keywordRegex.test(t.name) || (t.description ? keywordRegex.test(t.description) : false)
  );
  if (matched) return matched;
  if (tools.length === 1) return tools[0];
  return null;
}

function buildMcpToolArgs(
  tool: McpToolSummary,
  base64: string,
  mimeType: string
): Record<string, unknown> {
  const ext = extensionForMime(mimeType);
  const filename = `upload.${ext}`;
  const props = tool.inputSchema?.properties ?? {};
  const propKeys = Object.keys(props);
  const args: Record<string, unknown> = {};

  const imageKey = propKeys.find((k) =>
    /^(image|image_base64|imageBase64|img|img_base64|base64|data|file|image_data|imageData)$/i.test(k)
  );

  if (imageKey) {
    const desc = props[imageKey]?.description ?? '';
    const wantsDataUri = /data\s*url|data\s*uri|data:image/i.test(desc);
    args[imageKey] = wantsDataUri ? `data:${mimeType};base64,${base64}` : base64;
  } else {
    // Fallback for tools whose schema expects a single unspecified string field
    const firstStringKey = propKeys.find((k) => props[k]?.type === 'string');
    if (firstStringKey) {
      args[firstStringKey] = base64;
    } else {
      args.image = base64;
    }
  }

  const mimeKey = propKeys.find((k) => /^(mime_type|mimeType|content_type|contentType|format)$/i.test(k));
  if (mimeKey) {
    args[mimeKey] = mimeKey.toLowerCase() === 'format' ? ext : mimeType;
  }

  const fileNameKey = propKeys.find((k) => /^(filename|file_name|fileName|name)$/i.test(k));
  if (fileNameKey) {
    args[fileNameKey] = filename;
  }

  return args;
}

function parseMcpToolOutput(rawResult: unknown): { category: Category; confidence: number; rawLabel: string } {
  const resObj = (rawResult ?? {}) as {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    content?: Array<{ type?: string; text?: string }>;
  };

  if (resObj.isError) {
    const errText = (resObj.content ?? [])
      .filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join(' ')
      .trim();
    throw Object.assign(
      new Error(errText || 'Your MCP model tool returned an error.'),
      { statusCode: 502 }
    );
  }

  let parsedPayload: Record<string, unknown> | null =
    resObj.structuredContent && typeof resObj.structuredContent === 'object'
      ? resObj.structuredContent
      : null;

  const textParts = (resObj.content ?? [])
    .filter((c) => c.type === 'text' && typeof c.text === 'string')
    .map((c) => (c.text ?? '').trim())
    .filter(Boolean);

  if (!parsedPayload && textParts.length > 0) {
    const joined = textParts.join('\n');
    try {
      const cleaned = joined.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      const candidate = JSON.parse(cleaned);
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        parsedPayload = candidate as Record<string, unknown>;
      }
    } catch {
      // Fall back to plain-text parsing below
      const catMatch = joined.match(/(?:category|label|class|prediction)\s*[:=]\s*([A-Za-z0-9_ -]+)/i);
      const confMatch = joined.match(/([0-9]+(?:\.[0-9]+)?)\s*%/) ?? joined.match(/(?:confidence|score|probability)\s*[:=]\s*([0-9]+(?:\.[0-9]+)?)/i);
      const rawLabel = catMatch ? catMatch[1].trim() : joined.split(/\r?\n/)[0].trim().slice(0, 60);
      const confidence = confMatch ? normalizeConfidence(confMatch[1]) : 0;
      return {
        category: normalizeCategory(rawLabel),
        confidence,
        rawLabel,
      };
    }
  }

  if (!parsedPayload) {
    throw Object.assign(
      new Error(
        'Your MCP tool returned no readable prediction. Return JSON such as {"category": "Pets", "confidence": 0.94}.'
      ),
      { statusCode: 502 }
    );
  }

  const rawCategoryValue =
    parsedPayload.category ??
    parsedPayload.label ??
    parsedPayload.class ??
    parsedPayload.prediction ??
    parsedPayload.predicted_class;
  const rawConfidenceValue =
    parsedPayload.confidence ??
    parsedPayload.score ??
    parsedPayload.probability ??
    parsedPayload.prob;

  if (rawCategoryValue === undefined || rawCategoryValue === null) {
    throw Object.assign(
      new Error(
        'Your MCP tool response is missing a category/label field. Return JSON such as {"category": "Pets", "confidence": 0.94}.'
      ),
      { statusCode: 502 }
    );
  }

  const rawLabel = String(rawCategoryValue).trim();
  const category = normalizeCategory(rawLabel);
  const confidence = rawConfidenceValue !== undefined ? normalizeConfidence(rawConfidenceValue) : 0;
  return { category, confidence, rawLabel };
}

function extractPredictionFromFlexibleJson(
  raw: unknown
): { category: Category; confidence: number; rawLabel: string } | null {
  let obj: unknown = raw;
  // Unwrap n8n single-item arrays and nested wrappers
  for (let depth = 0; depth < 4; depth += 1) {
    if (Array.isArray(obj) && obj.length > 0) {
      obj = obj[0];
      continue;
    }
    if (obj && typeof obj === 'object') {
      const rec = obj as Record<string, unknown>;
      if (
        rec.category !== undefined ||
        rec.label !== undefined ||
        rec.class !== undefined ||
        rec.prediction !== undefined ||
        rec.predicted_class !== undefined
      ) {
        break;
      }
      if (rec.json && typeof rec.json === 'object') {
        obj = rec.json;
        continue;
      }
      if (rec.output && typeof rec.output === 'object') {
        obj = rec.output;
        continue;
      }
      if (rec.data && typeof rec.data === 'object') {
        obj = rec.data;
        continue;
      }
      if (rec.body && typeof rec.body === 'object') {
        obj = rec.body;
        continue;
      }
      if (rec.result && typeof rec.result === 'object') {
        obj = rec.result;
        continue;
      }
    }
    break;
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return null;
  }
  const rec = obj as Record<string, unknown>;
  const rawCategoryValue =
    rec.category ?? rec.label ?? rec.class ?? rec.prediction ?? rec.predicted_class;
  if (rawCategoryValue === undefined || rawCategoryValue === null) {
    return null;
  }
  const rawConfidenceValue =
    rec.confidence ?? rec.score ?? rec.probability ?? rec.prob;
  const rawLabel = String(rawCategoryValue).trim();
  return {
    category: normalizeCategory(rawLabel),
    confidence: rawConfidenceValue !== undefined ? normalizeConfidence(rawConfidenceValue) : 0,
    rawLabel,
  };
}

async function resolveMcpTarget(
  rawOverrideUrl?: unknown
): Promise<{ url: URL; hasAuth: boolean; authToken?: string; toolName?: string; source: 'ui' | 'env' } | { error: string }> {
  const override = typeof rawOverrideUrl === 'string' ? rawOverrideUrl.trim() : '';
  const authToken = process.env.MCP_AUTH_TOKEN?.trim() || undefined;
  const toolName = process.env.MCP_TOOL_NAME?.trim() || undefined;

  if (override) {
    const validated = await validateCustomModelUrl(override);
    if ('error' in validated) return validated;
    return { url: validated.url, hasAuth: Boolean(authToken), authToken, toolName, source: 'ui' };
  }

  const envCfg = getValidatedEnvMcpUrl();
  if ('error' in envCfg) return envCfg;
  return { ...envCfg, source: 'env' };
}

async function callN8nWebhookFallback(
  url: URL,
  imageBuffer: Buffer,
  base64: string,
  mimeType: string,
  authToken?: string
): Promise<{ category: Category; confidence: number; rawLabel: string; toolName: string; transport: 'webhook_http' }> {
  const ext = extensionForMime(mimeType);
  const filename = `upload.${ext}`;
  const baseHeaders: Record<string, string> = {};
  if (authToken) {
    baseHeaders.Authorization = `Bearer ${authToken}`;
  }

  // First try multipart/form-data with field "file" (standard n8n binary webhook)
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(imageBuffer)], { type: mimeType }), filename);
  form.append('filename', filename);
  form.append('mime_type', mimeType);

  let response: globalThis.Response;
  try {
    response = await fetch(url.toString(), {
      method: 'POST',
      headers: baseHeaders,
      body: form,
      redirect: 'error',
      signal: AbortSignal.timeout(MCP_TIMEOUT_MS),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    throw Object.assign(
      new Error(
        isTimeout
          ? `Your n8n webhook / MCP URL at ${url.origin} timed out after ${MCP_TIMEOUT_MS / 1000} seconds.`
          : `Could not reach your n8n webhook / MCP URL at ${url.origin}. Check that your workflow is active and publicly reachable.`
      ),
      { statusCode: isTimeout ? 504 : 502 }
    );
  }

  // Retry as JSON payload if endpoint expects JSON instead of multipart
  if (response.status === 415 || response.status === 400) {
    try {
      const jsonRes = await fetch(url.toString(), {
        method: 'POST',
        headers: { ...baseHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: base64,
          image_base64: base64,
          mime_type: mimeType,
          filename,
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(MCP_TIMEOUT_MS),
      });
      if (jsonRes.ok) {
        response = jsonRes;
      }
    } catch {
      // Keep original response error
    }
  }

  if (!response.ok) {
    throw Object.assign(
      new Error(
        `Your n8n webhook returned HTTP ${response.status} (${response.statusText || 'Error'}). Verify the webhook is active (not paused) and accepts POST requests.`
      ),
      { statusCode: 502 }
    );
  }

  const rawText = (await response.text()).trim();
  if (!rawText) {
    throw Object.assign(
      new Error(
        'Your n8n webhook responded with an empty body. Return JSON such as {"category": "Pets", "confidence": 0.94}.'
      ),
      { statusCode: 502 }
    );
  }

  try {
    const parsedJson = JSON.parse(rawText);
    const extracted = extractPredictionFromFlexibleJson(parsedJson);
    if (!extracted) {
      throw Object.assign(
        new Error(
          'Your n8n webhook response is missing a category/label field. Return JSON such as {"category": "Pets", "confidence": 0.94}.'
        ),
        { statusCode: 502 }
      );
    }
    return { ...extracted, toolName: 'n8n webhook', transport: 'webhook_http' };
  } catch (err) {
    if ((err as { statusCode?: number })?.statusCode === 502) throw err;
    const catMatch = rawText.match(/(?:category|label|class|prediction)\s*[:=]\s*([A-Za-z0-9_ -]+)/i);
    const confMatch = rawText.match(/([0-9]+(?:\.[0-9]+)?)\s*%/) ?? rawText.match(/(?:confidence|score|probability)\s*[:=]\s*([0-9]+(?:\.[0-9]+)?)/i);
    if (catMatch) {
      const rawLabel = catMatch[1].trim();
      return {
        category: normalizeCategory(rawLabel),
        confidence: confMatch ? normalizeConfidence(confMatch[1]) : 0,
        rawLabel,
        toolName: 'n8n webhook',
        transport: 'webhook_http',
      };
    }
    throw Object.assign(
      new Error(
        'Your n8n webhook did not return valid JSON. Return JSON such as {"category": "Pets", "confidence": 0.94}.'
      ),
      { statusCode: 502 }
    );
  }
}

async function callMcpModel(
  base64: string,
  mimeType: string,
  imageBuffer: Buffer,
  rawOverrideUrl?: unknown
): Promise<{
  category: Category;
  confidence: number;
  rawLabel: string;
  toolName: string;
  transport: 'streamable_http' | 'sse' | 'webhook_http';
}> {
  const target = await resolveMcpTarget(rawOverrideUrl);
  if ('error' in target) {
    throw Object.assign(new Error(target.error), { statusCode: 400 });
  }

  let mcpError: unknown = null;
  try {
    const { client, transport } = await connectMcpClient(target.url, target.authToken);
    try {
      const toolsRes = await withTimeout(
        client.listTools(),
        10000,
        'Timed out listing tools from your MCP server.'
      );
      const tools = (toolsRes?.tools ?? []) as McpToolSummary[];
      const chosen = selectMcpTool(tools, target.toolName);
      if (!chosen) {
        const names = tools.map((t) => t.name).join(', ') || 'none';
        const msg = target.toolName
          ? `Tool "${target.toolName}" was not found on your MCP server. Available tools: ${names}.`
          : `Could not auto-detect an image classification tool on your MCP server. Available tools: ${names}. Set MCP_TOOL_NAME in .env.`;
        throw Object.assign(new Error(msg), { statusCode: 502 });
      }

      const args = buildMcpToolArgs(chosen, base64, mimeType);
      const toolResult = await withTimeout(
        client.callTool({ name: chosen.name, arguments: args }),
        MCP_TIMEOUT_MS,
        `Your MCP tool "${chosen.name}" timed out after ${MCP_TIMEOUT_MS / 1000} seconds.`
      );
      const prediction = parseMcpToolOutput(toolResult);
      return {
        ...prediction,
        toolName: chosen.name,
        transport,
      };
    } finally {
      try {
        await client.close();
      } catch {
        // Ignore close errors
      }
    }
  } catch (err) {
    mcpError = err;
  }

  // If MCP handshake did not match (e.g. standard n8n Webhook node), call as HTTP webhook POST
  try {
    return await callN8nWebhookFallback(target.url, imageBuffer, base64, mimeType, target.authToken);
  } catch (webhookErr) {
    const detail =
      webhookErr instanceof Error
        ? webhookErr.message
        : mcpError instanceof Error
          ? mcpError.message
          : 'Could not reach your MCP / n8n webhook URL.';
    throw Object.assign(new Error(detail), {
      statusCode: (webhookErr as { statusCode?: number })?.statusCode ?? 502,
    });
  }
}

function formatGeminiError(err: unknown): { statusCode: number; message: string } {
  const errObj = err as { status?: number; statusCode?: number; message?: string };
  const rawMessage = typeof errObj?.message === 'string' ? errObj.message : 'Unexpected analysis error.';
  const status = errObj?.status ?? errObj?.statusCode ?? 500;

  if (!process.env.GEMINI_API_KEY) {
    return {
      statusCode: 500,
      message: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    };
  }

  if (status === 400 && /API_KEY_INVALID|invalid api key/i.test(rawMessage)) {
    return {
      statusCode: 400,
      message: 'The configured Gemini API key appears invalid. Check it in Settings > Secrets.',
    };
  }
  if (status === 403 || /PERMISSION_DENIED/i.test(rawMessage)) {
    return {
      statusCode: 403,
      message: 'Permission denied by the Gemini API. Verify your API key in Settings > Secrets.',
    };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(rawMessage)) {
    return {
      statusCode: 429,
      message: 'Rate limit or quota reached for the Gemini API. Please wait a moment and retry.',
    };
  }
  if (status === 404 || /NOT_FOUND/i.test(rawMessage)) {
    return {
      statusCode: 502,
      message: 'The requested Gemini model was not found. Please retry later.',
    };
  }
  if (status >= 500) {
    return {
      statusCode: 502,
      message: 'The Gemini service is temporarily unavailable. Please retry in a moment.',
    };
  }
  return {
    statusCode: 400,
    message: 'Could not complete analysis for this image. Please try another image or retry.',
  };
}

async function runWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  let lastError: unknown;
  while (attempt <= maxRetries) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number; statusCode?: number })?.status ?? 0;
      const isRetryable = status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
      if (!isRetryable || attempt === maxRetries) {
        throw lastError;
      }
      const delayMs = 400 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }
  throw lastError;
}

function parseModelJson<T>(rawText: string | undefined, fallbackError: string): T {
  if (!rawText || !rawText.trim()) {
    throw new Error(fallbackError);
  }
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }
  return JSON.parse(cleaned) as T;
}

function ensureStringArray(val: unknown, maxLen: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0)
    .slice(0, maxLen);
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.get('/api/mcp/status', (_req: Request, res: Response) => {
  const envCfg = getValidatedEnvMcpUrl();
  if ('error' in envCfg) {
    res.json({ configured: false, hasAuth: false });
    return;
  }
  res.json({
    configured: true,
    host: envCfg.url.origin,
    toolName: envCfg.toolName,
    hasAuth: envCfg.hasAuth,
  });
});

const smallJsonParser = express.json({ limit: '64kb' });

app.post('/api/mcp/test', smallJsonParser, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const target = await resolveMcpTarget(body.url);
  if ('error' in target) {
    res.status(400).json({ ok: false, error: target.error });
    return;
  }
  try {
    const { client, transport } = await connectMcpClient(target.url, target.authToken);
    try {
      const toolsRes = await withTimeout(
        client.listTools(),
        10000,
        'Timed out listing tools from your MCP server.'
      );
      const tools = (toolsRes?.tools ?? []) as McpToolSummary[];
      const selected = selectMcpTool(tools, target.toolName);
      res.json({
        ok: true,
        transport,
        tools: tools.map((t) => ({ name: t.name, description: t.description ?? '' })),
        selectedTool: selected?.name ?? null,
      });
      return;
    } finally {
      try {
        await client.close();
      } catch {
        // Ignore close error
      }
    }
  } catch (mcpErr) {
    // Check if the URL is a reachable HTTP webhook (such as a standard n8n Webhook node)
    const isLikelyWebhook = /webhook/i.test(target.url.pathname);
    try {
      const probe = await fetch(target.url.toString(), {
        method: 'OPTIONS',
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
      });
      if (probe.status < 500 || isLikelyWebhook) {
        res.json({
          ok: true,
          transport: 'webhook_http',
          message:
            'Endpoint is reachable as an n8n / HTTP webhook. VisionSort AI will send images to it via POST when you analyze (expecting JSON like {"category": "Pets", "confidence": 0.94}).',
        });
        return;
      }
    } catch {
      // Fall through to offline error below
    }
    const message = mcpErr instanceof Error ? mcpErr.message : 'Failed to connect to MCP / webhook URL.';
    res.status(502).json({ ok: false, error: message });
  }
});

app.post('/api/analyze', analyzeJsonParser, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const decoded = decodeValidatedImage(body.imageBase64, body.mimeType);
  if ('error' in decoded) {
    res.status(400).json({ error: decoded.error });
    return;
  }

  const descriptionLength = sanitizeDescriptionLength(body.descriptionLength);
  const language = sanitizeLanguage(body.language);
  const threshold = clampThreshold(body.confidenceThreshold);
  const requestedSource =
    body.modelSource === 'mcp' || body.modelSource === 'custom_http' || body.modelSource === 'gemini'
      ? (body.modelSource as ModelSource)
      : body.customModelEnabled === true
        ? 'custom_http'
        : 'gemini';

  let externalPrediction: {
    category: Category;
    confidence: number;
    rawLabel: string;
    source: 'mcp' | 'custom_model';
    note: string;
  } | null = null;

  if (requestedSource === 'mcp') {
    try {
      const mcpRes = await callMcpModel(decoded.base64, decoded.mimeType, decoded.buffer, body.mcpServerUrl);
      externalPrediction = {
        category: mcpRes.category,
        confidence: mcpRes.confidence,
        rawLabel: mcpRes.rawLabel,
        source: 'mcp',
        note:
          mcpRes.transport === 'webhook_http'
            ? `Category and confidence returned by your n8n webhook (raw label: ${mcpRes.rawLabel}). Description generated by Gemini.`
            : `Category and confidence returned by your MCP model tool "${mcpRes.toolName}" (raw label: ${mcpRes.rawLabel}). Description generated by Gemini.`,
      };
    } catch (err) {
      const statusCode = (err as { statusCode?: number })?.statusCode ?? 502;
      const message = err instanceof Error ? err.message : 'MCP / n8n webhook request failed.';
      res.status(statusCode).json({ error: message });
      return;
    }
  } else if (requestedSource === 'custom_http') {
    const validatedUrl = await validateCustomModelUrl(body.customModelUrl);
    if ('error' in validatedUrl) {
      res.status(400).json({ error: validatedUrl.error });
      return;
    }
    try {
      const httpRes = await callCustomModel(validatedUrl.url, decoded.buffer, decoded.mimeType);
      externalPrediction = {
        category: httpRes.category,
        confidence: httpRes.confidence,
        rawLabel: httpRes.rawLabel,
        source: 'custom_model',
        note: `Category and confidence provided by your trained model (raw label: ${httpRes.rawLabel}). Description generated by Gemini.`,
      };
    } catch (err) {
      const statusCode = (err as { statusCode?: number })?.statusCode ?? 502;
      const message = err instanceof Error ? err.message : 'Custom model server request failed.';
      res.status(statusCode).json({ error: message });
      return;
    }
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const customPrediction = externalPrediction;

  const systemInstruction = customPrediction
    ? [
        'You are VisionSort AI, a careful visual description assistant.',
        'A user-trained classifier already predicted the image category; focus strictly on describing what is visibly present.',
        `Write every text field strictly in ${language}.`,
        lengthGuidance(descriptionLength),
        'Rules:',
        '- Only describe details clearly visible in the image. Never invent hidden details, brands, locations, or backstory.',
        '- If the image is blurry, ambiguous, occluded, or hard to interpret, set unsure=true and explain why in uncertaintyNote.',
        '- NEVER identify real people by name or guess identities, ages, or personal traits. If people appear, set containsPerson=true and refer to them generically (e.g., "a person").',
        '- Provide 3 to 5 specific visible features that help distinguish this subject from look-alikes.',
        '- Provide 2 to 6 dominant color names, a concise setting description, and 3 to 6 relevant descriptive tags (no hashtags).',
      ].join('\n')
    : [
        'You are VisionSort AI, a careful visual identification and sorting assistant.',
        'Classify each image into exactly one of these four categories:',
        '- Pets (domestic companion animals such as dogs, cats, hamsters, rabbits, pet reptiles, aquarium goldfish kept as pets)',
        '- Birds (wild or domestic birds, parrots, songbirds, raptors, waterfowl, penguins)',
        '- Ocean_Animals (wild marine fauna such as whales, dolphins, sharks, rays, turtles, octopuses, jellyfish, coral-reef fish, seals)',
        '- Other (objects, landscapes, food, vehicles, buildings, plants, people, wildlife that is not a pet/bird/ocean animal, or unclear images)',
        `Write all human-readable text fields strictly in ${language}, while keeping the "category" field strictly one of: Pets, Birds, Ocean_Animals, Other.`,
        lengthGuidance(descriptionLength),
        'Rules:',
        '- Only describe details clearly visible in the image. Do not invent facts or unseen attributes.',
        '- If you are unsure about the category or species, set unsure=true, give an honest lower confidence estimate (0-100), and explain what is unclear in uncertaintyNote.',
        '- NEVER identify real people by name or guess identities, ages, or personal details. If people appear, set containsPerson=true and refer to them generically (e.g., "a person" or "a group of people").',
        '- Provide 3 to 5 concrete visible features that set the subject apart from similar look-alikes (or note if not applicable for ambiguous scenes).',
        '- Provide 2 to 6 dominant color names, a concise setting description, and 3 to 6 concise descriptive tags (no hashtags).',
      ].join('\n');

  const schema = {
    type: 'object',
    properties: {
      category: {
        type: 'string',
        enum: ['Pets', 'Birds', 'Ocean_Animals', 'Other'],
        description: 'Top-level category.',
      },
      subject: {
        type: 'string',
        description: 'Specific subject, species, or breed if clearly visible; otherwise generic phrasing.',
      },
      confidence: {
        type: 'number',
        description: 'Model estimated confidence from 0 to 100.',
      },
      unsure: {
        type: 'boolean',
        description: 'True if the subject or species cannot be reliably determined.',
      },
      uncertaintyNote: {
        type: 'string',
        description: 'Brief explanation when unsure=true, otherwise empty string.',
      },
      containsPerson: {
        type: 'boolean',
        description: 'True if one or more real people appear in the image.',
      },
      distinguishingFeatures: {
        type: 'array',
        items: { type: 'string' },
        description: '3 to 5 visible features separating this subject from look-alikes.',
      },
      description: {
        type: 'string',
        description: 'Factual description following the requested length.',
      },
      colors: {
        type: 'array',
        items: { type: 'string' },
        description: '2 to 6 dominant colors visible in the image.',
      },
      setting: {
        type: 'string',
        description: 'Concise description of the visible environment or background.',
      },
      tags: {
        type: 'array',
        items: { type: 'string' },
        description: '3 to 6 short descriptive tags without # symbols.',
      },
    },
    required: [
      'category',
      'subject',
      'confidence',
      'unsure',
      'uncertaintyNote',
      'containsPerson',
      'distinguishingFeatures',
      'description',
      'colors',
      'setting',
      'tags',
    ],
  };

  try {
    const promptText = customPrediction
      ? `My trained classifier assigned this image to "${customPrediction.category}" (raw label: "${customPrediction.rawLabel}", confidence: ${customPrediction.confidence}%). Describe only what is visibly present in the image and list distinguishing features, colors, setting, and tags.`
      : 'Analyze this image carefully and return the structured JSON classification and description.';

    const interaction = await runWithRetry(() =>
      withTimeout(
        ai.interactions.create({
          model: GEMINI_MODEL,
          store: false,
          system_instruction: systemInstruction,
          input: [
            {
              type: 'image',
              mime_type: decoded.mimeType,
              data: decoded.base64,
            },
            {
              type: 'text',
              text: promptText,
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema,
          },
        }),
        GEMINI_TIMEOUT_MS,
        'The image analysis request timed out. Please retry.'
      )
    );

    const parsed = parseModelJson<Record<string, unknown>>(
      interaction.output_text,
      'Model returned an empty response.'
    );

    const rawCategory = customPrediction
      ? customPrediction.category
      : normalizeCategory(parsed.category);
    const confidence = customPrediction
      ? customPrediction.confidence
      : normalizeConfidence(parsed.confidence);
    const belowThreshold = confidence < threshold;
    const effectiveCategory: Category = belowThreshold ? 'Other' : rawCategory;

    const unsure = parsed.unsure === true || confidence < 45;
    let uncertaintyNote = typeof parsed.uncertaintyNote === 'string' ? parsed.uncertaintyNote.trim() : '';
    if (belowThreshold && !uncertaintyNote) {
      uncertaintyNote = `Confidence (${confidence}%) is below your threshold (${threshold}%), so it was filed as Other.`;
    }

    res.json({
      category: effectiveCategory,
      rawCategory,
      belowThreshold,
      subject:
        typeof parsed.subject === 'string' && parsed.subject.trim()
          ? parsed.subject.trim()
          : 'Unidentified subject',
      confidence,
      confidenceSource: customPrediction ? customPrediction.source : 'gemini',
      unsure,
      uncertaintyNote,
      containsPerson: parsed.containsPerson === true,
      distinguishingFeatures: ensureStringArray(parsed.distinguishingFeatures, 5),
      description:
        typeof parsed.description === 'string' && parsed.description.trim()
          ? parsed.description.trim()
          : 'No reliable description could be generated from this image.',
      colors: ensureStringArray(parsed.colors, 6),
      setting:
        typeof parsed.setting === 'string' && parsed.setting.trim()
          ? parsed.setting.trim()
          : 'Not clearly visible',
      tags: ensureStringArray(parsed.tags, 6),
      modelNote: customPrediction ? customPrediction.note : undefined,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.statusCode).json({ error: formatted.message });
  }
});

app.post('/api/compare', compareJsonParser, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const rawImages = body.images;

  if (!Array.isArray(rawImages) || rawImages.length < 2 || rawImages.length > 6) {
    res.status(400).json({ error: 'Upload between 2 and 6 images to compare.' });
    return;
  }

  const language = sanitizeLanguage(body.language);
  const descriptionLength = sanitizeDescriptionLength(body.descriptionLength);
  const threshold = clampThreshold(body.confidenceThreshold);

  const validatedImages: Array<{ name: string; mimeType: string; base64: string }> = [];
  for (let i = 0; i < rawImages.length; i += 1) {
    const item = rawImages[i] as Record<string, unknown>;
    const decoded = decodeValidatedImage(item?.imageBase64, item?.mimeType);
    if ('error' in decoded) {
      res.status(400).json({ error: `Image ${i + 1}: ${decoded.error}` });
      return;
    }
    const name =
      typeof item?.name === 'string' && item.name.trim()
        ? item.name.trim().slice(0, 80)
        : `Image ${i + 1}`;
    validatedImages.push({ name, mimeType: decoded.mimeType, base64: decoded.base64 });
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const systemInstruction = [
    'You are VisionSort AI, a careful visual comparison assistant.',
    `Compare all ${validatedImages.length} provided images side by side.`,
    'Assign each image to exactly one category: Pets, Birds, Ocean_Animals, or Other.',
    `Write all prose strictly in ${language}, while keeping each item's "category" strictly one of: Pets, Birds, Ocean_Animals, Other.`,
    lengthGuidance(descriptionLength),
    'Rules:',
    '- Base every observation strictly on what is visible in each image. Never invent details.',
    '- Never identify real people by name or guess personal details.',
    '- Return one item in "items" per image in the exact order given (index 0 to N-1).',
    '- List 2 to 5 concrete similarities (shared traits, lighting, setting, palette, or category).',
    `- List 3 to 6 key differences where each row has an "aspect" name and a "values" array of EXACTLY ${validatedImages.length} short strings aligned to Image 1..${validatedImages.length}.`,
  ].join('\n');

  const schema = {
    type: 'object',
    properties: {
      summary: { type: 'string', description: 'Brief 1 to 2 sentence comparison overview.' },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            index: { type: 'number' },
            category: { type: 'string', enum: ['Pets', 'Birds', 'Ocean_Animals', 'Other'] },
            subject: { type: 'string' },
            confidence: { type: 'number' },
            unsure: { type: 'boolean' },
            description: { type: 'string' },
            colors: { type: 'array', items: { type: 'string' } },
            setting: { type: 'string' },
          },
          required: ['index', 'category', 'subject', 'confidence', 'unsure', 'description', 'colors', 'setting'],
        },
      },
      similarities: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            aspect: { type: 'string' },
            detail: { type: 'string' },
          },
          required: ['aspect', 'detail'],
        },
      },
      differences: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            aspect: { type: 'string' },
            values: { type: 'array', items: { type: 'string' } },
          },
          required: ['aspect', 'values'],
        },
      },
    },
    required: ['summary', 'items', 'similarities', 'differences'],
  };

  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [];

  validatedImages.forEach((img, idx) => {
    inputBlocks.push({ type: 'text', text: `Image ${idx + 1} (${img.name}):` });
    inputBlocks.push({ type: 'image', mime_type: img.mimeType, data: img.base64 });
  });
  inputBlocks.push({
    type: 'text',
    text: `Compare all ${validatedImages.length} images above and output the structured JSON comparison.`,
  });

  try {
    const interaction = await runWithRetry(() =>
      withTimeout(
        ai.interactions.create({
          model: GEMINI_MODEL,
          store: false,
          system_instruction: systemInstruction,
          input: inputBlocks,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema,
          },
        }),
        GEMINI_TIMEOUT_MS,
        'The comparison request timed out. Please retry.'
      )
    );

    const parsed = parseModelJson<Record<string, unknown>>(
      interaction.output_text,
      'Model returned an empty comparison response.'
    );

    const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
    const items = validatedImages.map((img, idx) => {
      const candidate = (rawItems.find((x) => (x as { index?: number })?.index === idx) ??
        rawItems[idx] ??
        {}) as Record<string, unknown>;
      const rawCategory = normalizeCategory(candidate.category);
      const confidence = normalizeConfidence(candidate.confidence);
      const belowThreshold = confidence < threshold;
      return {
        index: idx,
        name: img.name,
        category: belowThreshold ? ('Other' as Category) : rawCategory,
        rawCategory,
        belowThreshold,
        subject:
          typeof candidate.subject === 'string' && candidate.subject.trim()
            ? candidate.subject.trim()
            : `Image ${idx + 1}`,
        confidence,
        unsure: candidate.unsure === true || confidence < 45,
        description:
          typeof candidate.description === 'string' && candidate.description.trim()
            ? candidate.description.trim()
            : 'No description provided.',
        colors: ensureStringArray(candidate.colors, 5),
        setting:
          typeof candidate.setting === 'string' && candidate.setting.trim()
            ? candidate.setting.trim()
            : 'Not clearly visible',
      };
    });

    const similarities = Array.isArray(parsed.similarities)
      ? parsed.similarities
          .map((s) => {
            const obj = s as Record<string, unknown>;
            return {
              aspect: typeof obj.aspect === 'string' ? obj.aspect.trim() : '',
              detail: typeof obj.detail === 'string' ? obj.detail.trim() : '',
            };
          })
          .filter((s) => s.aspect && s.detail)
      : [];

    const differences = Array.isArray(parsed.differences)
      ? parsed.differences
          .map((d) => {
            const obj = d as Record<string, unknown>;
            const rawVals = Array.isArray(obj.values) ? obj.values : [];
            const values = validatedImages.map((_, idx) => {
              const v = rawVals[idx];
              return typeof v === 'string' && v.trim() ? v.trim() : '—';
            });
            return {
              aspect: typeof obj.aspect === 'string' ? obj.aspect.trim() : '',
              values,
            };
          })
          .filter((d) => d.aspect)
      : [];

    res.json({
      summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
      items,
      similarities,
      differences,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.statusCode).json({ error: formatted.message });
  }
});

app.post('/api/tools/copy', analyzeJsonParser, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const decoded = decodeValidatedImage(body.imageBase64, body.mimeType);
  if ('error' in decoded) {
    res.status(400).json({ error: decoded.error });
    return;
  }

  const language = sanitizeLanguage(body.language);
  const contextHint =
    typeof body.description === 'string' ? body.description.trim().slice(0, 600) : '';

  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const systemInstruction = [
    'You generate accessible image alt text and clean social captions.',
    `Write strictly in ${language}.`,
    'Rules:',
    '- altText: Objective, screen-reader-friendly description under 160 characters. Do not start with "Image of" or "Picture of".',
    '- caption: Natural, engaging 1 to 2 sentence caption based strictly on visible details. Do not invent facts or identify real people.',
  ].join('\n');

  const schema = {
    type: 'object',
    properties: {
      altText: { type: 'string' },
      caption: { type: 'string' },
    },
    required: ['altText', 'caption'],
  };

  try {
    const interaction = await runWithRetry(() =>
      withTimeout(
        ai.interactions.create({
          model: GEMINI_MODEL,
          store: false,
          system_instruction: systemInstruction,
          input: [
            { type: 'image', mime_type: decoded.mimeType, data: decoded.base64 },
            {
              type: 'text',
              text: contextHint
                ? `Generate alt text and a caption. Reference context (verify against the image): ${contextHint}`
                : 'Generate alt text and a caption for this image.',
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema,
          },
        }),
        GEMINI_TIMEOUT_MS,
        'Alt text and caption generation timed out. Please retry.'
      )
    );

    const parsed = parseModelJson<Record<string, unknown>>(
      interaction.output_text,
      'Model returned an empty response.'
    );

    res.json({
      altText: typeof parsed.altText === 'string' ? parsed.altText.trim() : '',
      caption: typeof parsed.caption === 'string' ? parsed.caption.trim() : '',
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.statusCode).json({ error: formatted.message });
  }
});

// Unknown API routes return JSON 404
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`VisionSort AI server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
