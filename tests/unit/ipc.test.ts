import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  AUTH_CALLBACK_EVENT,
  AUTH_ERROR_EVENT,
  CLIP_ERROR_EVENT,
  CLIP_SAVED_EVENT,
  RECORDING_STATUS_EVENT,
  cancelBrowserLogin,
  clearStoredRefreshToken,
  deleteLocalClip,
  getAppInfo,
  getEncoderInfo,
  getRecordingStatus,
  getRuntimeEnvConfig,
  getStoredRefreshToken,
  listLocalClips,
  onAuthCallback,
  onAuthError,
  onClipError,
  onClipSaved,
  onRecordingStatusChanged,
  saveReplayClip,
  startBrowserLogin,
  startReplayBuffer,
  stopReplayBuffer,
  storeRefreshToken,
  updateRecordingConfig,
} from '@/lib/ipc';
import type { AppInfo } from '@/types/ipc';
import type { EncoderInfo, LocalClip, RecordingStatus } from '@/types/recording';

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

  it('forwards recording, encoder, config, and local clips commands through Tauri IPC', async () => {
    const encoder: EncoderInfo = {
      ffmpeg_available: true,
      ffmpeg_path: 'ffmpeg.exe',
      encoder_id: 'h264_nvenc',
      label: 'NVIDIA NVENC',
      is_hardware: true,
      diagnostic_message: null,
    };
    const status: RecordingStatus = {
      is_recording: false,
      config: {
        buffer_duration_secs: 30,
        resolution: '1080p',
        fps: 60,
        hotkey: 'F8',
        capture_mic: false,
      },
      active_encoder: null,
      buffer_dir: 'C:/Temp/clipai-buffer',
      clips_dir: 'C:/Local/clips',
      last_error: null,
    };
    const clip: LocalClip = {
      id: 'clip-1',
      file_path: 'C:/Local/clips/clip_1.mp4',
      file_name: 'clip_1.mp4',
      file_size_bytes: 1_048_576,
      duration_secs: 30,
      detected_game: 'Valorant',
      created_at: '2026-12-03T23:45:00Z',
    };

    mockedInvoke
      .mockResolvedValueOnce(encoder)
      .mockResolvedValueOnce(status)
      .mockResolvedValueOnce({ ...status, is_recording: true })
      .mockResolvedValueOnce(status)
      .mockResolvedValueOnce(status)
      .mockResolvedValueOnce(clip)
      .mockResolvedValueOnce([clip])
      .mockResolvedValueOnce(undefined);

    await expect(getEncoderInfo()).resolves.toEqual(encoder);
    await expect(getRecordingStatus()).resolves.toEqual(status);
    await expect(startReplayBuffer()).resolves.toMatchObject({ is_recording: true });
    await expect(stopReplayBuffer()).resolves.toEqual(status);
    await expect(updateRecordingConfig(status.config)).resolves.toEqual(status);
    await expect(saveReplayClip()).resolves.toEqual(clip);
    await expect(listLocalClips()).resolves.toEqual([clip]);
    await deleteLocalClip('clip-1');

    expect(mockedInvoke).toHaveBeenCalledWith('update_recording_config', {
      config: status.config,
    });
    expect(mockedInvoke).toHaveBeenCalledWith('delete_local_clip', { clipId: 'clip-1' });
  });

  it('subscribes to auth and recording Tauri events and extracts payloads', async () => {
    const unlistenMock = vi.fn();
    mockedListen.mockImplementation(async (eventName, cb) => {
      if (eventName === AUTH_CALLBACK_EVENT) {
        cb({ event: AUTH_CALLBACK_EVENT, id: 1, payload: { code: 'auth_code_123' } });
      }
      if (eventName === AUTH_ERROR_EVENT) {
        cb({ event: AUTH_ERROR_EVENT, id: 2, payload: { message: 'State inválido' } });
      }
      if (eventName === CLIP_SAVED_EVENT) {
        cb({
          event: CLIP_SAVED_EVENT,
          id: 3,
          payload: { id: 'c1', file_name: 'clip_1.mp4' },
        });
      }
      if (eventName === RECORDING_STATUS_EVENT) {
        cb({ event: RECORDING_STATUS_EVENT, id: 4, payload: { is_recording: true } });
      }
      if (eventName === CLIP_ERROR_EVENT) {
        cb({ event: CLIP_ERROR_EVENT, id: 5, payload: 'Erro no buffer' });
      }
      return unlistenMock;
    });

    const callbackHandler = vi.fn();
    const errorHandler = vi.fn();
    const clipSavedHandler = vi.fn();
    const statusHandler = vi.fn();
    const clipErrorHandler = vi.fn();

    expect(await onAuthCallback(callbackHandler)).toBe(unlistenMock);
    expect(await onAuthError(errorHandler)).toBe(unlistenMock);
    expect(await onClipSaved(clipSavedHandler)).toBe(unlistenMock);
    expect(await onRecordingStatusChanged(statusHandler)).toBe(unlistenMock);
    expect(await onClipError(clipErrorHandler)).toBe(unlistenMock);

    expect(callbackHandler).toHaveBeenCalledWith({ code: 'auth_code_123' });
    expect(errorHandler).toHaveBeenCalledWith({ message: 'State inválido' });
    expect(clipSavedHandler).toHaveBeenCalledWith({ id: 'c1', file_name: 'clip_1.mp4' });
    expect(statusHandler).toHaveBeenCalledWith({ is_recording: true });
    expect(clipErrorHandler).toHaveBeenCalledWith('Erro no buffer');
  });
});
