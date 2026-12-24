import type { ReactNode } from 'react';
import type { Language, Translate } from '../i18n';
import {
  hasPower,
  slotLabel,
  type Container,
  type Selection,
  type TerminalSnapshot,
} from '../model';

interface Props {
  t: Translate;
  language: Language;
  snapshot: TerminalSnapshot;
  selection: Selection;
  onClose: () => void;
}

export function DetailPanel({ t, language, snapshot, selection, onClose }: Props) {
  const container =
    selection.type === 'container'
      ? snapshot.containers.find((item) => item.id === selection.id)
      : undefined;
  const slot = selection.type === 'free' ? selection.slot : container?.slot;
  if (!slot) return null;

  return (
    <section className="detail" aria-live="polite">
      <header>
        <h2 className="number">{container ? container.id : t('freeTitle')}</h2>
        <button type="button" className="button icon" aria-label={t('close')} onClick={onClose}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="m4 4 8 8m0-8-8 8" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </header>
      <dl>
        <Fact label={t('position')} hint={t('positionHint')}>
          <span className="number">{slotLabel(snapshot, slot)}</span>
        </Fact>
        {container ? (
          <ContainerFacts t={t} language={language} container={container} />
        ) : (
          <>
            <Fact label={t('power')}>{t(hasPower(snapshot, slot) ? 'yes' : 'no')}</Fact>
            <Fact label={t('freeAbove')}>
              {t('tiers', {
                count: (snapshot.layout.blocks[slot.block]?.tiers ?? 0) - slot.tier,
                total: snapshot.layout.blocks[slot.block]?.tiers ?? 0,
              })}
            </Fact>
          </>
        )}
      </dl>
      {container && (
        <p className={container.blockedBy > 0 ? 'note problem' : 'note'}>
          {blockedText(t, container)}
        </p>
      )}
    </section>
  );
}

function ContainerFacts({
  t,
  language,
  container,
}: {
  t: Translate;
  language: Language;
  container: Container;
}) {
  const tonnes = new Intl.NumberFormat(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return (
    <>
      <Fact label={t('departure')}>
        {t(`departure${container.departure}`, { hours: container.departsInHours })}
      </Fact>
      <Fact label={t('size')}>{t(`size${container.size}`)}</Fact>
      <Fact label={t('kind')}>{t(`kind${container.kind}`)}</Fact>
      <Fact label={t('weight')}>{tonnes.format(container.weightKg / 1000)} t</Fact>
    </>
  );
}

function Fact({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div title={hint}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function blockedText(t: Translate, container: Container): string {
  if (container.blockedBy === 0) return t('blockedNone');
  if (container.blockedBy === 1) return t('blockedOne');
  return t('blockedMany', { count: container.blockedBy });
}
