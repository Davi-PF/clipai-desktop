import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  AUTH_CALLBACK_EVENT,
  AUTH_ERROR_EVENT,
  cancelBrowserLogin,
  clearStoredRefreshToken,
  getAppInfo,
  getRuntimeEnvConfig,
  getStoredRefreshToken,
  onAuthCallback,
  onAuthError,
  startBrowserLogin,
  storeRefreshToken,
} from '@/lib/ipc';
import type { AppInfo } from '@/types/ipc';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);
const mockedListen = vi.mocked(listen);

describe('IPC client wrapper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('invokes the get_app_info Tauri v2 command and returns typed metadata', async () => {
    const payload: AppInfo = {
      name: 'CLIPAÍ Desktop',
      version: '0.1.0',
      os: 'windows',
      arch: 'x86_64',
      status: 'ready',
    };
    mockedInvoke.mockResolvedValueOnce(payload);

    const result = await getAppInfo();

    expect(mockedInvoke).toHaveBeenCalledWith('get_app_info');
    expect(result).toEqual(payload);
  });

  it('propagates errors when the Tauri IPC invoke call fails', async () => {
    mockedInvoke.mockRejectedValueOnce(new Error('IPC unavailable'));

    await expect(getAppInfo()).rejects.toThrow('IPC unavailable');
  });

  it('returns runtime environment URLs with local defaults', () => {
    const config = getRuntimeEnvConfig();

    expect(config.apiUrl).toBeTruthy();
    expect(config.webUrl).toBeTruthy();
  });

  it('forwards browser login, cancellation, and keyring commands through Tauri IPC', async () => {
    mockedInvoke
      .mockResolvedValueOnce('waiting_browser')
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce('rt_secret')
      .mockResolvedValueOnce(undefined);

    await expect(startBrowserLogin('http://localhost:3000')).resolves.toBe('waiting_browser');
    await cancelBrowserLogin();
    await storeRefreshToken('rt_secret');
    await expect(getStoredRefreshToken()).resolves.toBe('rt_secret');
    await clearStoredRefreshToken();

    expect(mockedInvoke).toHaveBeenNthCalledWith(1, 'start_browser_login', {
      webBaseUrl: 'http://localhost:3000',
    });
    expect(mockedInvoke).toHaveBeenNthCalledWith(2, 'cancel_browser_login');
    expect(mockedInvoke).toHaveBeenNthCalledWith(3, 'store_refresh_token', {
      token: 'rt_secret',
    });
    expect(mockedInvoke).toHaveBeenNthCalledWith(4, 'get_stored_refresh_token');
    expect(mockedInvoke).toHaveBeenNthCalledWith(5, 'clear_stored_refresh_token');
  });

  it('subscribes to auth:callback and auth:error Tauri events and extracts payloads', async () => {
    const unlistenMock = vi.fn();
    mockedListen.mockImplementation(async (eventName, cb) => {
      if (eventName === AUTH_CALLBACK_EVENT) {
        cb({
          event: AUTH_CALLBACK_EVENT,
          id: 1,
          payload: { code: 'auth_code_123' },
        });
      }
      if (eventName === AUTH_ERROR_EVENT) {
        cb({
          event: AUTH_ERROR_EVENT,
          id: 2,
          payload: { message: 'State inválido' },
        });
      }
      return unlistenMock;
    });

    const callbackHandler = vi.fn();
    const errorHandler = vi.fn();

    const unlistenCb = await onAuthCallback(callbackHandler);
    const unlistenErr = await onAuthError(errorHandler);

    expect(callbackHandler).toHaveBeenCalledWith({ code: 'auth_code_123' });
    expect(errorHandler).toHaveBeenCalledWith({ message: 'State inválido' });
    expect(unlistenCb).toBe(unlistenMock);
    expect(unlistenErr).toBe(unlistenMock);
  });
});
