import {analyze, asCsv, widestGroups} from './stats.js';

const $ = id => document.getElementById(id);
const samples = {
  spring: {
    title: 'Spring extension', setting: 'Load (g)', reading: 'Extension (mm)',
    data: '50\t9.8\n50\t10.0\n50\t10.2\n100\t19.6\n100\t20.1\n100\t20.3\n150\t29.1\n150\t30.2\n150\t30.7\n200\t39.7\n200\t39.9\n200\t40.4'
  },
  pendulum: {
    title: 'Pendulum timing', setting: 'Length (cm)', reading: 'Time for 10 swings (s)',
    data: '25\t10.0\n50\t14.1\n75\t17.2\n100\t20.1\n25\t10.0\n50\t14.3\n75\t17.3\n25\t10.0\n50\t14.2\n75\t17.4'
  }
};
const make = (tag, value, className) => {
  const el = document.createElement(tag);
  if (value != null) el.textContent = value;
  if (className) el.className = className;
  return el;
};
const format = n => n == null ? '—' : String(Number(Number(n).toPrecision(6)));
const signed = value => (value > 0 ? '+' : '') + format(value);
const plural = (count, name) => count + ' ' + name + (count === 1 ? '' : 's');
const labelValues = () => ({
  setting: $('setting').value.trim() || 'Setting',
  reading: $('reading').value.trim() || 'Measurement'
});
let analysis, selected, problemLine, example, previous;

function updateGutter() {
  const field = $('data');
  const lines = field.value.split('\n').length;
  // A pasted block can include many blank lines. Draw only visible numbers.
  const h = parseFloat(getComputedStyle(field).lineHeight);
  const start = Math.max(0, Math.floor(field.scrollTop / h));
  const length = Math.min(lines - start, Math.ceil(field.clientHeight / h) + 1);
  $('lineNumbers').style.fontSize = lines > 9999 ? '10px' : '';
  $('lineNumbers').textContent = Array.from({length}, (_, i) => start + i + 1).join('\n');
  $('lineNumbers').style.transform = 'translateY(' + (start * h - field.scrollTop) + 'px)';
}

function showExample(name) {
  const sample = samples[name];
  $('data').value = sample.data;
  $('data').scrollTop = 0;
  $('setting').value = sample.setting;
  $('reading').value = sample.reading;
  $('comma').checked = false;
  example = name;
  $('source').textContent = sample.title + ' · simulated';
  updateGutter();
  calculate();
}

function clearError() {
  problemLine = null;
  $('problem').textContent = '';
  $('locate').hidden = true;
  $('data').removeAttribute('aria-invalid');
}

function stale() {
  analysis = null;
  selected = null;
  clearError();
  $('export').disabled = $('print').disabled = true;
  $('printSource').textContent = 'Compare the current readings before printing.';
  $('results').hidden = true;
  $('empty').hidden = false;
  $('emptyTitle').textContent = 'Ready to compare';
  $('emptyText').textContent = 'Use Compare readings to update the chart and statistics. Press Ctrl or ⌘ + Enter in the data box for the same action.';
  $('status').textContent = '';
}

function showGroup(index) {
  selected = index;
  const group = analysis.groups[index];
  for (const [i, button] of Array.from($('strips').children).entries()) {
    button.setAttribute('aria-expanded', String(index === i));
    $('groups').children[i].classList.toggle('selected', index === i);
    $('compact').children[i].classList.toggle('selected', index === i);
  }
  $('details').hidden = !group;
  if (!group) return;
  const labels = labelValues();
  $('detailHeading').textContent = labels.setting + ' = ' + group.setting;
  $('detailText').textContent = labels.reading + ' · mean ' + group.mean + '. Differences use the unrounded mean.';
  $('rawLabel').textContent = labels.reading;
  const rows = group.entries.map(e => {
    const tr = make('tr');
    tr.append(make('th', e.line), make('td', e.reading), make('td', signed(e.difference)));
    return tr;
  });
  $('observations').replaceChildren(...rows);
  $('details').querySelector('.scroll').scrollTop = 0;
}

function bound(magnitude) {
  if (!magnitude) return 0;
  const unit = 10 ** Math.floor(Math.log10(magnitude));
  return Math.ceil(magnitude / unit - 1e-12) * unit;
}

function makeStrip(group, index, limit) {
  const button = make('button', null, 'strip');
  button.type = 'button';
  button.setAttribute('aria-controls', 'details');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-label', labelValues().setting + ' ' + group.setting + ', ' +
    plural(group.count, 'reading') + ', range ' + format(group.range) + '. Inspect readings');
  const label = make('span', group.setting, 'settingValue');
  const track = make('span', null, 'track');
  track.setAttribute('aria-hidden', 'true');
  const locations = group.entries.map(e => limit ? (1 + e.difference / limit) / 2 : 0.5);
  const low = Math.min(...locations), high = Math.max(...locations);
  const extent = make('span', null, 'extent');
  extent.style.left = low * 100 + '%';
  extent.style.width = (high - low) * 100 + '%';
  track.append(extent);
  const stacks = new Map();
  for (const x of locations) {
    const slot = Math.round(x * 40);
    const count = stacks.get(slot) || 0;
    const dot = make('i', null, 'dot');
    dot.style.left = x * 100 + '%';
    dot.style.top = 'calc(50% + ' + [0, -10, 10][count % 3] + 'px)';
    if (group.count === 1) dot.classList.add('single');
    track.append(dot);
    stacks.set(slot, count + 1);
  }
  button.append(label, track, make('span', '›', 'chevron'));
  button.onclick = () => {
    showGroup(selected === index ? null : index);
    if (selected != null) {
      $('detailHeading').tabIndex = -1;
      $('detailHeading').focus();
      $('details').scrollIntoView({block: 'nearest'});
    }
  };
  return button;
}

function describe(groups) {
  const singles = groups.filter(g => g.count === 1);
  const repeats = groups.filter(g => g.count > 1);
  const notes = [];
  if (!repeats.length) {
    return 'Every setting appears once. Take another reading at the same setting to estimate spread.';
  }
  const maxima = widestGroups(repeats);
  const widest = maxima[0];
  if (widest.range !== '0' && repeats.length > 1) {
    notes.push(maxima.length > 1 ? maxima.length + ' groups share the largest range.' :
      labelValues().setting + ' = ' + widest.setting + ' has the largest range, from ' + widest.min + ' to ' + widest.max + '.');
  }
  if (repeats.some(g => g.sd === 0)) notes.push('Identical readings can still hide instrument error.');
  if (singles.length) notes.push('A single reading gives no SD or SE.');
  notes.push('Select a chart row to see individual values.');
  return notes.join(' ');
}

function render() {
  const {count, groups} = analysis;
  const labels = labelValues();
  $('empty').hidden = true;
  $('results').hidden = false;
  $('details').hidden = true;
  $('export').disabled = $('print').disabled = false;
  $('counts').textContent = plural(count, 'reading') + ' · ' + plural(groups.length, 'group');
  $('printSource').textContent = $('source').textContent;
  $('settingTitle').textContent = $('column').textContent = labels.setting;
  $('measureTitle').textContent = labels.reading + ' − group mean';
  $('caption').textContent = labels.reading + ' by ' + labels.setting;
  const peak = Math.max(...groups.flatMap(g => g.entries.map(e => Math.abs(e.difference))));
  const limit = bound(peak);
  $('axis').replaceChildren(...[-limit,0,limit].map((x,i) => make('span', limit || i === 1 ? signed(x) : '')));
  $('strips').replaceChildren(...groups.map((group, index) => makeStrip(group, index, limit)));
  $('note').textContent = describe(groups);
  const cards = [];
  const rows = groups.map(g => {
    const row = make('tr');
    const first = make('th', g.setting);
    first.scope = 'row';
    row.append(first, make('td', g.count));
    const card = make('div', null, 'group');
    const title = make('h3', labels.setting + ' = ' + g.setting);
    title.append(make('span', 'n = ' + g.count));
    const list = make('dl');
    for (const [name, value] of [['Mean',g.mean], ['Range',g.range], ['SD',g.sd], ['SE',g.se]]) {
      const cell = make('td', format(value));
      const pair = make('div');
      const stat = make('dd', format(value));
      if (value == null) {
        cell.setAttribute('aria-label', 'Unavailable');
        stat.setAttribute('aria-label', 'Unavailable');
      } else {
        cell.title = stat.title = String(value);
      }
      pair.append(make('dt', name), stat);
      list.append(pair);
      row.append(cell);
    }
    card.append(title, list);
    cards.push(card);
    return row;
  });
  $('groups').replaceChildren(...rows);
  $('compact').replaceChildren(...cards);
  $('status').textContent = 'Compared ' + $('counts').textContent + '. ' + $('note').textContent;
}

function calculate() {
  stale();
  try {
    analysis = analyze($('data').value, {decimal: $('comma').checked ? ',' : '.'});
  } catch (error) {
    $('problem').textContent = error.message;
    $('data').setAttribute('aria-invalid', 'true');
    $('emptyTitle').textContent = 'Check the input';
    $('emptyText').textContent = 'Your readings are still in the editor. Correct the input and compare again.';
    if (error.line) {
      problemLine = error.line;
      $('locate').hidden = false;
      $('locate').textContent = 'Go to line ' + problemLine;
    }
    return;
  }
  render();
}

function forgetUndo() {
  previous = null;
  $('undo').hidden = true;
}

function remember(action) {
  const field = $('data');
  previous = {
    example, data:field.value, setting:$('setting').value, reading:$('reading').value,
    source:$('source').textContent, comma:$('comma').checked, ready:!!analysis,
    start:field.selectionStart, end:field.selectionEnd, top:field.scrollTop, left:field.scrollLeft
  };
  $('undo').textContent = 'Undo ' + action;
  $('undo').hidden = false;
}

function edited() {
  if (example) $('source').textContent = 'Edited example';
  else $('source').textContent = 'Your readings';
  updateGutter();
  stale();
}

function changed() {
  forgetUndo();
  edited();
}

$('calculate').onclick = () => {
  calculate();
  if (!analysis) $('data').focus();
  else if (matchMedia('(max-width: 760px)').matches) {
    $('plotHeading').tabIndex = -1;
    $('plotHeading').focus();
    $('results').scrollIntoView({block: 'start'});
  }
};
$('data').addEventListener('beforeinput', () => {
  const field = $('data');
  if (field.selectionStart === 0 && field.selectionEnd === field.value.length) example = null;
});
$('data').onpaste = event => {
  const text = event.clipboardData?.getData('text/plain');
  // Keep the browser's own editing history for short pastes. Inserting a
  // large sheet line by line can freeze the tab for several seconds.
  if (!text || (text.length < 4096 && text.split(/\r\n?|\n/, 101).length <= 100)) return;
  const field = $('data');
  event.preventDefault();
  remember('paste');
  if (field.selectionStart === 0 && field.selectionEnd === field.value.length) example = null;
  field.setRangeText(text.replace(/\r\n?/g, '\n'), field.selectionStart, field.selectionEnd, 'end');
  edited();
};
$('data').oninput = changed;
$('data').onscroll = updateGutter;
$('data').onkeydown = event => {
  if (previous && event.key.toLowerCase() === 'z' && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
    event.preventDefault();
    $('undo').click();
    return;
  }
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    $('calculate').click();
  }
};
$('setting').oninput = $('reading').oninput = $('comma').onchange = changed;
$('undo').onclick = () => {
  if (!previous) return;
  const field = $('data');
  for (const id of ['data','setting','reading']) $(id).value = previous[id];
  $('comma').checked = previous.comma;
  example = previous.example;
  $('source').textContent = previous.source;
  if (previous.ready) calculate(); else stale();
  field.focus();
  field.setSelectionRange(previous.start, previous.end);
  field.scrollTop = previous.top;
  field.scrollLeft = previous.left;
  forgetUndo();
  updateGutter();
};
$('clear').onclick = () => {
  if (!['data','setting','reading'].some(id => $(id).value) && !$('comma').checked) return;
  remember('clear');
  example = null;
  for (const id of ['data','setting','reading']) $(id).value = '';
  $('comma').checked = false;
  $('source').textContent = 'Your readings';
  stale();
  $('data').focus();
  updateGutter();
};
$('locate').onclick = () => {
  const field = $('data');
  const lines = field.value.split('\n');
  let start = 0;
  for (let i = 0; i < problemLine - 1; i++) start += lines[i].length + 1;
  field.focus();
  field.setSelectionRange(start, start + lines[problemLine - 1].length);
  field.scrollTop = (problemLine - 1) * parseFloat(getComputedStyle(field).lineHeight) - field.clientHeight / 2;
};
$('closeDetails').onclick = () => {
  const row = $('strips').children[selected];
  showGroup(null);
  row?.focus();
};
function openDialog(id, opener) {
  const dialog = $(id);
  // WebKit does not focus a button on pointer click. Give the native
  // dialog a consistent return target for Escape and the close button.
  opener.focus({preventScroll: true});
  dialog.returnValue = '';
  dialog.showModal();
}
$('examples').onclick = event => openDialog('samples', event.currentTarget);
$('samples').onclose = () => {
  const value = $('samples').returnValue;
  if (Object.hasOwn(samples, value)) {
    remember('example');
    showExample(value);
  }
};
$('help').onclick = event => openDialog('guide', event.currentTarget);
$('print').onclick = () => window.print();
$('export').onclick = event => openDialog('downloads', event.currentTarget);
$('downloads').onclose = () => {
  const value = $('downloads').returnValue;
  if (!analysis || !['raw', 'groups'].includes(value)) return;
  const raw = value === 'raw';
  const file = new Blob(['\ufeff', asCsv(analysis, labelValues(), raw)], {type:'text/csv;charset=utf-8'});
  const link = make('a');
  link.href = URL.createObjectURL(file);
  link.download = raw ? 'trialspread-readings.csv' : 'trialspread-groups.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
};
if (location.protocol === 'file:') $('offline').hidden = true;
showExample('spring');
new ResizeObserver(updateGutter).observe($('data'));
