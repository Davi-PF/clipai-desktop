export type AvatarSource = 'custom' | 'discord' | 'none';

export type CollectionVisibility = 'public' | 'friends' | 'private';

export interface User {
  id: string;
  username: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  avatar_source?: AvatarSource;
  has_custom_avatar?: boolean;
  bio?: string | null;
  collections_visibility?: CollectionVisibility;
  discord_linked?: boolean;
  discord_username?: string | null;
  discord_avatar_url?: string | null;
  discord_linked_at?: string | null;
  is_email_verified: boolean;
  is_2fa_enabled: boolean;
  has_password?: boolean;
  created_at?: string;
}

export interface DesktopAuthExchangeResponse {
  access_token: string;
  refresh_token: string;
  token_type: 'bearer';
  expires_in: number;
  user: User;
}

export interface DesktopRefreshResponse {
  access_token: string;
  refresh_token: string;
  token_type: 'bearer';
  expires_in: number;
}

export interface ApiErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
    request_id?: string;
  };
}

export interface AuthCallbackPayload {
  code: string;
}

export interface AuthErrorPayload {
  message: string;
}
