import { AlertTriangle, ExternalLink, Loader2, Radio, ShieldCheck, X } from 'lucide-react';

interface LoginScreenProps {
  isWaitingBrowser: boolean;
  error: string | null;
  onLogin: () => void;
  onCancel: () => void;
}

export function LoginScreen({
  isWaitingBrowser,
  error,
  onLogin,
  onCancel,
}: LoginScreenProps) {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-5 py-8">
      <section
        aria-labelledby="login-heading"
        className="w-full rounded-bento border-[1.5px] border-border-muted bg-bg-surface p-6 sm:p-8"
      >
        <div className="flex items-center gap-3 border-b border-border-muted/50 pb-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-card border border-border-muted bg-bg-deep">
            <Radio className="h-5 w-5 text-danger" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1
                id="login-heading"
                className="font-display text-display-lg uppercase tracking-[0.06em] text-text-primary"
              >
                CLIPAÍ DESKTOP
              </h1>
              <span className="rounded-control border border-warning bg-bg-deep px-2 py-0.5 text-mono-badge font-bold uppercase text-warning">
                BETA
              </span>
            </div>
            <p className="text-mono-meta text-text-secondary">
              Replay Buffer nativo para Windows · Conecte sua conta
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          <div className="rounded-card border border-border-muted/60 bg-bg-deep/75 p-4 text-mono-body text-text-secondary">
            <p>
              Faça login pelo navegador padrão usando sua conta CLIPAÍ. A autenticação web oferece
              suporte completo a <strong className="text-text-primary">e-mail e senha</strong>,{' '}
              <strong className="text-text-primary">Discord</strong> e{' '}
              <strong className="text-text-primary">2FA</strong>.
            </p>
            <p className="mt-2.5 flex items-center gap-2 text-mono-meta text-text-muted">
              <ShieldCheck className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              <span>Sua sessão é protegida no Gerenciador de Credenciais do Windows.</span>
            </p>
          </div>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-card border border-danger bg-danger-surface/80 px-4 py-3 text-mono-body text-danger-text"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          {isWaitingBrowser ? (
            <div className="space-y-3 rounded-card border border-warning/60 bg-bg-deep p-4">
              <div className="flex items-center gap-2.5 text-mono-body text-warning">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                <span>Aguardando autorização no navegador...</span>
              </div>
              <p className="text-mono-meta text-text-muted">
                Conclua a autorização na aba aberta e aceite o redirecionamento para o aplicativo.
              </p>
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex w-full items-center justify-center gap-2 rounded-control border border-border-muted bg-bg-elevated px-4 py-2.5 font-display text-display-cta uppercase tracking-[0.06em] text-text-primary transition-colors hover:border-danger hover:bg-danger-surface hover:text-danger-text"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                CANCELAR
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onLogin}
              className="inline-flex w-full items-center justify-center gap-2.5 rounded-control border border-success bg-success px-5 py-3 font-display text-display-cta uppercase tracking-[0.06em] text-bg-deep transition-colors hover:border-success-surface hover:bg-success-surface hover:text-text-primary"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              ENTRAR PELO NAVEGADOR
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
