import { useCallback, useEffect, useState } from 'react';
import {
  deleteLocalClip,
  getEncoderInfo,
  getRecordingStatus,
  listLocalClips,
  onClipError,
  onClipSaved,
  onRecordingStatusChanged,
  saveReplayClip,
  startReplayBuffer,
  stopReplayBuffer,
  updateRecordingConfig,
} from '@/lib/ipc';
import type {
  EncoderInfo,
  LocalClip,
  RecordingConfig,
  RecordingStatus,
} from '@/types/recording';

export interface RecorderFeedback {
  kind: 'success' | 'error';
  message: string;
}

const DEFAULT_CONFIG: RecordingConfig = {
  buffer_duration_secs: 30,
  resolution: '1080p',
  fps: 60,
  hotkey: 'F8',
  capture_mic: false,
};

function formatErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  if (typeof err === 'string' && err.trim().length > 0) {
    return err;
  }
  return fallback;
}

function upsertClip(current: LocalClip[], incoming: LocalClip): LocalClip[] {
  const withoutDuplicate = current.filter((item) => item.id !== incoming.id);
  return [incoming, ...withoutDuplicate];
}

export function useReplayRecorder() {
  const [encoderInfo, setEncoderInfo] = useState<EncoderInfo | null>(null);
  const [status, setStatus] = useState<RecordingStatus | null>(null);
  const [clips, setClips] = useState<LocalClip[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<RecorderFeedback | null>(null);

  useEffect(() => {
    let active = true;

    async function loadInitialState() {
      try {
        const [encoder, recordingStatus, localClips] = await Promise.all([
          getEncoderInfo(),
          getRecordingStatus(),
          listLocalClips(),
        ]);
        if (!active) {
          return;
        }
        setEncoderInfo(encoder);
        setStatus(recordingStatus);
        setClips(localClips);
        if (recordingStatus.last_error) {
          setFeedback({ kind: 'error', message: recordingStatus.last_error });
        }
      } catch (err) {
        if (active) {
          setFeedback({
            kind: 'error',
            message: formatErrorMessage(
              err,
              'Não foi possível carregar o módulo de gravação.',
            ),
          });
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadInitialState();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const unlisteners: Array<() => void> = [];

    async function subscribe() {
      const savedUnlisten = await onClipSaved((clip) => {
        if (!mounted) {
          return;
        }
        setClips((prev) => upsertClip(prev, clip));
        setFeedback({
          kind: 'success',
          message: `Clipe salvo (${clip.detected_game}): ${clip.file_name}`,
        });
      });

      const statusUnlisten = await onRecordingStatusChanged((nextStatus) => {
        if (!mounted) {
          return;
        }
        setStatus(nextStatus);
        if (nextStatus.last_error) {
          setFeedback({ kind: 'error', message: nextStatus.last_error });
        }
      });

      const errorUnlisten = await onClipError((message) => {
        if (!mounted) {
          return;
        }
        setFeedback({ kind: 'error', message });
      });

      if (!mounted) {
        savedUnlisten();
        statusUnlisten();
        errorUnlisten();
        return;
      }

      unlisteners.push(savedUnlisten, statusUnlisten, errorUnlisten);
    }

    void subscribe();

    return () => {
      mounted = false;
      for (const unlisten of unlisteners) {
        unlisten();
      }
    };
  }, []);

  const toggleBuffer = useCallback(async () => {
    setIsBusy(true);
    setFeedback(null);
    try {
      const nextStatus = status?.is_recording
        ? await stopReplayBuffer()
        : await startReplayBuffer();
      setStatus(nextStatus);
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: formatErrorMessage(
          err,
          'Não foi possível alterar o estado do Replay Buffer.',
        ),
      });
    } finally {
      setIsBusy(false);
    }
  }, [status?.is_recording]);

  const saveClipNow = useCallback(async () => {
    setIsSaving(true);
    setFeedback(null);
    try {
      const saved = await saveReplayClip();
      setClips((prev) => upsertClip(prev, saved));
      setFeedback({
        kind: 'success',
        message: `Clipe salvo (${saved.detected_game}): ${saved.file_name}`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: formatErrorMessage(err, 'Não foi possível salvar o clipe agora.'),
      });
    } finally {
      setIsSaving(false);
    }
  }, []);

  const updateConfig = useCallback(
    async (partial: Partial<RecordingConfig>) => {
      setIsBusy(true);
      setFeedback(null);
      const currentConfig = status?.config ?? DEFAULT_CONFIG;
      const merged: RecordingConfig = { ...currentConfig, ...partial };
      try {
        const nextStatus = await updateRecordingConfig(merged);
        setStatus(nextStatus);
      } catch (err) {
        setFeedback({
          kind: 'error',
          message: formatErrorMessage(
            err,
            'Não foi possível atualizar as configurações de gravação.',
          ),
        });
      } finally {
        setIsBusy(false);
      }
    },
    [status?.config],
  );

  const deleteClip = useCallback(async (clipId: string) => {
    setFeedback(null);
    try {
      await deleteLocalClip(clipId);
      setClips((prev) => prev.filter((item) => item.id !== clipId));
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: formatErrorMessage(err, 'Não foi possível excluir o clipe local.'),
      });
    }
  }, []);

  const dismissFeedback = useCallback(() => {
    setFeedback(null);
  }, []);

  return {
    encoderInfo,
    config: status?.config ?? DEFAULT_CONFIG,
    isRecording: Boolean(status?.is_recording),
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
  };
}
