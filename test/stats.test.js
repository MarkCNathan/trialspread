import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze, asCsv, limits, widestGroups} from '../stats.js';

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * 1e-13, actual + ' vs ' + expected);
}

test('two repeat readings keep both row numbers and their spread', () => {
  const {groups: [g]} = analyze('2.0 0.42\n\n2.0 0.45');
  assert.equal(g.count, 2);
  assert.equal(g.mean, '0.435');
  assert.equal(g.range, '0.03');
  near(g.sd, 0.03 / Math.sqrt(2));
  near(g.se, 0.015);
  assert.deepEqual(g.entries.map(e => e.line), [1, 3]);
  near(g.entries[0].difference, -0.015);
  near(g.entries[1].difference, 0.015);
});

test('different spellings of a decimal setting share one group in first-seen order', () => {
  const data = analyze('\uFEFF02.00\t1\r\n0\t4\r+20e-1\t2\n-0.0\t4\n2\t3');
  assert.equal(data.count, 5);
  const [a, b] = data.groups;
  assert.equal(data.groups.length, 2);
  assert.equal(a.setting, '02.00');
  assert.equal(a.mean, '2');
  assert.equal(a.sd, 1);
  near(a.se, 1 / Math.sqrt(3));
  assert.equal(b.sd, 0);
  assert.equal(b.se, 0);
});

test('a singleton has no sample SD or SE and repeated values have zero observed SD', () => {
  const [one, repeated] = analyze('1 -7\n2 0.1\n2 0.10\n2 1e-1').groups;
  assert.equal(one.mean, '-7');
  assert.equal(one.sd, null);
  assert.equal(one.se, null);
  assert.equal(repeated.sd, 0);
  assert.equal(repeated.se, 0);
  assert.ok(repeated.entries.every(e => e.difference === 0));
});

test('small differences survive on a large baseline without merging adjacent settings', () => {
  const {groups} = analyze('9007199254740992 10000000000000000.001\n9007199254740993 2\n9007199254740992 10000000000000000.002');
  assert.equal(groups.length, 2);
  assert.equal(groups[0].mean, '10000000000000000.0015');
  assert.equal(groups[0].range, '0.001');
  near(groups[0].se, 0.0005);
  near(groups[0].entries[1].difference, 0.0005);
});

test('decimal commas, negative measurements, blank lines and exponent notation', () => {
  const {groups: [g]} = analyze('1,5\t-1,50\n  \n15e-1\t-2,500e0', {decimal: ','});
  assert.equal(g.setting, '1.5');
  assert.equal(g.mean, '-2');
  assert.equal(g.min, '-2.500e0');
  assert.equal(g.max, '-1.50');
  near(g.se, 0.5);
});

test('supports values at both magnitude boundaries', () => {
  const {groups: [g]} = analyze('1 -1e40\n1 1e40\n1 1e-40');
  near(Number(g.mean), 1e-40 / 3);
  near(Number(g.range), 2e40);
  near(g.sd, 1e40);
});

test('range comparisons distinguish adjacent large integers, recognize ties and handle extreme ranges', () => {
  const {groups} = analyze('5 0\n5 9007199254740993\n7 1\n7 9007199254740993\n9 0\n9 90071992547409930e-1');
  assert.deepEqual(widestGroups(groups).map(g => g.setting), ['5', '9']);
  const extremes = analyze('1 -9e40\n1 9e40\n2 0\n2 1e-40').groups;
  assert.equal(widestGroups(extremes)[0].range, '1.8e41');
  assert.deepEqual(widestGroups([]), []);
});

test('the first invalid physical line is reported and invalid cells are never dropped', () => {
  for (const input of ['1\t', '\t2', '\t', '1\t2\t3', '1\t=5+6', '1 Infinity', '1 0xff', '1 2e9999', '1 1e-999', '1 2,3']) {
    assert.throws(() => analyze('2 2\r\n\r\n' + input), {name:'ReadingError', line:3});
  }
  assert.throws(() => analyze('1,0\t1,2\n2,0\t1.2', {decimal:','}), {line:2,column:2});
  assert.throws(() => analyze('1 2\n\n2 1e41'), {line:3,column:2});
  assert.throws(() => analyze('1 1e41\n2 bad'), {line:1,column:2});
  assert.throws(() => analyze('\r\n1,0 1e-41\r\n2,3 x', {decimal:','}), {line:2,column:2});
  assert.throws(() => analyze('1 1e-41'), {line:1,column:2});
  assert.throws(() => analyze('1 1234567890123456789012345678901'), {line:1,column:2});
  assert.throws(() => analyze('\n  \n'), /at least one/);
});

test('limits reject the whole paste instead of truncating it', () => {
  assert.equal(analyze('1 1\n'.repeat(limits.rows)).count, limits.rows);
  assert.throws(() => analyze('1 1\n'.repeat(limits.rows + 1)), /2,500/);
  assert.throws(() => analyze('1 ' + '0'.repeat(97)), /96 characters/);
  assert.throws(() => analyze(' '.repeat(limits.characters + 1)), /250,000/);
  assert.throws(() => analyze(Array.from({length:101}, (_, i) => i + ' 0').join('\n')), {line:101,column:1});
});

test('summary and raw CSV preserve units, source order, precision and missing values', () => {
  const data = analyze('1 1.10\n2 5\n\n1.0 3.10');
  const labels = {setting:'=Mass (g)', reading:'Length, "cm"'};
  const summary = asCsv(data, labels);
  assert.match(summary, /^"Setting · =Mass \(g\)","Count","Mean · Length, ""cm"""/);
  assert.ok(summary.endsWith('2,1,5,5,5,0,,\r\n'));
  const raw = asCsv(data, labels, true);
  assert.deepEqual(raw.split('\r\n').slice(1), ['1,1,1.10,-1','2,2,5,0','4,1.0,3.10,1','']);
});
