import { useEffect, useRef, useState } from 'react';
import { cn } from '../../../../utils';
import { readWorkbook, type Sheet } from './workbook';

export const MOST_ROWS = 200;

const NUMBER = /^[-+(]?\s?\p{Sc}?\s?\d[\d.,\s]*(%|\p{Sc})?\)?$/u;

export function Table({ rows, more }: { rows: string[][]; more: boolean }) {
  const [head = [], ...others] = rows;
  const width = Math.max(0, ...rows.map((row) => row.length));
  const columns = Array.from({ length: width }, (_, i) => {
    const values = others.map((row) => row[i]).filter(Boolean);
    return values.length > 0 && values.every((value) => NUMBER.test(value));
  });
  return (
    <>
      <div className="b-sheetlike">
        <table className="b-table">
          <thead>
            <tr>
              {columns.map((numbers, i) => (
                <th key={i} className={cn(numbers && 'b-right')}>
                  {head[i]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {others.map((row, r) => (
              <tr key={r}>
                {columns.map((numbers, i) => (
                  <td key={i} className={cn(numbers && 'b-right')}>
                    {row[i]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {more && <p className="b-none">These are the first {rows.length} rows.</p>}
    </>
  );
}

/** The sheets of an Excel file, one at a time. */
export function Sheets({ bytes, onFail }: { bytes: Uint8Array; onFail: () => void }) {
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [shown, setShown] = useState(0);
  const fail = useRef(onFail);
  fail.current = onFail;

  useEffect(() => {
    let current = true;
    readWorkbook(bytes, MOST_ROWS)
      .then((next) => current && setSheets(next))
      .catch((error) => {
        if (!current) return;
        console.error('[Brandy] Could not show an Excel file:', error);
        fail.current();
      });
    return () => {
      current = false;
    };
  }, [bytes]);

  if (!sheets) return <p className="b-none b-late">Opening the sheets</p>;
  const sheet = sheets[shown] ?? sheets[0];
  return (
    <div className="b-sheets">
      {sheets.length > 1 && (
        <div className="b-tabs b-sheet-names" role="group" aria-label="Sheets">
          {sheets.map((one, i) => (
            <button
              key={one.name}
              type="button"
              aria-pressed={one === sheet}
              onClick={() => setShown(i)}
            >
              {one.name}
            </button>
          ))}
        </div>
      )}
      {sheet?.rows.length ? (
        <Table key={sheet.name} rows={sheet.rows} more={sheet.more} />
      ) : (
        <p className="b-none">This sheet is empty.</p>
      )}
    </div>
  );
}
