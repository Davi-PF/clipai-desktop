import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiClientError,
  clearAccessToken,
  exchangeDesktopCode,
  getAccessToken,
  getCurrentUser,
  logoutDesktopSession,
  refreshDesktopSession,
  resolveApiUrl,
  setAccessToken,
  setUnauthorizedHandler,
} from '@/lib/api-client';
import {
  clearStoredRefreshToken,
  getStoredRefreshToken,
  storeRefreshToken,
} from '@/lib/ipc';
import type { User } from '@/types/auth';

vi.mock('@/lib/ipc', () => ({
  getRuntimeEnvConfig: () => ({
    apiUrl: 'http://localhost:8000/api/v1/',
    webUrl: 'http://localhost:3000',
  }),
  getStoredRefreshToken: vi.fn(),
  storeRefreshToken: vi.fn(),
  clearStoredRefreshToken: vi.fn(),
}));

const mockedGetStoredRefreshToken = vi.mocked(getStoredRefreshToken);
const mockedStoreRefreshToken = vi.mocked(storeRefreshToken);
const mockedClearStoredRefreshToken = vi.mocked(clearStoredRefreshToken);

const MOCK_USER: User = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  username: 'fallen_br',
  email: 'gabriel@exemplo.com.br',
  display_name: 'Gabriel Toledo',
  avatar_url: null,
  discord_linked: true,
  discord_username: 'fallen_disc',
  is_email_verified: true,
  is_2fa_enabled: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Desktop API client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearAccessToken();
    setUnauthorizedHandler(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('normalizes API URLs cleanly', () => {
    expect(resolveApiUrl('/users/me')).toBe('http://localhost:8000/api/v1/users/me');
    expect(resolveApiUrl('/api/v1/auth/desktop/exchange')).toBe(
      'http://localhost:8000/api/v1/auth/desktop/exchange',
    );
    expect(resolveApiUrl('https://custom.api/health')).toBe('https://custom.api/health');
  });

  it('exchanges desktop code and keeps access token strictly in memory', async () => {
    const storageSpy = vi.spyOn(Storage.prototype, 'setItem');
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse({
        access_token: 'jwt_access_1',
        refresh_token: 'rt_1',
        token_type: 'bearer',
        expires_in: 900,
        user: MOCK_USER,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await exchangeDesktopCode('code_abc');

    expect(response.user.username).toBe('fallen_br');
    expect(getAccessToken()).toBe('jwt_access_1');
    expect(storageSpy).not.toHaveBeenCalled();
    storageSpy.mockRestore();
  });

  it('performs single-flight 401 refresh rotation using keyring IPC and retries original request', async () => {
    setAccessToken('expired_jwt');
    mockedGetStoredRefreshToken.mockResolvedValue('rt_old');
    mockedStoreRefreshToken.mockResolvedValue(undefined);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: 'TOKEN_EXPIRED', message: 'Sua sessão expirou.' } },
          401,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: 'TOKEN_EXPIRED', message: 'Sua sessão expirou.' } },
          401,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'fresh_jwt',
          refresh_token: 'rt_rotated',
          token_type: 'bearer',
          expires_in: 900,
        }),
      )
      .mockResolvedValueOnce(jsonResponse(MOCK_USER))
      .mockResolvedValueOnce(jsonResponse(MOCK_USER));

    vi.stubGlobal('fetch', fetchMock);

    const [userA, userB] = await Promise.all([getCurrentUser(), getCurrentUser()]);

    expect(userA.username).toBe('fallen_br');
    expect(userB.username).toBe('fallen_br');
    expect(getAccessToken()).toBe('fresh_jwt');
    expect(mockedStoreRefreshToken).toHaveBeenCalledTimes(1);
    expect(mockedStoreRefreshToken).toHaveBeenCalledWith('rt_rotated');
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('clears keyring and invokes unauthorized handler when refresh fails on 401', async () => {
    setAccessToken('expired_jwt');
    mockedGetStoredRefreshToken.mockResolvedValueOnce('rt_revoked');
    mockedClearStoredRefreshToken.mockResolvedValueOnce(undefined);
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: 'TOKEN_EXPIRED', message: 'Sua sessão expirou.' } },
          401,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: 'INVALID_TOKEN', message: 'Token de atualização revogado.' } },
          401,
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(getCurrentUser()).rejects.toBeInstanceOf(ApiClientError);
    expect(getAccessToken()).toBeNull();
    expect(mockedClearStoredRefreshToken).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('handles refreshDesktopSession and logoutDesktopSession cleanly', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'jwt_refreshed',
          refresh_token: 'rt_new',
          token_type: 'bearer',
          expires_in: 900,
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    const refreshed = await refreshDesktopSession('rt_initial');
    expect(refreshed.access_token).toBe('jwt_refreshed');
    expect(getAccessToken()).toBe('jwt_refreshed');

    await logoutDesktopSession('rt_new');
    expect(getAccessToken()).toBeNull();
  });

  it('throws PT-BR fallback ApiClientError when error payload is non-JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('Server Error', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(exchangeDesktopCode('bad_code')).rejects.toMatchObject({
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: expect.stringMatching(/não foi possível comunicar com a api/i),
    });
  });
});
