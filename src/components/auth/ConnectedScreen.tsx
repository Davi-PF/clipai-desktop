import { Link2, LogOut, MonitorCheck } from 'lucide-react';
import { IpcStatusCard } from '@/components/IpcStatusCard';
import { UserAvatarBadge } from '@/components/auth/UserAvatarBadge';
import { ReplayBufferPanel } from '@/components/recording/ReplayBufferPanel';
import type { User } from '@/types/auth';
import type { AppInfo, RuntimeEnvConfig } from '@/types/ipc';

interface ConnectedScreenProps {
  user: User;
  appInfo: AppInfo | null;
  envConfig: RuntimeEnvConfig;
  isDiagnosticsLoading: boolean;
  diagnosticsError: string | null;
  onRefreshDiagnostics: () => void;
  onLogout: () => void;
}

export function ConnectedScreen({
  user,
  appInfo,
  envConfig,
  isDiagnosticsLoading,
  diagnosticsError,
  onRefreshDiagnostics,
  onLogout,
}: ConnectedScreenProps) {
  const showDiscordBadge = Boolean(user.discord_linked || user.discord_username);

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-5 px-5 py-6">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-bento border-[1.5px] border-border-muted bg-bg-surface px-5 py-4">
        <div className="flex items-center gap-3.5">
          <UserAvatarBadge
            displayName={user.display_name}
            username={user.username}
            avatarUrl={user.avatar_url}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-display text-display-md uppercase tracking-[0.06em] text-text-primary">
                {user.display_name || user.username}
              </h1>
              <span className="rounded-control border border-success bg-success-surface/60 px-2 py-0.5 text-mono-badge font-semibold text-success">
                Conectado à API
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2.5 text-mono-meta text-text-secondary">
              <span>@{user.username}</span>
              {showDiscordBadge ? (
                <span className="inline-flex items-center gap-1 rounded-control border border-border-muted bg-bg-deep px-2 py-0.5 text-mono-badge text-text-primary">
                  <Link2 className="h-3 w-3 text-success" aria-hidden="true" />
                  {user.discord_username ? `Discord: ${user.discord_username}` : 'Discord vinculado'}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-control border border-border-muted/70 bg-bg-deep px-3 py-1.5 text-mono-meta text-text-secondary">
            <MonitorCheck className="h-4 w-4 text-success" aria-hidden="true" />
            <span>Bandeja ativa</span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            aria-label="Sair da conta no CLIPAÍ Desktop"
            className="inline-flex items-center gap-2 rounded-control border border-danger bg-danger-surface px-3.5 py-1.5 font-display text-display-cta uppercase tracking-[0.06em] text-danger-text transition-colors hover:bg-danger hover:text-bg-deep"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            SAIR
          </button>
        </div>
      </header>

      <ReplayBufferPanel />

      <IpcStatusCard
        appInfo={appInfo}
        envConfig={envConfig}
        isLoading={isDiagnosticsLoading}
        errorMessage={diagnosticsError}
        onRefresh={onRefreshDiagnostics}
      />
    </main>
  );
}
