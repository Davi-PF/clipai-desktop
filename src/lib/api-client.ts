import {
  clearStoredRefreshToken,
  getRuntimeEnvConfig,
  getStoredRefreshToken,
  storeRefreshToken,
} from '@/lib/ipc';
import type {
  ApiErrorDetail,
  ApiErrorPayload,
  DesktopAuthExchangeResponse,
  DesktopRefreshResponse,
  User,
} from '@/types/auth';

let inMemoryAccessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function clearAccessToken(): void {
  inMemoryAccessToken = null;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details: ApiErrorDetail[];
  public readonly requestId: string;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    details?: ApiErrorDetail[];
    requestId?: string;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details ?? [];
    this.requestId = params.requestId ?? 'req_unknown';
  }
}

function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.endsWith('/', end)) {
    end -= 1;
  }
  return end === value.length ? value : value.slice(0, end);
}

export function resolveApiUrl(path: string, baseUrl: string = getRuntimeEnvConfig().apiUrl): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedBase = stripTrailingSlashes(baseUrl);
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  if (normalizedBase.endsWith('/api/v1') && normalizedPath.startsWith('/api/v1/')) {
    return `${normalizedBase}${normalizedPath.slice('/api/v1'.length)}`;
  }

  return `${normalizedBase}${normalizedPath}`;
}

function isApiErrorPayload(payload: unknown): payload is ApiErrorPayload {
  if (typeof payload !== 'object' || payload === null || !('error' in payload)) {
    return false;
  }
  const errorObj = (payload as { error: unknown }).error;
  if (typeof errorObj !== 'object' || errorObj === null) {
    return false;
  }
  const candidate = errorObj as Record<string, unknown>;
  return typeof candidate.code === 'string' && typeof candidate.message === 'string';
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  try {
    const payload: unknown = await response.json();
    if (isApiErrorPayload(payload)) {
      return new ApiClientError({
        status: response.status,
        code: payload.error.code,
        message: payload.error.message,
        details: payload.error.details,
        requestId: payload.error.request_id,
      });
    }
  } catch {
    // Fallback below when response body is empty or non-JSON.
  }

  return new ApiClientError({
    status: response.status,
    code: response.status === 401 ? 'INVALID_TOKEN' : 'INTERNAL_SERVER_ERROR',
    message: 'Não foi possível comunicar com a API do CLIPAÍ. Tente novamente em instantes.',
  });
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipAuth?: boolean;
  skipRefresh?: boolean;
}

function buildRequestHeaders(options: ApiRequestOptions): Headers {
  const headers = new Headers(options.headers);
  if (options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (!options.skipAuth && inMemoryAccessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }
  return headers;
}

async function clearVaultBestEffort(): Promise<void> {
  try {
    await clearStoredRefreshToken();
  } catch {
    // Ignore keyring cleanup errors during forced sign-out.
  }
}

async function performSingleFlightRefresh(): Promise<string | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    try {
      const storedToken = await getStoredRefreshToken();
      if (!storedToken) {
        clearAccessToken();
        return null;
      }

      const response = await fetch(resolveApiUrl('/auth/desktop/refresh'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ refresh_token: storedToken }),
      });

      if (!response.ok) {
        clearAccessToken();
        await clearVaultBestEffort();
        return null;
      }

      const data = (await response.json()) as DesktopRefreshResponse;
      if (!data.access_token || !data.refresh_token) {
        clearAccessToken();
        await clearVaultBestEffort();
        return null;
      }

      await storeRefreshToken(data.refresh_token);
      setAccessToken(data.access_token);
      return data.access_token;
    } catch {
      clearAccessToken();
      await clearVaultBestEffort();
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function executeFetch(path: string, options: ApiRequestOptions): Promise<Response> {
  return fetch(resolveApiUrl(path), {
    ...options,
    headers: buildRequestHeaders(options),
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  let response = await executeFetch(path, options);

  if (response.status === 401 && !options.skipAuth && !options.skipRefresh) {
    const refreshedAccess = await performSingleFlightRefresh();
    if (refreshedAccess) {
      response = await executeFetch(path, { ...options, skipRefresh: true });
    } else {
      unauthorizedHandler?.();
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

/**
 * Exchanges a single-use deep link authorization code for desktop JWT + refresh token.
 */
export async function exchangeDesktopCode(code: string): Promise<DesktopAuthExchangeResponse> {
  const data = await apiRequest<DesktopAuthExchangeResponse>('/auth/desktop/exchange', {
    method: 'POST',
    body: { code },
    skipAuth: true,
    skipRefresh: true,
  });
  setAccessToken(data.access_token);
  return data;
}

/**
 * Rotates a stored desktop refresh token for a fresh access + refresh token pair.
 */
export async function refreshDesktopSession(refreshToken: string): Promise<DesktopRefreshResponse> {
  const data = await apiRequest<DesktopRefreshResponse>('/auth/desktop/refresh', {
    method: 'POST',
    body: { refresh_token: refreshToken },
    skipAuth: true,
    skipRefresh: true,
  });
  setAccessToken(data.access_token);
  return data;
}

/**
 * Revokes the desktop refresh token on the server and clears the in-memory access token.
 */
export async function logoutDesktopSession(refreshToken: string): Promise<void> {
  try {
    await apiRequest<void>('/auth/desktop/logout', {
      method: 'POST',
      body: { refresh_token: refreshToken },
      skipAuth: true,
      skipRefresh: true,
    });
  } finally {
    clearAccessToken();
  }
}

/**
 * Retrieves the currently authenticated user's profile (`GET /users/me`).
 */
export async function getCurrentUser(): Promise<User> {
  return apiRequest<User>('/users/me', {
    method: 'GET',
  });
}
