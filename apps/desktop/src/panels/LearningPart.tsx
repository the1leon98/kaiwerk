import { DRY } from '../forecast';
import { nameOf, type Language, type Translate } from '../i18n';
import type { Knowledge, Tally } from '../model';
import { Fact } from './Fact';
import { TallyTable } from './TallyTable';

interface Props {
  t: Translate;
  language: Language;
  knowledge: Knowledge;
  /** All suggestions accepted, without and with the learned pickup times. */
  unlearned: Tally | null;
  learned: Tally | null;
}

/** Receivers shown at each end of the list. */
const EXTREMES = 3;

/** What the planner has learned from past pickups, how good that is and what it helps. */
export function LearningPart({ t, language, knowledge, unlearned, learned }: Props) {
  const { model, quality } = knowledge;
  const whole = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  const change = new Intl.NumberFormat(language, {
    style: 'percent',
    maximumFractionDigits: 0,
    signDisplay: 'always',
  });
  const receivers = model.receivers
    .map((factor, index) => ({ factor, index }))
    .sort((a, b) => a.factor - b.factor);
  const list = (items: typeof receivers) =>
    items.map(({ factor, index }) => (
      <Fact key={index} label={t('receiverName', { number: String(index + 1) })}>
        {change.format(factor - 1)}
      </Fact>
    ));
  return (
    <>
      <p className="muted small">
        {t('learnedAbout', { count: quality.learnedFrom + quality.testedOn })}
      </p>
      <h3>{t('learnedError')}</h3>
      <dl>
        <Fact label={t('errorAverage')}>
          {t('hoursOff', { hours: whole.format(quality.averageError) })}
        </Fact>
        <Fact label={t('errorLearned')}>
          <strong>{t('hoursOff', { hours: whole.format(quality.error) })}</strong>
        </Fact>
      </dl>
      <p className="muted small">{t('learnedTest', { count: quality.testedOn })}</p>
      <TallyTable
        t={t}
        language={language}
        caption={t('learnedBenefit')}
        hint={t('learnedBenefitHint')}
        columns={[
          [t('planAverage'), unlearned],
          [t('planLearned'), learned],
        ]}
      />
      <Goods t={t} language={language} knowledge={knowledge} />
      <h3>{t('receiversFast')}</h3>
      <dl>{list(receivers.slice(0, EXTREMES))}</dl>
      <h3>{t('receiversSlow')}</h3>
      <dl>{list(receivers.slice(-EXTREMES).reverse())}</dl>
    </>
  );
}

/** Typical days in the yard per kind of goods, the longest first. */
function Goods({ t, language, knowledge }: Pick<Props, 't' | 'language' | 'knowledge'>) {
  const { usual, goods } = knowledge.model;
  const days = new Intl.NumberFormat(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const list = goods
    .map((factor, index) => ({
      factor,
      name: index < DRY ? nameOf(language, 'goods', index) : nameOf(language, 'fresh', index - DRY),
    }))
    .sort((a, b) => b.factor - a.factor);
  const most = list[0]?.factor ?? 1;
  return (
    <>
      <h3>{t('goodsStay')}</h3>
      <ul className="goods learned">
        {list.map(({ name, factor }) => (
          <li key={name}>
            <span>{name}</span>
            <span className="number">
              {t('days', { days: days.format((usual * factor) / 24) })}
            </span>
            <span className="bar" aria-hidden="true">
              <span style={{ width: `${(factor / most) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
