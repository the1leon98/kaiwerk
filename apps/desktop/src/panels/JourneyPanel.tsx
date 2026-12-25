import { reasonsOf, type Reason } from '../forecast';
import { nameOf, type Language, type Translate } from '../i18n';
import { areaOf, currentStage, customsState, journeyOf, type JourneyStep } from '../journey';
import { jobGroup } from '../model';
import type { Playback, Summary } from '../playback';
import { yardSlot } from '../selection';
import { CloseButton, Fact } from './Fact';
import { placeText, restingText, timeText } from './places';

interface Props {
  t: Translate;
  language: Language;
  playback: Playback;
  summary: Summary;
  container: number;
  onFollow: () => void;
  onClose: () => void;
}

/** Where a container is, whether customs is finished with it and what comes next. */
export function JourneyPanel(props: Props) {
  const { t, playback, container, onFollow, onClose } = props;
  const info = playback.containers[container];
  const cargo = playback.demo.day.cargo[container];
  if (!info || !cargo) return null;
  const area = areaOf(playback, container);
  const stage = currentStage(playback, container);
  const customs = customsState(playback, container);
  const active = playback.moveOf(container);
  const move = active === null ? null : playback.move(active);
  return (
    <aside className="status journey" aria-label={info.id}>
      <section>
        <header>
          <h2 className="number">{info.id}</h2>
          <CloseButton label={t('close')} onClick={onClose} />
        </header>
        <p className="muted">{t(`trade${cargo.trade}`)}</p>
      </section>

      <section className="now">
        <p className="muted small">{t('now')}</p>
        <p className="area">{area ? t(`area${area}`) : restingText(t, playback, container)}</p>
        {stage && <p className="small">{t(`stage${stage}`)}</p>}
        <p className={`customs-state ${customs}`}>{t(`customs${customs}`)}</p>
      </section>

      {move && (
        <section className={`move ${jobGroup(move.kind)}`}>
          <p className="job">
            <span>{t(`group${jobGroup(move.kind)}`)}</span>
            <button type="button" className="button" onClick={onFollow}>
              {t('follow')}
            </button>
          </p>
          <p className="small number">
            {placeText(t, playback, move.from)} → {placeText(t, playback, move.to)}
          </p>
        </section>
      )}

      <section>
        <h3>{t('journey')}</h3>
        <ol className="steps">
          {journeyOf(playback, container).map((step) => (
            <Step key={step.stage} t={t} step={step} />
          ))}
        </ol>
      </section>

      <Pickup {...props} />
      <Facts {...props} />
    </aside>
  );
}

/** When a truck will probably come, and why the planner thinks so. */
function Pickup({ t, language, playback, container }: Props) {
  const info = playback.containers[container];
  const cargo = playback.demo.day.cargo[container];
  const middle = playback.pickupIn(container, 0.5);
  const [early, late] = [0.1, 0.9].map((share) => playback.pickupIn(container, share) ?? 0);
  if (!info || !cargo || middle === null || !yardSlot(playback, container)) return null;
  const { model, quality } = playback.demo.knowledge;
  const reasons = reasonsOf(model, info, cargo);
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 });
  const name = ({ feature, index }: Reason) => {
    if (feature === 'receiver') return t('receiverName', { number: String(index + 1) });
    if (feature === 'port') return nameOf(language, 'ports', index);
    return nameOf(language, info.kind === 'reefer' ? 'fresh' : 'goods', index);
  };
  return (
    <section className="pickup">
      <h3>{t('pickup')}</h3>
      <p className="number">{about(t, middle)}</p>
      <p className="muted small number">
        {t('pickupRange', { from: Math.round(early ?? 0), to: Math.round(late ?? 0) })}
      </p>
      <ul className="small">
        {reasons.map((reason) => (
          <li key={reason.feature}>
            {t(reason.change > 0 ? 'reasonLater' : 'reasonSooner', {
              name: name(reason),
              percent: percent.format(Math.abs(reason.change)),
            })}
          </li>
        ))}
      </ul>
      <p className="muted small">
        {t('pickupLearned', { count: quality.learnedFrom + quality.testedOn })}
      </p>
    </section>
  );
}

function about(t: Translate, hours: number): string {
  if (hours < 48) return t('aboutHours', { hours: Math.max(1, Math.round(hours)) });
  return t('aboutDays', { days: Math.round(hours / 24) });
}

const STATES = { done: 'stateDone', current: 'stateCurrent', open: 'stateOpen' } as const;

function Step({ t, step: { stage, state, time } }: { t: Translate; step: JourneyStep }) {
  const text = time === null ? null : timeText(t, time);
  return (
    <li className={state} aria-current={state === 'current' ? 'step' : undefined}>
      <span className="mark" aria-hidden="true">
        {state === 'done' && (
          <svg viewBox="0 0 16 16" width="12" height="12">
            <path d="m3 8.5 3.2 3.2L13 5" fill="none" stroke="currentColor" strokeWidth="2.4" />
          </svg>
        )}
      </span>
      <span className="name" title={t(`hint${stage}`)}>
        {t(`stage${stage}`)}
      </span>
      <span className="muted small number">
        {text && (state === 'done' ? text : t('timeExpected', { time: text }))}
        {!text && state === 'current' && t(STATES.open)}
        <span className="hidden-text">{t(STATES[state])}</span>
      </span>
      {state === 'current' && <span className="hint-text muted small">{t(`hint${stage}`)}</span>}
    </li>
  );
}

function Facts({ t, language, playback, summary, container }: Props) {
  const info = playback.containers[container];
  const cargo = playback.demo.day.cargo[container];
  if (!info || !cargo) return null;
  const tonnes = new Intl.NumberFormat(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const slot = yardSlot(playback, container);
  const hours = Math.max(0, Math.round(playback.leaves(container) - summary.time / 3600));
  const blocked = summary.yard.blockedBy.get(container) ?? 0;
  const empty = info.kind === 'empty';
  return (
    <section>
      <h3>{t('details')}</h3>
      <dl>
        <Fact label={t('goods')}>
          {empty
            ? t('nogoods')
            : nameOf(language, info.kind === 'reefer' ? 'fresh' : 'goods', cargo.goods)}
        </Fact>
        {!empty && (
          <Fact label={t(cargo.trade === 'import' ? 'origin' : 'destination')}>
            {nameOf(language, 'ports', cargo.port)}
          </Fact>
        )}
        {cargo.receiver !== null && (
          <Fact label={t('receiver')}>
            {t('receiverName', { number: String(cargo.receiver + 1) })}
          </Fact>
        )}
        {playback.moveOf(container) === null && (
          <Fact label={t('position')} hint={slot ? t('positionHint') : undefined}>
            {restingText(t, playback, container)}
          </Fact>
        )}
        {slot && info.typicalHours === null && (
          <Fact label={t('departure')}>{t(`departure${info.departure}`, { hours })}</Fact>
        )}
        <Fact label={t('size')}>{t(`size${info.size}`)}</Fact>
        <Fact label={t('kind')}>{t(`kind${info.kind}`)}</Fact>
        <Fact label={t('weight')}>{tonnes.format(info.weightKg / 1000)} t</Fact>
      </dl>
      {slot && <Blocked t={t} count={blocked} />}
    </section>
  );
}

function Blocked({ t, count }: { t: Translate; count: number }) {
  if (count === 0) return <p className="note">{t('blockedNone')}</p>;
  return (
    <p className="note problem">{count === 1 ? t('blockedOne') : t('blockedMany', { count })}</p>
  );
}
