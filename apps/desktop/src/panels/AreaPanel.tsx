import { nameOf, type Language, type Translate } from '../i18n';
import { areaFacts, palletsInside, type Area } from '../journey';
import type { Playback, Summary } from '../playback';
import { Fact } from './Fact';
import { timeText } from './places';

interface Props {
  t: Translate;
  language: Language;
  playback: Playback;
  summary: Summary;
  area: Exclude<Area, 'overview' | 'top'>;
}

/** What happens in an area and its current figures. */
export function AreaPanel(props: Props) {
  const { t, area } = props;
  return (
    <section className="detail" aria-label={t(`area${area}`)}>
      <header>
        <h2>{t(`area${area}`)}</h2>
      </header>
      <p className="muted small">{t(`about${area}`)}</p>
      <Figures {...props} />
      {area === 'quay' && <Ships {...props} />}
      {area === 'rail' && <Trains {...props} />}
      {area === 'warehouse' && <Goods {...props} />}
    </section>
  );
}

function Figures({ t, playback, summary, area }: Props) {
  const facts = areaFacts(playback);
  const { layout } = playback.demo.start;
  const depot = layout.blocks.filter(({ kind }) => kind === 'depot');
  const places = depot.reduce((sum, { bays, rows, tiers }) => sum + bays * rows * tiers, 0);
  const lines: Record<Props['area'], [string, string | number][]> = {
    quay: [
      [t('shipsAtQuay'), summary.ships.length],
      [t('factCranes'), layout.quayCranes],
    ],
    yard: [
      [t('inYard'), summary.yard.containers - facts.depot],
      [t('factWaiting'), facts.waitingForCustoms],
      [t('extraMoves'), summary.extraMoves],
    ],
    customs: [
      [t('factWaiting'), facts.waitingForCustoms],
      [t('factXray'), facts.xray],
      [t('factInspection'), facts.inspection],
      [t('factChecked'), facts.checkedToday],
    ],
    warehouse: [
      [t('factPallets'), t('ofTotal', { count: facts.pallets, total: facts.palletSpace })],
      [t('factUnpacking'), facts.unpacking],
      [t('factUnpacked'), facts.unpackedToday],
    ],
    depot: [[t('factDepot'), t('ofTotal', { count: facts.depot, total: places })]],
    rail: [
      [t('trainsInside'), summary.trains.length],
      [t('factRail'), facts.railToday],
    ],
    gate: [
      [t('trucksInside'), summary.trucks],
      [t('factGateIn'), facts.gateIn],
      [t('factGateOut'), facts.gateOut],
    ],
  };
  return (
    <dl>
      {lines[area].map(([label, value]) => (
        <Fact key={label} label={label}>
          {typeof value === 'number' ? t('plain', { value }) : value}
        </Fact>
      ))}
    </dl>
  );
}

function Ships({ t, playback, summary }: Props) {
  const { ships, shipClasses } = playback.demo.day;
  if (summary.ships.length === 0) return <p className="note">{t('noShips')}</p>;
  return (
    <ul className="visits">
      {summary.ships.map(({ index, status }) => {
        const ship = ships[index];
        const size = shipClasses.find(({ kind }) => kind === ship?.kind);
        if (!ship || !size) return null;
        return (
          <li key={index}>
            <strong>{ship.name}</strong>
            <span>{t(`ship${ship.kind}`)}</span>
            <span className="muted small number">
              {t('shipSize', { length: size.length, beam: size.beam })} · {t(`ship${status}`)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Trains({ t, playback, summary }: Props) {
  if (summary.trains.length === 0) return <p className="note">{t('noTrains')}</p>;
  return (
    <ul className="visits">
      {summary.trains.map((index) => {
        const train = playback.demo.day.trains[index];
        if (!train) return null;
        const { number, departs } = train;
        return (
          <li key={index}>
            <strong>{t('trainName', { number })}</strong>
            <span className="muted small number">
              {departs === null
                ? t('trainStays')
                : t('trainLeaves', { time: timeText(t, departs) })}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Pallets per kind of goods, the most frequent first. */
function Goods({ t, language, playback }: Props) {
  const counts = new Map<number, number>();
  playback.demo.day.warehouse.lots.forEach(({ goods }, lot) => {
    counts.set(goods, (counts.get(goods) ?? 0) + palletsInside(playback, lot));
  });
  const list = [...counts].sort((a, b) => b[1] - a[1]);
  const most = list[0]?.[1] ?? 1;
  return (
    <>
      <h3>{t('goodsInside')}</h3>
      <ul className="goods">
        {list.map(([goods, count]) => (
          <li key={goods}>
            <span>{nameOf(language, 'goods', goods)}</span>
            <span className="number">{t('plain', { value: count })}</span>
            <span className="bar" aria-hidden="true">
              <span style={{ width: `${(count / most) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
