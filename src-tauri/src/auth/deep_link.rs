use url::Url;

pub const DEEP_LINK_SCHEME: &str = "clipai";
pub const DEEP_LINK_HOST: &str = "auth";
pub const DEEP_LINK_PATH: &str = "/callback";

/// Validated authorization callback parameters parsed from a `clipai://auth/callback` URL.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeepLinkCallback {
    pub code: String,
    pub state: String,
}

/// Validation errors returned when parsing an incoming deep link callback URL.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DeepLinkError {
    InvalidUrl,
    InvalidScheme,
    InvalidHost,
    InvalidPath,
    MissingCode,
    MissingState,
}

impl DeepLinkError {
    /// Returns a user-facing diagnostic message in Brazilian Portuguese.
    pub fn message_pt_br(&self) -> &'static str {
        match self {
            Self::InvalidUrl => "URL de retorno de autenticação inválida.",
            Self::InvalidScheme => "Esquema de deep link não autorizado para autenticação.",
            Self::InvalidHost | Self::InvalidPath => {
                "Rota de retorno de autenticação não reconhecida."
            }
            Self::MissingCode => "Código de autorização ausente na resposta do navegador.",
            Self::MissingState => {
                "Parâmetro de segurança (state) ausente na resposta do navegador."
            }
        }
    }
}

fn sanitize_query_token(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty()
        || trimmed
            .chars()
            .any(|ch| ch.is_whitespace() || ch.is_control())
    {
        return None;
    }
    Some(trimmed.to_string())
}

/// Parses and strictly validates `clipai://auth/callback?code=...&state=...`.
pub fn parse_auth_callback_url(raw_url: &str) -> Result<DeepLinkCallback, DeepLinkError> {
    let parsed = Url::parse(raw_url.trim()).map_err(|_| DeepLinkError::InvalidUrl)?;

    if parsed.scheme() != DEEP_LINK_SCHEME {
        return Err(DeepLinkError::InvalidScheme);
    }
    if parsed.host_str() != Some(DEEP_LINK_HOST) {
        return Err(DeepLinkError::InvalidHost);
    }
    if parsed.path() != DEEP_LINK_PATH {
        return Err(DeepLinkError::InvalidPath);
    }

    let mut code: Option<String> = None;
    let mut state: Option<String> = None;

    for (key, value) in parsed.query_pairs() {
        match key.as_ref() {
            "code" => code = sanitize_query_token(&value),
            "state" => state = sanitize_query_token(&value),
            _ => {}
        }
    }

    let code = code.ok_or(DeepLinkError::MissingCode)?;
    let state = state.ok_or(DeepLinkError::MissingState)?;

    Ok(DeepLinkCallback { code, state })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_clipai_auth_callback_url() {
        let parsed =
            parse_auth_callback_url("clipai://auth/callback?code=abc_123&state=state_xyz_789")
                .expect("valid callback URL should parse");

        assert_eq!(
            parsed,
            DeepLinkCallback {
                code: "abc_123".to_string(),
                state: "state_xyz_789".to_string(),
            }
        );
    }

    #[test]
    fn parses_url_encoded_query_parameters() {
        let parsed =
            parse_auth_callback_url("clipai://auth/callback?state=st%2D01&code=cd%5F99&extra=1")
                .expect("URL-encoded parameters should decode cleanly");

        assert_eq!(parsed.code, "cd_99");
        assert_eq!(parsed.state, "st-01");
    }

    #[test]
    fn rejects_invalid_scheme() {
        let err = parse_auth_callback_url("https://auth/callback?code=abc&state=xyz")
            .expect_err("non-clipai scheme must be rejected");
        assert_eq!(err, DeepLinkError::InvalidScheme);
    }

    #[test]
    fn rejects_invalid_host_and_path() {
        let host_err = parse_auth_callback_url("clipai://other/callback?code=abc&state=xyz")
            .expect_err("unexpected host must be rejected");
        assert_eq!(host_err, DeepLinkError::InvalidHost);

        let path_err = parse_auth_callback_url("clipai://auth/login?code=abc&state=xyz")
            .expect_err("unexpected path must be rejected");
        assert_eq!(path_err, DeepLinkError::InvalidPath);
    }

    #[test]
    fn rejects_missing_or_blank_code_and_state() {
        assert_eq!(
            parse_auth_callback_url("clipai://auth/callback?state=xyz"),
            Err(DeepLinkError::MissingCode)
        );
        assert_eq!(
            parse_auth_callback_url("clipai://auth/callback?code=&state=xyz"),
            Err(DeepLinkError::MissingCode)
        );
        assert_eq!(
            parse_auth_callback_url("clipai://auth/callback?code=abc"),
            Err(DeepLinkError::MissingState)
        );
        assert_eq!(
            parse_auth_callback_url("clipai://auth/callback?code=abc&state=%20%20"),
            Err(DeepLinkError::MissingState)
        );
    }

    #[test]
    fn rejects_malformed_urls() {
        assert_eq!(
            parse_auth_callback_url("not a valid url"),
            Err(DeepLinkError::InvalidUrl)
        );
    }
}
