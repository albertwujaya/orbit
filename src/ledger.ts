// Money is kept in whole hundredths (cents or sen) so sums never pick up floating point errors.
export type Currency = 'USD' | 'IDR';
export type Tx = { date: string; description: string; cents: number; account: string };
export type Point = { date: string; cents: number };
export type Range = '1M' | '1Y' | 'All';

const DAY = 86_400_000;
const toTime = (date: string) => Date.parse(date + 'T00:00:00Z');
const toDate = (time: number) => new Date(time).toISOString().slice(0, 10);

function parseCsv(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const endRow = () => {
    row.push(field);
    if (row.some(value => value.trim())) rows.push(row);
    row = [];
    field = '';
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (char === '"' && !field.trim()) { field = ''; quoted = true; }
    else if (char === separator) { row.push(field); field = ''; }
    else if (char === '\n') endRow();
    else if (char !== '\r') field += char;
  }
  if (quoted) throw new Error('A quoted value is never closed. Check the file for a stray " character.');
  endRow();
  return rows;
}

function parseDate(value: string): string | null {
  if (!/^(19|20)\d\d-\d\d-\d\d$/.test(value)) return null;
  const time = toTime(value);
  return !Number.isNaN(time) && toDate(time) === value ? value : null;
}

const amountPattern = (symbol: string, group: string, decimal: string) =>
  new RegExp(`^([-+−]?)\\s*(?:${symbol})?\\s*([-+−]?)(?:(\\d{1,3}(?:${group}\\d{3})+|\\d+)(?:${decimal}(\\d{1,2}))?|(\\d{1,3}(?:${decimal}\\d{3})+)${group}(\\d{2}))$`, 'i');
const AMOUNTS = {
  USD: { pattern: amountPattern('\\$|USD', ',', '\\.'), example: '-1,234.50' },
  IDR: { pattern: amountPattern('Rp\\.?|IDR', '\\.', ','), example: '-1.234.500' },
};

/**
 * "1.500" is 1500 rupiah but unclear in dollars, so each currency reads its own style.
 * The other style is accepted only when it is unmistakable, like 1,500,000.00 from Indonesian banks.
 */
function parseAmount(value: string, currency: Currency): number | null {
  const inBrackets = /^\((.+)\)$/.exec(value);
  const match = AMOUNTS[currency].pattern.exec(inBrackets?.[1] ?? value);
  if (!match) return null;
  const sign = match[1]! + match[2]!;
  if (sign.length > (inBrackets ? 0 : 1)) return null;
  const whole = (match[3] ?? match[5])!.replace(/\D/g, '');
  const cents = Number(whole) * 100 + Number((match[4] ?? match[6] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return inBrackets || sign === '-' || sign === '−' ? 0 - cents : cents;
}

/** Reads the whole file or throws. Skipping a bad row would show a wrong balance. */
export function parseLedger(text: string, currency: Currency): Tx[] {
  // Excel separates with semicolons where the comma is the decimal sign, as in Indonesia.
  const separator = text.split('\n', 1)[0]!.includes(';') ? ';' : ',';
  const [header, ...rows] = parseCsv(text.replace(/^\uFEFF/, ''), separator);
  const names = (header ?? []).map(name => name.trim().toLowerCase());
  const [date, description, amount, account] = ['date', 'description', 'amount', 'account'].map(name => names.indexOf(name)) as [number, number, number, number];
  const missing = ['date', 'description', 'amount'].filter(name => !names.includes(name));
  if (missing.length) throw new Error(`The first row must name the columns date, description and amount, separated by commas or semicolons. Missing: ${missing.join(', ')}.`);
  if (!rows.length) throw new Error('The file has column names but no transactions.');

  const problems: string[] = [];
  const txs = rows.map((row, index): Tx => {
    const cell = (column: number) => (row[column] ?? '').trim();
    const parsedDate = parseDate(cell(date));
    const cents = parseAmount(cell(amount), currency);
    const where = `Row ${index + 2}: `;
    if (row.length !== names.length) problems.push(where + `has ${row.length} values but the first row names ${names.length}. Put values that contain "${separator}" in quotes.`);
    else if (!parsedDate) problems.push(where + `"${cell(date)}" is not a date like 2026-12-31.`);
    else if (cents === null) problems.push(where + `"${cell(amount)}" is not an amount like ${AMOUNTS[currency].example}.`);
    return { date: parsedDate ?? '', description: cell(description) || 'No description', cents: cents ?? 0, account: cell(account) || 'Main account' };
  });
  if (problems.length) {
    const more = problems.length > 3 ? ` And ${problems.length - 3} more.` : '';
    throw new Error(problems.slice(0, 3).join(' ') + more, { cause: problems.length });
  }
  return txs.sort((a, b) => a.date.localeCompare(b.date));
}

/** One closing balance per calendar day, from the first transaction to the last. */
export function dailyBalances(txs: Tx[]): Point[] {
  const changes = new Map<string, number>();
  for (const tx of txs) changes.set(tx.date, (changes.get(tx.date) ?? 0) + tx.cents);
  const points: Point[] = [];
  let cents = 0;
  for (let time = toTime(txs[0]!.date), end = toTime(txs.at(-1)!.date); time <= end; time += DAY) {
    const date = toDate(time);
    cents += changes.get(date) ?? 0;
    points.push({ date, cents });
  }
  return points;
}

/** First day of a range that ends on `last`. 31 March minus a month is 28 February. */
export function rangeStart(last: string, range: Range): string {
  if (range === 'All') return '';
  const [year, month, day] = last.split('-').map(Number) as [number, number, number];
  const back = range === '1M' ? 1 : 12;
  const daysInMonth = new Date(Date.UTC(year, month - back, 0)).getUTCDate();
  return toDate(Date.UTC(year, month - 1 - back, Math.min(day, daysInMonth)));
}

export function accountBalances(txs: Tx[]): { name: string; cents: number }[] {
  const totals = new Map<string, number>();
  for (const tx of txs) totals.set(tx.account, (totals.get(tx.account) ?? 0) + tx.cents);
  return [...totals].map(([name, cents]) => ({ name, cents })).sort((a, b) => b.cents - a.cents);
}

export function monthEnds(points: Point[]): Point[] {
  return points.filter((point, i) => point.date.slice(0, 7) !== points[i + 1]?.date.slice(0, 7));
}

/** Round tick values that cover min to max, about four of them. */
export function niceTicks(min: number, max: number): number[] {
  const rough = (max - min || Math.abs(max) || 100) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find(n => n * power >= rough)! * power;
  const first = Math.floor(min / step);
  const last = Math.max(Math.ceil(max / step), first + 1);
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}
