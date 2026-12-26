import type { NodeDisplayMode } from '../../types';
import { appearanceCopy, modes } from './nodeAppearance';

export function AppearancePicker({ language, value, onChange, compact = false, disabled = false }: {
  language: 'en' | 'tr'; value?: NodeDisplayMode; onChange: (mode: NodeDisplayMode) => void;
  compact?: boolean; disabled?: boolean;
}) {
  const copy = appearanceCopy[language];
  return <div className="yada-appearance-picker" data-compact={compact} role="group" aria-label={copy.display}>
    {modes.map(mode => <button key={mode} type="button" aria-pressed={mode === value}
      title={copy[mode]} aria-label={copy[mode]} onClick={() => onChange(mode)} disabled={disabled}>
      <svg width="36" height="24" viewBox="0 0 36 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        {mode === 'default' ? <>
          <rect x="1" y="4" width="34" height="16" rx="4" />
          <rect x="5" y="9" width="6" height="6" rx="1.5" />
          <path d="M15 10h15m-15 4h10" />
        </> : <>
          {mode === 'card' && <><rect x="6" y="1" width="24" height="22" rx="4" /><path d="M11 17h14" /></>}
          <g transform={mode === 'card' ? 'translate(13 5)' : 'translate(11 6) scale(1.4)'}>
            <rect width="10" height="7" rx="1.5" /><path d="M5 7v2m-3 0h6" />
          </g>
        </>}
      </svg>
      {!compact && <span>{copy[mode]}</span>}
    </button>)}
  </div>;
}
