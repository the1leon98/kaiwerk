import type { Language, Translate } from '../i18n';
import type { Tally } from '../model';
import { perHundred } from '../planning';

interface Props {
  t: Translate;
  language: Language;
  caption: string;
  hint: string;
  /** Name and figures of every plan. Null while they are calculated. */
  columns: [string, Tally | null][];
}

/** Compares plans for the same day. */
export function TallyTable({ t, language, caption, hint, columns }: Props) {
  const whole = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  const rows: [string, (tally: Tally) => number][] = [
    [t('tallyFetched'), ({ fetched }) => fetched],
    [t('tallyMoves'), ({ extraMoves }) => extraMoves],
    [t('tallyShare'), perHundred],
    [t('tallyWay'), ({ inTheWay }) => inTheWay],
  ];
  return (
    <table className="comparison" title={hint}>
      <caption>{caption}</caption>
      <thead>
        <tr>
          <td />
          {columns.map(([name]) => (
            <th key={name} scope="col">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, value]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            {columns.map(([column, tally]) => (
              <td key={column} className="number">
                {tally ? whole.format(value(tally)) : '…'}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
