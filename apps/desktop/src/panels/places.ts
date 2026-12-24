import type { Translate } from '../i18n';
import { slotLabel, type Place } from '../model';
import type { Playback } from '../playback';

export function placeText(t: Translate, playback: Playback, place: Place): string {
  if (place.type === 'yard') return slotLabel(playback.demo.start.layout, place.slot);
  if (place.type === 'ship') return playback.demo.day.ships[place.ship]?.name ?? '';
  return t('placetruck');
}
