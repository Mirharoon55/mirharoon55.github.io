import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, parseDate, parseRows, check, toCsv } from './check.js';

test('parseMoney accepts valid amounts as integer cents', () => {
  assert.equal(parseMoney('1250'), 125000);
  assert.equal(parseMoney('$1,250.00'), 125000);
  assert.equal(parseMoney('1250.5'), 125050);
  assert.equal(parseMoney(' 2,000 '), 200000);
  assert.equal(parseMoney('(50.00)'), -5000);
  assert.equal(parseMoney('-50'), -5000);
  assert.equal(parseMoney('$0.07'), 7);
  assert.equal(parseMoney('1,234,567.89'), 123456789);
  assert.equal(parseMoney('0'), 0);
  assert.equal(parseMoney('(0.00)'), 0);
});

test('parseMoney rejects invalid amounts', () => {
  for (const bad of ['abc', '1.2.3', '1.234', '', '   ', '$', '-', '()', '1,25', '12,34,56', '+$50', '1.2345', '1 000']) {
    assert.equal(parseMoney(bad), null, bad);
  }
});

test('parseDate accepts ISO and US dates and validates days', () => {
  assert.deepEqual(parseDate('2026-03-05'), { year: 2026, month: 3, day: 5 });
  assert.deepEqual(parseDate('3/5/2026'), { year: 2026, month: 3, day: 5 });
  assert.deepEqual(parseDate('03/05/26'), { year: 2026, month: 3, day: 5 });
  assert.deepEqual(parseDate('02/29/2024'), { year: 2024, month: 2, day: 29 });
  for (const bad of ['2/30/2026', '13/1/2026', '0/5/2026', '2026-02-30', '2026-13-01', '02/29/2026', '3/5/202', '2026/03/05', '03-05-2026', 'not a date', '']) {
    assert.equal(parseDate(bad), null, bad);
  }
});

test('parseRows handles CSV quotes, doubled quotes, empty lines and CRLF', () => {
  const csv = 'Name,Date,Amount\r\n"Smith, Ann",2026-03-05,100\r\n\r\n   \r\n"Ann ""A"" Smith",3/5/2026,200\r\n';
  assert.deepEqual(parseRows(csv), [
    ['Name', 'Date', 'Amount'],
    ['Smith, Ann', '2026-03-05', '100'],
    ['Ann "A" Smith', '3/5/2026', '200']
  ]);
});

test('parseRows uses tab separation when any tab exists in text', () => {
  const tsv = 'Name\tDate\tAmount\nDana  Lee\t2026-01-02\t$1,250.00\n\nPat  Ray\t3/5/26\t50\n';
  assert.deepEqual(parseRows(tsv), [
    ['Name', 'Date', 'Amount'],
    ['Dana  Lee', '2026-01-02', '$1,250.00'],
    ['Pat  Ray', '3/5/26', '50']
  ]);
});

test('threshold boundaries: exactly 2000 is yes, 1999.99 is close', () => {
  const yes = check('Dana Lee,2026-01-01,2000.00');
  assert.equal(yes.contractors.length, 1);
  assert.equal(yes.contractors[0].countedCents, 200000);
  assert.equal(yes.contractors[0].result, 'yes');
  assert.equal(yes.contractors[0].type, null);
  assert.ok(yes.contractors[0].why.length > 0);

  const close = check('Dana Lee,2026-01-01,1999.99');
  assert.equal(close.contractors[0].countedCents, 199999);
  assert.equal(close.contractors[0].result, 'close');
  assert.ok(close.contractors[0].why.length > 0);

  assert.equal(check('Dana Lee,2026-01-01,1500.00').contractors[0].result, 'close');
  assert.equal(check('Dana Lee,2026-01-01,1499.99').contractors[0].result, 'no');
  assert.ok(check('Dana Lee,2026-01-01,1499.99').contractors[0].why.length > 0);
});

test('three payments adding to 2000 and cents that break with floats', () => {
  const three = check('Dana Lee,2026-01-01,666.67\nDana Lee,2026-02-01,666.67\nDana Lee,2026-03-01,666.66');
  assert.equal(three.contractors.length, 1);
  assert.equal(three.contractors[0].countedCents, 200000);
  assert.equal(three.contractors[0].payments, 3);
  assert.equal(three.contractors[0].result, 'yes');

  const tinyRows = Array.from({ length: 100 }, () => 'Dana Lee,2026-01-01,0.07').join('\n') + '\nDana Lee,2026-02-01,1993.00';
  const tiny = check(tinyRows);
  assert.equal(tiny.contractors[0].countedCents, 200000);
  assert.equal(tiny.contractors[0].payments, 101);
  assert.equal(tiny.contractors[0].result, 'yes');

  const drift = check('Dana Lee,2026-01-01,0.10\nDana Lee,2026-01-02,0.20\nDana Lee,2026-01-03,1999.70');
  assert.equal(drift.contractors[0].countedCents, 200000);
  assert.equal(drift.contractors[0].result, 'yes');
});

test('mixed card and check payments separate counted and not counted', () => {
  const mixed = check('Dana Lee,2026-01-01,1500.00,Visa card\nDana Lee,2026-02-01,500.00,Check');
  const c = mixed.contractors[0];
  assert.equal(c.countedCents, 50000);
  assert.equal(c.notCountedCents, 150000);
  assert.equal(c.payments, 2);
  assert.equal(c.result, 'no');

  for (const app of ['Credit card', 'Debit', 'PayPal', 'Stripe', 'Square', 'Venmo', 'Cash App', 'CASH APP']) {
    const r = check(`Dana Lee,2026-01-01,2500.00,${app}\nDana Lee,2026-02-01,100.00,check`);
    assert.equal(r.contractors[0].countedCents, 10000, app);
    assert.equal(r.contractors[0].notCountedCents, 250000, app);
    assert.equal(r.contractors[0].result, 'no', app);
  }

  for (const method of ['check', 'cash', 'bank transfer', 'ACH', 'wire', 'Zelle', '']) {
    const r = check(`Dana Lee,2026-01-01,2000.00,${method}`);
    assert.equal(r.contractors[0].countedCents, 200000, method);
    assert.equal(r.contractors[0].notCountedCents, 0, method);
    assert.equal(r.contractors[0].result, 'yes', method);
  }
});

test('corporation, foreign and attorney types with precedence', () => {
  for (const type of ['Corp', 'Corporation', 'S Corp', 'C Corp', 'Inc', 'inc.']) {
    const r = check(`Dana Lee,2026-01-01,2500.00,check,${type}`);
    assert.equal(r.contractors[0].type, 'corporation', type);
    assert.equal(r.contractors[0].result, 'ask', type);
    assert.equal(r.contractors[0].why, 'Payments to corporations are usually not reported. Check the W-9.');
  }

  assert.equal(check('Dana Lee,2026-01-01,2500.00,check,Widen increase').contractors[0].result, 'yes');

  for (const type of ['Foreign', 'Non-US', 'non-us contractor']) {
    const r = check(`Dana Lee,2026-01-01,2500.00,check,${type}`);
    assert.equal(r.contractors[0].type, 'foreign', type);
    assert.equal(r.contractors[0].result, 'ask', type);
    assert.equal(r.contractors[0].why, 'A contractor abroad who did the work outside the US normally gives you a W-8BEN instead of a 1099. Check with a tax professional.');
  }

  const attorney = check('Rosa Alvarez,2026-01-01,2500.00,check,Law firm and Corp');
  assert.equal(attorney.contractors[0].type, 'attorney');
  assert.equal(attorney.contractors[0].result, 'yes');

  const attorneyWinsForeign = check('Rosa Alvarez,2026-01-01,2500.00,check,Foreign attorney');
  assert.equal(attorneyWinsForeign.contractors[0].type, 'attorney');
  assert.equal(attorneyWinsForeign.contractors[0].result, 'yes');

  const foreignWinsCorp = check('Rosa Alvarez,2026-01-01,2500.00,check,Foreign S Corp');
  assert.equal(foreignWinsCorp.contractors[0].type, 'foreign');
  assert.equal(foreignWinsCorp.contractors[0].result, 'ask');

  const oneTypeRow = check('Dana Lee,2026-01-01,2100.00,check\nDana Lee,2026-02-01,100.00,check,Inc');
  assert.equal(oneTypeRow.contractors[0].type, 'corporation');
  assert.equal(oneTypeRow.contractors[0].result, 'ask');
  assert.equal(oneTypeRow.contractors[0].countedCents, 220000);
});

test('header ignored, problems reported with line numbers, other years skipped', () => {
  const text = [
    'Name,Date,Amount,How paid,Type',
    ',2026-01-01,100',
    'Dana Lee,2/30/2026,100',
    'Dana Lee,2026-01-01,abc',
    'Dana Lee,2025-01-01,3000.00',
    'Dana Lee,2027-01-01,3000.00',
    'Dana Lee,2026-03-05,$2,000.00'
  ].join('\n');
  const r = check(text);
  assert.deepEqual(r.problems, [
    { line: 2, reason: 'Missing name' },
    { line: 3, reason: 'Bad date' },
    { line: 4, reason: 'Bad amount' }
  ]);
  assert.equal(r.skippedOtherYears, 2);
  assert.equal(r.contractors.length, 1);
  assert.equal(r.contractors[0].countedCents, 200000);
  assert.equal(r.contractors[0].payments, 1);
  assert.equal(r.contractors[0].result, 'yes');

  const badFirst = check('Dana Lee,2/30/2026,100');
  assert.deepEqual(badFirst.problems, [{ line: 1, reason: 'Bad date' }]);
  assert.equal(badFirst.contractors.length, 0);
});

test('grouping ignores case and repeated spaces, keeps first spelling, handles quoted commas', () => {
  const r = check('Marta  Ruiz,2026-01-01,1000.00\nMARTA RUIZ,2026-02-01,1000.00\nmarta ruiz,2026-03-01,100.00');
  assert.equal(r.contractors.length, 1);
  assert.equal(r.contractors[0].name, 'Marta  Ruiz');
  assert.equal(r.contractors[0].countedCents, 210000);
  assert.equal(r.contractors[0].payments, 3);

  const quoted = check('"Smith, Ann",2026-01-01,2000.00\n"smith,   ann",2026-02-01,500.00');
  assert.equal(quoted.contractors.length, 1);
  assert.equal(quoted.contractors[0].name, 'Smith, Ann');
  assert.equal(quoted.contractors[0].countedCents, 250000);
  assert.equal(quoted.contractors[0].result, 'yes');
});

test('refunds in brackets reduce the counted total', () => {
  const exact = check('Dana Lee,2026-01-01,2050.00\nDana Lee,2026-02-01,(50.00)');
  assert.equal(exact.contractors[0].countedCents, 200000);
  assert.equal(exact.contractors[0].result, 'yes');

  const justUnder = check('Dana Lee,2026-01-01,2000.00\nDana Lee,2026-02-01,(0.01)');
  assert.equal(justUnder.contractors[0].countedCents, 199999);
  assert.equal(justUnder.contractors[0].result, 'close');
});

test('sorting by result then counted cents descending', () => {
  const text = [
    'Ada No,2026-01-01,500.00',
    'Bea Close,2026-01-01,1900.00',
    'Cia Ask,2026-01-01,2500.00,check,Inc',
    'Dia Yes,2026-01-01,2200.00',
    'Eia Close,2026-01-01,1600.00',
    'Fia Yes,2026-01-01,3000.00',
    'Gia Ask,2026-01-01,4000.00,check,Foreign',
    'Hia No,2026-01-01,100.00'
  ].join('\n');
  assert.deepEqual(check(text).contractors.map(c => c.name), [
    'Fia Yes', 'Dia Yes', 'Gia Ask', 'Cia Ask', 'Bea Close', 'Eia Close', 'Ada No', 'Hia No'
  ]);
});

test('toCsv quotes when needed, formats money and guards spreadsheet formulas', () => {
  const contractors = check([
    '=2+2,2026-01-01,1234.50',
    '+Dana,2026-01-01,50.00',
    '-Dana,2026-01-01,50.00',
    '@Dana,2026-01-01,50.00',
    '"Smith, Ann",2026-01-01,2000.00',
    '"Ann ""A"" Smith",2026-01-01,2100.00,PayPal'
  ].join('\n')).contractors;
  const lines = toCsv(contractors).split('\n');
  assert.equal(lines[0], 'Contractor,Counted,Paid by card or app,1099-NEC?,Why');
  assert.equal(lines.length, 7);
  assert.ok(lines.some(l => l.startsWith("'=2+2,1234.50,0.00,No,")));
  assert.ok(lines.some(l => l.startsWith("'+Dana,50.00,0.00,No,")));
  assert.ok(lines.some(l => l.startsWith("'-Dana,50.00,0.00,No,")));
  assert.ok(lines.some(l => l.startsWith("'@Dana,50.00,0.00,No,")));
  assert.ok(lines.some(l => l.startsWith('"Smith, Ann",2000.00,0.00,Yes,')));
  assert.ok(lines.some(l => l.startsWith('"Ann ""A"" Smith",0.00,2100.00,No,')));
});

test('an amount with a comma and no quotes is read whole', () => {
  const row = check('Dana Lee,2026-03-05,$2,000.00,check,corporation').contractors[0];
  assert.equal(row.countedCents, 200000);
  assert.equal(row.type, 'corporation');
  assert.equal(check('Dana Lee,2026-03-05,1,234,567.89').contractors[0].countedCents, 123456789);
  assert.equal(check('Dana Lee,2026-03-05,3000\nDana Lee,2026-03-06,($1,000.00)').contractors[0].countedCents, 200000);
});

test('a heading line lets the columns come in any order', () => {
  const { contractors, problems } = check('Date,Transaction type,Vendor,Payment method,Amount\n01/05/2026,Expense,Dana Lee,Visa,900\n01/06/2026,Expense,Dana Lee,Check,2000');
  assert.deepEqual(problems, []);
  assert.equal(contractors[0].name, 'Dana Lee');
  assert.equal(contractors[0].countedCents, 200000);
  assert.equal(contractors[0].notCountedCents, 90000);
});

test('a bank export with money out as negative is turned around', () => {
  const r = check('Dana Lee,2026-01-05,-1500\nDana Lee,2026-01-06,-700\nDana Lee,2026-01-07,200');
  assert.equal(r.signsTurned, true);
  assert.equal(r.contractors[0].countedCents, 200000);
});

test('an ACH debit is a bank payment, a debit card is not', () => {
  assert.equal(check('Dana Lee,2026-01-05,2000,ACH debit').contractors[0].countedCents, 200000);
  assert.equal(check('Dana Lee,2026-01-05,2000,Debit card').contractors[0].countedCents, 0);
});
