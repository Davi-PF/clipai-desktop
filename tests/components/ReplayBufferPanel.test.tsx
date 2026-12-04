import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { ReplayBufferPanel } from '@/components/recording/ReplayBufferPanel';
import type { EncoderInfo, LocalClip, RecordingConfig, RecordingStatus } from '@/types/recording';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);
const mockedListen = vi.mocked(listen);

const BASE_CONFIG: RecordingConfig = {
  buffer_duration_secs: 30,
  resolution: '1080p',
  fps: 60,
  hotkey: 'F8',
  capture_mic: false,
};

const HARDWARE_ENCODER: EncoderInfo = {
  ffmpeg_available: true,
  ffmpeg_path: 'C:/ffmpeg/ffmpeg.exe',
  encoder_id: 'h264_nvenc',
  label: 'NVIDIA NVENC',
  is_hardware: true,
  diagnostic_message: null,
};

describe('ReplayBufferPanel', () => {
  let eventHandlers: Record<string, (event: { payload: unknown }) => void>;
  let currentStatus: RecordingStatus;
  let clipsStore: LocalClip[];
  let encoderState: EncoderInfo;

  beforeEach(() => {
    vi.clearAllMocks();
    eventHandlers = {};
    encoderState = { ...HARDWARE_ENCODER };
    clipsStore = [];
    currentStatus = {
      is_recording: false,
      config: { ...BASE_CONFIG },
      active_encoder: null,
      buffer_dir: 'C:/Temp/clipai-buffer',
      clips_dir: 'C:/Local/clips',
      last_error: null,
    };

    mockedListen.mockImplementation(async (eventName, cb) => {
      eventHandlers[eventName] = cb as (event: { payload: unknown }) => void;
      return vi.fn();
    });

    mockedInvoke.mockImplementation(async (command, args) => {
      switch (command) {
        case 'get_encoder_info':
          return encoderState;
        case 'get_recording_status':
          return currentStatus;
        case 'list_local_clips':
          return clipsStore;
        case 'start_replay_buffer':
          currentStatus = {
            ...currentStatus,
            is_recording: true,
            active_encoder: encoderState.label,
          };
          return currentStatus;
        case 'stop_replay_buffer':
          currentStatus = {
            ...currentStatus,
            is_recording: false,
            active_encoder: null,
          };
          return currentStatus;
        case 'update_recording_config': {
          const nextConfig = (args as { config: RecordingConfig }).config;
          currentStatus = { ...currentStatus, config: nextConfig };
          return currentStatus;
        }
        case 'save_replay_clip': {
          const saved: LocalClip = {
            id: 'clip-manual-1',
            file_path: 'C:/Local/clips/clip_manual.mp4',
            file_name: 'clip_manual.mp4',
            file_size_bytes: 12_582_912,
            duration_secs: 30,
            detected_game: 'CS2',
            created_at: '2026-12-03T23:50:00Z',
          };
          clipsStore = [saved, ...clipsStore];
          return saved;
        }
        case 'delete_local_clip': {
          const clipId = (args as { clipId: string }).clipId;
          clipsStore = clipsStore.filter((item) => item.id !== clipId);
          return undefined;
        }
        default:
          throw new Error(`Unexpected IPC command: ${command}`);
      }
    });
  });

  it('renders encoder badge, toggles buffer start/stop, updates settings, and lists saved clips', async () => {
    const user = userEvent.setup();
    render(<ReplayBufferPanel />);

    expect(await screen.findByText('NVIDIA NVENC • GPU')).toBeInTheDocument();
    expect(screen.getByText('INATIVO')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /iniciar buffer/i }));
    expect(await screen.findByText('GRAVANDO BUFFER')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /parar buffer/i })).toBeInTheDocument();

    // Update quick settings: 60s, 720p, 30 FPS, mic toggle, and hotkey F9.
    await user.click(screen.getByRole('button', { name: '60s' }));
    await user.click(screen.getByRole('button', { name: '720p' }));
    await user.click(screen.getByRole('button', { name: '30 FPS' }));
    await user.click(screen.getByRole('switch'));

    const hotkeyInput = screen.getByLabelText(/atalho global de captura/i);
    await user.clear(hotkeyInput);
    await user.type(hotkeyInput, 'F9');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('update_recording_config', {
        config: {
          buffer_duration_secs: 60,
          resolution: '720p',
          fps: 30,
          hotkey: 'F9',
          capture_mic: true,
        },
      });
    });

    // Save clip manually
    await user.click(screen.getByRole('button', { name: /salvar clipe \(F9\)/i }));
    expect(await screen.findByText('clip_manual.mp4')).toBeInTheDocument();
    expect(screen.getByText('CS2')).toBeInTheDocument();
    expect(screen.getByText('Pronto para envio na Sprint 3')).toBeInTheDocument();

    // Receive async clip:saved event from global hotkey
    await act(async () => {
      eventHandlers['clip:saved']?.({
        payload: {
          id: 'clip-hotkey-2',
          file_path: 'C:/Local/clips/clip_valorant.mp4',
          file_name: 'clip_valorant.mp4',
          file_size_bytes: 8_388_608,
          duration_secs: 30,
          detected_game: 'Valorant',
          created_at: '2026-12-03T23:55:00Z',
        },
      });
    });

    expect(await screen.findByText('clip_valorant.mp4')).toBeInTheDocument();
    expect(screen.getByText('Valorant')).toBeInTheDocument();

    // Delete a local clip
    await user.click(screen.getByRole('button', { name: /excluir clipe local clip_manual.mp4/i }));
    await waitFor(() => {
      expect(screen.queryByText('clip_manual.mp4')).not.toBeInTheDocument();
    });

    // Stop buffer
    await user.click(screen.getByRole('button', { name: /parar buffer/i }));
    expect(await screen.findByText('INATIVO')).toBeInTheDocument();
  });

  it('shows warning banner when FFmpeg is unavailable and surfaces clip:error events', async () => {
    encoderState = {
      ffmpeg_available: false,
      ffmpeg_path: null,
      encoder_id: 'unavailable',
      label: 'FFmpeg ausente',
      is_hardware: false,
      diagnostic_message: 'FFmpeg não encontrado no PATH.',
    };

    render(<ReplayBufferPanel />);

    expect(await screen.findByText('FFmpeg não detectado neste computador')).toBeInTheDocument();
    expect(screen.getByText('FFmpeg não encontrado no PATH.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /iniciar buffer/i })).toBeDisabled();

    await act(async () => {
      eventHandlers['clip:error']?.({ payload: 'Erro ao montar arquivo MP4.' });
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Erro ao montar arquivo MP4.');
  });
});
