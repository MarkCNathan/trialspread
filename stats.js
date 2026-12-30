import {parseReadings, ReadingError} from 'labpaste-tsv';

export const limits = {characters: 250000, rows: 2500, settings: 100};

// After Labpaste validates the cells, retain their decimal spellings. Using
// Number as the grouping key could silently combine adjacent large settings.
function decimalParts(text, line, column) {
  const [mantissa, exponent = '0'] = text.toLowerCase().split('e');
  const [whole, fraction = ''] = mantissa.replace(/^[+-]/, '').split('.');
  const nonzero = (whole + fraction).replace(/^0+/, '');
  if (!nonzero) return {digits: 0n, power: 0};
  const significant = nonzero.replace(/0+$/, '');
  const power = Number(exponent) - fraction.length + nonzero.length - significant.length;
  const order = power + significant.length - 1;
  // These bounds keep the largest integer variance numerator well inside
  // the finite range when it is finally converted for the square root.
  if (line !== undefined && (significant.length > 30 || order < -40 || order > 40)) {
    throw new ReadingError(line, column, 'use up to 30 significant digits and an order from −40 to 40');
  }
  return {digits: BigInt(significant) * (text.startsWith('-') ? -1n : 1n), power};
}

// A range can exceed the limits for an input cell (e.g. 9e40 minus -9e40).
// Compare the exact decimal results, including differences below one float ULP.
export function widestGroups(groups) {
  if (!groups.length) return [];
  const ranges = groups.map(g => decimalParts(g.range));
  const scale = Math.min(...ranges.map(r => r.power));
  const units = ranges.map(r => r.digits * 10n ** BigInt(r.power - scale));
  const largest = units.reduce((a, b) => a > b ? a : b);
  return groups.filter((_, i) => units[i] === largest);
}

function decimalText(digits, power) {
  if (!digits) return '0';
  const sign = digits < 0n ? '-' : '';
  const text = (digits < 0n ? -digits : digits).toString();
  const point = text.length + power;
  if (point <= -5 || point > 24) {
    const rest = text.slice(1).replace(/0+$/, '');
    return sign + text[0] + (rest ? '.' + rest : '') + 'e' + (point - 1);
  }
  if (point >= text.length) return sign + text + '0'.repeat(point - text.length);
  const value = point <= 0
    ? '0.' + '0'.repeat(-point) + text
    : text.slice(0, point) + '.' + text.slice(point);
  return sign + value.replace(/0+$/, '').replace(/\.$/, '');
}

// Even if the sum is one last-place unit shared by 2,500 readings, twenty
// places beyond it leave at least 16 significant digits for a repeating mean.
function meanText(sum, count, power) {
  const magnitude = (sum < 0n ? -sum : sum) * 10n ** 20n;
  const rounded = (magnitude + count / 2n) / count;
  return decimalText(sum < 0n ? -rounded : rounded, power - 20);
}

function summarize({key, setting, entries}) {
  const count = entries.length;
  const n = BigInt(count);
  const power = Math.min(...entries.map(e => e.value.power));
  const values = entries.map(({value}) => value.digits * 10n ** BigInt(value.power - power));
  let min = 0, max = 0, sum = 0n, sumSquares = 0n;
  values.forEach((v, i) => {
    if (v < values[min]) min = i;
    if (v > values[max]) max = i;
    sum += v;
    sumSquares += v * v;
  });
  // Exact integer subtraction prevents a large common baseline from erasing
  // tiny differences. Only the final square root and plot use floating point.
  const numerator = n * sumSquares - sum * sum;
  const sd = count > 1 ? Math.sqrt(Number(numerator) / (count * (count - 1))) * 10 ** power : null;
  return {
    key, setting, count,
    mean: meanText(sum, n, power),
    min: entries[min].reading,
    max: entries[max].reading,
    range: decimalText(values[max] - values[min], power),
    sd, se: sd === null ? null : sd / Math.sqrt(count),
    entries: entries.map(({line, rawSetting, reading}, i) => ({
      line, rawSetting, reading,
      difference: Number(n * values[i] - sum) * 10 ** power / count
    }))
  };
}

export function analyze(text, {decimal = '.'} = {}) {
  if (typeof text !== 'string') throw new TypeError('Paste two columns of readings.');
  if (text.length > limits.characters) throw new RangeError('Paste at most 250,000 characters.');
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
  const groups = new Map();
  let count = 0;
  for (const [index, source] of lines.entries()) {
    // Finish the syntax and range checks on one row before reading the next.
    // Preserve explicit empty spreadsheet cells and physical line numbers.
    const line = index + 1;
    const pair = source.includes('\t') ? source : source.trim().replace(/ +/g, '\t');
    if (!pair) continue;
    if (++count > limits.rows) throw new RangeError('Use at most 2,500 readings.');
    try {
      parseReadings(pair, {decimal});
    } catch (error) {
      if (!(error instanceof ReadingError)) throw error;
      const mark = decimal === ',' ? 'comma' : 'point';
      throw new ReadingError(line, error.column, error.column
        ? 'enter a finite number using a decimal ' + mark
        : 'use two numbers separated by a tab or space');
    }
    const [setting, reading] = pair.split('\t').map((s, i) => {
      const value = s.trim().replace(',', '.');
      if (value.length > 96) throw new ReadingError(line, i + 1, 'use at most 96 characters per cell');
      return value;
    });
    const {digits, power} = decimalParts(setting, line, 1);
    const key = digits + 'e' + power;
    if (!groups.has(key)) {
      if (groups.size >= limits.settings) throw new ReadingError(line, 1, 'use at most 100 distinct settings');
      groups.set(key, {key, setting, entries: []});
    }
    groups.get(key).entries.push({line, rawSetting: setting, reading, value: decimalParts(reading, line, 2)});
  }
  if (!count) throw new ReadingError(1, null, 'enter at least one reading');
  return {count, groups: Array.from(groups.values(), summarize)};
}

// Labels always follow fixed text. Reading cells have already passed strict
// numeric validation. A missing sample SD or SE is a blank cell, never zero.
export function asCsv(data, labels, raw = false) {
  const setting = 'Setting · ' + labels.setting;
  const value = labels.reading;
  const rows = raw
    ? [['Source line', setting, 'Reading · ' + value, 'Reading minus group mean · ' + value]]
    : [[setting, 'Count', ...['Mean', 'Min', 'Max', 'Range', 'Sample SD', 'SE of mean'].map(s => s + ' · ' + value)]];
  if (raw) {
    const entries = data.groups.flatMap(g => g.entries).sort((a, b) => a.line - b.line);
    for (const e of entries) rows.push([e.line, e.rawSetting, e.reading, e.difference]);
  } else {
    for (const g of data.groups) rows.push([g.setting, g.count, g.mean, g.min, g.max, g.range, g.sd, g.se]);
  }
  const quote = v => '"' + v.replaceAll('"', '""') + '"';
  return rows.map((row, i) => (i === 0 ? row.map(quote) : row).join(',')).join('\r\n') + '\r\n';
}
