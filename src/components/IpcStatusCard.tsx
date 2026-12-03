import { Activity, AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';
import type { AppInfo, RuntimeEnvConfig } from '@/types/ipc';

interface IpcStatusCardProps {
  appInfo: AppInfo | null;
  envConfig: RuntimeEnvConfig;
  isLoading: boolean;
  errorMessage: string | null;
  onRefresh: () => void;
}

function StatusBadge({
  isLoading,
  errorMessage,
  status,
}: {
  isLoading: boolean;
  errorMessage: string | null;
  status: string | null;
}) {
  if (isLoading) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-control border border-warning/60 bg-bg-elevated px-2.5 py-1 text-mono-badge text-warning">
        Sincronizando IPC...
      </span>
    );
  }

  if (errorMessage) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-control border border-danger bg-danger-surface px-2.5 py-1 text-mono-badge text-danger-text">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        Falha no IPC
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-control border border-success bg-success-surface px-2.5 py-1 text-mono-badge uppercase text-text-primary">
      <ShieldCheck className="h-3.5 w-3.5 text-success" aria-hidden="true" />
      {status ?? 'ready'}
    </span>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-card border border-border-muted/60 bg-bg-deep/75 px-3.5 py-3">
      <p className="text-mono-badge uppercase text-text-muted">{label}</p>
      <p className="mt-1 truncate text-mono-body font-semibold text-text-primary">{value}</p>
    </div>
  );
}

export function IpcStatusCard({
  appInfo,
  envConfig,
  isLoading,
  errorMessage,
  onRefresh,
}: IpcStatusCardProps) {
  return (
    <section
      aria-labelledby="ipc-diagnostics-heading"
      className="rounded-bento border-[1.5px] border-border-muted bg-bg-surface p-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border-muted/50 pb-3">
        <div className="flex items-center gap-2.5">
          <Activity className="h-5 w-5 text-success" aria-hidden="true" />
          <h2
            id="ipc-diagnostics-heading"
            className="font-display text-display-md uppercase tracking-[0.06em] text-text-primary"
          >
            Diagnóstico do Core Rust (IPC Tauri v2)
          </h2>
        </div>

        <div className="flex items-center gap-2.5">
          <StatusBadge
            isLoading={isLoading}
            errorMessage={errorMessage}
            status={appInfo?.status ?? null}
          />
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            aria-label="Atualizar diagnóstico do núcleo Rust"
            className="inline-flex items-center gap-2 rounded-control border border-success bg-success px-3.5 py-1.5 font-display text-display-cta uppercase tracking-[0.06em] text-bg-deep transition-colors hover:border-success-surface hover:bg-success-surface hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Atualizar diagnóstico
          </button>
        </div>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="mb-4 rounded-card border border-danger bg-danger-surface/80 px-4 py-3 text-mono-body text-danger-text"
        >
          {errorMessage}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="Aplicativo" value={appInfo?.name ?? '—'} />
        <MetricTile label="Versão do Núcleo" value={appInfo ? `v${appInfo.version}` : '—'} />
        <MetricTile
          label="Sistema / Arquitetura"
          value={appInfo ? `${appInfo.os} / ${appInfo.arch}` : '—'}
        />
        <MetricTile label="Comando IPC" value="get_app_info" />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MetricTile label="API Alvo (VITE_API_URL)" value={envConfig.apiUrl} />
        <MetricTile label="Web Alvo (VITE_WEB_URL)" value={envConfig.webUrl} />
      </div>
    </section>
  );
}
