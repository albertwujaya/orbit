import { type ChangeEvent, useMemo, useState } from 'react';
import { BalanceChart, HistoryStrip } from './BalanceChart.tsx';
import { FORMATS, fullDate, monthYear } from './format.ts';
import { accountBalances, type Currency, dailyBalances, monthEnds, parseLedger, type Range, rangeStart, type Tx } from './ledger.ts';
import sampleIDR from './sample-idr.csv?raw';
import sampleUSD from './sample.csv?raw';

type Source = { name: string | null; text: string; currency: Currency; txs: Tx[] };
const STORE = 'orbit-ledger';
const RANGES: [Range, string][] = [['1M', '1 month'], ['1Y', '1 year'], ['All', 'All time']];
const PAGE = 12;
const SAMPLES = { USD: sampleUSD, IDR: sampleIDR };
const NAMES = { USD: 'US dollars', IDR: 'rupiah' };

const read = (name: string | null, text: string, currency: Currency): Source => ({ name, text, currency, txs: parseLedger(text, currency) });
const sampleSource = (currency: Currency) => read(null, SAMPLES[currency], currency);

function savedSource(): Source {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    if (saved) return read(String(saved.name), saved.text, saved.currency === 'IDR' ? 'IDR' : 'USD');
  } catch { /* Storage is blocked or unreadable: the sample still works. */ }
  return sampleSource(navigator.language.startsWith('id') ? 'IDR' : 'USD');
}

/** Returns false when the browser refuses, for example in private mode or when the file is too big. */
function save({ name, text, currency }: Source) {
  try { localStorage.setItem(STORE, JSON.stringify({ name, text, currency })); return true; }
  catch { return false; }
}

export function App() {
  const [source, setSource] = useState(savedSource);
  const [range, setRange] = useState<Range>('1Y');
  const [shown, setShown] = useState(PAGE);
  const [message, setMessage] = useState('');

  const { currency } = source;
  const { money, signedMoney, signedPercent, count } = FORMATS[currency];
  const points = useMemo(() => dailyBalances(source.txs), [source]);
  const accounts = useMemo(() => accountBalances(source.txs), [source]);
  const last = points.at(-1)!;
  const start = rangeStart(last.date, range);
  const from = Math.max(0, points.findIndex(point => point.date >= start));
  const visible = useMemo(() => points.slice(from), [points, from]);
  const first = visible[0]!;
  const change = last.cents - first.cents;
  // A percentage says nothing when the start is near zero or the balance goes below it.
  const showPercent = first.cents > 0 && last.cents >= 0 && change < first.cents * 10;
  // The change is measured from the close of the first day, so that day is not listed again.
  const activity = useMemo(() => source.txs.filter(tx => tx.date > start).reverse(), [source, start]);
  const largest = Math.max(...accounts.map(account => Math.abs(account.cents)), 1);

  function show(next: Source, text: string) {
    setSource(next);
    setShown(PAGE);
    setMessage(text);
  }
  /** Tries the chosen currency first. If neither fits, explains the one with fewer bad rows. */
  function readEither(name: string, text: string) {
    try { return read(name, text, currency); }
    catch (error) {
      try { return read(name, text, currency === 'USD' ? 'IDR' : 'USD'); }
      catch (other) { throw Number((other as Error).cause) < Number((error as Error).cause) ? other : error; }
    }
  }
  function changeCurrency(next: Currency) {
    if (source.name === null) return show(sampleSource(next), '');
    try {
      const changed = read(source.name, source.text, next);
      save(changed);
      show(changed, `Amounts are now read as ${NAMES[next]}. Nothing was converted.`);
    } catch (error) {
      setMessage(`${source.name} is not in ${NAMES[next]}. ${(error as Error).message}`);
    }
  }
  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const next = readEither(file.name, await file.text());
      const stored = save(next) ? '' : ' This browser could not store the file, so import it again next time.';
      show(next, `Imported ${FORMATS[next.currency].count(next.txs.length)} from ${file.name} in ${NAMES[next.currency]}.${stored}`);
    } catch (error) {
      setMessage(`${file.name} was not imported. ${(error as Error).message}`);
    } finally {
      input.value = ''; // Lets the same file be picked again after it is fixed.
    }
  }
  function forget() {
    try { localStorage.removeItem(STORE); } catch { /* Nothing was stored. */ }
    show(sampleSource(currency), 'Your file was removed from this browser.');
  }

  return (
    <>
      <header className="wrap">
        <a className="brand" href="#overview">Orbit</a>
        <nav aria-label="Sections"><a href="#overview">Overview</a><a href="#accounts">Accounts</a><a href="#activity">Activity</a></nav>
        <label className="button primary">Import CSV<input type="file" accept=".csv,text/csv" onChange={importFile} /></label>
      </header>
      <main className="wrap">
        <div className="source">
          <div className="ranges" role="group" aria-label="Currency">
            {(['USD', 'IDR'] as const).map(value => <button key={value} aria-pressed={currency === value} onClick={() => changeCurrency(value)}>{value}</button>)}
          </div>
          {source.name === null
            ? <p>You are looking at sample data. Import a CSV with the columns date, description, amount and, if you like, account. It stays in this browser. <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(source.text)}`} download="orbit-example.csv">Download an example</a></p>
            : <p>Showing {source.name}, stored only in this browser. <button onClick={forget}>Remove it</button></p>}
          <p className="message" role="status">{message}</p>
        </div>

        <section id="overview">
          <div className="top">
            <div>
              <h1>Total balance</h1>
              <p className="figure">{money(last.cents)}</p>
              <p>{signedMoney(change)}{showPercent && ` (${signedPercent(change / first.cents)})`} since {fullDate(first.date)}</p>
            </div>
            <div className="ranges" role="group" aria-label="Time range">
              {RANGES.map(([value, label]) => (
                <button key={value} aria-pressed={range === value} onClick={() => { setRange(value); setShown(PAGE); }}>{label}</button>
              ))}
            </div>
          </div>
          <BalanceChart key={range} points={visible} formats={FORMATS[currency]} />
          {points.length > 1 && <HistoryStrip points={points} from={from} />}
          <details>
            <summary>View as a table</summary>
            <table>
              <thead><tr><th>Month</th><th>Closing balance</th></tr></thead>
              <tbody>{monthEnds(visible).reverse().map(point => <tr key={point.date}><td>{monthYear(point.date)}</td><td>{money(point.cents)}</td></tr>)}</tbody>
            </table>
          </details>
        </section>

        <div className="columns">
          <section id="accounts">
            <h2>Accounts</h2>
            <p>On {fullDate(last.date)}</p>
            <ul>
              {accounts.map(account => (
                <li key={account.name}>
                  <span>{account.name}</span><span className="amount">{money(account.cents)}</span>
                  <i className={account.cents < 0 ? 'bar owed' : 'bar'} style={{ width: `${(Math.abs(account.cents) / largest) * 100}%` }} />
                </li>
              ))}
            </ul>
          </section>
          <section id="activity">
            <h2>Activity</h2>
            <p>{count(activity.length)} since {fullDate(first.date)}</p>
            <ul>
              {activity.slice(0, shown).map((tx, i) => (
                <li key={i}>
                  <span>{tx.description}<small>{fullDate(tx.date)} · {tx.account}</small></span>
                  <span className={tx.cents > 0 ? 'amount in' : 'amount'}>{signedMoney(tx.cents)}</span>
                </li>
              ))}
            </ul>
            {activity.length > shown && <button className="button" onClick={() => setShown(shown + 50)}>Show more</button>}
          </section>
        </div>
      </main>
      <footer className="wrap"><a href="https://albertwu.vercel.app/">Made by Han</a></footer>
    </>
  );
}
