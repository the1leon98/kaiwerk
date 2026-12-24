import type { Language, Translate } from '../i18n';
import { currentStage } from '../journey';
import { JOB_GROUPS, type Selection } from '../model';
import { Playback, type Summary } from '../playback';
import type { Layers } from '../scene/TerminalScene';

interface Props {
  t: Translate;
  language: Language;
  playback: Playback;
  summary: Summary;
  layers: Layers;
  selection: Selection | null;
  onLayers: (layers: Layers) => void;
  onSelect: (selection: Selection) => void;
}

const VISIBLE_JOBS = 5;

export function StatusPanel(props: Props) {
  const { t, language, playback, summary, layers, selection, onLayers, onSelect } = props;
  const number = new Intl.NumberFormat(language);
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 });
  const { yard, jobs } = summary;
  const { capacityTeu } = playback.demo.start;
  const urgent = [...yard.blockedBy.keys()].filter((index) => playback.isUrgent(index)).length;

  return (
    <aside className="status">
      <section className="cards">
        <p className="card">
          <span>{t('shipsAtQuay')}</span>
          <strong className="number">{summary.ships.length}</strong>
        </p>
        <p className="card">
          <span>{t('trucksInside')}</span>
          <strong className="number">{summary.trucks}</strong>
        </p>
        <p className="card">
          <span>{t('trainsInside')}</span>
          <strong className="number">{summary.trains.length}</strong>
        </p>
      </section>

      <section>
        <h2>{t('inYard')}</h2>
        <p className="figure number">{number.format(yard.containers)}</p>
        <div className="bar" aria-hidden="true">
          <span style={{ width: `${(yard.usedTeu / capacityTeu) * 100}%` }} />
        </div>
        <p className="muted small number" title={t('teuHint')}>
          {t('teuUsed', {
            percent: percent.format(yard.usedTeu / capacityTeu),
            used: yard.usedTeu,
            total: capacityTeu,
          })}
        </p>
      </section>

      <section>
        <h2>{t('jobs')}</h2>
        <ul className="legend">
          {JOB_GROUPS.map((group) => (
            <li key={group}>
              <span className={`dot ${group}`} aria-hidden="true" />
              <span>{t(`group${group}`)}</span>
              <span className="number">{jobs.filter((job) => job.group === group).length}</span>
            </li>
          ))}
        </ul>
        <ul className="jobs">
          {jobs.slice(-VISIBLE_JOBS).map(({ move: index, group }) => {
            const move = playback.move(index);
            const stage = currentStage(playback, move.container);
            const active = selection?.type === 'container' && selection.index === move.container;
            return (
              <li key={index}>
                <button
                  type="button"
                  className={group}
                  aria-pressed={active}
                  onClick={() => onSelect({ type: 'container', index: move.container })}
                >
                  <span className="number">{playback.containers[move.container]?.id}</span>
                  <span className="muted small">
                    {t(group === 'rehandle' || !stage ? `group${group}` : `stage${stage}`)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {jobs.length === 0 && <p className="muted small">{t('jobsNone')}</p>}
        <p className="total muted small">
          <span>{t('extraMoves')}</span>
          <span className="number">{number.format(summary.extraMoves)}</span>
        </p>
      </section>

      <section>
        <h2>{t('show')}</h2>
        <label className="layer" title={t('layerFreeHint')}>
          <input
            type="checkbox"
            checked={layers.free}
            onChange={(event) => onLayers({ ...layers, free: event.target.checked })}
          />
          <span className="dot free" aria-hidden="true" />
          <span>{t('layerFree')}</span>
          <span className="number">{number.format(yard.freeSlots.length)}</span>
        </label>
        <label className="layer" title={t('layerProblemsHint', { hours: Playback.URGENT_HOURS })}>
          <input
            type="checkbox"
            checked={layers.problems}
            onChange={(event) => onLayers({ ...layers, problems: event.target.checked })}
          />
          <span className="dot rehandle" aria-hidden="true" />
          <span>{t('layerProblems')}</span>
          <span className="number">{number.format(urgent)}</span>
        </label>
      </section>
    </aside>
  );
}
