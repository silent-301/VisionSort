import type {
  AnalysisResult,
  AppSettings,
  CompareResult,
  CopyToolsResult,
  McpStatusResponse,
  McpTestResponse,
} from '../types';

async function parseErrorResponse(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error.trim();
    }
  } catch {
    // Fall back to status text
  }
  return `Request failed with status ${response.status}. Please retry.`;
}

export async function analyzeImageApi(params: {
  imageBase64: string;
  mimeType: string;
  settings: AppSettings;
}): Promise<AnalysisResult> {
  const response = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
      descriptionLength: params.settings.descriptionLength,
      language: params.settings.language,
      confidenceThreshold: params.settings.confidenceThreshold,
      modelSource: params.settings.modelSource,
      mcpServerUrl: params.settings.mcpServerUrl.trim(),
      customModelEnabled: params.settings.modelSource === 'custom_http',
      customModelUrl: params.settings.customModelUrl.trim(),
    }),
  });

  if (!response.ok) {
    throw new Error(await parseErrorResponse(response));
  }

  return (await response.json()) as AnalysisResult;
}

export async function compareImagesApi(params: {
  images: Array<{ name: string; mimeType: string; imageBase64: string }>;
  settings: AppSettings;
}): Promise<CompareResult> {
  const response = await fetch('/api/compare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      images: params.images,
      language: params.settings.language,
      descriptionLength: params.settings.descriptionLength,
      confidenceThreshold: params.settings.confidenceThreshold,
    }),
  });

  if (!response.ok) {
    throw new Error(await parseErrorResponse(response));
  }

  return (await response.json()) as CompareResult;
}

export async function generateCopyApi(params: {
  imageBase64: string;
  mimeType: string;
  language: string;
  description?: string;
}): Promise<CopyToolsResult> {
  const response = await fetch('/api/tools/copy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    throw new Error(await parseErrorResponse(response));
  }

  return (await response.json()) as CopyToolsResult;
}

export async function getMcpStatusApi(): Promise<McpStatusResponse> {
  const response = await fetch('/api/mcp/status');
  if (!response.ok) {
    return { configured: false, hasAuth: false };
  }
  return (await response.json()) as McpStatusResponse;
}

export async function testMcpConnectionApi(overrideUrl?: string): Promise<McpTestResponse> {
  const response = await fetch('/api/mcp/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: overrideUrl?.trim() || undefined }),
  });
  const data = (await response.json()) as McpTestResponse;
  if (!response.ok && data.ok !== false) {
    return { ok: false, error: `Connection test failed with HTTP ${response.status}.` };
  }
  return data;
}
