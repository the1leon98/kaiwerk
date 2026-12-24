import type { ReactNode } from 'react';
import type { Language, Translate } from '../i18n';
import {
  hasPower,
  jobGroup,
  slotLabel,
  type ContainerInfo,
  type Selection,
  type Slot,
} from '../model';
import type { Playback, Summary } from '../playback';
import { yardSlot } from '../selection';
import { placeText } from './places';

interface Props {
  t: Translate;
  language: Language;
  playback: Playback;
  summary: Summary;
  selection: Selection;
  onFollow: () => void;
  onClose: () => void;
}

export function DetailPanel(props: Props) {
  const { t, playback, selection, onClose } = props;
  const container =
    selection.type === 'container' ? playback.containers[selection.index] : undefined;
  return (
    <section className="detail" aria-label={container?.id ?? t('freeTitle')}>
      <header>
        <h2 className="number">{container ? container.id : t('freeTitle')}</h2>
        <button type="button" className="button icon" aria-label={t('close')} onClick={onClose}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="m4 4 8 8m0-8-8 8" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </header>
      {selection.type === 'free' && <FreeFacts t={t} playback={playback} slot={selection.slot} />}
      {selection.type === 'container' && container && (
        <ContainerFacts {...props} index={selection.index} container={container} />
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

function ContainerFacts({
  t,
  language,
  playback,
  summary,
  onFollow,
  index,
  container,
}: Props & { index: number; container: ContainerInfo }) {
  const tonnes = new Intl.NumberFormat(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const moveIndex = playback.moveOf(index);
  const move = moveIndex === null ? null : playback.move(moveIndex);
  const slot = yardSlot(playback, index);
  const hours = Math.max(0, Math.round(container.departsInHours - summary.time / 3600));
  return (
    <>
      {move && (
        <p className={`job ${jobGroup(move.kind)}`}>
          <span>{t(`group${jobGroup(move.kind)}`)}</span>
          <button type="button" className="button" onClick={onFollow}>
            {t('follow')}
          </button>
        </p>
      )}
      <dl>
        {move ? (
          <>
            <Fact label={t('from')}>{placeText(t, playback, move.from)}</Fact>
            <Fact label={t('to')}>{placeText(t, playback, move.to)}</Fact>
          </>
        ) : (
          <Fact label={t('position')} hint={slot ? t('positionHint') : undefined}>
            {restingText(t, playback, index)}
          </Fact>
        )}
        {slot && (
          <Fact label={t('departure')}>{t(`departure${container.departure}`, { hours })}</Fact>
        )}
        <Fact label={t('size')}>{t(`size${container.size}`)}</Fact>
        <Fact label={t('kind')}>{t(`kind${container.kind}`)}</Fact>
        <Fact label={t('weight')}>{tonnes.format(container.weightKg / 1000)} t</Fact>
      </dl>
      {slot && <Blocked t={t} count={summary.yard.blockedBy.get(index) ?? 0} />}
    </>
  );
}

function restingText(t: Translate, playback: Playback, index: number): string {
  const place = playback.place(index);
  if (place.type === 'yard') return slotLabel(playback.demo.start.layout, place.slot);
  if (place.type === 'ship' && playback.pose(index)) {
    return t('onShip', { name: placeText(t, playback, place) });
  }
  const arrives = playback.demo.day.arrivals[index - playback.demo.start.containers.length];
  return t(arrives?.from === place ? 'placeoutside' : 'placeaway');
}

function Blocked({ t, count }: { t: Translate; count: number }) {
  if (count === 0) return <p className="note">{t('blockedNone')}</p>;
  return (
    <p className="note problem">{count === 1 ? t('blockedOne') : t('blockedMany', { count })}</p>
  );
}

function Fact({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div title={hint}>
      <dt>{label}</dt>
      <dd className="number">{children}</dd>
    </div>
  );
}
