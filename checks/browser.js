import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {chromium, webkit} from 'playwright-core';

const safariEngine = process.env.ENGINE === 'webkit';
const browser = safariEngine ? await webkit.launch() : await chromium.launch(
  process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel:'chrome'}
);
try {
  const context = await browser.newContext({offline:true, acceptDownloads:true, serviceWorkers:'block'});
  const page = await context.newPage();
  const errors = [];
  page.on('request', request => {
    if (/^https?:/.test(request.url())) errors.push('Network request ' + request.url());
  });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.goto(process.argv[2] ? pathToFileURL(process.argv[2]).href :
    new URL('../dist/Trialspread.html', import.meta.url).href);
  const text = selector => page.innerText(selector);
  const click = selector => page.click(selector);
  const press = key => page.keyboard.press(key);
  const active = () => page.evaluate(() => document.activeElement.id);
  const data = page.locator('#data');
  const initial = await data.inputValue();
  assert.equal(await text('#counts'), '12 readings · 4 groups');
  assert.equal(await page.isHidden('#offline'), true);
  assert.equal(await page.locator('.dot').count(), 12);
  assert.match(await text('#note'), /150.*29\.1.*30\.7/);
  for (const width of [320, 375, 390, 465, 466, 760, 761, 768, 1024, 1366]) {
    await page.setViewportSize({width, height:850});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Page overflow at ' + width);
    assert.equal(await page.isVisible('#compact'), width <= 465);
    assert.equal(await page.isVisible('#statsTable'), width > 465);
    if (width <= 465) {
      assert.equal(await page.locator('#compact .group').count(), 4);
      assert.deepEqual(await page.locator('#compact .group').nth(2).locator('dd').allTextContents(),
        ['30', '1.6', '0.818535', '0.472582']);
    }
  }
  await click('#help');
  await press('Escape');
  assert.equal(await active(), 'help');
  await page.locator('.strip').nth(2).focus();
  await press('Enter');
  assert.equal(await active(), 'detailHeading');
  assert.deepEqual(await page.locator('#observations th').allTextContents(), ['7', '8', '9']);
  assert.deepEqual(await page.locator('#observations td:last-child').allTextContents(), ['-0.9', '+0.2', '+0.7']);
  await click('#closeDetails');
  assert.equal(await page.locator('.strip').nth(2).evaluate(e => document.activeElement === e), true);

  await click('#clear');
  assert.equal(await data.inputValue(), '');
  assert.ok(await page.isDisabled('#export'));
  assert.ok(await page.isDisabled('#print'));
  await click('#undo');
  assert.equal(await data.inputValue(), initial);
  assert.equal(await text('#source'), 'Spring extension · simulated');
  assert.ok(await page.isHidden('#undo'));

  await click('#examples');
  await click('button[value="pendulum"]');
  await page.waitForFunction(() => document.querySelector('#counts').innerText.startsWith('10 '));
  assert.equal(await page.locator('.single').count(), 1);
  assert.match(await text('#note'), /Identical readings/);
  await click('.strip');
  assert.deepEqual(await page.locator('#observations th').allTextContents(), ['1', '5', '8']);
  await click('#closeDetails');
  await click('#examples');
  await press('Escape');
  assert.match(await text('#source'), /Pendulum/);
  await click('#undo');
  assert.equal(await data.inputValue(), initial);
  assert.equal(await page.locator('.dot').count(), 12);

  await page.setViewportSize({width:320, height:730});
  await data.fill('2\t0,420\n\n2\t1e41\n3\tbad');
  await page.check('#comma');
  assert.ok(await page.isHidden('#results'));
  await click('#calculate');
  assert.match(await text('#problem'), /Line 3, column 2/);
  assert.equal(await active(), 'data');
  await click('#locate');
  assert.equal(await data.evaluate(e => e.value.substring(e.selectionStart, e.selectionEnd)), '2\t1e41');
  await data.fill('2\t0,420\n\n2\t0,450\n3\t0,64');
  await page.fill('#setting', 'Voltage (V)');
  await page.fill('#reading', 'Current (A)');
  await data.focus();
  await press('Control+Enter');
  assert.equal(await text('#counts'), '3 readings · 2 groups');
  assert.equal(await page.getAttribute('#data', 'aria-invalid'), null);
  assert.equal(await active(), 'plotHeading');
  assert.equal(await text('#compact .group:first-child dd'), '0.435');

  async function save(value, expectedName) {
    await click('#export');
    const [file] = await Promise.all([page.waitForEvent('download'), click('#downloads button[value="' + value + '"]')]);
    assert.equal(file.suggestedFilename(), expectedName);
    return readFile(await file.path(), 'utf8');
  }
  const summary = await save('groups', 'trialspread-groups.csv');
  assert.match(summary, /Mean · Current \(A\)/);
  assert.match(summary, /\r\n2,2,0.435,0.420,0.450,0.03,/);
  assert.ok(summary.endsWith('3,1,0.64,0.64,0.64,0,,\r\n'));
  const raw = await save('raw', 'trialspread-readings.csv');
  assert.equal(raw.split('\r\n')[2], '3,2,0.450,0.015');
  await click('#export');
  await press('Escape');
  assert.equal(await page.isVisible('#downloads'), false);
  await page.fill('#setting', 'A'.repeat(48));
  assert.ok(await page.isDisabled('#export'));
  await click('#calculate');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.emulateMedia({media:'print'});
  assert.ok(await page.isVisible('#statsTable'));
  assert.ok(await page.isVisible('#printSource'));
  assert.ok(await page.isHidden('#compact'));
  assert.ok(await page.isHidden('.editor'));
  await page.emulateMedia({media:'screen'});

  await page.setViewportSize({width:1024, height:900});
  await data.waitFor({state:'visible'});
  assert.equal(await data.isEditable(), true);
  await data.fill('1\t2');
  assert.match(await page.textContent('#printSource'), /before printing/);
  const paste = async (text, start, end) => data.evaluate((field, {text, start, end}) => {
    field.focus();
    field.setSelectionRange(start, end ?? field.value.length);
    const event = new Event('paste', {bubbles:true, cancelable:true});
    Object.defineProperty(event, 'clipboardData', {value:{getData:type => type === 'text/plain' ? text : ''}});
    return !field.dispatchEvent(event);
  }, {text, start, end});
  assert.equal(await paste('short', 0), false); // Leave short pastes to the browser.
  const block = Array.from({length:2500}, (_,i) => (i % 100) + '\t' + i).join('\n');
  assert.equal(await paste(block, 2), true);
  assert.equal(await data.inputValue(), '1\t' + block);
  await press('Control+z');
  assert.equal(await data.inputValue(), '1\t2');
  assert.deepEqual(await data.evaluate(e => [e.selectionStart, e.selectionEnd]), [2, 3]);
  assert.equal(await paste(block.replaceAll('\n','\r\n'), 0), true);
  assert.equal(await data.inputValue(), block);
  assert.equal(await text('#source'), 'Your readings');
  await click('#calculate');
  assert.equal(await text('#counts'), '2500 readings · 100 groups');
  assert.equal(await page.locator('.dot').count(), 2500);
  await page.locator('.strip').last().click();
  assert.equal(await text('#observations tr:last-child th'), '2500');
  await click('#undo');
  assert.equal(await data.inputValue(), '1\t2');
  assert.ok(await page.isDisabled('#export'));
  assert.deepEqual(errors, []);
  console.log('Passed offline browser checks on', browser.browserType().name(), browser.version());
} finally {
  await browser.close();
}
