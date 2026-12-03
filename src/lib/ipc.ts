import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { AuthCallbackPayload, AuthErrorPayload } from '@/types/auth';
import type { AppInfo, RuntimeEnvConfig } from '@/types/ipc';

const DEFAULT_API_URL = 'http://localhost:8000/api/v1';
const DEFAULT_WEB_URL = 'http://localhost:3000';

export const AUTH_CALLBACK_EVENT = 'auth:callback';
export const AUTH_ERROR_EVENT = 'auth:error';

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
