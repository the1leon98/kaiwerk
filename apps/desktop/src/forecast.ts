import type { ContainerInfo, Cargo, Model } from './model';

/** Goods of refrigerated containers follow the others in the list of the model. */
export const DRY = 12;
export const FRESH = 4;
/** Above this share of fetched containers nothing can be learned, see forecast.rs. */
const LONGEST = 0.96;

/**
 * Hours until `share` of all such containers are fetched, if this one has already waited.
 * The same as `Model::hours_left` in the core.
 */
export function hoursLeft(model: Model, typical: number, waited: number, share: number): number {
  const { ratios } = model;
  const last = ratios.length - 1;
  const ratio = (index: number) => ratios[index] ?? 0;
  const now = waited / typical;
  const next = ratios.filter((value) => value <= now).length;
  let gone = next > last ? 1 : 0;
  if (next > 0 && next <= last) {
    const [a, b] = [ratio(next - 1), ratio(next)];
    gone = (next - 1 + (now - a) / (b - a)) / last;
  }
  if (gone > LONGEST) return 24 * share;
  const at = (gone + (1 - gone) * share) * last;
  const index = Math.min(Math.floor(at), last - 1);
  const [a, b] = [ratio(index), ratio(index + 1)];
  return Math.max(0, (a + (b - a) * (at - index)) * typical - waited);
}

export interface Reason {
  feature: 'goods' | 'receiver' | 'port';
  /** Number of the goods, receiver or port. */
  index: number;
  /** Share by which such containers stay longer, negative if they are fetched sooner. */
  change: number;
}

/** Smaller differences explain nothing. */
const NOTABLE = 0.05;

/** What makes a pickup earlier or later than usual, the strongest reason first. */
export function reasonsOf(model: Model, info: ContainerInfo, cargo: Cargo): Reason[] {
  const { goods, port, receiver } = cargo;
  const category = info.kind === 'reefer' ? DRY + (goods % FRESH) : goods;
  const all: [Reason['feature'], number, number | undefined][] = [
    ['goods', goods, model.goods[category]],
    ['receiver', receiver ?? 0, receiver === null ? undefined : model.receivers[receiver]],
    ['port', port, model.ports[port]],
  ];
  return all
    .map(([feature, index, factor = 1]) => ({ feature, index, change: factor - 1 }))
    .filter(({ change }) => Math.abs(change) >= NOTABLE)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
}
