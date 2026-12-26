const MONEY_BODY = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/;
const CARD_OR_APP = /card|credit|debit|paypal|stripe|square|venmo|cash\s?app|visa|amex|american express|apple pay|google pay/i;
const BANK_TRANSFER = /\bach\b|bank transfer|direct deposit/i;
const HEADINGS = {
  name: /contractor|vendor|payee|supplier|name/i,
  date: /date/i,
  amount: /amount|total|paid(?! by)|sum/i,
  how: /how|method|paid by|payment type/i,
  type: /^(?!.*payment).*type|class|entity/i
};
const CORP_RE = /\b(?:s|c)[\s-]+corp\b|\b(?:corp|corporation|inc)\b/i;
const ATTORNEY_RE = /attorney|lawyer|law\s+firm/i;
const FOREIGN_RE = /foreign|non[-\s]us/i;
const ORDER = { yes: 0, ask: 1, close: 2, no: 3 };
const LABEL = { yes: 'Yes', ask: 'Ask', close: 'Close', no: 'No' };
const CORP_WHY = 'Payments to corporations are usually not reported. Check the W-9.';
const FOREIGN_WHY = 'A contractor abroad who did the work outside the US normally gives you a W-8BEN instead of a 1099. Check with a tax professional.';

export function parseMoney(text) {
  if (typeof text !== 'string') return null;
  let s = text.trim();
  if (!s) return null;
  let negative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1).trim();
  } else if (s.startsWith('-')) {
    negative = true;
    s = s.slice(1).trim();
  }
  if (s.startsWith('$')) s = s.slice(1).trim();
  if (!MONEY_BODY.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  const cents = Number(whole.replace(/,/g, '')) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return negative && cents !== 0 ? -cents : cents;
}

export function parseDate(text) {
  if (typeof text !== 'string') return null;
  const s = text.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
  let year, month, day;
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (us) {
    month = Number(us[1]);
    day = Number(us[2]);
    year = us[3].length === 2 ? 2000 + Number(us[3]) : Number(us[3]);
  } else {
    return null;
  }
  if (month < 1 || month > 12 || day < 1) return null;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day > days[month - 1]) return null;
  return { year, month, day };
}

function parseCsvLine(line) {
  const out = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field.trim() === '') {
      quoted = true;
      field = '';
    } else if (ch === ',') {
      out.push(field.trim());
      field = '';
    } else {
      field += ch;
    }
  }
  out.push(field.trim());
  return out;
}

export function parseRows(text) {
  if (typeof text !== 'string') return [];
  const tabbed = text.includes('\t');
  const rows = [];
  for (const line of text.split(/\r\n|\n|\r/)) {
    if (line.trim() === '') continue;
    rows.push(tabbed ? line.split('\t').map(field => field.trim()) : parseCsvLine(line));
  }
  return rows;
}

function typeFrom(text) {
  if (ATTORNEY_RE.test(text)) return 'attorney';
  if (FOREIGN_RE.test(text)) return 'foreign';
  if (CORP_RE.test(text)) return 'corporation';
  return null;
}

// $2,000.00 without quotes in a comma list arrives as "$2" and "000.00". Put it back together.
function joinAmount(row, at) {
  const out = [...row];
  while (/^[-(]?\s*\$?\s*\d{1,3}(,\d{3})*$/.test(out[at] ?? '') && /^\d{3}(\.\d{1,2})?\)?$/.test(out[at + 1] ?? '')) {
    out.splice(at, 2, out[at] + ',' + out[at + 1]);
  }
  return out;
}

// With a heading line the columns may be in any order. Without one: name, date, amount, how paid, type.
function columnsFrom(header) {
  const found = {};
  for (const [key, pattern] of Object.entries(HEADINGS)) {
    const at = header.findIndex((cell, i) => pattern.test(cell) && !Object.values(found).includes(i));
    if (at >= 0) found[key] = at;
  }
  return ['name', 'date', 'amount'].every(key => key in found) ? found : null;
}

export function check(text) {
  const rows = parseRows(text);
  let columns = { name: 0, date: 1, amount: 2, how: 3, type: 4 };
  const paid = [];
  const problems = [];
  let skippedOtherYears = 0;
  const byKey = new Map();

  for (let i = 0; i < rows.length; i++) {
    const line = i + 1;
    if (i === 0 && rows[0].every(cell => parseMoney(cell) === null && parseDate(cell) === null)) {
      columns = columnsFrom(rows[0]) ?? columns;
      continue;
    }
    const row = joinAmount(rows[i], columns.amount);
    const name = (row[columns.name] ?? '').trim();
    if (!name) {
      problems.push({ line, reason: 'Missing name' });
      continue;
    }
    const date = parseDate(row[columns.date] ?? '');
    if (!date) {
      problems.push({ line, reason: 'Bad date' });
      continue;
    }
    const amount = parseMoney(row[columns.amount] ?? '');
    if (amount === null) {
      problems.push({ line, reason: 'Bad amount' });
      continue;
    }
    if (date.year !== 2026) {
      skippedOtherYears++;
      continue;
    }
    paid.push({ name, amount, how: row[columns.how] ?? '', type: row[columns.type] ?? '' });
  }

  // Bank exports show money going out as negative. If most rows are negative, turn them all around.
  const signsTurned = paid.filter(p => p.amount < 0).length > paid.length / 2;
  for (const { name, amount: given, how, type: typeText } of paid) {
    const amount = signsTurned ? -given : given;
    const key = name.toLowerCase().replace(/\s+/g, ' ');
    let entry = byKey.get(key);
    if (!entry) {
      entry = { name, countedCents: 0, notCountedCents: 0, payments: 0, type: null };
      byKey.set(key, entry);
    }
    if (CARD_OR_APP.test(how) && !BANK_TRANSFER.test(how)) {
      entry.notCountedCents += amount;
    } else {
      entry.countedCents += amount;
    }
    entry.payments++;

    const type = typeFrom(typeText);
    if (type === 'attorney') entry.type = 'attorney';
    else if (type === 'foreign' && entry.type !== 'attorney') entry.type = 'foreign';
    else if (type === 'corporation' && !entry.type) entry.type = 'corporation';
  }

  const contractors = [...byKey.values()].map(c => {
    let result, why;
    if (c.countedCents >= 200000) {
      if (c.type === 'corporation') {
        result = 'ask';
        why = CORP_WHY;
      } else if (c.type === 'foreign') {
        result = 'ask';
        why = FOREIGN_WHY;
      } else {
        result = 'yes';
        why = 'Payments reached $2,000, the reporting threshold for 2026.';
      }
    } else if (c.countedCents >= 150000) {
      result = 'close';
      why = 'Just below $2,000. Make sure no payment is missing from the list.';
    } else {
      result = 'no';
      why = c.notCountedCents > 0 && c.countedCents === 0 ? 'Paid by card or app only. The payment company reports those.' : 'Below $2,000.';
    }
    return {
      name: c.name,
      countedCents: c.countedCents,
      notCountedCents: c.notCountedCents,
      payments: c.payments,
      type: c.type,
      result,
      why
    };
  });

  contractors.sort((a, b) =>
    ORDER[a.result] - ORDER[b.result] ||
    b.countedCents - a.countedCents ||
    a.name.localeCompare(b.name)
  );

  return { contractors, problems, skippedOtherYears, signsTurned };
}

function centsToText(cents) {
  const n = Math.trunc(cents);
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  return sign + Math.floor(abs / 100) + '.' + String(abs % 100).padStart(2, '0');
}

function csvField(value) {
  const s = String(value);
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCsv(contractors) {
  const lines = ['Contractor,Counted,Paid by card or app,1099-NEC?,Why'];
  for (const c of contractors) {
    const name = String(c.name ?? '').trim();
    const safe = /^[=+\-@]/.test(name) ? "'" + name : name;
    lines.push([
      safe,
      centsToText(c.countedCents),
      centsToText(c.notCountedCents),
      LABEL[c.result] ?? '',
      String(c.why ?? '')
    ].map(csvField).join(','));
  }
  return lines.join('\n');
}
