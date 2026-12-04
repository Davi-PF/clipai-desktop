import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { BufferControlsCard } from '@/components/recording/BufferControlsCard';
import { FfmpegWarningBanner } from '@/components/recording/FfmpegWarningBanner';
import { LocalClipsList } from '@/components/recording/LocalClipsList';
import { QuickSettingsCard } from '@/components/recording/QuickSettingsCard';
import { useReplayRecorder } from '@/hooks/useReplayRecorder';

export function ReplayBufferPanel() {
  const {
    encoderInfo,
    config,
    isRecording,
    clips,
    isLoading,
    isBusy,
    isSaving,
    feedback,
    toggleBuffer,
    saveClipNow,
    updateConfig,
    deleteClip,
    dismissFeedback,
  } = useReplayRecorder();

  const showMissingFfmpeg = encoderInfo !== null && !encoderInfo.ffmpeg_available;

  return (
    <div className="space-y-5">
      {showMissingFfmpeg ? (
        <FfmpegWarningBanner message={encoderInfo.diagnostic_message} />
      ) : null}

      {feedback ? (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-card border px-4 py-3 text-mono-body ${
            feedback.kind === 'error'
              ? 'border-danger bg-danger-surface/80 text-danger-text'
              : 'border-success bg-success-surface/60 text-text-primary'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.kind === 'error' ? (
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={dismissFeedback}
            aria-label="Fechar aviso"
            className="rounded-md p-1 opacity-80 transition-opacity hover:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <BufferControlsCard
        isRecording={isRecording}
        isBusy={isBusy}
        isSaving={isSaving}
        hotkey={config.hotkey}
        encoderInfo={encoderInfo}
        onToggleBuffer={() => {
          void toggleBuffer();
        }}
        onSaveClipNow={() => {
          void saveClipNow();
        }}
      />

      <QuickSettingsCard
        config={config}
        isBusy={isBusy}
        onUpdateConfig={(partial) => {
          void updateConfig(partial);
        }}
      />

      <LocalClipsList
        clips={clips}
        isLoading={isLoading}
        onDeleteClip={(clipId) => {
          void deleteClip(clipId);
        }}
      />
    </div>
  );
}
