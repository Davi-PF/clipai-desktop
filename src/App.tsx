import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ConnectedScreen } from '@/components/auth/ConnectedScreen';
import { LoginScreen } from '@/components/auth/LoginScreen';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { getAppInfo, getRuntimeEnvConfig } from '@/lib/ipc';
import type { AppInfo } from '@/types/ipc';

function AuthWorkspace() {
  const {
    user,
    isAuthenticated,
    isLoading,
    isWaitingBrowser,
    error,
    loginWithBrowser,
    cancelWaitingBrowser,
    logout,
  } = useAuth();

  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [isDiagnosticsLoading, setIsDiagnosticsLoading] = useState<boolean>(true);
  const [diagnosticsError, setDiagnosticsError] = useState<string | null>(null);
  const envConfig = getRuntimeEnvConfig();

  const loadDiagnostics = useCallback(async () => {
    setIsDiagnosticsLoading(true);
    setDiagnosticsError(null);
    try {
      const result = await getAppInfo();
      setAppInfo(result);
    } catch {
      setDiagnosticsError(
        'Não foi possível consultar o comando get_app_info no núcleo Rust. Verifique se o aplicativo está rodando dentro do Tauri v2.',
      );
    } finally {
      setIsDiagnosticsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiagnostics();
  }, [loadDiagnostics]);

  if (isLoading) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 py-8">
        <div
          aria-busy="true"
          className="flex w-full items-center justify-center gap-3 rounded-bento border-[1.5px] border-border-muted bg-bg-surface px-5 py-6 text-mono-body text-text-secondary"
        >
          <Loader2 className="h-5 w-5 animate-spin text-success" aria-hidden="true" />
          <span>Verificando sessão segura...</span>
        </div>
      </main>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <LoginScreen
        isWaitingBrowser={isWaitingBrowser}
        error={error}
        onLogin={() => {
          void loginWithBrowser();
        }}
        onCancel={() => {
          void cancelWaitingBrowser();
        }}
      />
    );
  }

  return (
    <ConnectedScreen
      user={user}
      appInfo={appInfo}
      envConfig={envConfig}
      isDiagnosticsLoading={isDiagnosticsLoading}
      diagnosticsError={diagnosticsError}
      onRefreshDiagnostics={() => {
        void loadDiagnostics();
      }}
      onLogout={() => {
        void logout();
      }}
    />
  );
}

export function App() {
  return (
    <AuthProvider>
      <AuthWorkspace />
    </AuthProvider>
  );
}

export default App;
