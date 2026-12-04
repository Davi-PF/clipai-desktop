import { Cpu, Disc, Loader2, Play, Save, Square } from 'lucide-react';
import type { EncoderInfo } from '@/types/recording';

interface BufferControlsCardProps {
  isRecording: boolean;
  isBusy: boolean;
  isSaving: boolean;
  hotkey: string;
  encoderInfo: EncoderInfo | null;
  onToggleBuffer: () => void;
  onSaveClipNow: () => void;
}

function EncoderBadge({ encoderInfo }: { encoderInfo: EncoderInfo | null }) {
  if (!encoderInfo) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-control border border-border-muted bg-bg-deep px-2.5 py-1 text-mono-badge text-text-muted">
        Detectando encoder...
      </span>
    );
  }

  if (!encoderInfo.ffmpeg_available) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-control border border-warning bg-bg-deep px-2.5 py-1 text-mono-badge font-semibold text-warning">
        FFmpeg ausente
      </span>
    );
  }

  if (encoderInfo.is_hardware) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-control border border-success bg-success-surface/60 px-2.5 py-1 text-mono-badge font-semibold text-success">
        <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
        {encoderInfo.label} • GPU
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-control border border-warning bg-bg-deep px-2.5 py-1 text-mono-badge font-semibold text-warning">
      <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
      CPU Fallback
    </span>
  );
}

export function BufferControlsCard({
  isRecording,
  isBusy,
  isSaving,
  hotkey,
  encoderInfo,
  onToggleBuffer,
  onSaveClipNow,
}: BufferControlsCardProps) {
  const ffmpegMissing = encoderInfo ? !encoderInfo.ffmpeg_available : false;

  return (
    <section
      aria-labelledby="replay-controls-heading"
      className="rounded-bento border-[1.5px] border-border-muted bg-bg-surface p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-muted/50 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-card border border-border-muted bg-bg-deep">
            <Disc
              className={`h-5 w-5 ${isRecording ? 'animate-pulse text-success' : 'text-text-muted'}`}
              aria-hidden="true"
            />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id="replay-controls-heading"
                className="font-display text-display-md uppercase tracking-[0.06em] text-text-primary"
              >
                Replay Buffer Nativo
              </h2>
              {isRecording ? (
                <span className="inline-flex items-center gap-1.5 rounded-control border border-success bg-success-surface/60 px-2.5 py-0.5 text-mono-badge font-bold uppercase text-success">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-success" aria-hidden="true" />
                  GRAVANDO BUFFER
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-control border border-border-muted bg-bg-deep px-2.5 py-0.5 text-mono-badge font-semibold uppercase text-text-muted">
                  INATIVO
                </span>
              )}
            </div>
            <p className="mt-0.5 text-mono-meta text-text-secondary">
              Captura sem injeção de DLL · Pressione <strong className="text-text-primary">{hotkey}</strong> em qualquer jogo para salvar
            </p>
          </div>
        </div>

        <EncoderBadge encoderInfo={encoderInfo} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onToggleBuffer}
          disabled={isBusy || ffmpegMissing}
          className={`inline-flex min-w-44 items-center justify-center gap-2 rounded-control border px-4 py-2.5 font-display text-display-cta uppercase tracking-[0.06em] transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
            isRecording
              ? 'border-danger bg-danger-surface text-danger-text hover:bg-danger hover:text-bg-deep'
              : 'border-success bg-success text-bg-deep hover:border-success-surface hover:bg-success-surface hover:text-text-primary'
          }`}
        >
          {isBusy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : isRecording ? (
            <Square className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4" aria-hidden="true" />
          )}
          {isRecording ? 'PARAR BUFFER' : 'INICIAR BUFFER'}
        </button>

        <button
          type="button"
          onClick={onSaveClipNow}
          disabled={!isRecording || isSaving || isBusy}
          className="inline-flex items-center justify-center gap-2 rounded-control border border-border-muted bg-bg-elevated px-4 py-2.5 font-display text-display-cta uppercase tracking-[0.06em] text-text-primary transition-colors hover:border-success hover:bg-bg-deep disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSaving ? (
            <Loader2 className="h-4 w-4 animate-spin text-success" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4 text-success" aria-hidden="true" />
          )}
          {`SALVAR CLIPE (${hotkey})`}
        </button>
      </div>
    </section>
  );
}
