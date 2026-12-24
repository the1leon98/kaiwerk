import type { Language, TextKey, Translate } from '../i18n';
import { blockFill, isUrgent, URGENT_HOURS, type TerminalSnapshot } from '../model';
import type { Focus, Layers } from '../scene/TerminalScene';

interface Props {
  t: Translate;
  language: Language;
  snapshot: TerminalSnapshot;
  layers: Layers;
  onLayers: (layers: Layers) => void;
  onFocus: (focus: Focus) => void;
}

const VIEWS: { type: 'overview' | 'top' | 'quay'; label: TextKey }[] = [
  { type: 'overview', label: 'viewOverview' },
  { type: 'top', label: 'viewTop' },
  { type: 'quay', label: 'viewQuay' },
];

export function YardPanel({ t, language, snapshot, layers, onLayers, onFocus }: Props) {
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 });
  const number = new Intl.NumberFormat(language);
  const fill = blockFill(snapshot);
  const urgent = snapshot.containers.filter(isUrgent).length;

  return (
    <aside className="panel">
      <section>
        <h2>{t('occupancy')}</h2>
        <p className="figure">{percent.format(snapshot.usedTeu / snapshot.capacityTeu)}</p>
        <p className="muted" title={t('teuHint')}>
          {t('teuUsed', { used: snapshot.usedTeu, total: snapshot.capacityTeu })}
        </p>
        <p className="muted">
          {number.format(snapshot.containers.length)} {t('containers')}
        </p>
      </section>

      <section>
        <h2>{t('show')}</h2>
        <label className="layer">
          <input
            type="checkbox"
            checked={layers.free}
            aria-describedby="free-hint"
            onChange={(event) => onLayers({ ...layers, free: event.target.checked })}
          />
          <span className="swatch free" aria-hidden="true" />
          <span>{t('layerFree')}</span>
          <span className="number">{number.format(snapshot.freeSlots.length)}</span>
        </label>
        <p id="free-hint" className="muted small layer-hint">
          {t('layerFreeHint')}
        </p>
        <label className="layer">
          <input
            type="checkbox"
            checked={layers.problems}
            aria-describedby="problem-hint"
            onChange={(event) => onLayers({ ...layers, problems: event.target.checked })}
          />
          <span className="swatch problem" aria-hidden="true" />
          <span>{t('layerProblems')}</span>
          <span className="number">{number.format(urgent)}</span>
        </label>
        <p id="problem-hint" className="muted small layer-hint">
          {t('layerProblemsHint', { hours: URGENT_HOURS })}
        </p>
      </section>

      <section>
        <h2>{t('blocks')}</h2>
        <ul className="blocks">
          {snapshot.layout.blocks.map((block, index) => (
            <li key={block.name}>
              <button type="button" onClick={() => onFocus({ type: 'block', block: index })}>
                <span>{t('block', { name: block.name })}</span>
                <span className="bar" aria-hidden="true">
                  <span style={{ width: `${(fill[index] ?? 0) * 100}%` }} />
                </span>
                <span className="number">{percent.format(fill[index] ?? 0)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>{t('view')}</h2>
        <div className="views">
          {VIEWS.map((view) => (
            <button
              key={view.type}
              type="button"
              className="button"
              onClick={() => onFocus({ type: view.type })}
            >
              {t(view.label)}
            </button>
          ))}
        </div>
      </section>
    </aside>
  );
}
