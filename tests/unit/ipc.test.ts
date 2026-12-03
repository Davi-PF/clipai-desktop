import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { getAppInfo, getRuntimeEnvConfig } from '@/lib/ipc';
import type { AppInfo } from '@/types/ipc';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);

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

    expect(mockedInvoke).toHaveBeenCalledTimes(1);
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
});
