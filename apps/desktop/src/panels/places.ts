import type { Translate } from '../i18n';
import { clock, dayOf, slotLabel, type Place } from '../model';
import type { Playback } from '../playback';

export function placeText(t: Translate, playback: Playback, place: Place): string {
  const { start, day } = playback.demo;
  switch (place.type) {
    case 'yard':
      return slotLabel(start.layout, place.slot);
    case 'ship':
      return day.ships[place.ship]?.name ?? '';
    case 'train':
      return t('trainName', { number: day.trains[place.train]?.number ?? '' });
    case 'truck':
      return t('placetruck');
    case 'area': {
      const door = start.geometry.warehouseDoors.indexOf(place.at.x);
      if (door >= 0) return t('placeWarehouse', { door: door + 1 });
      return t(place.at.x >= start.geometry.scanner[0] ? 'placeCustoms' : 'placearea');
    }
  }
}

/** Where a container is while nothing moves it. */
export function restingText(t: Translate, playback: Playback, index: number): string {
  const place = playback.place(index);
  if (place.type === 'yard' || place.type === 'area') return placeText(t, playback, place);
  if (place.type !== 'truck' && playback.pose(index)) {
    return t('onShip', { name: placeText(t, playback, place) });
  }
  const arrives = playback.demo.day.arrivals[index - playback.demo.start.containers.length];
  return t(arrives?.from === place ? 'placeoutside' : 'placeaway');
}

/** Time of day, for other days with the distance to today. */
export function timeText(t: Translate, seconds: number): string {
  const day = dayOf(seconds);
  const time = clock(seconds);
  if (day === 0) return time;
  if (day === -1) return t('timeYesterday', { time });
  return day > 0 ? t('timeTomorrow', { time }) : t('timeDays', { days: -day });
}
