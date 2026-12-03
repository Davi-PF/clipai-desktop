import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiClientError,
  clearAccessToken,
  exchangeDesktopCode,
  getCurrentUser,
  logoutDesktopSession,
  refreshDesktopSession,
  setUnauthorizedHandler,
} from '@/lib/api-client';
import {
  cancelBrowserLogin,
  clearStoredRefreshToken,
  getRuntimeEnvConfig,
  getStoredRefreshToken,
  onAuthCallback,
  onAuthError,
  startBrowserLogin,
  storeRefreshToken,
} from '@/lib/ipc';
import type { User } from '@/types/auth';

export interface AuthContextValue {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isWaitingBrowser: boolean;
  error: string | null;
  loginWithBrowser: () => Promise<void>;
  cancelWaitingBrowser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError || err instanceof Error) {
    return err.message || fallback;
  }
  if (typeof err === 'string' && err.trim().length > 0) {
    return err;
  }
  return fallback;
}

async function clearVaultSilently(): Promise<void> {
  try {
    await clearStoredRefreshToken();
  } catch {
    // Ignore keyring cleanup errors when resetting session.
  }
}

export function AuthProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isWaitingBrowser, setIsWaitingBrowser] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    setUnauthorizedHandler(() => {
      if (active) {
        setUser(null);
        setIsWaitingBrowser(false);
        setError('Sua sessão expirou. Faça login novamente pelo navegador.');
      }
    });

    async function restoreSession() {
      try {
        const storedToken = await getStoredRefreshToken();
        if (!storedToken) {
          return;
        }
        const refreshed = await refreshDesktopSession(storedToken);
        await storeRefreshToken(refreshed.refresh_token);
        const currentUser = await getCurrentUser();
        if (active) {
          setUser(currentUser);
        }
      } catch {
        clearAccessToken();
        await clearVaultSilently();
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void restoreSession();

    return () => {
      active = false;
      setUnauthorizedHandler(null);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    let unlistenCallback: (() => void) | undefined;
    let unlistenError: (() => void) | undefined;

    async function bindAuthEvents() {
      const cbUnlisten = await onAuthCallback(async ({ code }) => {
        if (!mounted) {
          return;
        }
        setIsWaitingBrowser(false);
        setIsLoading(true);
        setError(null);
        try {
          const session = await exchangeDesktopCode(code);
          await storeRefreshToken(session.refresh_token);
          if (mounted) {
            setUser(session.user);
          }
        } catch (err) {
          clearAccessToken();
          if (mounted) {
            setError(
              extractErrorMessage(
                err,
                'Não foi possível concluir o login pelo navegador. Tente novamente.',
              ),
            );
          }
        } finally {
          if (mounted) {
            setIsLoading(false);
          }
        }
      });

      const errUnlisten = await onAuthError(({ message }) => {
        if (!mounted) {
          return;
        }
        setIsWaitingBrowser(false);
        setError(message || 'Não foi possível validar o retorno do navegador.');
      });

      if (!mounted) {
        cbUnlisten();
        errUnlisten();
        return;
      }

      unlistenCallback = cbUnlisten;
      unlistenError = errUnlisten;
    }

    void bindAuthEvents();

    return () => {
      mounted = false;
      unlistenCallback?.();
      unlistenError?.();
    };
  }, []);

  const loginWithBrowser = useCallback(async () => {
    setError(null);
    try {
      const { webUrl } = getRuntimeEnvConfig();
      await startBrowserLogin(webUrl);
      setIsWaitingBrowser(true);
    } catch (err) {
      setIsWaitingBrowser(false);
      setError(
        extractErrorMessage(
          err,
          'Não foi possível abrir o navegador para autenticação. Tente novamente.',
        ),
      );
    }
  }, []);

  const cancelWaitingBrowser = useCallback(async () => {
    setIsWaitingBrowser(false);
    try {
      await cancelBrowserLogin();
    } catch {
      // Ignore cancellation errors if state was already cleared.
    }
  }, []);

  const logout = useCallback(async () => {
    setError(null);
    setIsWaitingBrowser(false);
    try {
      const storedToken = await getStoredRefreshToken();
      if (storedToken) {
        await logoutDesktopSession(storedToken);
      }
    } catch {
      // Proceed with local vault cleanup even if server revocation fails.
    } finally {
      clearAccessToken();
      await clearVaultSilently();
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      isWaitingBrowser,
      error,
      loginWithBrowser,
      cancelWaitingBrowser,
      logout,
    }),
    [
      user,
      isLoading,
      isWaitingBrowser,
      error,
      loginWithBrowser,
      cancelWaitingBrowser,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de um AuthProvider.');
  }
  return ctx;
}
