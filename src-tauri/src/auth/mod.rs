pub mod deep_link;
pub mod keyring_store;

use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, Runtime, State};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_opener::OpenerExt;
use url::Url;
use uuid::Uuid;

use self::deep_link::parse_auth_callback_url;
use self::keyring_store::{
    clear_refresh_token, load_refresh_token, save_refresh_token, OsKeyringStore, RefreshTokenStore,
};
use crate::tray::restore_main_window;

pub const AUTH_CALLBACK_EVENT: &str = "auth:callback";
pub const AUTH_ERROR_EVENT: &str = "auth:error";

/// Payload emitted to the React frontend when a deep link authorization code is validated.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AuthCallbackEvent {
    pub code: String,
}

/// Payload emitted to the React frontend when deep link validation fails.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AuthErrorEvent {
    pub message: String,
}

/// Managed Tauri state holding single-use CSRF login state and the secure refresh token store.
pub struct AuthBridgeState {
    pending_auth_state: Mutex<Option<String>>,
    keyring_store: Mutex<Box<dyn RefreshTokenStore>>,
}

impl AuthBridgeState {
    /// Creates an auth bridge state backed by a custom [`RefreshTokenStore`].
    pub fn new(store: Box<dyn RefreshTokenStore>) -> Self {
        Self {
            pending_auth_state: Mutex::new(None),
            keyring_store: Mutex::new(store),
        }
    }

    /// Creates an auth bridge state backed by the OS native credential store (`keyring`).
    pub fn with_os_keyring() -> Self {
        Self::new(Box::new(OsKeyringStore))
    }

    /// Generates a cryptographically random `state` token and stores it as pending.
    pub fn generate_and_store_state(&self) -> Result<String, String> {
        let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
        let mut guard = self
            .pending_auth_state
            .lock()
            .map_err(|_| "Falha interna ao preparar o estado de login.".to_string())?;
        *guard = Some(token.clone());
        Ok(token)
    }

    /// Clears any pending browser login `state`.
    pub fn clear_pending_state(&self) -> Result<(), String> {
        let mut guard = self
            .pending_auth_state
            .lock()
            .map_err(|_| "Falha interna ao limpar o estado de login.".to_string())?;
        *guard = None;
        Ok(())
    }

    /// Parses a deep link callback URL, atomically consumes `pending_auth_state`, and checks equality.
    pub fn consume_and_validate_callback(&self, raw_url: &str) -> Result<String, String> {
        let parsed =
            parse_auth_callback_url(raw_url).map_err(|err| err.message_pt_br().to_string())?;

        let expected = {
            let mut guard = self
                .pending_auth_state
                .lock()
                .map_err(|_| "Falha interna ao validar o estado de login.".to_string())?;
            guard.take()
        };

        if expected.as_deref() == Some(parsed.state.as_str()) {
            Ok(parsed.code)
        } else {
            Err(
                "Validação de segurança falhou (state inválido ou expirado). Inicie o login novamente."
                    .to_string(),
            )
        }
    }

    /// Saves a refresh token in the configured credential store.
    pub fn save_token(&self, token: &str) -> Result<(), String> {
        let guard = self
            .keyring_store
            .lock()
            .map_err(|_| "Falha interna ao acessar o cofre de credenciais.".to_string())?;
        save_refresh_token(guard.as_ref(), token)
    }

    /// Loads the stored refresh token, returning `None` if missing or unreadable.
    pub fn load_token(&self) -> Option<String> {
        let guard = self.keyring_store.lock().ok()?;
        load_refresh_token(guard.as_ref())
    }

    /// Clears any stored refresh token from the configured credential store.
    pub fn clear_token(&self) -> Result<(), String> {
        let guard = self
            .keyring_store
            .lock()
            .map_err(|_| "Falha interna ao limpar o cofre de credenciais.".to_string())?;
        clear_refresh_token(guard.as_ref())
    }
}

/// Validates the web base URL and constructs `{web_base_url}/auth/desktop?state={state}`.
pub fn build_desktop_login_url(web_base_url: &str, state: &str) -> Result<String, String> {
    let mut url = Url::parse(web_base_url.trim())
        .map_err(|_| "URL do painel web inválida para autenticação.".to_string())?;

    if !matches!(url.scheme(), "http" | "https") {
        return Err("A URL do painel web deve usar protocolo http ou https.".to_string());
    }

    let trimmed_path = url.path().trim_end_matches('/');
    let desktop_path = if trimmed_path.is_empty() {
        "/auth/desktop".to_string()
    } else {
        format!("{trimmed_path}/auth/desktop")
    };

    url.set_path(&desktop_path);
    url.set_query(None);
    url.query_pairs_mut().append_pair("state", state);

    Ok(url.into())
}

/// Starts browser-based authentication by storing a fresh `state` and opening `/auth/desktop`.
#[tauri::command]
pub fn start_browser_login<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AuthBridgeState>,
    web_base_url: String,
) -> Result<String, String> {
    let auth_state = state.generate_and_store_state()?;
    let login_url = match build_desktop_login_url(&web_base_url, &auth_state) {
        Ok(url) => url,
        Err(err) => {
            let _ = state.clear_pending_state();
            return Err(err);
        }
    };

    if let Err(err) = app.opener().open_url(&login_url, None::<&str>) {
        let _ = state.clear_pending_state();
        return Err(format!(
            "Não foi possível abrir o navegador padrão para login: {err}"
        ));
    }

    Ok("waiting_browser".to_string())
}

/// Cancels an in-progress browser login attempt by clearing the pending `state`.
#[tauri::command]
pub fn cancel_browser_login(state: State<'_, AuthBridgeState>) -> Result<(), String> {
    state.clear_pending_state()
}

/// Stores the desktop refresh token securely in the Windows Credential Manager (`keyring`).
#[tauri::command]
pub fn store_refresh_token(state: State<'_, AuthBridgeState>, token: String) -> Result<(), String> {
    state.save_token(&token)
}

/// Reads the stored refresh token from the Windows Credential Manager (`keyring`).
#[tauri::command]
pub fn get_stored_refresh_token(state: State<'_, AuthBridgeState>) -> Option<String> {
    state.load_token()
}

/// Deletes the stored refresh token from the Windows Credential Manager (`keyring`).
#[tauri::command]
pub fn clear_stored_refresh_token(state: State<'_, AuthBridgeState>) -> Result<(), String> {
    state.clear_token()
}

/// Processes an incoming `clipai://` URL, brings the window forward, and notifies the React UI.
pub fn handle_incoming_deep_link<R: Runtime>(app: &AppHandle<R>, raw_url: &str) {
    restore_main_window(app);

    let auth_state = app.state::<AuthBridgeState>();
    match auth_state.consume_and_validate_callback(raw_url) {
        Ok(code) => {
            let _ = app.emit(AUTH_CALLBACK_EVENT, AuthCallbackEvent { code });
        }
        Err(message) => {
            let _ = app.emit(AUTH_ERROR_EVENT, AuthErrorEvent { message });
        }
    }
}

/// Registers the `clipai://` scheme on desktop platforms and subscribes to deep link URL events.
pub fn setup_deep_link<R: Runtime>(app: &AppHandle<R>) {
    #[cfg(any(windows, target_os = "linux"))]
    if let Err(err) = app.deep_link().register_all() {
        eprintln!("Warning: failed to register deep-link schemes at runtime: {err}");
    }

    let app_handle = app.clone();
    app.deep_link().on_open_url(move |event| {
        for url in event.urls() {
            handle_incoming_deep_link(&app_handle, url.as_str());
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex as StdMutex;

    #[derive(Default)]
    struct MockVault {
        token: StdMutex<Option<String>>,
    }

    impl RefreshTokenStore for MockVault {
        fn save_refresh_token(&self, token: &str) -> Result<(), String> {
            let mut guard = self.token.lock().expect("lock mock vault");
            *guard = Some(token.to_string());
            Ok(())
        }

        fn load_refresh_token(&self) -> Result<Option<String>, String> {
            let guard = self.token.lock().expect("lock mock vault");
            Ok(guard.clone())
        }

        fn clear_refresh_token(&self) -> Result<(), String> {
            let mut guard = self.token.lock().expect("lock mock vault");
            *guard = None;
            Ok(())
        }
    }

    #[test]
    fn build_desktop_login_url_normalizes_trailing_slash_and_appends_state() {
        let url = build_desktop_login_url("http://localhost:3000/", "state_12345678")
            .expect("http URL should succeed");
        assert_eq!(
            url,
            "http://localhost:3000/auth/desktop?state=state_12345678"
        );

        let subpath_url = build_desktop_login_url("https://clipai.com.br/app/", "state_abcdef12")
            .expect("https URL with base path should succeed");
        assert_eq!(
            subpath_url,
            "https://clipai.com.br/app/auth/desktop?state=state_abcdef12"
        );
    }

    #[test]
    fn build_desktop_login_url_rejects_unsafe_or_invalid_urls() {
        assert!(build_desktop_login_url("javascript:alert(1)", "state_12345678").is_err());
        assert!(build_desktop_login_url("file:///C:/test", "state_12345678").is_err());
        assert!(build_desktop_login_url("not-a-url", "state_12345678").is_err());
    }

    #[test]
    fn pending_state_is_validated_once_and_rejects_replay_or_mismatch() {
        let bridge = AuthBridgeState::new(Box::new(MockVault::default()));
        let state = bridge
            .generate_and_store_state()
            .expect("state generation should succeed");
        assert_eq!(state.len(), 64);

        let valid_url = format!("clipai://auth/callback?code=code_ok_1&state={state}");
        let code = bridge
            .consume_and_validate_callback(&valid_url)
            .expect("matching state should succeed");
        assert_eq!(code, "code_ok_1");

        // Second attempt with the exact same URL must fail because state is single-use.
        assert!(bridge.consume_and_validate_callback(&valid_url).is_err());
    }

    #[test]
    fn mismatched_or_cleared_state_is_rejected() {
        let bridge = AuthBridgeState::new(Box::new(MockVault::default()));
        let _state = bridge
            .generate_and_store_state()
            .expect("state generation should succeed");

        let wrong_url = "clipai://auth/callback?code=code_bad&state=wrong_state_value";
        assert!(bridge.consume_and_validate_callback(wrong_url).is_err());

        // Even after generating a new state, cancelling clears it.
        let fresh_state = bridge
            .generate_and_store_state()
            .expect("state generation should succeed");
        bridge
            .clear_pending_state()
            .expect("clearing state should succeed");
        let cancelled_url = format!("clipai://auth/callback?code=code_2&state={fresh_state}");
        assert!(bridge
            .consume_and_validate_callback(&cancelled_url)
            .is_err());
    }

    #[test]
    fn bridge_delegates_token_lifecycle_to_keyring_store() {
        let bridge = AuthBridgeState::new(Box::new(MockVault::default()));
        assert_eq!(bridge.load_token(), None);

        bridge
            .save_token("rt_secret_999")
            .expect("saving token should succeed");
        assert_eq!(bridge.load_token(), Some("rt_secret_999".to_string()));

        bridge.clear_token().expect("clearing token should succeed");
        assert_eq!(bridge.load_token(), None);
    }
}
