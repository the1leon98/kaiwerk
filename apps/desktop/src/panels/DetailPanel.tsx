import { nameOf, type Language, type Translate } from '../i18n';
import { palletsInside } from '../journey';
import { hasPower, slotLabel, type Slot } from '../model';
import type { Playback, Summary } from '../playback';
import { CloseButton, Fact } from './Fact';

interface Props {
  t: Translate;
  language: Language;
  playback: Playback;
  summary: Summary;
  selection: { type: 'free'; slot: Slot } | { type: 'lot'; lot: number };
  onClose: () => void;
  onContainer: (container: number) => void;
}

/** Facts about a free position in the yard or about goods in the warehouse. */
export function DetailPanel(props: Props) {
  const { t, playback, selection, onClose } = props;
  const title = t(selection.type === 'free' ? 'freeTitle' : 'lotTitle');
  return (
    <section className="detail" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <CloseButton label={t('close')} onClick={onClose} />
      </header>
      {selection.type === 'free' ? (
        <FreeFacts t={t} playback={playback} slot={selection.slot} />
      ) : (
        <LotFacts {...props} lot={selection.lot} />
      )}
    </section>
  );
}

function FreeFacts({ t, playback, slot }: { t: Translate; playback: Playback; slot: Slot }) {
  const { layout } = playback.demo.start;
  const tiers = layout.blocks[slot.block]?.tiers ?? 0;
  return (
    <dl>
      <Fact label={t('position')} hint={t('positionHint')}>
        {slotLabel(layout, slot)}
      </Fact>
      <Fact label={t('power')}>{t(hasPower(layout, slot) ? 'yes' : 'no')}</Fact>
      <Fact label={t('freeAbove')}>{t('tiers', { count: tiers - slot.tier, total: tiers })}</Fact>
    </dl>
  );
}

function LotFacts({ t, language, playback, summary, lot, onContainer }: Props & { lot: number }) {
  const { lots, racks } = playback.demo.day.warehouse;
  const info = lots[lot];
  const [x, , z] = info?.at[0] ?? [0, 0, 0];
  if (!info) return null;
  const rack = Math.round((x - racks.first) / racks.pitch) + 1;
  const column = Math.round((z - racks.start) / racks.column) + 1;
  const hours = Math.round(info.age + summary.time / 3600);
  const { container } = info;
  return (
    <dl>
      <Fact label={t('goods')}>{nameOf(language, 'goods', info.goods)}</Fact>
      <Fact label={t('origin')}>{nameOf(language, 'ports', info.port)}</Fact>
      <Fact label={t('lotCount')}>
        {t('ofTotal', { count: palletsInside(playback, lot), total: info.pallets })}
      </Fact>
      <Fact label={t('lotPlace')}>{t('lotPlaceValue', { rack, column })}</Fact>
      {container === null ? (
        <Fact label={t('lotSince')}>
          {hours >= 48
            ? t('lotSinceDays', { days: Math.floor(hours / 24) })
            : t('lotSinceHours', { hours })}
        </Fact>
      ) : (
        <Fact label={t('lotContainer')}>
          <button type="button" className="link" onClick={() => onContainer(container)}>
            {playback.containers[container]?.id}
          </button>
        </Fact>
      )}
    </dl>
  );
}
