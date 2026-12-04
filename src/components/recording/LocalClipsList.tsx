import { Film, Gamepad2, Trash2 } from 'lucide-react';
import type { LocalClip } from '@/types/recording';

interface LocalClipsListProps {
  clips: LocalClip[];
  isLoading: boolean;
  onDeleteClip: (clipId: string) => void;
}

function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1).replace('.', ',')} MB`;
}

function formatCreatedAtPtBr(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

export function LocalClipsList({ clips, isLoading, onDeleteClip }: LocalClipsListProps) {
  return (
    <section
      aria-labelledby="local-clips-heading"
      className="rounded-bento border-[1.5px] border-border-muted bg-bg-surface p-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border-muted/50 pb-3">
        <div className="flex items-center gap-2.5">
          <Film className="h-5 w-5 text-success" aria-hidden="true" />
          <h2
            id="local-clips-heading"
            className="font-display text-display-md uppercase tracking-[0.06em] text-text-primary"
          >
            Clipes Salvos Localmente
          </h2>
        </div>
        <span className="rounded-control border border-border-muted bg-bg-deep px-2.5 py-1 text-mono-badge text-text-secondary">
          {clips.length} {clips.length === 1 ? 'clipe salvo' : 'clipes salvos'}
        </span>
      </div>

      {isLoading ? (
        <p className="text-mono-meta text-text-muted">Carregando clipes locais...</p>
      ) : clips.length === 0 ? (
        <div className="rounded-card border border-border-muted/50 bg-bg-deep/70 px-4 py-5 text-center text-mono-meta text-text-secondary">
          Nenhum clipe salvo localmente ainda. Inicie o Replay Buffer e pressione seu atalho global para capturar.
        </div>
      ) : (
        <ul className="space-y-2.5">
          {clips.map((clip) => (
            <li
              key={clip.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border-muted/60 bg-bg-deep/80 px-4 py-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-control border border-border-muted bg-bg-elevated px-2 py-0.5 text-mono-badge font-semibold text-text-primary">
                    <Gamepad2 className="h-3 w-3 text-success" aria-hidden="true" />
                    {clip.detected_game}
                  </span>
                  <span className="truncate text-mono-body font-semibold text-text-primary">
                    {clip.file_name}
                  </span>
                  <span className="rounded-control border border-success/50 bg-success-surface/40 px-2 py-0.5 text-mono-badge text-success">
                    Pronto para envio na Sprint 3
                  </span>
                </div>
                <p className="text-mono-meta text-text-muted">
                  {formatMegabytes(clip.file_size_bytes)} · ~{clip.duration_secs}s ·{' '}
                  {formatCreatedAtPtBr(clip.created_at)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onDeleteClip(clip.id)}
                aria-label={`Excluir clipe local ${clip.file_name}`}
                className="inline-flex items-center gap-1.5 rounded-control border border-danger/70 bg-danger-surface/60 px-3 py-1.5 text-mono-meta font-semibold text-danger-text transition-colors hover:bg-danger hover:text-bg-deep"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Excluir
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
