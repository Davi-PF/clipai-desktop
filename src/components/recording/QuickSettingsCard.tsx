import { useEffect, useState } from 'react';
import { Keyboard, Mic, MicOff, SlidersHorizontal } from 'lucide-react';
import type {
  BufferDurationSecs,
  RecordingConfig,
  RecordingFps,
  RecordingResolution,
} from '@/types/recording';

interface QuickSettingsCardProps {
  config: RecordingConfig;
  isBusy: boolean;
  onUpdateConfig: (partial: Partial<RecordingConfig>) => void;
}

const DURATION_OPTIONS: BufferDurationSecs[] = [30, 60];
const RESOLUTION_OPTIONS: RecordingResolution[] = ['720p', '1080p'];
const FPS_OPTIONS: RecordingFps[] = [30, 60];

function PillGroup<T extends string | number>({
  label,
  options,
  activeValue,
  formatOption,
  disabled,
  onSelect,
}: {
  label: string;
  options: readonly T[];
  activeValue: T;
  formatOption: (value: T) => string;
  disabled: boolean;
  onSelect: (value: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <span className="block text-mono-badge uppercase text-text-muted">{label}</span>
      <div className="inline-flex rounded-control border border-border-muted bg-bg-deep p-1">
        {options.map((opt) => {
          const isSelected = opt === activeValue;
          return (
            <button
              key={String(opt)}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => onSelect(opt)}
              className={`rounded-md px-3 py-1 text-mono-meta font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                isSelected
                  ? 'bg-bg-elevated text-success'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {formatOption(opt)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function QuickSettingsCard({ config, isBusy, onUpdateConfig }: QuickSettingsCardProps) {
  const [hotkeyDraft, setHotkeyDraft] = useState(config.hotkey);

  useEffect(() => {
    setHotkeyDraft(config.hotkey);
  }, [config.hotkey]);

  const applyHotkey = () => {
    const trimmed = hotkeyDraft.trim();
    if (!trimmed || trimmed === config.hotkey) {
      setHotkeyDraft(config.hotkey);
      return;
    }
    onUpdateConfig({ hotkey: trimmed });
  };

  return (
    <section
      aria-labelledby="quick-settings-heading"
      className="rounded-bento border-[1.5px] border-border-muted bg-bg-surface p-5"
    >
      <div className="mb-4 flex items-center gap-2.5 border-b border-border-muted/50 pb-3">
        <SlidersHorizontal className="h-5 w-5 text-warning" aria-hidden="true" />
        <h2
          id="quick-settings-heading"
          className="font-display text-display-md uppercase tracking-[0.06em] text-text-primary"
        >
          Configurações Rápidas de Captura
        </h2>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <PillGroup
          label="Duração do Buffer"
          options={DURATION_OPTIONS}
          activeValue={config.buffer_duration_secs}
          formatOption={(val) => `${val}s`}
          disabled={isBusy}
          onSelect={(val) => onUpdateConfig({ buffer_duration_secs: val })}
        />

        <PillGroup
          label="Resolução"
          options={RESOLUTION_OPTIONS}
          activeValue={config.resolution}
          formatOption={(val) => val}
          disabled={isBusy}
          onSelect={(val) => onUpdateConfig({ resolution: val })}
        />

        <PillGroup
          label="FPS"
          options={FPS_OPTIONS}
          activeValue={config.fps}
          formatOption={(val) => `${val} FPS`}
          disabled={isBusy}
          onSelect={(val) => onUpdateConfig({ fps: val })}
        />

        <div className="space-y-1.5">
          <span className="block text-mono-badge uppercase text-text-muted">Microfone</span>
          <button
            type="button"
            role="switch"
            aria-checked={config.capture_mic}
            disabled={isBusy}
            onClick={() => onUpdateConfig({ capture_mic: !config.capture_mic })}
            className={`inline-flex h-[38px] items-center gap-2 rounded-control border px-3 text-mono-meta font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
              config.capture_mic
                ? 'border-success bg-success-surface/60 text-success'
                : 'border-border-muted bg-bg-deep text-text-secondary hover:text-text-primary'
            }`}
          >
            {config.capture_mic ? (
              <Mic className="h-4 w-4" aria-hidden="true" />
            ) : (
              <MicOff className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{config.capture_mic ? 'Ativo' : 'Desativado'}</span>
          </button>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="global-hotkey-input"
            className="block text-mono-badge uppercase text-text-muted"
          >
            Atalho Global
          </label>
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Keyboard
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
                aria-hidden="true"
              />
              <input
                id="global-hotkey-input"
                type="text"
                value={hotkeyDraft}
                disabled={isBusy}
                aria-label="Atalho global de captura"
                onChange={(e) => setHotkeyDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    applyHotkey();
                  }
                }}
                className="h-[38px] w-full rounded-control border border-border-muted bg-bg-deep pl-8 pr-2.5 text-mono-meta text-text-primary focus:border-success focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={isBusy || hotkeyDraft.trim() === '' || hotkeyDraft.trim() === config.hotkey}
              onClick={applyHotkey}
              className="h-[38px] rounded-control border border-border-muted bg-bg-elevated px-2.5 text-mono-badge font-semibold text-text-primary transition-colors hover:border-success disabled:cursor-not-allowed disabled:opacity-45"
            >
              Aplicar
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
