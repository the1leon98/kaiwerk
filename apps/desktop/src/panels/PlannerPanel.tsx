import { useState } from 'react';
import type { Language, Translate } from '../i18n';
import { clock, slotLabel, type Decision, type Suggestion, type Tally } from '../model';
import type { Playback } from '../playback';
import { acceptsAll, openSuggestions, LEAD, type Open } from '../planning';
import { CloseButton } from './Fact';
import { LearningPart } from './LearningPart';
import { TallyTable } from './TallyTable';

const VISIBLE = 3;

export interface Plans {
  /** Without the planner, with the decisions of the user, and if everything was accepted. */
  without: Tally;
  mine: Tally;
  best: Tally | null;
  /** As `best`, but the planner only knows the average time until a pickup. */
  unlearned: Tally | null;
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

const PARTS = ['suggestions', 'pickups'] as const;

/** Suggested positions and what the planner has learned about pickups. */
export function PlannerPanel(props: Props) {
  const { t, language, playback, plans, onClose } = props;
  const [part, setPart] = useState<(typeof PARTS)[number]>('suggestions');
  return (
    <section className="detail planner" aria-label={t('planning')}>
      <header>
        <h2>{t('planning')}</h2>
        <CloseButton label={t('closePanel')} onClick={onClose} />
      </header>
      <div className="pill parts">
        {PARTS.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={part === name}
            onClick={() => setPart(name)}
          >
            {t(`part${name}`)}
          </button>
        ))}
      </div>
      {part === 'suggestions' ? (
        <SuggestionPart {...props} />
      ) : (
        <LearningPart
          t={t}
          language={language}
          knowledge={playback.demo.knowledge}
          unlearned={plans.unlearned}
          learned={plans.best}
        />
      )}
    </section>
  );
}

/** Suggested positions with their reasons, and what they save on the whole day. */
function SuggestionPart(props: Props) {
  const { t, language, playback, decisions, plans, state, shown, onDecide, onForget } = props;
  const all = acceptsAll(decisions);
  const open = openSuggestions(playback, decisions);
  return (
    <>
      <p className="muted small">{t('planningAbout')}</p>
      <TallyTable
        t={t}
        language={language}
        caption={t('comparison')}
        hint={t('tallyHint')}
        columns={[
          [t('planWithout'), plans.without],
          [t('planMine'), plans.mine],
          [t('planBest'), plans.best],
        ]}
      />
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
    </>
  );
}

function whyGood(t: Translate, below: number | null, own: number): string {
  if (below === null) return t('whyEmpty');
  if (below === own) return t('whySame');
  return below > own
    ? t('whyLater', { hours: below - own })
    : t('whyEarlier', { hours: own - below });
}

function Item({
  t,
  language,
  playback,
  item,
  accepted,
  active,
  onDecide,
  onShow,
}: Props & { item: Open; accepted: boolean; active: boolean }) {
  const { layout } = playback.demo.start;
  const { id, suggestion } = item;
  const { planned, simple, at, leaves } = suggestion;
  const percent = new Intl.NumberFormat(language, { style: 'percent' });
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
        {whyGood(t, planned.belowLeaves, leaves)}{' '}
        {t('whyRisk', {
          planned: percent.format(planned.risk),
          simple: percent.format(simple.risk),
        })}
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
