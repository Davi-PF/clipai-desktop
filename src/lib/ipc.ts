import { invoke } from '@tauri-apps/api/core';
import type { AppInfo, RuntimeEnvConfig } from '@/types/ipc';

const DEFAULT_API_URL = 'http://localhost:8000/api/v1';
const DEFAULT_WEB_URL = 'http://localhost:3000';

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
