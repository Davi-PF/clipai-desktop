import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { App } from '@/App';
import { clearAccessToken, getAccessToken } from '@/lib/api-client';
import type { User } from '@/types/auth';
import type { AppInfo } from '@/types/ipc';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);
const mockedListen = vi.mocked(listen);

const MOCK_APP_INFO: AppInfo = {
  name: 'CLIPAÍ Desktop',
  version: '0.1.0',
  os: 'windows',
  arch: 'x86_64',
  status: 'ready',
};

const MOCK_USER: User = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  username: 'fallen_br',
  email: 'gabriel@exemplo.com.br',
  display_name: 'Gabriel Toledo',
  avatar_url: 'https://cdn.clipai.com.br/avatar.webp',
  discord_linked: true,
  discord_username: 'fallen_disc',
  is_email_verified: true,
  is_2fa_enabled: true,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('CLIPAÍ Desktop Auth & Diagnostic App', () => {
  let eventHandlers: Record<string, (event: { payload: unknown }) => void>;
  let storedToken: string | null;

  beforeEach(() => {
    vi.clearAllMocks();
    clearAccessToken();
    eventHandlers = {};
    storedToken = null;

    mockedListen.mockImplementation(async (eventName, cb) => {
      eventHandlers[eventName] = cb as (event: { payload: unknown }) => void;
      return vi.fn();
    });

    mockedInvoke.mockImplementation(async (command, args) => {
      switch (command) {
        case 'get_app_info':
          return MOCK_APP_INFO;
        case 'get_encoder_info':
          return {
            ffmpeg_available: true,
            ffmpeg_path: 'ffmpeg.exe',
            encoder_id: 'h264_nvenc',
            label: 'NVIDIA NVENC',
            is_hardware: true,
            diagnostic_message: null,
          };
        case 'get_recording_status':
          return {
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
        case 'list_local_clips':
          return [];
        case 'get_stored_refresh_token':
          return storedToken;
        case 'store_refresh_token':
          storedToken = (args as { token: string }).token;
          return undefined;
        case 'clear_stored_refresh_token':
          storedToken = null;
          return undefined;
        case 'start_browser_login':
          return 'waiting_browser';
        case 'cancel_browser_login':
          return undefined;
        default:
          throw new Error(`Unexpected command: ${command}`);
      }
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders unauthenticated login screen, awaits browser login, and supports cancellation', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'CLIPAÍ DESKTOP' })).toBeInTheDocument();
    expect(screen.getByText('BETA')).toBeInTheDocument();

    const loginBtn = screen.getByRole('button', { name: /entrar pelo navegador/i });
    await user.click(loginBtn);

    expect(mockedInvoke).toHaveBeenCalledWith('start_browser_login', {
      webBaseUrl: expect.any(String),
    });
    expect(screen.getByText(/aguardando autorização no navegador/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cancelar/i }));

    expect(mockedInvoke).toHaveBeenCalledWith('cancel_browser_login');
    expect(screen.getByRole('button', { name: /entrar pelo navegador/i })).toBeInTheDocument();
  });

  it('completes login when deep link auth:callback arrives and persists refresh token in keyring', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse({
        access_token: 'jwt_from_exchange',
        refresh_token: 'rt_persisted_1',
        token_type: 'bearer',
        expires_in: 900,
        user: MOCK_USER,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await screen.findByRole('button', { name: /entrar pelo navegador/i });
    await user.click(screen.getByRole('button', { name: /entrar pelo navegador/i }));

    await act(async () => {
      eventHandlers['auth:callback']?.({ payload: { code: 'one_time_code_xyz' } });
    });

    expect(await screen.findByRole('heading', { name: 'Gabriel Toledo' })).toBeInTheDocument();
    expect(screen.getByText('@fallen_br')).toBeInTheDocument();
    expect(screen.getByText('Discord: fallen_disc')).toBeInTheDocument();
    expect(screen.getByText('Conectado à API')).toBeInTheDocument();
    expect(screen.getByText('v0.1.0')).toBeInTheDocument();
    expect(storedToken).toBe('rt_persisted_1');
    expect(getAccessToken()).toBe('jwt_from_exchange');

    // Verify avatar fallback renders initials if remote image fails to load.
    const avatarImg = screen.getByAltText('Avatar de Gabriel Toledo');
    fireEvent.error(avatarImg);
    expect(screen.getByLabelText('Iniciais de Gabriel Toledo')).toHaveTextContent('GT');
  });

  it('restores session silently from keyring on startup and clears keyring on logout', async () => {
    const user = userEvent.setup();
    storedToken = 'rt_saved_on_disk';

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'jwt_restored',
          refresh_token: 'rt_rotated_2',
          token_type: 'bearer',
          expires_in: 900,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ...MOCK_USER,
          avatar_url: null,
          discord_linked: false,
          discord_username: null,
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Gabriel Toledo' })).toBeInTheDocument();
    expect(storedToken).toBe('rt_rotated_2');
    expect(screen.queryByText(/discord/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /sair da conta/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /entrar pelo navegador/i })).toBeInTheDocument();
    });
    expect(storedToken).toBeNull();
    expect(getAccessToken()).toBeNull();
    expect(mockedInvoke).toHaveBeenCalledWith('clear_stored_refresh_token');
  });

  it('displays PT-BR error alert when auth:error event arrives', async () => {
    render(<App />);
    await screen.findByRole('button', { name: /entrar pelo navegador/i });

    await act(async () => {
      eventHandlers['auth:error']?.({
        payload: { message: 'Validação de segurança falhou (state inválido ou expirado).' },
      });
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/state inválido ou expirado/i);
  });

  it('shows diagnostic error banner in connected view when get_app_info fails', async () => {
    storedToken = 'rt_saved';
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'jwt_restored',
          refresh_token: 'rt_rotated',
          token_type: 'bearer',
          expires_in: 900,
        }),
      )
      .mockResolvedValueOnce(jsonResponse(MOCK_USER));
    vi.stubGlobal('fetch', fetchMock);

    mockedInvoke.mockImplementation(async (command) => {
      if (command === 'get_app_info') {
        throw new Error('bridge error');
      }
      if (command === 'get_encoder_info') {
        return {
          ffmpeg_available: true,
          ffmpeg_path: 'ffmpeg.exe',
          encoder_id: 'libx264',
          label: 'CPU Fallback (x264)',
          is_hardware: false,
          diagnostic_message: null,
        };
      }
      if (command === 'get_recording_status') {
        return {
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
      }
      if (command === 'list_local_clips') {
        return [];
      }
      if (command === 'get_stored_refresh_token') {
        return storedToken;
      }
      if (command === 'store_refresh_token') {
        return undefined;
      }
      return undefined;
    });

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Gabriel Toledo' })).toBeInTheDocument();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/não foi possível consultar o comando get_app_info/i);

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /atualizar diagnóstico/i }));
    expect(mockedInvoke).toHaveBeenCalledWith('get_app_info');
  });

  it('clears keyring on failed silent restore and surfaces login launch or exchange errors', async () => {
    const user = userEvent.setup();
    storedToken = 'rt_expired_on_boot';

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
          { error: { code: 'INVALID_DESKTOP_CODE', message: 'Código expirado.' } },
          400,
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    expect(await screen.findByRole('button', { name: /entrar pelo navegador/i })).toBeInTheDocument();
    expect(storedToken).toBeNull();

    await act(async () => {
      eventHandlers['auth:callback']?.({ payload: { code: 'expired_code' } });
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Código expirado.');

    mockedInvoke.mockRejectedValueOnce(new Error('Falha ao abrir navegador'));
    await user.click(screen.getByRole('button', { name: /entrar pelo navegador/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao abrir navegador');
  });
});
