#!/usr/bin/env node
/**
 * The Plate view follows the circuit.
 *
 * useCircuit hands out `circuit.parts` itself, mutated in place, so a view
 * that memoises on the circuit or parts identity never sees an edit. The
 * first Plate view did exactly that and kept showing the first circuit's
 * plate. This check opens the Plate view, loads a different circuit through
 * the File menu, and requires the plate's parts list to change with it.
 *
 *   node scripts/verify-plate-view.mjs http://localhost:PORT
 *   (BW_CHROMIUM_EXECUTABLE=<path> to use an existing Chromium)
 */
import {chromium} from 'playwright';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const BASE = process.argv[2] || 'http://localhost:3100';
const here = path.dirname(fileURLToPath(import.meta.url));
const NPN = path.join(here, '..', 'test', 'fixtures', 'studgrid-npn-switch.json');
const fails = [];
const check = (c, m) => { console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fails.push(m); };

const browser = await chromium.launch(
  process.env.BW_CHROMIUM_EXECUTABLE ? {executablePath: process.env.BW_CHROMIUM_EXECUTABLE} : {});
try {
  const page = await (await browser.newContext({viewport: {width: 1440, height: 900}})).newPage();
  page.on('dialog', d => d.accept());
  await page.goto(BASE, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction("document.querySelectorAll('[data-canvas]').length > 0", null, {timeout: 60000, polling: 200});
  const plate = () => page.locator('[data-circuit-view-toggle] [aria-label^="Plate view"], [data-plate-view-button]').locator('visible=true').first();
  const panel = async () => {
    await page.waitForSelector('[data-studgrid-panel]:not([data-state="busy"])', {timeout: 90000});
    return {
      state: await page.locator('[data-studgrid-panel]').getAttribute('data-state'),
      text: await page.locator('[data-studgrid-panel]').innerText(),
    };
  };
  const has = (t, code) => new RegExp(`(^|\\n)${code}\\s`).test(t);

  // Opt-in: hidden until the host's setting turns it on.
  check(await page.locator('[data-plate-view-button], [data-circuit-view-toggle] [aria-label^="Plate view"]').locator('visible=true').count() === 0,
    'the plate view is hidden by default');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('bw-settings-change', {detail: {key: 'bw-plate-view', value: '1'}})));
  await plate().click();
  const before = await panel();
  check(before.state === 'ok' || before.state === 'refused', `the plate view answers for the starting circuit (${before.state})`);

  await page.locator('button[aria-label="Realistic view"]').first().click();
  await page.getByRole('button', {name: 'More circuit controls', exact: true}).first().click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', {timeout: 15000}),
    page.getByText('Open…', {exact: true}).first().click(),
  ]);
  await chooser.setFiles(NPN);
  await page.waitForTimeout(1500);

  await plate().click();
  const after = await panel();
  check(after.state === 'ok', `the NPN switch converts to a verified plate (${after.state})`);
  check(has(after.text, 'QN') && has(after.text, 'SB'), 'the plate lists the new circuit\'s transistor and button');
  check(after.text !== before.text, 'the plate changed with the circuit (no stale projection)');
  const engine = await page.locator('[data-studgrid-panel]').getAttribute('data-studgrid-engine');
  check(engine === 'worker', `the conversion ran in a worker, off the main thread (${engine})`);
} finally {
  await browser.close();
}
console.log(fails.length ? `\n${fails.length} failed` : '\nall passed');
process.exit(fails.length ? 1 : 0);
