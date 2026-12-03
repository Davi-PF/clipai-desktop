use keyring::{Entry, Error as KeyringError};

pub const KEYRING_SERVICE: &str = "com.clipai.desktop";
pub const KEYRING_ACCOUNT: &str = "refresh_token";

/// Abstraction over secure credential storage so unit tests can mock the OS vault.
pub trait RefreshTokenStore: Send + Sync {
    fn save_refresh_token(&self, token: &str) -> Result<(), String>;
    fn load_refresh_token(&self) -> Result<Option<String>, String>;
    fn clear_refresh_token(&self) -> Result<(), String>;
}

/// Production credential store backed by the OS native vault (Windows Credential Manager).
#[derive(Debug, Default, Clone, Copy)]
pub struct OsKeyringStore;

impl OsKeyringStore {
    fn entry() -> Result<Entry, String> {
        Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
            .map_err(|err| format!("Não foi possível acessar o cofre de credenciais: {err}"))
    }
}

impl RefreshTokenStore for OsKeyringStore {
    fn save_refresh_token(&self, token: &str) -> Result<(), String> {
        let trimmed = token.trim();
        if trimmed.is_empty() {
            return Err("O token de atualização não pode ser vazio.".to_string());
        }

        let entry = Self::entry()?;
        entry
            .set_password(trimmed)
            .map_err(|err| format!("Não foi possível salvar a sessão segura: {err}"))
    }

    fn load_refresh_token(&self) -> Result<Option<String>, String> {
        let entry = Self::entry()?;
        match entry.get_password() {
            Ok(secret) => Ok(Some(secret).filter(|value| !value.trim().is_empty())),
            Err(KeyringError::NoEntry) => Ok(None),
            Err(err) => Err(format!("Não foi possível ler a sessão segura: {err}")),
        }
    }

    fn clear_refresh_token(&self) -> Result<(), String> {
        let entry = Self::entry()?;
        match entry.delete_credential() {
            Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
            Err(err) => Err(format!("Não foi possível remover a sessão segura: {err}")),
        }
    }
}

/// Persists a refresh token into the provided secure credential store.
pub fn save_refresh_token(store: &dyn RefreshTokenStore, token: &str) -> Result<(), String> {
    store.save_refresh_token(token)
}

/// Loads the stored refresh token from the provided credential store, returning `None` if absent.
pub fn load_refresh_token(store: &dyn RefreshTokenStore) -> Option<String> {
    store.load_refresh_token().ok().flatten()
}

/// Removes any stored refresh token from the provided credential store.
pub fn clear_refresh_token(store: &dyn RefreshTokenStore) -> Result<(), String> {
    store.clear_refresh_token()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    #[derive(Default)]
    struct InMemoryTokenStore {
        secret: Mutex<Option<String>>,
        fail_reads: bool,
    }

    impl RefreshTokenStore for InMemoryTokenStore {
        fn save_refresh_token(&self, token: &str) -> Result<(), String> {
            let trimmed = token.trim();
            if trimmed.is_empty() {
                return Err("O token de atualização não pode ser vazio.".to_string());
            }
            let mut guard = self
                .secret
                .lock()
                .map_err(|_| "Falha ao travar cofre em memória".to_string())?;
            *guard = Some(trimmed.to_string());
            Ok(())
        }

        fn load_refresh_token(&self) -> Result<Option<String>, String> {
            if self.fail_reads {
                return Err("Falha simulada ao ler o cofre".to_string());
            }
            let guard = self
                .secret
                .lock()
                .map_err(|_| "Falha ao travar cofre em memória".to_string())?;
            Ok(guard.clone())
        }

        fn clear_refresh_token(&self) -> Result<(), String> {
            let mut guard = self
                .secret
                .lock()
                .map_err(|_| "Falha ao travar cofre em memória".to_string())?;
            *guard = None;
            Ok(())
        }
    }

    #[test]
    fn store_constants_match_desktop_identifier_and_account() {
        assert_eq!(KEYRING_SERVICE, "com.clipai.desktop");
        assert_eq!(KEYRING_ACCOUNT, "refresh_token");
    }

    #[test]
    fn save_load_rotate_and_clear_refresh_token_roundtrip() {
        let store = InMemoryTokenStore::default();

        assert_eq!(load_refresh_token(&store), None);

        save_refresh_token(&store, "rt_initial_123").expect("save should succeed");
        assert_eq!(
            load_refresh_token(&store),
            Some("rt_initial_123".to_string())
        );

        save_refresh_token(&store, "rt_rotated_456").expect("rotation save should succeed");
        assert_eq!(
            load_refresh_token(&store),
            Some("rt_rotated_456".to_string())
        );

        clear_refresh_token(&store).expect("clear should succeed");
        assert_eq!(load_refresh_token(&store), None);

        clear_refresh_token(&store).expect("clearing empty vault should remain idempotent");
    }

    #[test]
    fn save_rejects_blank_refresh_token() {
        let store = InMemoryTokenStore::default();
        let err = save_refresh_token(&store, "   ").expect_err("blank token must be rejected");
        assert!(err.contains("vazio"));
    }

    #[test]
    fn load_returns_none_when_store_errors() {
        let store = InMemoryTokenStore {
            secret: Mutex::new(Some("rt_hidden".to_string())),
            fail_reads: true,
        };
        assert_eq!(load_refresh_token(&store), None);
    }
}
