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
  // The designer's own toolbar acts on the plate (no plate copies of it).
  const simButton = () => page.locator('[data-build-sim-toggle] [role="radio"]').nth(1);
  const buildButton = () => page.locator('[data-build-sim-toggle] [role="radio"]').nth(0);
  const undoButton = () => page.locator('[data-circuit-history] button').first();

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

  // ── Simulation on the plate (docs/STUDGRID.md "Simulation on the plate") ──
  check(await page.locator('[data-circuit-toolbar]').locator('visible=true').count() === 1, 'the Plate view sits under the designer\'s own toolbar');
  check(await page.locator('[data-studgrid-sim-toggle], [data-studgrid-undo], [data-studgrid-rotate]').count() === 0, 'the plate repeats none of its controls');
  check(await page.locator('[data-palette-kind="resistor"]').count() > 0 && await page.locator('[data-palette-kind="timer_555"]').count() === 0,
    'the parts palette shows only parts with a kit piece on the Plate view');
  await simButton().click();
  await page.waitForSelector('[data-studgrid-panel][data-studgrid-mode="simulate"]', {timeout: 15000});
  check(await page.locator('[data-plate-live]').count() > 0, 'SIM draws live state on the pieces');
  const ledLevel = async () => Number(await page.locator('[data-plate-live="light"]').first().getAttribute('data-level'));
  await page.waitForTimeout(800);
  const dark = await ledLevel();
  const press = page.locator('[data-plate-live="press"]').first();
  const box = await press.boundingBox();
  check(!!box, 'the button piece is operable on the plate');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1500);
  const lit = await ledLevel();
  check(await press.getAttribute('data-closed') === '1', 'pressing the plate button closes the same component');
  check(lit > dark + 0.05, `the LED piece lights while the plate button is held (${dark.toFixed(2)} → ${lit.toFixed(2)})`);
  await page.mouse.up();
  await page.waitForTimeout(800);
  check(await press.getAttribute('data-closed') === '0', 'releasing it opens the component again');
  const wires = await page.locator('[data-studgrid-svg] .piece.wire').count();
  if (wires > 0) {
    await page.mouse.down(); await page.waitForTimeout(800);
    check(await page.locator('[data-plate-flow]').count() > 0, 'current dots run along the bars in SIM');
    await page.mouse.up();
  }
  await buildButton().click();
  await page.waitForSelector('[data-studgrid-panel][data-studgrid-mode="build"]', {timeout: 15000});
  check(await page.locator('[data-plate-flow], [data-plate-live]').count() === 0, 'no live state and no current dots in Build');

  // ── Moves on the plate: re-verified, refused with a reason, undoable ──
  const piece = page.locator('[data-plate-piece][data-piece-key^="part:"]').first();
  const pb = await piece.boundingBox();
  await page.mouse.move(pb.x + 10, pb.y + 10);
  await page.mouse.down();
  await page.mouse.move(pb.x + 10 + 56 * 4, pb.y + 10 + 56 * 3, {steps: 8});
  await page.mouse.up();
  const refused = page.locator('[data-studgrid-move-note="refused"]');
  check(await refused.count() === 1 && /Not moved: .+/.test(await refused.innerText()),
    `a move that breaks a connection snaps back and says why (${await refused.count() ? await refused.innerText() : 'no note'})`);
  // Try rotations and level changes until one keeps every net.
  let kept = false;
  const pieces = await page.locator('[data-plate-piece]').count();
  for (let i = 0; i < pieces && !kept; i++) {
    const p = page.locator('[data-plate-piece]').nth(i);
    const b = await p.boundingBox();
    if (!b) continue;
    await page.mouse.click(b.x + 8, b.y + 8);
    // R is the editor's rotate key; the level is the plate's own button.
    await page.keyboard.press('r');
    if (await page.locator('[data-studgrid-move-note="kept"]').count()) { kept = true; break; }
    if (await page.locator('[data-studgrid-level-up]').count()) {
      await page.locator('[data-studgrid-level-up]').click();
      if (await page.locator('[data-studgrid-move-note="kept"]').count()) { kept = true; break; }
    }
  }
  check(kept, 'some piece moves while every connection stays the same');
  if (kept) {
    check(await page.locator('[data-studgrid-reset-moves]').count() === 1, 'the accepted move is stored as an override');
    await undoButton().click();
    await page.waitForTimeout(300);
    check(await page.locator('[data-studgrid-reset-moves]').count() === 0, 'one undo step takes the move back');
  }

  // ── Edit plate: plate → circuit, refusals plain, one undo step ────────
  await page.locator('[data-studgrid-edit-mode="edit"]').click();
  check(await page.locator('[data-plate-editor]').count() === 1, 'the mode switch opens the plate editor');
  const pick = async (sel) => {
    const b = await page.locator(sel).first().boundingBox();
    if (b) await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    // The toolbar reports the plate's selection before its keys act on it.
    if (b) await page.waitForFunction(() => /1 selected/.test(document.querySelector('[data-circuit-status]')?.textContent ?? ''), null, {timeout: 5000}).catch(() => {});
    return !!b;
  };
  // The palette places a kit piece on the plate.
  await page.locator('[data-palette-kind="resistor"]').first().dispatchEvent('pointerdown');
  check(/^R:/.test(await page.locator('[data-plate-editor-placing]').innerText().catch(() => '')), 'a palette part arms placing its kit piece on the plate');
  await page.keyboard.press('Escape');
  check(await page.locator('[data-plate-editor-placing]').count() === 0, 'Escape cancels it, as in the editor');
  check(await pick('[data-plate-editor] [data-piece-part^="supply_"]'), 'the supply holder is a piece in the editor');
  await page.keyboard.press('Delete');
  await page.locator('[data-plate-editor-rebuild]').click();
  const no = page.locator('[data-plate-editor-message="refused"]');
  check(await no.count() === 1 && /circuit is unchanged/.test(await no.innerText()) && /supply posts/.test(await no.innerText()),
    `an edit that cannot map back is refused plainly (${await no.count() ? (await no.innerText()).replace(/\n/g, ' / ') : 'no message'})`);
  await page.locator('[data-plate-editor-discard]').click();
  check(await pick('[data-plate-editor] [data-piece-part="led1"]'), 'the LED is a piece in the editor');
  await page.keyboard.press('Delete');
  await page.locator('[data-plate-editor-rebuild]').click();
  const yes = page.locator('[data-plate-editor-message="rebuilt"]');
  await yes.first().waitFor({timeout: 15000}).catch(() => {});
  check(await yes.count() === 1 && /− led1/.test(await yes.innerText()) && /4 parts kept their places/.test(await yes.innerText()),
    `removing a piece rebuilds the circuit without it (${await yes.count() ? (await yes.innerText()).replace(/\n/g, ' / ') : 'no message'})`);
  await page.waitForTimeout(1500);
  check(await page.locator('[data-plate-editor] [data-piece-part="led1"]').count() === 0, 'the rebuilt plate has no LED');
  await undoButton().click();
  await page.waitForTimeout(2500);
  check(await page.locator('[data-plate-editor] [data-piece-part="led1"]').count() === 1, 'one undo brings the LED back');
} finally {
  await browser.close();
}
console.log(fails.length ? `\n${fails.length} failed` : '\nall passed');
process.exit(fails.length ? 1 : 0);
