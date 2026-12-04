import { AlertTriangle } from 'lucide-react';

interface FfmpegWarningBannerProps {
  message: string | null;
}

export function FfmpegWarningBanner({ message }: FfmpegWarningBannerProps) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-bento border-[1.5px] border-warning bg-bg-surface p-4"
    >
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
      <div className="space-y-1 text-mono-body">
        <p className="font-semibold text-warning">FFmpeg não detectado neste computador</p>
        <p className="text-mono-meta text-text-secondary">
          {message ??
            'Para habilitar a gravação de clipes, instale o FFmpeg no PATH (ex.: winget install Gyan.FFmpeg) ou coloque o executável ffmpeg.exe em src-tauri/binaries/.'}
        </p>
      </div>
    </div>
  );
}
