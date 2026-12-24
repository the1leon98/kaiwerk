export type Language = 'de' | 'en';

const de = {
  simulated: 'Simulierte Daten',
  simulatedHint: 'Erfundenes Terminal ohne Verbindung zu einem echten Hafen',
  search: 'Containernummer suchen',
  notFound: 'Kein Container mit dieser Nummer',
  toDark: 'Dunkle Darstellung',
  toLight: 'Helle Darstellung',
  otherLanguage: 'Switch to English',
  loading: 'Terminal wird geladen',
  loadFailed: 'Das Terminal konnte nicht geladen werden.',
  sceneFailed: 'Die 3D-Ansicht konnte nicht gestartet werden. Prüfe den Grafiktreiber.',
  retry: 'Erneut versuchen',
  occupancy: 'Belegung',
  teuUsed: '{used} von {total} TEU belegt',
  teuHint: 'TEU: Zähleinheit für einen 20-Fuß-Container',
  containers: 'Container',
  show: 'Anzeigen',
  layerFree: 'Freie Plätze',
  layerFreeHint: 'Je kräftiger das Blau, desto mehr Lagen sind frei',
  layerProblems: 'Umstapeln nötig',
  layerProblemsHint: 'Abfahrt in höchstens {hours} Stunden, aber verdeckt',
  blocks: 'Blöcke',
  block: 'Block {name}',
  view: 'Ansicht',
  viewOverview: 'Übersicht',
  viewTop: 'Von oben',
  viewQuay: 'Vom Kai',
  sceneLabel:
    '3D-Modell des Terminals. Pfeiltasten wechseln den Stapel, Bild auf und Bild ab die Höhe.',
  sceneHelp: 'Ziehen: drehen · Rechte Maustaste: verschieben · Mausrad: zoomen',
  close: 'Auswahl aufheben',
  position: 'Stellplatz',
  positionHint: 'Block, Bucht, Reihe, Lage',
  size: 'Größe',
  sizetwenty: '20 Fuß',
  sizeforty: '40 Fuß',
  kind: 'Art',
  kindstandard: 'Standard',
  kindreefer: 'Kühlcontainer',
  kindempty: 'Leer',
  weight: 'Gewicht',
  departure: 'Abfahrt',
  departuretruck: 'Lkw, in {hours} Std.',
  departureship: 'Schiff, in {hours} Std.',
  blockedNone: 'Kann ohne Umstapeln abgeholt werden.',
  blockedOne: '1 Container darüber fährt später ab und muss vorher umgestapelt werden.',
  blockedMany: '{count} Container darüber fahren später ab und müssen vorher umgestapelt werden.',
  freeTitle: 'Freier Platz',
  power: 'Stromanschluss',
  yes: 'Ja',
  no: 'Nein',
  freeAbove: 'Noch frei im Stapel',
  tiers: '{count} von {total} Lagen',
} as const;

export type TextKey = keyof typeof de;

const en: Record<TextKey, string> = {
  simulated: 'Simulated data',
  simulatedHint: 'Invented terminal without a connection to a real port',
  search: 'Search container number',
  notFound: 'No container with this number',
  toDark: 'Dark appearance',
  toLight: 'Light appearance',
  otherLanguage: 'Auf Deutsch umschalten',
  loading: 'Loading terminal',
  loadFailed: 'The terminal could not be loaded.',
  sceneFailed: 'The 3D view could not start. Check the graphics driver.',
  retry: 'Try again',
  occupancy: 'Occupancy',
  teuUsed: '{used} of {total} TEU used',
  teuHint: 'TEU: unit for one 20-foot container',
  containers: 'Containers',
  show: 'Show',
  layerFree: 'Free positions',
  layerFreeHint: 'The stronger the blue, the more tiers are free',
  layerProblems: 'Needs extra moves',
  layerProblemsHint: 'Leaves within {hours} hours but is covered',
  blocks: 'Blocks',
  block: 'Block {name}',
  view: 'View',
  viewOverview: 'Overview',
  viewTop: 'From above',
  viewQuay: 'From the quay',
  sceneLabel:
    '3D model of the terminal. Arrow keys change the stack, Page Up and Page Down the height.',
  sceneHelp: 'Drag: rotate · Right button: move · Wheel: zoom',
  close: 'Clear selection',
  position: 'Position',
  positionHint: 'Block, bay, row, tier',
  size: 'Size',
  sizetwenty: '20 ft',
  sizeforty: '40 ft',
  kind: 'Type',
  kindstandard: 'Standard',
  kindreefer: 'Refrigerated',
  kindempty: 'Empty',
  weight: 'Weight',
  departure: 'Departure',
  departuretruck: 'Truck, in {hours} h',
  departureship: 'Ship, in {hours} h',
  blockedNone: 'Can be picked up without extra moves.',
  blockedOne: '1 container above leaves later and has to be moved first.',
  blockedMany: '{count} containers above leave later and have to be moved first.',
  freeTitle: 'Free position',
  power: 'Power connection',
  yes: 'Yes',
  no: 'No',
  freeAbove: 'Still free in this stack',
  tiers: '{count} of {total} tiers',
};

const texts: Record<Language, Record<TextKey, string>> = { de, en };

export type Translate = (key: TextKey, values?: Record<string, string | number>) => string;

export function translator(language: Language): Translate {
  const format = new Intl.NumberFormat(language);
  return (key, values = {}) =>
    texts[language][key].replace(/\{(\w+)\}/g, (match, name: string) => {
      const value = values[name];
      if (value === undefined) return match;
      return typeof value === 'number' ? format.format(value) : value;
    });
}
