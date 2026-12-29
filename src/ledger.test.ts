import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { accountBalances, type Currency, dailyBalances, monthEnds, niceTicks, parseLedger, rangeStart } from './ledger.ts';

const read = (text: string, currency: Currency = 'USD') => parseLedger(text, currency);
const one = (amount: string, currency: Currency = 'USD') => read(`date,description,amount\n2026-01-01,x,"${amount}"`, currency)[0]!.cents;

test('reads amounts exactly', () => {
  const cases: [string, number][] = [['0.1', 10], ['-1,234.56', -123456], ['$12', 1200], ['-$12.05', -1205], ['(40.00)', -4000], ['+7.5', 750], ['1234567.89', 123456789]];
  for (const [text, cents] of cases) assert.equal(one(text), cents, text);
});
test('refuses amounts that could mean two things', () => {
  for (const text of ['1.500', '1,50', 'Rp 1500', '1.500,5', '12,34.00', '-$-5', '(-5)', '', 'abc', '1e3']) assert.throws(() => one(text), /Row 2/, text);
});
test('refuses dates that are ambiguous or do not exist', () => {
  for (const date of ['01/02/2026', '2026-02-30', '2026-13-01', '0202-01-01', '']) assert.throws(() => read(`date,description,amount\n${date},x,1`), /Row 2/, date);
});
test('handles quotes, BOM, Windows line ends, blank lines and any column order', () => {
  const text = '\uFEFFAmount,Date,Description\r\n5,2026-01-02,"Lunch, ""big"""\r\n\r\n-2,2026-01-01,Tea\r\n';
  assert.deepEqual(read(text), [
    { date: '2026-01-01', description: 'Tea', cents: -200, account: 'Main account' },
    { date: '2026-01-02', description: 'Lunch, "big"', cents: 500, account: 'Main account' },
  ]);
});
test('never drops a bad row silently', () => {
  assert.throws(() => read('date,description,amount\n2026-01-01,a,1\n2026-01-02,b,1,234'), /Row 3.*quotes/);
  assert.throws(() => read('date,description,amount\n'), /no transactions/);
  assert.throws(() => read(''), /Missing/);
  assert.throws(() => read('date,description,amount\n2026-01-01,"a,1'), /never closed/);
});
test('fills quiet days with the running balance', () => {
  const txs = read('date,description,amount\n2026-02-27,a,10\n2026-03-02,b,-4\n2026-03-02,c,1');
  assert.deepEqual(dailyBalances(txs).map(p => [p.date, p.cents]), [['2026-02-27', 1000], ['2026-02-28', 1000], ['2026-03-01', 1000], ['2026-03-02', 700]]);
  assert.deepEqual(monthEnds(dailyBalances(txs)).map(p => p.date), ['2026-02-28', '2026-03-02']);
});
test('range starts survive short months and year ends', () => {
  assert.equal(rangeStart('2026-03-31', '1M'), '2026-02-28');
  assert.equal(rangeStart('2026-01-15', '1M'), '2025-12-15');
  assert.equal(rangeStart('2024-02-29', '1Y'), '2023-02-28');
});
test('ticks cover the data, even when it is flat or negative', () => {
  for (const [min, max] of [[0, 0], [500, 500], [-300, 900], [4_710_000, 4_826_000]] as const) {
    const ticks = niceTicks(min, max);
    assert.ok(ticks[0]! <= min && ticks.at(-1)! >= max && ticks.length >= 2 && ticks.length <= 7, String(ticks));
  }
});
test('both sample files add up', () => {
  for (const [file, currency, total] of [['sample.csv', 'USD', 4_826_000], ['sample-idr.csv', 'IDR', 19_304_000_000]] as const) {
    const txs = read(fs.readFileSync('src/' + file, 'utf8'), currency);
    assert.equal(dailyBalances(txs).at(-1)!.cents, total);
    assert.equal(accountBalances(txs).reduce((sum, a) => sum + a.cents, 0), total);
  }
});
test('reads rupiah the way banks and people write it', () => {
  const cases: [string, number][] = [['1.500', 1500], ['Rp 1.500.000', 1_500_000], ['-Rp1.500.000,50', -1_500_000.5], ['Rp. -25.000', -25_000], ['IDR 1500000', 1_500_000], ['1,500,000.00', 1_500_000], ['(75.000)', -75_000], ['12,5', 12.5]];
  for (const [text, rupiah] of cases) assert.equal(one(text, 'IDR'), rupiah * 100, text);
  for (const text of ['1,500', '12.50', '$5', '1.50.000', '1,500,000.0']) assert.throws(() => one(text, 'IDR'), /Row 2/, text);
});
test('no amount reads as two different values in the two currencies', () => {
  const value = (text: string, currency: Currency) => { try { return one(text, currency); } catch { return null; } };
  for (const whole of ['1', '15', '150', '1500', '1.500', '1,500', '1.500.000', '1,500,000']) {
    for (const end of ['', '.5', ',5', '.50', ',50', '.500', ',500']) {
      const [usd, idr] = [value(whole + end, 'USD'), value(whole + end, 'IDR')];
      assert.ok(usd === null || idr === null || usd === idr, `${whole + end}: ${usd} or ${idr}`);
    }
  }
});
test('reads semicolon files and refuses rows of the wrong length', () => {
  assert.equal(read('date;description;amount\r\n2026-01-01;Gaji, bonus;1.500.000,50', 'IDR')[0]!.cents, 150_000_050);
  assert.throws(() => read('date,description,amount,account\n2026-01-01,Kopi,1.500', 'IDR'), /Row 2/);
  assert.throws(() => read('date,description,amount\n2026-01-01,Kopi,1.500,50', 'IDR'), /Row 2.*quotes/);
});
