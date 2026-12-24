import type { Language, Translate } from '../i18n';
import type { Playback, Summary } from '../playback';
import type { Focus } from '../scene/TerminalScene';

interface Props {
  t: Translate;
  language: Language;
  playback: Playback;
  summary: Summary;
  focus: Focus;
  onFocus: (focus: Focus) => void;
}

/** Jumps to a block. The small bar shows how full it is. */
export function BlockBar({ t, language, playback, summary, focus, onFocus }: Props) {
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 });
  return (
    <nav className="blocks" aria-label={t('blocks')}>
      <button type="button" aria-pressed={false} onClick={() => onFocus({ type: 'yard' })}>
        {t('all')}
      </button>
      {playback.demo.start.layout.blocks.map(({ name }, block) => {
        const fill = summary.yard.fill[block] ?? 0;
        const label = t('block', { name, percent: percent.format(fill) });
        return (
          <button
            key={name}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={focus.type === 'block' && focus.block === block}
            onClick={() => onFocus({ type: 'block', block })}
          >
            {name}
            <span className="fill" aria-hidden="true">
              <span style={{ width: `${fill * 100}%` }} />
            </span>
          </button>
        );
      })}
    </nav>
  );
}
