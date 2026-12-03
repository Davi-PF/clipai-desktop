import { useCallback, useEffect, useState } from 'react';
import { MonitorCheck, Radio } from 'lucide-react';
import { IpcStatusCard } from '@/components/IpcStatusCard';
import { TokenSwatchGrid } from '@/components/TokenSwatchGrid';
import { getAppInfo, getRuntimeEnvConfig } from '@/lib/ipc';
import type { AppInfo } from '@/types/ipc';

export function App() {
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const envConfig = getRuntimeEnvConfig();

  const loadDiagnostics = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const result = await getAppInfo();
      setAppInfo(result);
    } catch {
      setErrorMessage(
        'Não foi possível consultar o comando get_app_info no núcleo Rust. Verifique se o aplicativo está rodando dentro do Tauri v2.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiagnostics();
  }, [loadDiagnostics]);

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-5 px-5 py-6">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-bento border-[1.5px] border-border-muted bg-bg-surface px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-card border border-border-muted bg-bg-deep">
            <Radio className="h-5 w-5 text-danger" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-display-lg uppercase tracking-[0.06em] text-text-primary">
                CLIPAÍ DESKTOP
              </h1>
              <span className="rounded-control border border-warning bg-bg-deep px-2 py-0.5 text-mono-badge font-bold uppercase text-warning">
                BETA
              </span>
            </div>
            <p className="text-mono-meta text-text-secondary">
              Fundação Tauri v2 · Painel provisório de diagnóstico da Sprint 0
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 rounded-control border border-border-muted/70 bg-bg-deep px-3 py-1.5 text-mono-meta text-text-secondary">
          <MonitorCheck className="h-4 w-4 text-success" aria-hidden="true" />
          <span>Bandeja do Windows ativa · Fechar no X oculta o app</span>
        </div>
      </header>

      <IpcStatusCard
        appInfo={appInfo}
        envConfig={envConfig}
        isLoading={isLoading}
        errorMessage={errorMessage}
        onRefresh={() => {
          void loadDiagnostics();
        }}
      />

      <TokenSwatchGrid />
    </main>
  );
}

export default App;
