import { Palette } from 'lucide-react';

interface DesignToken {
  cssVar: string;
  hex: string;
  label: string;
  swatchClass: string;
}

const BASE_TOKENS: DesignToken[] = [
  { cssVar: '--bg-deep', hex: '#061C2C', label: 'Fundo Profundo', swatchClass: 'bg-bg-deep' },
  {
    cssVar: '--bg-surface',
    hex: '#193347',
    label: 'Superfície Bento',
    swatchClass: 'bg-bg-surface',
  },
  {
    cssVar: '--bg-elevated',
    hex: '#334B60',
    label: 'Camada Elevada',
    swatchClass: 'bg-bg-elevated',
  },
  {
    cssVar: '--border-muted',
    hex: '#4F6478',
    label: 'Borda Sutil',
    swatchClass: 'bg-border-muted',
  },
  {
    cssVar: '--text-muted',
    hex: '#6C7F91',
    label: 'Texto Discreto',
    swatchClass: 'bg-text-muted',
  },
  {
    cssVar: '--text-secondary',
    hex: '#91A1B2',
    label: 'Texto Secundário',
    swatchClass: 'bg-text-secondary',
  },
  {
    cssVar: '--text-primary',
    hex: '#B7C7D6',
    label: 'Texto Primário',
    swatchClass: 'bg-text-primary',
  },
];

const SEMANTIC_TOKENS: DesignToken[] = [
  { cssVar: 'danger-text', hex: '#F06A76', label: 'Erro / Texto', swatchClass: 'bg-danger-text' },
  { cssVar: 'danger', hex: '#D93848', label: 'REC / Alerta', swatchClass: 'bg-danger' },
  {
    cssVar: 'danger-surface',
    hex: '#8C2332',
    label: 'Fundo Crítico',
    swatchClass: 'bg-danger-surface',
  },
  { cssVar: 'warning', hex: '#E8B04B', label: 'BETA / Destaque', swatchClass: 'bg-warning' },
  { cssVar: 'success', hex: '#2EB886', label: 'Online / CTA', swatchClass: 'bg-success' },
  {
    cssVar: 'success-surface',
    hex: '#1D6F56',
    label: 'Sucesso / Hover',
    swatchClass: 'bg-success-surface',
  },
];

function TokenGroup({ title, tokens }: { title: string; tokens: DesignToken[] }) {
  return (
    <div className="space-y-2.5">
      <h3 className="text-mono-meta font-semibold uppercase tracking-[0.06em] text-text-secondary">
        {title}
      </h3>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {tokens.map((token) => (
          <div
            key={token.cssVar}
            className="flex items-center gap-3 rounded-control border border-border-muted/60 bg-bg-deep/70 px-3 py-2"
          >
            <span
              aria-hidden="true"
              className={`h-6 w-6 shrink-0 rounded-md border border-border-muted ${token.swatchClass}`}
            />
            <div className="min-w-0">
              <p className="truncate text-mono-meta font-medium text-text-primary">{token.label}</p>
              <p className="truncate text-mono-badge text-text-muted">
                {token.cssVar} · {token.hex}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TokenSwatchGrid() {
  return (
    <section
      aria-labelledby="design-tokens-heading"
      className="rounded-bento border-[1.5px] border-border-muted bg-bg-surface p-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border-muted/50 pb-3">
        <div className="flex items-center gap-2.5">
          <Palette className="h-5 w-5 text-warning" aria-hidden="true" />
          <h2
            id="design-tokens-heading"
            className="font-display text-display-md uppercase tracking-[0.06em] text-text-primary"
          >
            Identidade Visual & Tipografia Híbrida
          </h2>
        </div>
        <span className="rounded-control border border-border-muted bg-bg-elevated px-2.5 py-1 text-mono-badge text-text-secondary">
          Bebas Neue + JetBrains Mono
        </span>
      </div>

      <div className="space-y-5">
        <TokenGroup title="Paleta Base — Dark Mode Frio" tokens={BASE_TOKENS} />
        <TokenGroup title="Cores Semânticas" tokens={SEMANTIC_TOKENS} />
      </div>
    </section>
  );
}
