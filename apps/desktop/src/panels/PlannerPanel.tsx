import type { Language, Translate } from '../i18n';
import { clock, slotLabel, type Decision, type Suggestion, type Tally } from '../model';
import type { Playback } from '../playback';
import { acceptsAll, openSuggestions, LEAD, perHundred, type Open } from '../planning';
import { CloseButton } from './Fact';

const VISIBLE = 3;

export interface Plans {
  /** Without the planner, with the decisions of the user, and if everything was accepted. */
  without: Tally;
  mine: Tally;
  best: Tally | null;
}

interface Props {
  t: Translate;
  language: Language;
  playback: Playback;
  decisions: Decision[];
  plans: Plans;
  state: 'ready' | 'busy' | 'failed';
  shown: Suggestion | null;
  onDecide: (container: string | null, accept: boolean) => void;
  onShow: (suggestion: Suggestion) => void;
  onForget: () => void;
  onClose: () => void;
}

/** Suggested positions with their reasons, and what they save on the whole day. */
export function PlannerPanel(props: Props) {
  const { t, playback, decisions, state, shown, onDecide, onForget, onClose } = props;
  const all = acceptsAll(decisions);
  const open = openSuggestions(playback, decisions);
  return (
    <section className="detail planner" aria-label={t('planning')}>
      <header>
        <h2>{t('planning')}</h2>
        <CloseButton label={t('closePanel')} onClick={onClose} />
      </header>
      <p className="muted small">{t('planningAbout')}</p>
      <Comparison {...props} />
      <p className="note small" role="status">
        {state === 'busy' && t('replanning')}
        {state === 'failed' && t('replanFailed')}
        {state === 'ready' && t(all ? 'acceptedAll' : 'acceptAllHint')}
      </p>
      <div className="choices">
        <button
          type="button"
          className={all ? 'button' : 'button primary'}
          onClick={() => onDecide(null, !all)}
        >
          {t(all ? 'stopAll' : 'acceptAll')}
        </button>
      </div>
      <h3>{t('suggestions')}</h3>
      {open.length === 0 && <p className="muted small">{t('suggestionsNone')}</p>}
      <ul className="suggestions">
        {open.slice(0, VISIBLE).map((item) => (
          <Item
            key={item.id}
            {...props}
            item={item}
            accepted={all}
            active={shown?.container === item.suggestion.container}
          />
        ))}
      </ul>
      {open.length > VISIBLE && (
        <p className="muted small number">
          {t('suggestionsMore', { count: open.length - VISIBLE })}
        </p>
      )}
      {decisions.length > 0 && (
        <button type="button" className="link" onClick={onForget}>
          {t('forgetDecisions')}
        </button>
      )}
    </section>
  );
}

function Comparison({ t, language, plans }: Props) {
  const whole = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  const columns = [
    [t('planWithout'), plans.without],
    [t('planMine'), plans.mine],
    [t('planBest'), plans.best],
  ] as const;
  const rows: [string, (tally: Tally) => number][] = [
    [t('tallyMoves'), ({ extraMoves }) => extraMoves],
    [t('tallyShare'), perHundred],
    [t('tallyWay'), ({ inTheWay }) => inTheWay],
  ];
  return (
    <table className="comparison" title={t('tallyHint')}>
      <caption>{t('comparison')}</caption>
      <thead>
        <tr>
          <td />
          {columns.map(([name]) => (
            <th key={name} scope="col">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, value]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            {columns.map(([column, tally]) => (
              <td key={column} className="number">
                {tally ? whole.format(value(tally)) : '…'}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Item({
  t,
  playback,
  item,
  accepted,
  active,
  onDecide,
  onShow,
}: Props & { item: Open; accepted: boolean; active: boolean }) {
  const { layout } = playback.demo.start;
  const { id, leaves, suggestion } = item;
  const { planned, simple, at } = suggestion;
  const gap = (planned.belowLeaves ?? 0) - leaves;
  const good =
    planned.belowLeaves === null
      ? t('whyEmpty')
      : gap < 1
        ? t('whySame')
        : t('whyLater', { hours: gap });
  return (
    <li aria-current={active}>
      <button
        type="button"
        className="where"
        aria-label={t('showSuggestion', { id })}
        aria-pressed={active}
        onClick={() => onShow(suggestion)}
      >
        <span className="number">{id}</span>
        <span className="muted small number">{t('decideUntil', { time: clock(at - LEAD) })}</span>
        <span className="slots number">
          <span className="dot import" aria-hidden="true" />
          <strong>{slotLabel(layout, planned.slot)}</strong>
          <span className="dot rehandle" aria-hidden="true" />
          <span>{t('insteadOf', { slot: slotLabel(layout, simple.slot) })}</span>
        </span>
      </button>
      <p className="small">
        {good} {t('whyNot', { hours: leaves - (simple.belowLeaves ?? 0) })}
      </p>
      <div className="choices">
        {!accepted && (
          <button type="button" className="button primary" onClick={() => onDecide(id, true)}>
            {t('accept')}
          </button>
        )}
        <button type="button" className="button" onClick={() => onDecide(id, false)}>
          {t('reject')}
        </button>
      </div>
    </li>
  );
}
