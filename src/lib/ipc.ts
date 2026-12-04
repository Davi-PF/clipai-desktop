import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { AuthCallbackPayload, AuthErrorPayload } from '@/types/auth';
import type { AppInfo, RuntimeEnvConfig } from '@/types/ipc';
import type {
  EncoderInfo,
  LocalClip,
  RecordingConfig,
  RecordingStatus,
} from '@/types/recording';

const DEFAULT_API_URL = 'http://localhost:8000/api/v1';
const DEFAULT_WEB_URL = 'http://localhost:3000';

export const AUTH_CALLBACK_EVENT = 'auth:callback';
export const AUTH_ERROR_EVENT = 'auth:error';
export const CLIP_SAVED_EVENT = 'clip:saved';
export const CLIP_ERROR_EVENT = 'clip:error';
export const RECORDING_STATUS_EVENT = 'recording:status-changed';

/**
 * Fetches runtime diagnostic metadata from the Rust Tauri v2 backend.
 */
export async function getAppInfo(): Promise<AppInfo> {
  return invoke<AppInfo>('get_app_info');
}

/**
 * Resolves public API and Web base URLs configured in Vite environment variables.
 */
export function getRuntimeEnvConfig(): RuntimeEnvConfig {
  return {
    apiUrl: import.meta.env.VITE_API_URL || DEFAULT_API_URL,
    webUrl: import.meta.env.VITE_WEB_URL || DEFAULT_WEB_URL,
  };
}

/**
 * Initiates browser-based login by generating a Rust-managed state and opening /auth/desktop.
 */
export async function startBrowserLogin(webBaseUrl: string): Promise<string> {
  return invoke<string>('start_browser_login', { webBaseUrl });
}

/**
 * Clears any pending browser login state in the Rust backend.
 */
export async function cancelBrowserLogin(): Promise<void> {
  return invoke<void>('cancel_browser_login');
}

/**
 * Persists the desktop refresh token in the OS secure credential store (keyring).
 */
export async function storeRefreshToken(token: string): Promise<void> {
  return invoke<void>('store_refresh_token', { token });
}

/**
 * Loads the stored refresh token from the OS secure credential store (keyring).
 */
export async function getStoredRefreshToken(): Promise<string | null> {
  return invoke<string | null>('get_stored_refresh_token');
}

/**
 * Removes any stored refresh token from the OS secure credential store (keyring).
 */
export async function clearStoredRefreshToken(): Promise<void> {
  return invoke<void>('clear_stored_refresh_token');
}

/**
 * Subscribes to validated deep link authorization callbacks emitted by Rust.
 */
export async function onAuthCallback(
  handler: (payload: AuthCallbackPayload) => void,
): Promise<UnlistenFn> {
  return listen<AuthCallbackPayload>(AUTH_CALLBACK_EVENT, (event) => {
    handler(event.payload);
  });
}

/**
 * Subscribes to deep link validation error events emitted by Rust.
 */
export async function onAuthError(
  handler: (payload: AuthErrorPayload) => void,
): Promise<UnlistenFn> {
  return listen<AuthErrorPayload>(AUTH_ERROR_EVENT, (event) => {
    handler(event.payload);
  });
}

/**
 * Probes FFmpeg availability and the highest-priority hardware H.264 encoder.
 */
export async function getEncoderInfo(): Promise<EncoderInfo> {
  return invoke<EncoderInfo>('get_encoder_info');
}

/**
 * Returns the current circular Replay Buffer status and active configuration.
 */
export async function getRecordingStatus(): Promise<RecordingStatus> {
  return invoke<RecordingStatus>('get_recording_status');
}

/**
 * Starts the circular Replay Buffer recording process in Rust.
 */
export async function startReplayBuffer(): Promise<RecordingStatus> {
  return invoke<RecordingStatus>('start_replay_buffer');
}

/**
 * Stops the active circular Replay Buffer process and cleans temporary segments.
 */
export async function stopReplayBuffer(): Promise<RecordingStatus> {
  return invoke<RecordingStatus>('stop_replay_buffer');
}

/**
 * Persists updated Replay Buffer configuration and rebinds the global hotkey if changed.
 */
export async function updateRecordingConfig(config: RecordingConfig): Promise<RecordingStatus> {
  return invoke<RecordingStatus>('update_recording_config', { config });
}

/**
 * Saves the active Replay Buffer segments into a local MP4 clip file.
 */
export async function saveReplayClip(): Promise<LocalClip> {
  return invoke<LocalClip>('save_replay_clip');
}

/**
 * Lists all saved local MP4 replay clips ordered from newest to oldest.
 */
export async function listLocalClips(): Promise<LocalClip[]> {
  return invoke<LocalClip[]>('list_local_clips');
}

/**
 * Deletes a saved local MP4 clip from disk and updates the local index.
 */
export async function deleteLocalClip(clipId: string): Promise<void> {
  return invoke<void>('delete_local_clip', { clipId });
}

/**
 * Subscribes to newly saved local clip notifications emitted by Rust.
 */
export async function onClipSaved(handler: (clip: LocalClip) => void): Promise<UnlistenFn> {
  return listen<LocalClip>(CLIP_SAVED_EVENT, (event) => {
    handler(event.payload);
  });
}

/**
 * Subscribes to Replay Buffer status synchronization events emitted by Rust.
 */
export async function onRecordingStatusChanged(
  handler: (status: RecordingStatus) => void,
): Promise<UnlistenFn> {
  return listen<RecordingStatus>(RECORDING_STATUS_EVENT, (event) => {
    handler(event.payload);
  });
}

/**
 * Subscribes to background recording or save error events emitted by Rust.
 */
export async function onClipError(handler: (message: string) => void): Promise<UnlistenFn> {
  return listen<string>(CLIP_ERROR_EVENT, (event) => {
    handler(event.payload);
  });
}
