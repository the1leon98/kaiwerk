import type { Translate } from '../i18n';
import { clock } from '../model';
import type { Summary } from '../playback';

/** Simulated seconds per real second. */
export const SPEEDS = [5, 20, 60] as const;

interface Props {
  t: Translate;
  summary: Summary;
  playing: boolean;
  speed: number;
  onPlaying: (playing: boolean) => void;
  onSpeed: (speed: number) => void;
  onRestart: () => void;
}

export function PlayBar({ t, summary, playing, speed, onPlaying, onSpeed, onRestart }: Props) {
  const label = t(playing ? 'pause' : 'play');
  return (
    <div className="playbar">
      <button
        type="button"
        className="button icon"
        title={label}
        aria-label={label}
        disabled={summary.finished}
        onClick={() => onPlaying(!playing)}
      >
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="currentColor">
          {playing ? <path d="M4 3h3v10H4zm5 0h3v10H9z" /> : <path d="M4.5 2.5v11l9-5.5z" />}
        </svg>
      </button>
      <span className="clock number" title={t('time')}>
        {clock(summary.time)}
      </span>
      <div className="pill" role="group" aria-label={t('speed')}>
        {SPEEDS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={speed === value}
            onClick={() => onSpeed(value)}
          >
            {value}×
          </button>
        ))}
      </div>
      <button type="button" className="button" onClick={onRestart}>
        {t('restart')}
      </button>
      <span className="muted small hint">
        <span>{t(summary.finished ? 'dayDone' : 'sceneHelp')}</span>
        <span>{t('mapCredit')}</span>
      </span>
    </div>
  );
}
