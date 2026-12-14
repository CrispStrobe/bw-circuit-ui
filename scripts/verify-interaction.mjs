#!/usr/bin/env node
// Interaction acceptance: the owner's reported failures, run as a gate.
// Self-contained: spawns its own dev server, drives a real browser with real
// pointer sequences against WOKWI parts (not SVG symbols — that distinction
// is how the breakage stayed invisible), exits non-zero on any failure.
//
//   npm run verify:interaction
//
// This gate runs in CI (.github/workflows/ci.yml, job `interaction-gate`).
// It did not, for most of its life, and three of its scenarios had been
// reporting failures nobody saw:
//
//   wheel-pan        — read the viewBox of the fit-to-parts button's ICON,
//                      because `[data-canvas] svg` .first() is an ornament.
//   pin-chooser      — aimed at the parts PALETTE, because "the first div
//                      with scale() in its inline transform" stopped being
//                      the canvas's world layer once thumbnails scaled.
//   scope-panel      — asked for a Scope button inside an instruments column
//                      that is COLLAPSED by default in this harness.
//
// All three were the probe drifting away from the app, not the app breaking;
// the app was fine in each case, and the two DOM hooks the probe now uses
// (`data-canvas-svg`, `data-wokwi-layer`) are named in BoardCanvas.jsx so
// they cannot drift again. Removing either makes this gate fail BY NAME —
// that is the regression test, and it is mutation-proven.
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import {verifyKeypadCarrier} from './lib/verify-keypad-carrier.mjs';
import {verifyScopeAperture, SCOPE_TOGGLE} from './lib/verify-scope-aperture.mjs';

// BEGIN scopeReadoutMatchesActualRecord
function scopeReadoutMatchesActualRecord({handle, channelIndex, count}) {
  const board = window.__board;
  if (!board || typeof board.getScopeChannels !== 'function' || typeof board.getScopeData !== 'function'
      || !Number.isSafeInteger(channelIndex) || channelIndex < 0
      || !Number.isSafeInteger(count) || count < 1) return false;
  const channels = board.getScopeChannels();
  if (!Array.isArray(channels) || channels[channelIndex] !== handle) return false;
  const data = board.getScopeData(handle);
  const readout = document.querySelector(`[data-testid="bw-scope-acquisition-${channelIndex}"]`);
  const depth = Number(data?.samples?.length) / 2;
  if (!readout || !Number.isSafeInteger(depth) || depth < 1
      || typeof data.startTNs !== 'bigint' || data.startTNs < 0n
      || !(typeof data.sampleIntervalNs === 'bigint'
        ? data.sampleIntervalNs > 0n
        : Number.isSafeInteger(data.sampleIntervalNs) && data.sampleIntervalNs > 0)
      || typeof data.capture !== 'string' || data.capture.length === 0) return false;
  return data.count === count
    && readout.getAttribute('data-start-time-ns') === String(data.startTNs)
    && readout.getAttribute('data-interval-ns') === String(data.sampleIntervalNs)
    && readout.getAttribute('data-depth') === String(depth)
    && readout.getAttribute('data-retained') === String(Math.min(count, depth))
    && readout.getAttribute('data-capture') === data.capture
    && readout.getAttribute('data-wrapped') === String(count > depth);
}
// END scopeReadoutMatchesActualRecord

const PORT = Number(process.env.BW_GATE_PORT || 3142);
/**
 * Refuse to run if ANYTHING already answers on this port.
 *
 * `--strictPort` is not the protection it looks like. A stale dev server may
 * be bound to `[::1]` only, so ours binds `127.0.0.1`, both live, and
 * `localhost` resolves to the stranger first. The gate then drives A
 * DIFFERENT WORKING TREE and reports 36 green scenarios about code that is
 * not under test.
 *
 * Not hypothetical: on 2026-09-14 port 3142 on this box was held by a vite
 * started fifteen days earlier from /mnt/volume1/code/wt/fab-cui, and every
 * local run of this gate since had been measuring that tree. It surfaced only
 * because a scenario asked for a part that exists in the tree under test and
 * not in the stranger's — the app was fine, the gate was pointed elsewhere.
 *
 * A stranger's server is worse than no server, because it is GREEN. So this
 * asks both stacks, by address rather than by name, before spawning anything.
 */
const portIsFree = async () => {
  for (const host of ['127.0.0.1', '[::1]']) {
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 2000);
      await fetch(`http://${host}:${PORT}/`, { signal: c.signal });
      clearTimeout(t);
      return host;              // something answered: the port is NOT free
    } catch { /* nothing there, which is what we want */ }
  }
  return null;
};

const occupied = await portIsFree();
if (occupied) {
  console.error(`\n✖ REFUSING TO RUN: something is already serving ${occupied}:${PORT}.`);
  console.error('  It is not this gate, and it is very likely another worktree\'s dev server.');
  console.error('  Driving it would report every scenario against code that is not under test.');
  console.error(`  Free the port, or run with BW_GATE_PORT=<free port>.`);
  process.exit(1);
}

const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], {
  stdio: 'ignore', detached: false,
});
const kill = () => { try { server.kill('SIGTERM'); } catch { /* gone */ } };
process.on('exit', kill);

let serverExited = null;
server.on('exit', (code, signal) => { serverExited = signal || `code ${code}`; });

const waitForServer = async () => {
  for (let i = 0; i < 120; i++) {
    if (serverExited) {
      throw new Error(
        `our dev server exited (${serverExited}) before it served anything. With --strictPort `
        + `that means port ${PORT} was ALREADY TAKEN, and anything answering there belongs to `
        + `another tree — running against it would report scenarios about code that is not `
        + `under test. Free the port, or set BW_GATE_PORT to one that is.`);
    }
    try {
      const r = await fetch(`http://localhost:${PORT}/`);
      if (r.ok) break;
    } catch { /* not up yet */ }
    await new Promise(res => setTimeout(res, 500));
    if (i === 119) throw new Error('dev server did not come up');
  }
  // Serving index.html is not the same as being ready to serve the APP. Vite
  // transforms every module on first request, and this app is a large one:
  // on a box with six other agents on it that first compile ran past a 30 s
  // navigation budget and the run died before scenario 1, with no count line
  // — the exact abort this gate was rewritten to stop having. Paying for the
  // entry module here makes the wait honest work rather than a bigger number,
  // and the first goto below still carries a budget that says why.
  try { await fetch(`http://localhost:${PORT}/src/main.jsx`); } catch { /* the goto reports it */ }
};

// ── The roll-call ────────────────────────────────────────────────────────
// The scenario count is part of the gate: "run it and it was green" is not a
// result if it silently ran fewer scenarios than last time. Printing the
// number was never enough — nothing compared it to anything. EXPECTED is that
// comparison. Every scenario reports exactly one outcome under its own id;
// a missing id, a duplicate id, or an id nobody expected FAILS the run, and
// says which. A gate that cannot fail is not a gate.
const EXPECTED = [
  'click-select',
  'drag-part',
  'wire-terminals',
  'breadboard-place',
  'physical-package-binding',
  'carrier-soic8-seat',
  'carrier-soic14-seat',
  'carrier-tsot5-seat',
  'carrier-keypad-ribbon',
  'carrier-strip-conduction',
  'carrier-assembly-download',
  'fabrication-preflight-download',
  'seat-part',
  'jumper-holes',
  'wheel-pan',
  'wheel-no-zoom',
  'instruments-expand',
  'scope-panel',
  'scope-channel',
  'fg-waveform',
  'transport-pause',
  'transport-step',
  'transport-resume',
  'schematic-render',
  'schematic-svg-save',
  'nomcu-sim',
  'nomcu-clock',
  'seated-no-wires',
  'seated-moves',
  'pin-chooser-opens',
  'pin-chooser-wires',
  'selectors-collapse',
  'selectors-restore',
  'meter-board-intact',
  'instrument-fault-held-trace',
  'instrument-fault-sticky-recovery',
  'instrument-fault-fresh-capture',
  'scope-vdiv-per-channel',
  'spectrum-answers',
  'spectrum-peak',
  'sweep-progress',
  'sweep-canvas-live',
  'sweep-ac-method',
  'sweep-ac-region',
  'controlled-source-place',
  'controlled-source-terminals',
  'lm741-place',
  'lt1001-place',
  'lt1006-place',
  'lt1006-carrier',
  'lt1007-place',
  'ad711-place',
  'lt1014-place',
  'adtl082-place',
  'lt1678-place',
  'ad8541-place',
  'ad8602-place',
  'ada4522-1-place',
  'op747-place',
  'op07-place',
  'op27-place',
  'adp151-place',
  'adp7118-place',
  'lt1763-place',
  'analog-import-context',
  'own-clock-status',
  'scope-sim-reset-epoch',
  'scope-acquisition-readout',
  'scope-viewport-warning',
  'scope-display-raw-and-hold',
  'component-limit-editing',
  'scope-aperture-acquisition',
  'scope-aperture-audio-lifecycle',
  'pmos-source-bulk-import-op',
  'pmos-ground-bulk-import-op',
  'scope-adc-primary-selection',
  'scope-adc-render-and-raw',
  'scope-adc-trigger',
  'scope-adc-csv-and-hold',
  'scope-adc-reset-and-refusal',
  'scope-adc-canvas-mutant',
  'scope-adc-readout-mutant',
  'scope-adc-export-mutant',
  'zero-page-errors',
];

// Scenarios a CI runner cannot honestly host. Empty, and meant to stay so:
// an entry here is printed LOUDLY on every run, by name and with its reason,
// because a silent skip is the failure mode this gate exists to prevent.
// Shape: { id, reason }.
const CI_SKIPS = [];
const isCI = !!process.env.CI;

let passes = 0, fails = 0, skips = 0;
const reported = new Map();          // id -> 'pass' | 'fail' | 'skip'
const protocolErrors = [];

const record = (id, outcome, msg) => {
  if (!EXPECTED.includes(id)) protocolErrors.push(`outcome for unknown scenario id "${id}"`);
  if (reported.has(id)) {
    // First outcome wins. A scenario can abort at several points (its toggle,
    // its panel, its reading) and each of those says WHY; the first one is the
    // cause and the rest are consequences. The one combination that is a
    // harness bug rather than a cascade is a PASS arriving after a FAIL — the
    // gate contradicting itself — and that is reported as a protocol error.
    if (outcome === 'pass' && reported.get(id) === 'fail') {
      protocolErrors.push(`scenario "${id}" reported fail and then pass — the harness contradicted itself`);
    }
    return;
  }
  reported.set(id, outcome);
  if (outcome === 'pass') { passes++; console.log(`✔ [${id}] ${msg}`); }
  else if (outcome === 'skip') { skips++; console.log(`⚠ SKIPPED [${id}] ${msg}`); }
  else { fails++; console.error(`✖ [${id}] ${msg}`); process.exitCode = 1; }
};
const pass = (id, msg) => record(id, 'pass', msg);
const fail = (id, msg) => record(id, 'fail', msg);
const verdict = (id, ok, okMsg, badMsg) => (ok ? pass(id, okMsg) : fail(id, badMsg));
/** Report every scenario in `ids` as failed for one shared reason. */
const failAll = (ids, why) => { for (const id of ids) if (!reported.has(id)) fail(id, why); };

// ── Roll-call: the count is asserted, not admired ────────────────────────
// Declared up here because EVERY exit runs it, including the early ones. A
// run that cannot reach its count line has reported nothing, and "the harness
// crashed with a stack trace" is the one outcome this gate must never produce.
let browserRef = null;
const rollCall = async () => {
  for (const s of CI_SKIPS) {
    if (isCI && !reported.has(s.id)) record(s.id, 'skip', `${s.id} IS NOT RUN IN CI — ${s.reason}`);
  }
  const missing = EXPECTED.filter(id => !reported.has(id));
  const unexpected = [...reported.keys()].filter(id => !EXPECTED.includes(id));

  console.log(`\n${reported.size} scenarios · ${passes} passed · ${fails} failed`
    + (skips ? ` · ${skips} skipped` : ''));
  console.log(`roll-call: ${reported.size}/${EXPECTED.length} expected scenarios reported an outcome`);

  if (missing.length) {
    console.error(`\n✖ ROLL-CALL FAILED: ${missing.length} scenario(s) never reported: ${missing.join(', ')}`);
    console.error('  A run that silently ran fewer scenarios than it declares is not a green run.');
    process.exitCode = 1;
  }
  if (unexpected.length) {
    console.error(`\n✖ ROLL-CALL FAILED: outcome(s) for scenario id(s) not in EXPECTED: ${unexpected.join(', ')}`);
    process.exitCode = 1;
  }
  for (const p of protocolErrors) {
    console.error(`\n✖ ROLL-CALL FAILED: ${p}`);
    process.exitCode = 1;
  }
  if (skips) {
    console.error(`\n⚠ ${skips} scenario(s) were SKIPPED IN CI and prove nothing today:`);
    for (const s of CI_SKIPS) console.error(`    - ${s.id}: ${s.reason}`);
  }
  if (browserRef) { try { await browserRef.close(); } catch { /* already gone */ } }
  kill();
  process.exit(process.exitCode ?? 0);
};

/**
 * Click, and turn a click that cannot happen into a REPORTED failure instead
 * of an uncaught exception.
 *
 * A gate that aborts on the first unclickable button hides every scenario
 * after it: the run died at the transport bar with five scenarios never
 * attempted, and the same at origin/master, so the abort was hiding the
 * health of the rest from anyone running it here. The failure still fails;
 * it just stops being fatal.
 *
 * @returns {Promise<boolean>} whether the click landed
 */
const clickOrFail = async (locator, id, what, opts = {}) => {
  try {
    await locator.click({ timeout: 5000, ...opts });
    return true;
  } catch (e) {
    fail(id, `${what}: ${String(e).split('\n')[0]}`);
    return false;
  }
};

await waitForServer();
const browser = await chromium.launch();
browserRef = browser;
const errors = [];
let page;
const newStarterSession = async () => {
  await page?.close();
  page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
  page.on('pageerror', e => errors.push(String(e)));
};
await newStarterSession();

/**
 * The instruments column (scope, meter, sweep, simulation transport) is
 * COLLAPSED by default in this harness: `rightOpen` seeds from
 * `debuggerOn || benchOpen`, and the dev page passes neither. Every scenario
 * that reaches into that column has to open it first, by the same labelled
 * control a user has, and after every reload — `rightOpen` is React state,
 * so a reload closes it again while localStorage still says the scope panel
 * inside it is "shown". That mismatch is exactly what "no scope panel in the
 * sidebar" was: the panel was shown, inside a column nobody had opened.
 *
 * @returns {Promise<boolean>} whether the column is open afterwards
 */
const openInstruments = async () => {
  const col = page.locator('[data-instruments-column]');
  if (await col.count()) return true;
  const btn = page.getByRole('button', { name: /Expand instruments panel/i });
  if (await btn.count() === 0) return false;
  try { await btn.first().click({ timeout: 20000 }); } catch { /* reported by caller */ }
  await col.first().waitFor({ state: 'attached', timeout: 20000 }).catch(() => { /* reported by caller */ });
  return (await col.count()) > 0;
};

/**
 * A transport button, by ROLE and accessible name. `getByText(/Pause/i)`
 * found it too, but only while the column happened to be open — and the
 * failure it produced then was a bare five-second timeout that named no
 * cause. Role + name resolves the BUTTON (never a container that merely
 * contains the word), and the caller below opens the column first, so a
 * timeout here means the control is genuinely unreachable.
 */
const transportBtn = (name) => page.getByRole('button', { name });

/**
 * Press a transport control without racing the running simulation.
 *
 * The clock is live: the sidebar re-renders on every 50 ms tick, and
 * Playwright's click waits for the element to hold still across consecutive
 * animation frames before it will send a pointer event. On a loaded box those
 * frames do not arrive faster than the re-render, the wait never settles, and
 * a button that a user can hit reports "unclickable". Retrying that until it
 * goes green would be lying about a real race, and deleting the scenarios
 * would be worse.
 *
 * So: the press is a pointer press at the button's own coordinates, aimed
 * once and dispatched once. Position comes from the button's box (measured,
 * not guessed), the hit is verified against elementFromPoint BEFORE the press
 * so a mis-aim is reported rather than silently missing, and nothing waits on
 * visual stability. The ASSERTIONS that follow read board state — the clock
 * itself — not pixels.
 *
 * @returns {Promise<{ok: boolean, why?: string}>}
 */
const aimedPress = async (locator) => {
  let info;
  try {
    await locator.first().waitFor({ state: 'visible', timeout: 20000 });
    // Measure and hit-test inside the page, in one shot, against the element
    // itself — not "is there a button here", which cannot describe a radio,
    // a label or a div with a role.
    info = await locator.first().evaluate((el) => {
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      return {
        x, y, empty: r.width < 1 || r.height < 1,
        onTarget: !!hit && (hit === el || el.contains(hit)),
        hitDesc: hit ? hit.tagName + (hit.getAttribute('role') ? `[role=${hit.getAttribute('role')}]` : '') : 'nothing',
        text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 40),
      };
    });
  } catch (e) {
    return { ok: false, why: `never became visible: ${String(e).split('\n')[0]}` };
  }
  if (info.empty) return { ok: false, why: 'the control has no size on screen' };
  if (!info.onTarget) {
    return { ok: false, why: `something else covers it at (${info.x.toFixed(0)},${info.y.toFixed(0)}): ${info.hitDesc}` };
  }
  await page.mouse.move(info.x, info.y);
  await page.mouse.down();
  await page.mouse.up();
  return { ok: true, why: info.text };
};

/** aimedPress, reporting a failure under a scenario id the way clickOrFail does. */
const pressOrFail = async (locator, id, what) => {
  const r = await aimedPress(locator);
  if (!r.ok) fail(id, `${what}: ${r.why}`);
  return r.ok;
};

// `domcontentloaded`, not `networkidle`: the house probe traps say the load
// event can hang, and on a loaded box a Vite dev server never went idle
// inside 30 s and the gate died before its first scenario. Readiness here has
// always been a CONDITION rather than a load event, so nothing is lost.
//
// Navigation carries a larger budget than Playwright's default, for a reason
// that is not "sometimes it is slow": a Vite dev server transforms modules on
// demand, so the first request for the app and the first request for a NEW
// entry URL (`?nopins=1`) each pay for a compile. This is the harness's
// patience for a compile, not a ceiling on anything the product promises.
const NAV_MS = 120000;

/**
 * Navigate, and turn a navigation that cannot happen into REPORTED failures.
 *
 * Whatever else, the run reaches its roll-call. A goto that throws used to
 * kill the process with a stack trace and no count line — the same abort the
 * rest of this file was rewritten to stop having, one level further out.
 *
 * @returns {Promise<boolean>} whether the page is there
 */
const gotoOrFailRest = async (url, opts = {}) => {
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_MS, ...opts });
    return true;
  } catch (e) {
    failAll(EXPECTED, `could not load ${url}: ${String(e).split('\n')[0]}`);
    return false;
  }
};

/** Reload, and fail every not-yet-reported scenario by name if it will not. */
const reloadOrFailRest = async () => {
  try {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: NAV_MS });
    return true;
  } catch (e) {
    failAll(EXPECTED, `could not reload the page: ${String(e).split('\n')[0]}`);
    return false;
  }
};

/** Wait for the app to be alive, and fail the rest by name if it never is. */
const readyOrFailRest = async (fn, timeout = 30000, what = 'the app never became ready') => {
  try {
    await page.waitForFunction(fn, { timeout });
    return true;
  } catch (e) {
    failAll(EXPECTED, `${what}: ${String(e).split('\n')[0]}`);
    return false;
  }
};

let alive = await gotoOrFailRest(`http://localhost:${PORT}`);
// Readiness is a condition, not a sleep: the circuit is populated and the
// first solve has landed when parts exist and a wokwi element is attached.
if (alive) {
  alive = await readyOrFailRest(() => window.__circuit && window.__circuit.parts.length > 0
    && document.querySelector('wokwi-led'), 60000, 'the demo circuit never mounted');
}
// Nothing below can mean anything without a page. Every scenario is already
// failed by name at this point; go straight to the count line.
if (!alive) await rollCall();
await page.waitForTimeout(400); // one settle frame for the wokwi layer


const box = async () => await page.locator('wokwi-led').first().boundingBox();
const selectionCount = async () =>
  await page.evaluate(() => document.body.innerText.match(/(\d+)\s*selected/)?.[1] ?? '0');

// 1. Click-select, three times, on the wokwi LED.
{
  const b = await box();
  if (!b) { fail('click-select', 'no wokwi LED on the default board'); }
  else {
    let ok = true;
    for (let i = 0; i < 3; i++) {
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await page.waitForTimeout(120);
      if (await selectionCount() !== '1') ok = false;
    }
    verdict('click-select', ok, 'click selects the LED, all three times', 'click-to-select is unreliable');
  }
}

// 2. Drag the LED 200 px right; it must arrive (grid snap ±20 px).
{
  const before = await box();
  const cx = before.x + before.width / 2, cy = before.y + before.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let s = 1; s <= 10; s++) { await page.mouse.move(cx + s * 20, cy); await page.waitForTimeout(15); }
  await page.mouse.up();
  await page.waitForTimeout(200);
  const after = await box();
  const dx = after.x - before.x;
  verdict('drag-part', dx > 180 && dx < 220,
    `drag moved the LED ${dx.toFixed(0)} px`,
    `drag moved ${dx.toFixed(0)} px, expected ~200`);
}

// 3. Add two fresh parts from the palette, then wire them terminal-to-terminal.
{
  // New placement flow: a palette click arms a ghost; a canvas click commits.
  const canvasBox = await page.locator('[data-canvas]').boundingBox();
  const drop = async (label, dx, dy) => {
    const el = page.getByText(label, { exact: label === 'Diode' }).first();
    await el.scrollIntoViewIfNeeded();
    await el.click();
    await page.waitForTimeout(120);
    const cb = await page.locator('[data-canvas]').boundingBox(); // re-measure: palette may have scrolled
    await page.mouse.move(cb.x + cb.width / 2 + dx, cb.y + 60 + dy, { steps: 4 });
    await page.mouse.click(cb.x + cb.width / 2 + dx, cb.y + 60 + dy);
    await page.waitForTimeout(150);
  };
  await drop('Resistor 1kΩ', -120, 0);
  await drop('Diode', 120, 0);
  const wiresBefore = await page.locator('[data-wire]').count();
  // Free terminals render as hollow red dots (r=8, stroke #e74c3c).
  const freeDots = (await page.evaluate(() => {
    return [...document.querySelectorAll('svg circle')]
      .filter(el => el.getAttribute('stroke') === '#e74c3c' && el.getAttribute('r') === '8')
      .map(el => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  }))
    // Only dots actually visible inside the canvas — the demo circuit keeps
    // clipped terminals whose DOM rects sit far off-screen.
    .filter(d => d.x > canvasBox.x && d.x < canvasBox.x + canvasBox.width
              && d.y > canvasBox.y && d.y < canvasBox.y + canvasBox.height
              );
  const dot = freeDots[0];
  // Farthest free dot from the first: guaranteed a different part's terminal.
  const dot2 = freeDots.length >= 2
    ? freeDots.reduce((best, d) => (Math.hypot(d.x - dot.x, d.y - dot.y) > Math.hypot(best.x - dot.x, best.y - dot.y) ? d : best))
    : null;
  if (!dot || !dot2) {
    fail('wire-terminals', `could not find two free terminals to wire (found ${freeDots.length})`);
  } else {
    await page.mouse.move(dot.x, dot.y);
    await page.mouse.down();
    await page.mouse.move((dot.x + dot2.x) / 2, (dot.y + dot2.y) / 2, { steps: 5 });
    await page.mouse.move(dot2.x, dot2.y, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    const wiresAfter = await page.locator('[data-wire]').count();
    verdict('wire-terminals', wiresAfter > wiresBefore,
      'terminal-to-terminal drag created a wire',
      `wiring drag created nothing (paths ${wiresBefore} → ${wiresAfter})`);
  }
}

// 3a. The two controlled sources place from the palette and show FOUR
//      separate terminals.
//
//      This is here because no other kind of test could have caught what it
//      catches. `terminalPos` falls back to {dx: 0, dy: 0} for a terminal
//      whose kind has no geometry, so a four-terminal part draws four dots on
//      one pixel: the model is right, the netlist is right, every unit test
//      passes, and the part cannot be wired because there is nothing to aim
//      at. That was the state of vcvs and vccs for as long as the SPICE E and
//      G cards have imported. It takes a browser and a count of what is on
//      the screen to see it.
const placeByLabel = async (label, x, y, targetPage = page) => {
  // The tooltip and generated chip art may repeat the part name. Target the
  // palette's actual accessible button, otherwise a text-only descendant can
  // be clicked without arming placement (LT1001 was the first exact repeat).
  const el = targetPage.getByRole('button', { name: label, exact: true }).first();
  try { await el.scrollIntoViewIfNeeded({ timeout: 10000 }); } catch { /* the click scrolls too */ }
  await el.click({ timeout: 20000 });
  await targetPage.waitForTimeout(200);
  await targetPage.mouse.move(x, y, { steps: 4 });
  await targetPage.mouse.click(x, y);
  await targetPage.waitForTimeout(400);
};

try {
  const cs = await page.locator('[data-canvas]').boundingBox();
  // Free (unwired) terminal dots, identified the way scenario 12 does: the
  // red ring at r=8. Positions are rounded so a sub-pixel difference is not
  // mistaken for two distinct terminals.
  const freeTerminalDots = async () => await page.evaluate(() =>
    [...document.querySelectorAll('svg circle')]
      .filter(el => el.getAttribute('stroke') === '#e74c3c' && el.getAttribute('r') === '8')
      .map(el => { const r = el.getBoundingClientRect();
        return `${Math.round(r.x + r.width / 2)},${Math.round(r.y + r.height / 2)}`; }));
  // Parts above twelve pins deliberately hide their terminal chrome until
  // active, then cap the visible dot radius at 5px. The ordinary r=8 probe
  // therefore cannot prove a DIP-14 even when all terminals are correct.
  const activeManyPinDots = async () => await page.evaluate(() =>
    [...document.querySelectorAll('svg circle')]
      .filter(el => el.getAttribute('stroke') === '#e74c3c' && el.getAttribute('r') === '5')
      .map(el => { const r = el.getBoundingClientRect();
        return `${Math.round(r.x + r.width / 2)},${Math.round(r.y + r.height / 2)}`; }));

  const results = [];
  let i = 0;
  for (const [label, kind] of [['VCVS (E)', 'vcvs'], ['VCCS (G)', 'vccs']]) {
    const before = new Set(await freeTerminalDots());
    await placeByLabel(label, cs.x + cs.width * 0.3 + (i++ * 240), cs.y + cs.height * 0.45);
    const added = [...new Set((await freeTerminalDots()).filter(d => !before.has(d)))];
    const faces = await page.locator(`[data-part-face="${kind}"]`).count();
    results.push({ kind, added: added.length, faces });
  }

  const bodies = results.filter(r => r.faces >= 1).map(r => r.kind);
  verdict('controlled-source-place', bodies.length === 2,
    'both controlled sources place from the palette and draw a body',
    `only ${bodies.length}/2 drew a body: ${JSON.stringify(results)}`);

  // FOUR distinct positions each. Four dots at one point would report as one.
  const wired = results.filter(r => r.added === 4).map(r => r.kind);
  verdict('controlled-source-terminals', wired.length === 2,
    'each controlled source offers four separately wireable terminals',
    `a controlled source did not show four distinct terminal dots — the stacked-terminal `
      + `defect: ${JSON.stringify(results)}`);

  const before741 = new Set(await freeTerminalDots());
  await placeByLabel('LM741', cs.x + cs.width * 0.56, cs.y + cs.height * 0.62);
  const lm741Dots = [...new Set((await freeTerminalDots()).filter(d => !before741.has(d)))];
  const lm741Faces = await page.locator('[data-part-face="lm741"][data-dip-body="lm741"]').count();
  verdict('lm741-place', lm741Faces >= 1 && lm741Dots.length === 8,
    'LM741 places as a physical DIP-8 face with eight separately wireable pins',
    `LM741 placement produced ${lm741Faces} faces and ${lm741Dots.length} distinct pins`);

  const before1001 = new Set(await freeTerminalDots());
  // Keep the PDIP clear of the demo breadboard. A click over occupied holes is
  // correctly refused by the seating gate, which would test occupancy rather
  // than the LT1001 face.
  await placeByLabel('LT1001', cs.x + cs.width * 0.72, cs.y + cs.height * 0.20);
  const lt1001Dots = [...new Set((await freeTerminalDots()).filter(d => !before1001.has(d)))];
  const lt1001Faces = await page.locator('[data-part-face="lt1001"][data-dip-body="lt1001"]').count();
  const lt1001Parts = await page.evaluate(() => window.__circuit?.parts
    ?.filter(part => part.kind === 'lt1001')
    .map(part => ({ id: part.id, x: part.x, y: part.y, terminals: part.terminals?.length })) || []);
  verdict('lt1001-place', lt1001Faces >= 1 && lt1001Dots.length === 8,
    'LT1001 places as a physical DIP-8 face with eight separately wireable pins',
    `LT1001 placement produced ${lt1001Faces} faces and ${lt1001Dots.length} distinct pins; `
      + `model parts ${JSON.stringify(lt1001Parts)}`);

  const before1006 = new Set(await freeTerminalDots());
  // Keep this target out of LT1001's physical body and terminal hit area.
  // Clicking an existing face correctly selects it and consumes the click;
  // that proves selection, not placement of the newly armed palette part.
  await placeByLabel('LT1006', cs.x + cs.width * 0.42, cs.y + cs.height * 0.20);
  const lt1006Dots = [...new Set((await freeTerminalDots()).filter(d => !before1006.has(d)))];
  const lt1006Faces = await page.locator('[data-part-face="lt1006"][data-soic-body="lt1006"]').count();
  const lt1006Parts = await page.evaluate(() => window.__circuit?.parts
    ?.filter(part => part.kind === 'lt1006')
    .map(part => ({ id: part.id, x: part.x, y: part.y, terminals: part.terminals?.length })) || []);
  verdict('lt1006-place', lt1006Faces >= 1 && lt1006Dots.length === 8,
    'LT1006 places as a physical S8 SOIC face with eight separately wireable pins',
    `LT1006 placement produced ${lt1006Faces} faces and ${lt1006Dots.length} distinct pins; `
      + `model parts ${JSON.stringify(lt1006Parts)}`);

  const carrierSelect = page.locator('[data-carrier-select]');
  await carrierSelect.selectOption('soic8-dip8');
  await page.waitForTimeout(200);
  const mounted1006 = await page.evaluate(() => window.__circuit?.parts
    ?.find(part => part.kind === 'lt1006')?.carrier || null);
  const mountedFace = await page.locator('[data-part-face="lt1006"][data-carrier="soic8-dip8"]').count();
  verdict('lt1006-carrier', mounted1006 === 'soic8-dip8' && mountedFace === 1,
    'LT1006 explicitly mounts onto a persisted SOIC-8 to DIP-8 carrier',
    `carrier model=${mounted1006}, mounted faces=${mountedFace}`);

  const before1007 = new Set(await freeTerminalDots());
  await placeByLabel('LT1007', cs.x + cs.width * 0.80, cs.y + cs.height * 0.36);
  const lt1007Dots = [...new Set((await freeTerminalDots()).filter(d => !before1007.has(d)))];
  const lt1007Faces = await page.locator('[data-part-face="lt1007"][data-dip-body="lt1007"]').count();
  const lt1007Parts = await page.evaluate(() => window.__circuit?.parts
    ?.filter(part => part.kind === 'lt1007')
    .map(part => ({ id: part.id, x: part.x, y: part.y, terminals: part.terminals?.length })) || []);
  verdict('lt1007-place', lt1007Faces >= 1 && lt1007Dots.length === 8,
    'LT1007 places as a physical N8 PDIP face with eight separately wireable pins',
    `LT1007 placement produced ${lt1007Faces} faces and ${lt1007Dots.length} distinct pins; `
      + `model parts ${JSON.stringify(lt1007Parts)}`);

  const beforeAd711 = new Set(await freeTerminalDots());
  await placeByLabel('AD711', cs.x + cs.width * 0.92, cs.y + cs.height * 0.36);
  const ad711Dots = [...new Set((await freeTerminalDots()).filter(d => !beforeAd711.has(d)))];
  const ad711Faces = await page.locator('[data-part-face="ad711"][data-dip-body="ad711"]').count();
  const ad711Parts = await page.evaluate(() => window.__circuit?.parts
    ?.filter(part => part.kind === 'ad711')
    .map(part => ({ id: part.id, x: part.x, y: part.y, terminals: part.terminals?.length })) || []);
  verdict('ad711-place', ad711Faces >= 1 && ad711Dots.length === 8,
    'AD711 places as a physical N-8 PDIP face with eight separately wireable pins',
    `AD711 placement produced ${ad711Faces} faces and ${ad711Dots.length} distinct pins; `
      + `model parts ${JSON.stringify(ad711Parts)}`);

  const before1014 = new Set(await activeManyPinDots());
  // A PDIP-14 is wider than the preceding single amplifiers. Keep it clear
  // of the demo circuit and of every earlier placement in this cumulative
  // browser scene, otherwise its valid terminal coordinates alias old dots.
  await placeByLabel('LT1014', cs.x + cs.width * 0.86, cs.y + cs.height * 0.20);
  const lt1014Dots = [...new Set((await activeManyPinDots()).filter(d => !before1014.has(d)))];
  const lt1014Faces = await page.locator('[data-part-face="lt1014"][data-dip-body="lt1014"]').count();
  const lt1014Parts = await page.evaluate(() => window.__circuit?.parts
    ?.filter(part => part.kind === 'lt1014')
    .map(part => ({ id: part.id, x: part.x, y: part.y, terminals: part.terminals?.length })) || []);
  verdict('lt1014-place', lt1014Faces >= 1 && lt1014Dots.length === 14,
    'LT1014 places as one physical PDIP-14 quad with fourteen separately wireable pins',
    `LT1014 placement produced ${lt1014Faces} faces and ${lt1014Dots.length} distinct pins; `
      + `model parts ${JSON.stringify(lt1014Parts)}`);

  const beforeAdtl082 = new Set(await freeTerminalDots());
  await placeByLabel('ADTL082', cs.x + cs.width * 0.36, cs.y + cs.height * 0.62);
  const adtl082Dots = [...new Set((await freeTerminalDots()).filter(d => !beforeAdtl082.has(d)))];
  const adtl082Faces = await page.locator('[data-part-face="adtl082"][data-soic-body="adtl082"]').count();
  const adtl082Parts = await page.evaluate(() => window.__circuit?.parts
    ?.filter(part => part.kind === 'adtl082')
    .map(part => ({ id: part.id, x: part.x, y: part.y, terminals: part.terminals?.length })) || []);
  verdict('adtl082-place', adtl082Faces >= 1 && adtl082Dots.length === 8,
    'ADTL082 places as one physical SOIC-8 dual with eight separately wireable pins',
    `ADTL082 placement produced ${adtl082Faces} faces and ${adtl082Dots.length} distinct pins; `
      + `model parts ${JSON.stringify(adtl082Parts)}`);

  const beforeLt1678 = new Set(await freeTerminalDots());
  await placeByLabel('LT1678', cs.x + cs.width * 0.48, cs.y + cs.height * 0.62);
  const lt1678Dots = [...new Set((await freeTerminalDots()).filter(d => !beforeLt1678.has(d)))];
  const lt1678Faces = await page.locator('[data-part-face="lt1678"][data-soic-body="lt1678"]').count();
  const lt1678Parts = await page.evaluate(() => window.__circuit?.parts
    ?.filter(part => part.kind === 'lt1678')
    .map(part => ({ id: part.id, x: part.x, y: part.y, terminals: part.terminals?.length })) || []);
  verdict('lt1678-place', lt1678Faces >= 1 && lt1678Dots.length === 8,
    'LT1678 places as one physical SOIC-8 dual with eight separately wireable pins',
    `LT1678 placement produced ${lt1678Faces} faces and ${lt1678Dots.length} distinct pins; `
      + `model parts ${JSON.stringify(lt1678Parts)}`);

  const beforeAd8541 = new Set(await freeTerminalDots());
  await placeByLabel('AD8541', cs.x + cs.width * 0.62, cs.y + cs.height * 0.62);
  const ad8541Dots = [...new Set((await freeTerminalDots()).filter(d => !beforeAd8541.has(d)))];
  const ad8541Faces = await page.locator('[data-part-face="ad8541"][data-soic-body="ad8541"]').count();
  const ad8541Parts = await page.evaluate(() => window.__circuit?.parts
    ?.filter(part => part.kind === 'ad8541')
    .map(part => ({ id: part.id, x: part.x, y: part.y, terminals: part.terminals?.length })) || []);
  verdict('ad8541-place', ad8541Faces >= 1 && ad8541Dots.length === 8,
    'AD8541 places as one physical R-8 SOIC with eight separately wireable pins',
    `AD8541 placement produced ${ad8541Faces} faces and ${ad8541Dots.length} distinct pins; `
      + `model parts ${JSON.stringify(ad8541Parts)}`);

  const beforeAd8602 = new Set(await freeTerminalDots());
  await placeByLabel('AD8602', cs.x + cs.width * 0.70, cs.y + cs.height * 0.62);
  const ad8602Dots = [...new Set((await freeTerminalDots()).filter(d => !beforeAd8602.has(d)))];
  const ad8602Faces = await page.locator('[data-part-face="ad8602"][data-soic-body="ad8602"]').count();
  const ad8602Parts = await page.evaluate(() => window.__circuit?.parts
    ?.filter(part => part.kind === 'ad8602')
    .map(part => ({ id: part.id, x: part.x, y: part.y, terminals: part.terminals?.length })) || []);
  verdict('ad8602-place', ad8602Faces >= 1 && ad8602Dots.length === 8,
    'AD8602 places as one physical R-8 dual SOIC with eight separately wireable pins',
    `AD8602 placement produced ${ad8602Faces} faces and ${ad8602Dots.length} distinct pins; `
      + `model parts ${JSON.stringify(ad8602Parts)}`);

  const beforeAda4522 = new Set(await freeTerminalDots());
  await placeByLabel('ADA4522-1', cs.x + cs.width * 0.80, cs.y + cs.height * 0.62);
  const ada4522Dots = [...new Set((await freeTerminalDots()).filter(d => !beforeAda4522.has(d)))];
  const ada4522Faces = await page.locator('[data-part-face="ada4522_1"][data-soic-body="ada4522_1"]').count();
  const ada4522Parts = await page.evaluate(() => window.__circuit?.parts
    ?.filter(part => part.kind === 'ada4522_1')
    .map(part => ({ id: part.id, x: part.x, y: part.y, terminals: part.terminals?.length })) || []);
  verdict('ada4522-1-place', ada4522Faces >= 1 && ada4522Dots.length === 8,
    'ADA4522-1 places as one physical R-8 SOIC with eight separately wireable pins',
    `ADA4522-1 placement produced ${ada4522Faces} faces and ${ada4522Dots.length} distinct pins; `
      + `model parts ${JSON.stringify(ada4522Parts)}`);

  const beforeOp747 = new Set(await activeManyPinDots());
  await placeByLabel('OP747', cs.x + cs.width * 0.16, cs.y + cs.height * 0.62);
  const op747Dots = [...new Set((await activeManyPinDots()).filter(d => !beforeOp747.has(d)))];
  const op747Faces = await page.locator('[data-part-face="op747"][data-soic-body="op747"]').count();
  const op747Parts = await page.evaluate(() => window.__circuit?.parts
    ?.filter(part => part.kind === 'op747')
    .map(part => ({ id: part.id, x: part.x, y: part.y, terminals: part.terminals?.length })) || []);
  verdict('op747-place', op747Faces >= 1 && op747Dots.length === 14,
    'OP747 places as one physical SOIC-14 quad with fourteen separately wireable pins',
    `OP747 placement produced ${op747Faces} faces and ${op747Dots.length} distinct pins; `
      + `model parts ${JSON.stringify(op747Parts)}`);

  const beforeOp07 = new Set(await freeTerminalDots());
  await placeByLabel('OP07', cs.x + cs.width * 0.56, cs.y + cs.height * 0.20);
  const op07Dots = [...new Set((await freeTerminalDots()).filter(d => !beforeOp07.has(d)))];
  const op07Faces = await page.locator('[data-part-face="op07"][data-dip-body="op07"]').count();
  verdict('op07-place', op07Faces >= 1 && op07Dots.length === 8,
    'OP07 places as a physical P-suffix DIP-8 face with eight separately wireable pins',
    `OP07 placement produced ${op07Faces} faces and ${op07Dots.length} distinct pins`);

  const beforeOp27 = new Set(await freeTerminalDots());
  await placeByLabel('OP27', cs.x + cs.width * 0.68, cs.y + cs.height * 0.20);
  const op27Dots = [...new Set((await freeTerminalDots()).filter(d => !beforeOp27.has(d)))];
  const op27Faces = await page.locator('[data-part-face="op27"][data-dip-body="op27"]').count();
  verdict('op27-place', op27Faces >= 1 && op27Dots.length === 8,
    'OP27 places as a physical P-suffix DIP-8 face with eight separately wireable pins',
    `OP27 placement produced ${op27Faces} faces and ${op27Dots.length} distinct pins`);

  const before151 = new Set(await freeTerminalDots());
  await placeByLabel('ADP151', cs.x + cs.width * 0.73, cs.y + cs.height * 0.46);
  const adp151Dots = [...new Set((await freeTerminalDots()).filter(d => !before151.has(d)))];
  const adp151Faces = await page.locator('[data-part-face="adp151"][data-tsot-body="adp151"]').count();
  verdict('adp151-place', adp151Faces >= 1 && adp151Dots.length === 5,
    'ADP151 places as a physical TSOT-5 face with five separately wireable leads',
    `ADP151 placement produced ${adp151Faces} faces and ${adp151Dots.length} distinct pins`);

  const beforeAdp = new Set(await freeTerminalDots());
  await placeByLabel('ADP7118', cs.x + cs.width * 0.78, cs.y + cs.height * 0.62);
  const adpDots = [...new Set((await freeTerminalDots()).filter(d => !beforeAdp.has(d)))];
  const adpFaces = await page.locator('[data-part-face="adp7118"][data-soic-body="adp7118"]').count();
  verdict('adp7118-place', adpFaces >= 1 && adpDots.length === 8,
    'ADP7118 places as a physical SOIC-8 face with eight separately wireable pins',
    `ADP7118 placement produced ${adpFaces} faces and ${adpDots.length} distinct pins`);

  const beforeLt = new Set(await freeTerminalDots());
  await placeByLabel('LT1763', cs.x + cs.width * 0.90, cs.y + cs.height * 0.62);
  const ltDots = [...new Set((await freeTerminalDots()).filter(d => !beforeLt.has(d)))];
  const ltFaces = await page.locator('[data-part-face="lt1763"][data-soic-body="lt1763"]').count();
  verdict('lt1763-place', ltFaces >= 1 && ltDots.length === 8,
    'LT1763 places as a physical SO-8 face with eight separately wireable pins',
    `LT1763 placement produced ${ltFaces} faces and ${ltDots.length} distinct pins`);
} catch (e) {
  failAll(['controlled-source-place', 'controlled-source-terminals', 'lm741-place', 'lt1001-place', 'lt1006-place', 'lt1006-carrier', 'lt1007-place', 'ad711-place', 'lt1014-place', 'adtl082-place', 'lt1678-place', 'ad8541-place', 'ad8602-place', 'ada4522-1-place', 'op747-place', 'op07-place', 'op27-place', 'adp151-place', 'adp7118-place', 'lt1763-place'],
    `the controlled-source scenarios could not be set up: ${String(e).split('\n')[0]}`);
}

// 3b. Palette press → drag onto canvas → release places a breadboard, then
//     a resistor placed over it snaps onto the hole lattice.
{
  const bbEl = page.getByText('Breadboard', { exact: true }).first();
  await bbEl.scrollIntoViewIfNeeded();
  const bb = await bbEl.boundingBox();
  const canvas = await page.locator('[data-canvas]').boundingBox();
  const cx = canvas.x + canvas.width / 2, cy = canvas.y + canvas.height / 2;
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.mouse.down();
  await page.mouse.move(cx, cy, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const boards = await page.evaluate(() =>
    [...document.querySelectorAll('svg rect')].filter(r => r.getAttribute('fill') === '#e8e4d8').length);
  verdict('breadboard-place', boards >= 1,
    'palette drag placed a breadboard substrate',
    'breadboard did not appear after palette drag');
}

// 3b1. A package-neutral imported channel becomes physical only after the
// user selects an exact reviewed order code. The added package pin, carrier
// and source-model blocker must then survive the shipping save/load path.
{
  const bindingPage = await browser.newPage({ viewport: { width: 1200, height: 760 } });
  bindingPage.on('pageerror', e => errors.push(`package binding page: ${String(e)}`));
  try {
    await bindingPage.goto(`http://localhost:${PORT}`, { waitUntil: 'domcontentloaded', timeout: NAV_MS });
    await bindingPage.waitForFunction(() => window.__circuit && window.__setCircuitData,
      { timeout: 60000 });
    const blocker = { ref: 'U1', kind: 'source-model-substitution', reason: 'external source model retained' };
    await bindingPage.evaluate(({ blocker }) => window.__setCircuitData({
      version: 1,
      parts: [{
        id: 'U1', kind: 'adp151', params: { vOut: 3.3 }, x: 360, y: 250,
        terminals: ['vin', 'gnd', 'en', 'vout'], sourcePackage: 'unspecified',
        analysisBlockers: [blocker],
      }],
      wires: [], analysisBlockers: [blocker],
    }), { blocker });
    const logical = bindingPage.locator('[data-part-face="adp151"][data-source-package="unspecified"]');
    await logical.click({ timeout: 20000 });
    const packageSelect = bindingPage.locator('[data-physical-package-binding]');
    await packageSelect.selectOption('adp151-aujz-3v3');
    const carrierSelect = bindingPage.locator('[data-carrier-select]');
    await carrierSelect.selectOption('tsot5-header5');
    const saved = await bindingPage.evaluate(() => window.__circuit.toJSON());
    await bindingPage.evaluate(data => window.__setCircuitData(data), saved);
    await bindingPage.waitForFunction(() => window.__circuit?.parts?.[0]?.carrier === 'tsot5-header5',
      { timeout: 20000 });
    const receipt = await bindingPage.evaluate(() => {
      const circuit = window.__circuit;
      const part = circuit.parts[0];
      return {
        kind: part.kind, sourcePackage: part.sourcePackage, terminals: part.terminals,
        physicalBinding: part.physicalBinding, carrier: part.carrier,
        blockerCount: circuit.analysisBlockers.length,
      };
    });
    const ok = receipt.kind === 'adp151' && receipt.sourcePackage === 'TSOT-5'
      && receipt.terminals.join(',') === 'vin,gnd,en,nc,vout'
      && receipt.physicalBinding?.orderCode === 'ADP151AUJZ-3.3-R7'
      && receipt.physicalBinding?.selectedBy === 'user'
      && receipt.carrier === 'tsot5-header5' && receipt.blockerCount === 1;
    verdict('physical-package-binding', ok,
      'user-bound ADP151AUJZ-3.3-R7 persisted its TSOT-5 pins, carrier and source-model blocker',
      `physical binding receipt incomplete: ${JSON.stringify(receipt)}`);
  } catch (error) {
    fail('physical-package-binding', String(error).replace(/\n/g, ' | ').slice(0, 1200));
  } finally {
    await bindingPage.close();
  }
}

// 3b2. The three explicit SMD carrier families must be usable through the
//      shipping UI, not merely constructible through Circuit methods. Select
//      the already placed physical device, mount its carrier, drag the face
//      onto the real breadboard, then place a +5 V post in another hole on
//      one of its strips. The resolved net is the electrical receipt that the
//      header pin did not merely look seated.
{
  const families = [
    { label: 'LT1006', kind: 'lt1006', carrier: 'soic8-dip8', scenario: 'carrier-soic8-seat', targetHole: 'e10', xFrac: 0.22 },
    { label: 'OP747', kind: 'op747', carrier: 'soic14-dip14', scenario: 'carrier-soic14-seat', targetHole: 'e25', xFrac: 0.50 },
    { label: 'ADP151', kind: 'adp151', carrier: 'tsot5-header5', scenario: 'carrier-tsot5-seat', targetHole: 'c40', xFrac: 0.78 },
  ];
  const conduction = [];
  const carrierPage = await browser.newPage({ viewport: { width: 1400, height: 800 } });
  carrierPage.on('pageerror', e => errors.push(`carrier page: ${String(e)}`));
  let setupError = null;
  try {
    await carrierPage.goto(`http://localhost:${PORT}`, { waitUntil: 'domcontentloaded', timeout: NAV_MS });
    await carrierPage.waitForFunction(() => window.__circuit && window.__setCircuitData,
      { timeout: 60000 });
    await carrierPage.evaluate(() => window.__setCircuitData({ version: 1, parts: [], wires: [] }));
    await carrierPage.waitForFunction(() => window.__circuit?.parts?.length === 0,
      { timeout: 20000 });
    const canvas = await carrierPage.locator('[data-canvas]').boundingBox();
    if (!canvas) throw new Error('isolated carrier page has no canvas');
    await placeByLabel('Breadboard', canvas.x + canvas.width / 2,
      canvas.y + canvas.height / 2, carrierPage);
    for (const family of families) {
      await placeByLabel(family.label, canvas.x + canvas.width * family.xFrac,
        canvas.y + canvas.height * 0.10, carrierPage);
      const select = carrierPage.locator('[data-carrier-select]');
      await select.waitFor({ state: 'attached', timeout: 10000 });
      await select.selectOption(family.carrier);
      await carrierPage.waitForTimeout(100);
    }
  } catch (error) {
    setupError = `isolated carrier scene failed: ${String(error).split('\n')[0]}`;
  }
  for (const family of families) {
    let result = { ok: false, detail: 'scenario did not run' };
    try {
      if (setupError) throw new Error(setupError);
      const mountedFace = carrierPage.locator(
        `[data-part-face="${family.kind}"][data-carrier="${family.carrier}"]`).last();
      await mountedFace.click({ timeout: 20000 });
      await carrierPage.waitForTimeout(100);
      const from = await mountedFace.boundingBox();
      if (!from) throw new Error(`mounted ${family.kind} face has no screen box`);
      const pinOne = await mountedFace.locator('[data-carrier-pin="1"]').boundingBox();
      if (!pinOne) throw new Error(`mounted ${family.kind} exposes no carrier pin 1`);
      const target = await carrierPage.locator(`[data-hole="${family.targetHole}"]`).first().boundingBox();
      if (!target) throw new Error(`target hole ${family.targetHole} has no screen position`);
      // The gesture starts on the package body; the visible device pad gives
      // it a stable alignment landmark. It is NOT itself the 0.1-inch header
      // leg: the adapter's snapped leadMap below is the authority for which
      // breadboard holes the carrier header actually occupies.
      const to = {
        x: from.x + from.width / 2 + target.x + target.width / 2 - pinOne.x - pinOne.width / 2,
        y: from.y + from.height / 2 + target.y + target.height / 2 - pinOne.y - pinOne.height / 2,
      };
      await carrierPage.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await carrierPage.mouse.down();
      await carrierPage.mouse.move(to.x, to.y, { steps: 8 });
      await carrierPage.mouse.up();
      await carrierPage.waitForTimeout(250);

      const seated = await carrierPage.evaluate(({ kind, carrier }) => {
        const c = window.__circuit;
        const part = c?.parts?.find(q => q.kind === kind && q.carrier === carrier);
        if (!c || !part?.seat?.leadMap) return { err: `${kind} did not seat` };
        const entries = Object.entries(part.seat.leadMap);
        const bb = c.breadboards?.get(part.seat.boardId);
        if (!bb) return { err: `${kind} seat names no live breadboard` };
        const occupied = new Set(Object.values(part.seat.leadMap));
        const [terminal, headerHole] = entries[0] || [];
        const match = /^([a-j])(\d+)$/.exec(headerHole || '');
        if (!match) return { err: `${kind} header hole is not on a terminal strip` };
        const rows = match[1] <= 'e' ? ['a', 'b', 'c', 'd', 'e'] : ['f', 'g', 'h', 'i', 'j'];
        const tapHole = rows.map(row => `${row}${match[2]}`)
          .find(hole => !occupied.has(hole) && !bb.occupantOf(hole));
        if (!tapHole) return { err: `${kind} has no free peer on strip ${match[2]}` };
        return {
          partId: part.id, terminal, headerHole, tapHole,
          leadCount: entries.length, boardId: part.seat.boardId,
        };
      }, family);
      if (seated.err) throw new Error(seated.err);
      result = {
        ok: true,
        detail: `${family.kind} ${family.carrier} seated ${seated.leadCount} headers; `
          + `${seated.terminal} at ${seated.headerHole}`,
      };

      const tap = carrierPage.locator(`[data-hole="${seated.tapHole}"]`).first();
      const tapBox = await tap.boundingBox();
      if (!tapBox) throw new Error(`peer hole ${seated.tapHole} has no screen position`);
      await placeByLabel('+5V post', tapBox.x + tapBox.width / 2,
        tapBox.y + tapBox.height / 2, carrierPage);
      const shared = await carrierPage.evaluate(({ partId, terminal, boardId, tapHole }) => {
        const c = window.__circuit;
        const supply = c?.parts?.filter(q => q.kind === 'vcc'
          && q.seat?.boardId === boardId && q.seat?.leadMap?.vcc === tapHole).at(-1);
        if (!supply) return { ok: false, detail: `+5 V did not seat at ${tapHole}` };
        const net = c.resolvedNets.find(candidate => {
          const names = candidate.terminals.map(t => `${t.partId || t.part}:${t.terminal}`);
          return names.includes(`${partId}:${terminal}`) && names.includes(`${supply.id}:vcc`);
        });
        return net
          ? { ok: true, detail: `${partId}:${terminal} shares ${net.id || 'a net'} with ${supply.id}:vcc via ${tapHole}` }
          : { ok: false, detail: `${partId}:${terminal} and ${supply.id}:vcc did not share a resolved net` };
      }, { ...seated });
      conduction.push({ kind: family.kind, ...shared });
    } catch (error) {
      result = { ok: false, detail: String(error).split('\n')[0] };
      conduction.push({ kind: family.kind, ok: false, detail: result.detail });
    }
    verdict(family.scenario, result.ok, result.detail, result.detail);
  }
  const failed = conduction.filter(item => !item.ok);
  verdict('carrier-strip-conduction', failed.length === 0,
    conduction.map(item => `${item.kind}: ${item.detail}`).join('; '),
    failed.map(item => `${item.kind}: ${item.detail}`).join('; '));
  let assemblyStage = 'find Board view';
  try {
    let boardView = carrierPage.locator('[data-circuit-view-toggle] [aria-label="Board view"]').last();
    if (await boardView.count() === 0 || !await boardView.isVisible()) {
      assemblyStage = 'open compact toolbar';
      await carrierPage.getByRole('button', { name: 'More circuit controls' }).click({ timeout: 20000 });
      boardView = carrierPage.locator('[data-circuit-view-toggle] [aria-label="Board view"]').last();
    }
    assemblyStage = 'open Board view';
    await boardView.click({ timeout: 20000 });
    assemblyStage = 'wait for Board panel';
    await carrierPage.locator('[data-board-panel]').waitFor({ state: 'visible', timeout: 20000 });
    assemblyStage = 'open BOM';
    await carrierPage.locator('[data-board-bom]').click();
    const panel = carrierPage.locator('[data-board-bom-panel]');
    assemblyStage = 'wait for BOM';
    await panel.waitFor({ state: 'visible', timeout: 10000 });
    const text = (await panel.innerText()).replace(/\s+/g, ' ').trim();
    const legend = panel.locator('[data-carrier-assembly="lt1006"]');
    assemblyStage = 'download LT1006 legend';
    const [download] = await Promise.all([
      carrierPage.waitForEvent('download', { timeout: 20000 }),
      legend.click({ timeout: 20000 }),
    ]);
    const path = await download.path();
    const svg = path ? await readFile(path, 'utf8') : '';
    const ok = /SOIC-8 1\.27 mm → 2\.54 mm header · vendor-neutral/.test(text)
      && download.suggestedFilename() === 'lt1006-soic8-dip8-assembly.svg'
      && /data-pin="1" data-terminal="offset_1"/.test(svg)
      && /data-pin="8" data-terminal="iset"/.test(svg)
      && /TOP VIEW/.test(svg);
    verdict('carrier-assembly-download', ok,
      'Board BOM downloaded the LT1006 top-view 8-pin carrier legend with vendor-neutral pitch metadata',
      `carrier legend receipt incomplete: text="${text.slice(0, 160)}" file="${download.suggestedFilename()}" bytes=${svg.length}`);
  } catch (error) {
    fail('carrier-assembly-download', `${assemblyStage}: ${String(error).replace(/\n/g, ' | ').slice(0, 1200)}`);
  }
  let fabricationStage = 'close BOM';
  try {
    await carrierPage.locator('[data-board-bom]').click({ timeout: 10000 });
    fabricationStage = 'open export menu';
    await carrierPage.locator('[data-board-export]').click({ timeout: 10000 });
    fabricationStage = 'select EasyEDA board';
    await carrierPage.locator('[data-board-export-format="easyeda-pcb"]').click({ timeout: 10000 });
    const preview = carrierPage.locator('[data-fabrication-preflight]');
    await preview.waitFor({ state: 'visible', timeout: 10000 });
    const downloadButton = preview.locator('[data-fabrication-download]');
    const disabledBefore = await downloadButton.isDisabled();
    const checks = await preview.locator('[data-fabrication-check]').evaluateAll(nodes =>
      nodes.map(node => [node.getAttribute('data-fabrication-check'), node.getAttribute('data-check-ok')]));
    const disclosure = (await preview.innerText()).replace(/\s+/g, ' ').trim();
    fabricationStage = 'acknowledge exact board';
    await preview.locator('[data-fabrication-acknowledge]').check();
    const enabledAfter = await downloadButton.isEnabled();
    fabricationStage = 'download acknowledged board';
    let filename = ''; let exported = '';
    if (enabledAfter) {
      const [download] = await Promise.all([
        carrierPage.waitForEvent('download', { timeout: 20000 }),
        downloadButton.click({ timeout: 20000 }),
      ]);
      filename = download.suggestedFilename();
      const path = await download.path();
      exported = path ? await readFile(path, 'utf8') : '';
    }
    const ok = disabledBefore && enabledAfter
      && checks.every(([, value]) => value === 'true')
      && /Drills: \d+ round, \d+ slot\(s\)/.test(disclosure)
      && /Stackup: 2 copper layer\(s\) \(top, bottom\)/.test(disclosure)
      && /bw-circuit-ui\/fabrication-preflight-v1/.test(disclosure)
      && filename === 'board.easyeda.json'
      && JSON.parse(exported).docType === '3';
    verdict('fabrication-preflight-download', ok,
      'Board export stayed disabled until acknowledgement, disclosed readiness, then downloaded the real EasyEDA board',
      `preflight receipt incomplete: disabled=${disabledBefore} enabled=${enabledAfter} checks=${JSON.stringify(checks)} file=${filename} disclosure="${disclosure.slice(0, 300)}"`);
  } catch (error) {
    fail('fabrication-preflight-download', `${fabricationStage}: ${String(error).replace(/\n/g, ' | ').slice(0, 1200)}`);
  }
  await carrierPage.close();
}

// The membrane stays separate from its explicitly seated ribbon/header adapter.
{
  const keypadPage = await browser.newPage({viewport: {width: 1400, height: 900}});
  keypadPage.on('pageerror', error => errors.push(`keypad carrier page: ${String(error)}`));
  try {
    pass('carrier-keypad-ribbon', await verifyKeypadCarrier(keypadPage, `http://localhost:${PORT}`));
  } catch (error) {
    fail('carrier-keypad-ribbon', String(error).replace(/\n/g, ' | ').slice(0, 1200));
  } finally {
    await keypadPage.close();
  }
}

// 3c. A part placed ON the breadboard SEATS: model ground truth (the part
//     holds a seat whose terminals are lattice holes) plus a pixel sanity
//     check that its dots sit on drawn holes.
{
  const bbRect = await page.evaluate(() => {
    const r = [...document.querySelectorAll('svg rect')].find(el => el.getAttribute('fill') === '#e8e4d8');
    if (!r) return null;
    const b = r.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height * 0.30 };
  });
  if (!bbRect) { fail('seat-part', 'no breadboard on canvas for the seating scenario'); }
  else {
    const rEl = page.getByText('Resistor 1kΩ', { exact: false }).first();
    await rEl.scrollIntoViewIfNeeded();
    await rEl.click();
    await page.waitForTimeout(120);
    await page.mouse.move(bbRect.x, bbRect.y, { steps: 4 });
    await page.mouse.click(bbRect.x, bbRect.y);
    await page.waitForTimeout(300);
    const seat = await page.evaluate(() => {
      const c = window.__circuit;
      if (!c) return { err: 'no __circuit' };
      const seated = c.parts.filter(p => p.seat);
      if (seated.length === 0) return { err: 'nothing seated', kinds: c.parts.map(p => p.kind) };
      const p = seated[seated.length - 1];
      return { kind: p.kind, boardId: p.seat.boardId, leadMap: p.seat.leadMap };
    });
    if (seat.err) { fail('seat-part', `seating: ${seat.err}`); }
    else {
      const holes = Object.values(seat.leadMap);
      const onLattice = holes.every(h => /^[a-j][0-9]+$/.test(h));
      verdict('seat-part', onLattice,
        `seated ${seat.kind}: legs in holes ${holes.join(', ')}`,
        `leadMap not on terminal rows: ${holes.join(', ')}`);
    }
  }
}

// 3d. Hole-to-hole jumper: press a free hole, drag, release on another —
//     a colored jumper arc appears.
{
  const rect = await page.evaluate(() => {
    const r = [...document.querySelectorAll('svg rect')].find(el => el.getAttribute('fill') === '#e8e4d8');
    if (!r) return null;
    const b = r.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  if (!rect) { fail('jumper-holes', 'no breadboard for the jumper scenario'); }
  else {
    let made = false;
    for (const fy of [0.62, 0.66, 0.70]) {   // hunt a bottom-block row
      const y = rect.y + rect.h * fy;
      await page.mouse.move(rect.x + rect.w * 0.30, y);
      await page.mouse.down();
      await page.mouse.move(rect.x + rect.w * 0.60, y, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(200);
      if (await page.locator('[data-jumper]').count() > 0) { made = true; break; }
    }
    verdict('jumper-holes', made,
      'hole-to-hole drag created a jumper wire',
      'jumper gesture produced no wire');
  }
}

// 4. Trackpad two-finger scroll must PAN the canvas (viewBox moves).
{
  // BY NAME. `[data-canvas] svg` matches five elements on this page and the
  // FIRST in document order is the fit-to-parts button's 18x18 icon, whose
  // viewBox is the constant "0 0 24 24". Reading that constant before and
  // after a wheel event and finding it unchanged is not evidence that the
  // wheel failed to pan — it is evidence that nothing was measured. The
  // camera svg carries `data-canvas-svg`; if that hook is gone this scenario
  // FAILS rather than quietly measuring an ornament again.
  const canvas = page.locator('[data-canvas] svg[data-canvas-svg]');
  if (await canvas.count() !== 1) {
    failAll(['wheel-pan', 'wheel-no-zoom'],
      `no unique [data-canvas-svg] camera to measure (found ${await canvas.count()}) — the hook BoardCanvas.jsx names was removed or duplicated`);
  } else {
    const vbBefore = await canvas.getAttribute('viewBox');
    const cb = await page.locator('[data-canvas]').boundingBox();
    await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
    await page.mouse.wheel(80, 60); // plain wheel: pan, not zoom
    await page.waitForTimeout(250);
    const vbAfter = await canvas.getAttribute('viewBox');
    verdict('wheel-pan', vbBefore !== vbAfter,
      `two-finger scroll pans the canvas (${vbBefore.split(' ').slice(0, 2).map(n => (+n).toFixed(0)).join(',')} → ${vbAfter.split(' ').slice(0, 2).map(n => (+n).toFixed(0)).join(',')})`,
      `wheel did not pan the canvas (viewBox stayed ${vbBefore})`);
    // And the zoom (width term of the viewBox) must NOT have changed.
    const w0 = Number(vbBefore.split(' ')[2]);
    const w1 = Number(vbAfter.split(' ')[2]);
    verdict('wheel-no-zoom', Math.abs(w0 - w1) < 1e-6,
      'plain wheel did not zoom',
      `plain wheel changed zoom: ${w0} → ${w1}`);
  }
}

// 5. Oscilloscope panel: open the instruments column, toggle scope
//    visibility, add a channel on a real net.
{
  // The instruments column is collapsed until asked for. Opening it is a
  // scenario in its own right — it is the only route a user has to the
  // scope, the meter, the sweep and the simulation transport, and when it
  // silently failed to open, FOUR later scenarios reported their controls
  // "unclickable" and named the wrong cause.
  const opened = await openInstruments();
  verdict('instruments-expand', opened,
    'collapsed instruments column expands by its own labelled control',
    'no way to open the instruments column (Expand instruments panel button missing or inert)');

  // The "▣ Scope" button in the instruments column shows/hides the panel.
  //
  // By ROLE, not by text. `getByText('Scope').first()` matches every element
  // whose text CONTAINS "Scope" — including the button's ancestors, which come
  // first in document order. …and only when the panel is CLOSED: the toggle
  // remembers itself in localStorage, so after a reload the panel is already
  // shown and an unconditional click would hide it.
  const panelSel = '[data-scope-panel], [data-scope-module]';
  const showScope = async () => {
    if (await page.locator(panelSel).count()) return;
    const btn = page.getByRole('button', { name: SCOPE_TOGGLE }).first();
    if (await btn.count() === 0) return;
    try { await btn.click({ timeout: 20000 }); } catch { /* reported below */ }
    // Readiness is a CONDITION, not a sleep.
    await page.locator(panelSel).first()
      .waitFor({ state: 'attached', timeout: 20000 }).catch(() => { /* reported below */ });
  };
  await showScope();
  const panel = page.locator(panelSel);
  if (await panel.count() === 0) {
    failAll(['scope-panel', 'scope-channel'], 'no scope panel in the sidebar');
  } else {
    pass('scope-panel', 'scope panel opens from the instruments column');
    const sel = panel.locator('select').last();
    const opts = await sel.locator('option').allTextContents();
    if (opts.length < 2) { fail('scope-channel', `scope net picker offers no nets (${opts.length} options)`); }
    else {
      await sel.selectOption({ index: 1 });
      const addBtn = panel.getByText('+ channel', { exact: false });
      if (await addBtn.count()) await addBtn.click();
      await page.waitForTimeout(400);
      const canvases = await panel.locator('canvas').count();
      verdict('scope-channel', canvases === 1,
        `scope channel attached; capture canvas live (${opts.length} nets offered)`,
        `scope canvas did not appear (${canvases} canvases)`);
    }
  }
}

// 6. Function generator end to end: place FG + resistor, wire the loop,
//    SIMULATE, scope the net — the envelope must actually move.
{
  // Fresh page: this scenario is an end-to-end circuit of its own, and the
  // accumulated clutter of earlier scenarios only obscures its failures.
  if (!await reloadOrFailRest()) await rollCall();
  if (!await readyOrFailRest(() => window.__circuit && window.__circuit.parts.length > 0,
    60000, 'the circuit never remounted after the reload')) await rollCall();
  await page.waitForTimeout(800);
  // A reload closes the instruments column again (React state, not storage).
  await openInstruments();
  const canvasBox2 = await page.locator('[data-canvas]').boundingBox();
  const dropAt = async (label, x, y) => {
    const el = page.getByText(label, { exact: false }).first();
    try {
      await el.scrollIntoViewIfNeeded({ timeout: 10000 });
    } catch {
      await page.screenshot({ path: '/tmp/gate-fail.png' });
      console.log('DBG body:', (await page.locator('body').innerText()).slice(0, 200));
      console.log('DBG pageerrors:', errors.join(' || ').slice(0, 600));
      throw new Error(`palette item not reachable: ${label}`);
    }
    await el.click({ timeout: 20000 });
    await page.waitForTimeout(120);
    await page.mouse.move(x, y, { steps: 4 });
    await page.mouse.click(x, y);
    await page.waitForTimeout(150);
  };
  const fx = canvasBox2.x + canvasBox2.width * 0.25;
  const fy = canvasBox2.y + canvasBox2.height * 0.75;
  try {
    await dropAt('Function Gen', fx, fy);
    await dropAt('Resistor 1kΩ', fx + 140, fy);
    const dots = await page.evaluate(() => {
      return [...document.querySelectorAll('svg circle')]
        .filter(el => el.getAttribute('stroke') === '#e74c3c' && el.getAttribute('r') === '8')
        .map(el => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    });
    // FG dots stack vertically at ~fx; resistor dots sit horizontally at fy.
    const near = (px, py) => dots.slice().sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py))[0];
    // Locate the placed instruments from their rendered boxes — auto-fit may
    // have moved the view since placement.
    const fgBox = await page.locator('div').filter({ hasText: /^.*1000 Hz.*$/ }).last().boundingBox();
    const rBox = await page.locator('wokwi-resistor').last().boundingBox();
    const nearBox = (bx, px, py) => near(bx.x + bx.width / 2 + px, bx.y + bx.height / 2 + py);
    const fgTop = nearBox(fgBox, -24, 32), fgBot = nearBox(fgBox, 24, 32);
    const rA = nearBox(rBox, -34, 0), rB = nearBox(rBox, 34, 0);
    const dragWire = async (a, b) => {
      await page.mouse.move(a.x, a.y); await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
      await page.waitForTimeout(150);
    };
    await dragWire(fgTop, rA);
    await dragWire(fgBot, rB);
    await pressOrFail(page.getByRole('radio', { name: /Sim/i }).first(), 'fg-waveform', 'Sim toggle unreachable');
    await page.waitForTimeout(300);
    // Show scope panel if hidden (the toggle keeps it behind a button)
    if (await page.locator('[data-scope-panel], [data-scope-module]').count() === 0) {
      const scopeShowBtn = page.getByRole('button', { name: SCOPE_TOGGLE }).first();
      if (await scopeShowBtn.count()) {
        try { await scopeShowBtn.click({ timeout: 20000 }); } catch { /* reported below */ }
        await page.locator('[data-scope-panel], [data-scope-module]').first()
          .waitFor({ state: 'attached', timeout: 20000 }).catch(() => { /* reported below */ });
      }
    }
    const scope = page.locator('[data-scope-panel], [data-scope-module]');
    const sel = scope.locator('select').last();
    const optCount = await sel.count() ? await sel.locator('option').count() : 0;
    if (optCount < 2) { fail('fg-waveform', `FG circuit produced no nets to scope (${optCount} options)`); }
    else {
      // Scope the net the FG wiring just created: the LAST engine wire-net.
      const values = await sel.locator('option').evaluateAll(os => os.map(o => o.value));
      const wireNets = values.filter(v => v.startsWith('net_'));
      await sel.selectOption(wireNets.length ? wireNets[wireNets.length - 1] : { index: optCount - 1 });
      await pressOrFail(scope.getByText('+ channel'), 'fg-waveform', 'scope + channel unreachable');
      await page.waitForTimeout(1500); // ~30 sim ticks of 50 ms
      const spread = await page.evaluate(() => {
        const cv = document.querySelector('[data-scope-panel] canvas');
        if (!cv) return -1;
        const g = cv.getContext('2d');
        const img = g.getImageData(0, 0, cv.width, cv.height).data;
        let minY = 1e9, maxY = -1;
        for (let y = 0; y < cv.height; y++) {
          for (let x = 0; x < cv.width; x++) {
            const i = (y * cv.width + x) * 4;
            // The channel trace is green-dominant over the dark background.
            const isTrace = (img[i + 1] > 120 && img[i + 1] > img[i] + 40)
              || (img[i + 2] > 120 && img[i + 2] > img[i] + 40);
            if (isTrace) {
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        return maxY - minY;
      });
      if (!reported.has('fg-waveform')) {
        verdict('fg-waveform', spread > 25,
          `function generator waveform on the scope (spread ${spread}px)`,
          `scope trace flat or absent (spread ${spread}px)`);
      }
    }
  } catch (e) {
    if (!reported.has('fg-waveform')) fail('fg-waveform', `FG bench could not be built: ${String(e).split('\n')[0]}`);
  }
}

// 6b. Own-board transport requires an explicit analog fixture. The earlier
// carrier/FG bench retains an MCU whose debugger may own and pause its board;
// its disabled analog controls cannot establish this separate clock contract.
try {
  const fixture = {parts: [
    {id: 'transport-v', kind: 'vsource', x: 100, y: 100, params: {volts: 1}},
    {id: 'transport-r', kind: 'resistor', x: 250, y: 100, params: {ohms: 1000}},
    {id: 'transport-g', kind: 'gnd', x: 100, y: 230, params: {}},
  ], nets: [
    {id: 'signal', terminals: [{part: 'transport-v', terminal: 'pos'}, {part: 'transport-r', terminal: 'a'}]},
    {id: 'ground', terminals: [{part: 'transport-v', terminal: 'neg'}, {part: 'transport-r', terminal: 'b'}, {part: 'transport-g', terminal: 'gnd'}]},
  ]};
  if (!await page.getByRole('button', {name: /^Open…$/}).isVisible()) {
    await page.getByRole('button', {name: 'More circuit controls', exact: true}).click();
  }
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', {name: /^Open…$/}).click();
  await (await choosing).setFiles({name: 'own-clock-transport.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(fixture))});
  await page.waitForFunction(() => window.__circuit.parts.length === 3
    && window.__circuit.parts.some(p => p.id === 'transport-v'));
  await page.getByRole('radio', {name: /Build/i}).first().click();
  await page.getByRole('radio', {name: /Sim/i}).first().click();
  await openInstruments();
  const resume = transportBtn(/Resume simulation/i);
  if (await resume.isVisible()) {
    const starting = await aimedPress(resume);
    if (!starting.ok) throw new Error(`own-clock fixture did not start: ${starting.why}`);
  }
  await page.getByText('SIMULATING — circuit', {exact: true}).waitFor();
  const t = async () => await page.evaluate(() => String(window.__board?.getTime?.() ?? 'none'));
  await openInstruments();
  const pauseRes = await aimedPress(transportBtn(/Pause simulation/i));
  await page.waitForTimeout(300);
  const t1 = await t();
  await page.waitForTimeout(400);
  const t2 = await t();
  if (pauseRes.ok) {
    verdict('transport-pause', t1 === t2 && t1 !== 'none',
      `pause freezes board time (${t1} ns held)`,
      `pause leaked time: ${t1} -> ${t2}`);
  } else fail('transport-pause', `pause button unreachable: ${pauseRes.why}`);

  let stepRes = { ok: false, why: 'not attempted — the simulation never paused' };
  if (pauseRes.ok) stepRes = await aimedPress(transportBtn(/Step one tick|Advance one 50/i));
  await page.waitForTimeout(250);
  const t3 = await t();
  if (stepRes.ok) {
    const advanced = (t3 !== 'none' && t2 !== 'none') ? BigInt(t3) - BigInt(t2) : -1n;
    verdict('transport-step', advanced === 50000000n,
      'step advances exactly one 50 ms tick',
      `step advanced ${advanced} ns, expected 50000000`);
  } else fail('transport-step', `step button unreachable: ${stepRes.why}`);

  let resumeRes = { ok: false, why: 'not attempted — the simulation never paused' };
  if (pauseRes.ok) resumeRes = await aimedPress(transportBtn(/Resume simulation/i));
  await page.waitForTimeout(500);
  const t4 = await t();
  if (resumeRes.ok) {
    verdict('transport-resume', t4 !== 'none' && t3 !== 'none' && BigInt(t4) > BigInt(t3),
      'resume: time flows again',
      `resume did not restart the clock (${t3} -> ${t4})`);
  } else fail('transport-resume', `resume button unreachable: ${resumeRes.why}`);

} catch (error) {
  failAll(['transport-pause', 'transport-step', 'transport-resume'],
    `explicit own-clock fixture: ${String(error).split('\n')[0]}`);
}

// 7. Schematic projection: toggle it on — standard symbols render beside
//    the canvas, one per electrical part, and the canvas stays interactive.
{
  const ok = await pressOrFail(page.getByRole('radio', { name: /Schematic/i }).first(),
    'schematic-render', 'Schematic toggle unreachable');
  if (ok) {
    await page.waitForTimeout(500);
    const symCount = await page.evaluate(() =>
      document.querySelectorAll('[data-schematic] g > text').length);
    verdict('schematic-render', symCount >= 3,
      `schematic beside the canvas (${symCount} symbols)`,
      `schematic did not render (symbols=${symCount})`);
  }
}

// 7b. X0.4 — the schematic as a DOCUMENT. The panel drew a complete schematic
//     and offered no way to keep one. "Save SVG" must produce a real file:
//     non-empty, parseable as SVG by an SVG parser (not by a regex), and
//     carrying the SAME NUMBER OF SYMBOLS the panel is showing. That last
//     check is the one that matters — a well-formed SVG with nothing in it
//     would pass every other test here, and an SVG of the CAMERA'S VIEW would
//     pass all of them but this one whenever the drawing is larger than the
//     viewport.
{
  const btn = page.locator('[data-testid=bw-schematic-save-svg]');
  if (await btn.count() === 0) {
    fail('schematic-svg-save', 'the schematic panel offers no Save SVG control');
  } else {
    const onScreen = await page.evaluate(() =>
      document.querySelectorAll('[data-schematic] > g[transform^="translate("]').length);
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30000 }).catch(e => ({ err: String(e).split('\n')[0] })),
      btn.first().click({ timeout: 20000 }).catch(e => { errors.push(`save-svg click: ${e}`); }),
    ]);
    if (!download || download.err) {
      fail('schematic-svg-save', `clicking Save SVG produced no download (${download?.err ?? 'no event'})`);
    } else {
      const name = download.suggestedFilename();
      const file = await download.path();
      const text = file ? await readFile(file, 'utf8') : '';
      // Parsed by the browser's own SVG parser: "it looks like XML" is not
      // the claim, "a viewer can open it" is.
      const parsed = await page.evaluate((svgText) => {
        const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
        const bad = doc.querySelector('parsererror');
        return {
          error: bad ? bad.textContent.replace(/\s+/g, ' ').slice(0, 120) : null,
          root: doc.documentElement.nodeName,
          ns: doc.documentElement.namespaceURI,
          symbols: doc.querySelectorAll('svg > g[transform^="translate("]').length,
          texts: doc.querySelectorAll('text').length,
          // A file that needs the app's CSS is a file that opens blank.
          styled: doc.querySelectorAll('[class], style, script, image').length,
        };
      }, text);
      const ok = text.length > 500 && !parsed.error
        && parsed.root === 'svg' && parsed.ns === 'http://www.w3.org/2000/svg'
        && parsed.styled === 0 && parsed.texts > 0
        && onScreen > 0 && parsed.symbols === onScreen;
      verdict('schematic-svg-save', ok,
        `Save SVG wrote ${name} — ${text.length} bytes, ${parsed.symbols} symbols `
          + `(panel shows ${onScreen}), ${parsed.texts} labels, no CSS dependency`,
        `Save SVG produced an unusable file: ${text.length} bytes, root <${parsed.root}> `
          + `ns=${parsed.ns}, symbols=${parsed.symbols} vs ${onScreen} on screen, `
          + `texts=${parsed.texts}, css-dependent nodes=${parsed.styled}`
          + (parsed.error ? `, parse error: ${parsed.error}` : ''));
    }
  }
}

// 8. Pure-circuit Sim: the no-declarations starter must SIMULATE without
//    crashing (the tap-wire/no-MCU landing is production's first screen).
{
  // This is a first-open starter, independent of the transport file opened
  // above. A returning user must recover that file; do not erase its storage
  // or mistake its persistence for the starter fixture.
  await newStarterSession();
  if (!await gotoOrFailRest(`http://localhost:${PORT}/?nopins=1`)) await rollCall();
  if (!await readyOrFailRest(() => window.__circuit && window.__circuit.parts.length > 0,
    60000, 'the no-MCU starter never mounted')) await rollCall();
  await page.waitForTimeout(400);
  const ok = await pressOrFail(page.getByRole('radio', { name: /Sim/i }).first(),
    'nomcu-sim', 'Sim toggle unreachable');
  if (ok) {
    await page.waitForTimeout(700);
    const mode = await page.evaluate(() => document.querySelector('[data-sim-mode]')?.getAttribute('data-sim-mode'));
    const kinds = await page.evaluate(() => window.__circuit.parts.map(p => p.kind).sort());
    const isStarter = JSON.stringify(kinds) === JSON.stringify(['breadboard','led','resistor','vsource']);
    verdict('nomcu-sim', mode === 'simulate' && isStarter,
      'no-MCU starter enters Sim without crashing',
      `Sim on the pure starter: mode=${mode ?? 'DESIGNER UNMOUNTED'}, parts=${kinds.join(',')}`);
  }
  const t1 = await page.evaluate(() => String(window.__board?.getTime?.() ?? 'none'));
  await page.waitForTimeout(600);
  const t2 = await page.evaluate(() => String(window.__board?.getTime?.() ?? 'none'));
  verdict('nomcu-clock', t1 !== 'none' && t2 !== 'none' && BigInt(t2) > BigInt(t1),
    'pure-circuit clock flows',
    `pure-circuit clock frozen (${t1} -> ${t2})`);
}

// 9. Body beats hole: dragging a SEATED part's body must MOVE the part —
// never start a jumper wire from a free hole hiding under the body. This
// was the potentiometer complaint: selected, dragged, and wires appeared.
{
  await newStarterSession();
  if (!await gotoOrFailRest(`http://localhost:${PORT}`)) await rollCall();
  if (!await readyOrFailRest(() => window.__circuit && window.__circuit.parts.length > 0
    && document.querySelector('wokwi-led'), 60000, 'the demo circuit never remounted')) await rollCall();
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => {
    const led = window.__circuit.parts.find(q => q.kind === 'led' && q.seat);
    return led ? { id: led.id, x: led.x, y: led.y, wires: window.__circuit.wires.length,
      jumpers: window.__circuit.holeWires().length } : null;
  });
  if (!before) failAll(['seated-no-wires', 'seated-moves'], 'no seated part to drag in the body-beats-hole scenario');
  else {
    const ledBox = await page.locator('wokwi-led').first().boundingBox();
    const toScreen = { x: ledBox.x + ledBox.width / 2, y: ledBox.y + ledBox.height / 2 };
    await page.mouse.move(toScreen.x, toScreen.y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) { await page.mouse.move(toScreen.x + i * 15, toScreen.y + 40); await page.waitForTimeout(15); }
    await page.mouse.up();
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => ({
      wires: window.__circuit.wires.length,
      jumpers: window.__circuit.holeWires().length,
      x: window.__circuit.parts.find(q => q.kind === 'led')?.x,
    }));
    verdict('seated-no-wires', after.wires === before.wires && after.jumpers === before.jumpers,
      'seated body drag draws no wires',
      `seated body drag created wires: ${before.wires}->${after.wires} jumpers ${before.jumpers}->${after.jumpers}`);
    verdict('seated-moves', Math.abs(after.x - before.x) > 40,
      'seated body drag MOVES the part',
      `seated part did not move (dx=${Math.abs(after.x - before.x)})`);
  }
}

// 10. Pin chooser: a wire released on the chip BODY opens the named pin
// dialog, and choosing completes the wire — buttons must receive their
// clicks through the canvas pointer machine (they once silently did not).
{
  if (!await gotoOrFailRest(`http://localhost:${PORT}`)) await rollCall();
  if (!await readyOrFailRest(() => window.__circuit && window.__circuit.parts.some(q => q.kind === 'mcu'),
    60000, 'the demo board never brought up its mcu')) await rollCall();
  await page.waitForTimeout(400);
  // world -> screen through the canvas's OWN world layer, found BY NAME.
  // The old form — "the first div whose inline transform contains scale(" —
  // silently started matching a palette thumbnail, so this gesture was drawn
  // inside the parts palette at x~135 while the canvas begins at x~214: no
  // wire, no dialog, and a scenario reporting that the pin chooser was
  // broken when nothing had ever been dragged onto the chip.
  const layer = page.locator('[data-wokwi-layer]');
  if (await layer.count() !== 1) {
    failAll(['pin-chooser-opens', 'pin-chooser-wires'],
      `no unique [data-wokwi-layer] world layer to aim through (found ${await layer.count()}) — the hook BoardCanvas.jsx names was removed or duplicated`);
  } else {
    // The wire has to START on a hole that is actually there and actually
    // free. The old aim was arithmetic — `bb.x - (62*14)/2 + 19*14`, a column
    // count and a pitch and a row offset written down once and never checked
    // against the board being drawn. A full-size breadboard has 63 columns,
    // so that expression is half a pitch out and the press landed between
    // holes: no wire ever started, nothing was ever released on the chip, and
    // the scenario reported the pin chooser broken.
    //
    // Two sources of truth, each used for what it knows. The MODEL
    // (`__circuit.breadboards.get(id).occupantOf(hole)`) says which holes a
    // leg or jumper already owns — asking the DOM that question fails,
    // because the canvas hit-tests pointers in WORLD space and the element
    // under the cursor is the one big svg, never the hole circle. The DOM
    // (`[data-hole]`, which every hole carries) says where that hole is on
    // screen, which no amount of arithmetic can get wrong.
    const aim = await page.evaluate(() => {
      const c = window.__circuit;
      const mcu = c.parts.find(q => q.kind === 'mcu');
      if (!mcu) return { err: 'no mcu on the demo board' };
      const bbPart = c.parts.find(q => q.kind === 'breadboard');
      const bb = bbPart && c.breadboards ? c.breadboards.get(bbPart.id) : null;
      if (!bb) return { err: 'no breadboard model on the demo board' };
      const el = document.querySelector('[data-wokwi-layer]');
      const pr = el.parentElement.getBoundingClientRect();
      const holes = [...document.querySelectorAll('[data-hole]')];
      const holeAt = new Map();
      for (const h of holes) {
        const r = h.getBoundingClientRect();
        holeAt.set(h.getAttribute('data-hole'), { x: r.x + r.width / 2, y: r.y + r.height / 2 });
      }
      // WHERE THE CHIP IS, measured — not `mcu.x, mcu.y` through a matrix.
      // A seated chip stands in named holes; averaging the screen positions
      // of the holes its own leadMap names puts the release point in the DIP
      // channel, dead centre of the body, wherever the camera happens to be.
      const legs = mcu.seat && mcu.seat.leadMap ? Object.values(mcu.seat.leadMap) : [];
      const legPts = legs.map(h => holeAt.get(h)).filter(Boolean);
      if (legPts.length < 2) return { err: `the mcu is not seated in nameable holes (${legs.length} legs, ${legPts.length} located)` };
      const chip = { x: legPts.reduce((s, p) => s + p.x, 0) / legPts.length,
        y: legPts.reduce((s, p) => s + p.y, 0) / legPts.length };
      // BODY BEATS HOLE (scenario 9 is the law): a press on a hole under a
      // seated part's BODY drags that part instead of starting a wire. So the
      // start hole must sit outside every seated part's leg box, measured in
      // the same screen pixels, plus a margin.
      const boxes = [];
      for (const p of c.parts) {
        if (!p.seat || !p.seat.leadMap) continue;
        const pts = Object.values(p.seat.leadMap).map(h => holeAt.get(h)).filter(Boolean);
        if (!pts.length) continue;
        boxes.push({ id: p.id,
          x0: Math.min(...pts.map(q => q.x)), x1: Math.max(...pts.map(q => q.x)),
          y0: Math.min(...pts.map(q => q.y)), y1: Math.max(...pts.map(q => q.y)) });
      }
      const M = 34; // margin: a seated body overhangs the holes it stands in
      const clearOfBodies = (x, y) => boxes.every(b => x < b.x0 - M || x > b.x1 + M || y < b.y0 - M || y > b.y1 + M);
      let occupied = 0, offscreen = 0, tooClose = 0, underABody = 0;
      const free = [];
      for (const h of holes) {
        const id = h.getAttribute('data-hole');
        if (!/^[a-j]\d+$/.test(id)) continue;          // terminal rows only, not the rails
        if (bb.occupantOf(id)) { occupied++; continue; }
        const { x, y } = holeAt.get(id);
        if (x < pr.x + 6 || x > pr.x + pr.width - 6 || y < pr.y + 6 || y > pr.y + pr.height - 6) { offscreen++; continue; }
        if (!clearOfBodies(x, y)) { underABody++; continue; }
        const d = Math.hypot(x - chip.x, y - chip.y);
        if (d < 60) { tooClose++; continue; }          // far enough to be a real drag
        free.push({ id, x, y, d });
      }
      free.sort((a, b) => a.d - b.d);                  // the shortest honest drag
      const over = document.elementFromPoint(chip.x, chip.y);
      return { chip, free: free.slice(0, 3), holes: holes.length, occupied, offscreen, tooClose, underABody,
        spans: boxes.map(b => `${b.id}:${b.x0.toFixed(0)}-${b.x1.toFixed(0)}x${b.y0.toFixed(0)}-${b.y1.toFixed(0)}`).join(' '),
        legs: legs.length,
        chipCovered: over ? over.tagName : 'nothing' };
    });
    if (aim.err || !aim.free || aim.free.length === 0) {
      failAll(['pin-chooser-opens', 'pin-chooser-wires'],
        `no free breadboard hole to start the tap wire from (${aim.err
          ?? `${aim.holes} holes drawn, ${aim.occupied} occupied, ${aim.underABody} under a seated body `
             + `(columns ${aim.spans}), ${aim.offscreen} off-canvas, ${aim.tooClose} too close to the chip`})`);
    } else {
      const from = aim.free[0];
      const to = aim.chip;
      const snap = async () => await page.evaluate(() => {
        const c = window.__circuit;
        const m = c.parts.find(q => q.kind === 'mcu');
        return { wires: c.wires.length, jumpers: c.holeWires().length, mcuX: m?.x, mcuY: m?.y };
      });
      const beforeDrag = await snap();
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
      await page.mouse.move(to.x, to.y, { steps: 4 }); await page.mouse.up();
      await page.waitForTimeout(700);
      const open = await page.getByText('Which pin of', { exact: false }).count();
      const afterDrag = await snap();
      // What the gesture DID, when it did not do this. A drag that made a
      // jumper released on another hole; one that made a wire found a
      // terminal; one that moved the chip pressed on its body. Each of those
      // is a different wrong aim, and naming which saves the next reader a
      // round trip.
      const did = afterDrag.jumpers > beforeDrag.jumpers ? 'made a JUMPER (released on another hole)'
        : afterDrag.wires > beforeDrag.wires ? 'made a WIRE directly (released on a terminal, not the body)'
        : (Math.abs(afterDrag.mcuX - beforeDrag.mcuX) > 4 || Math.abs(afterDrag.mcuY - beforeDrag.mcuY) > 4)
          ? `MOVED THE CHIP (${beforeDrag.mcuX},${beforeDrag.mcuY} → ${afterDrag.mcuX},${afterDrag.mcuY}) — the press was on its body`
          : 'nothing at all';
      verdict('pin-chooser-opens', !!open,
        `pin chooser opens on chip-body release (hole ${from.id} → chip)`,
        `pin chooser did not open: the drag ${did}. Hole ${from.id} at ${from.x.toFixed(0)},${from.y.toFixed(0)} → chip at `
          + `${to.x.toFixed(0)},${to.y.toFixed(0)} (covered by ${aim.chipCovered}); chip legs ${aim.legs}, seat boxes ${aim.spans}`);
      if (open) {
        await clickOrFail(page.locator('button', { hasText: 'P1.5' }).first(), 'pin-chooser-wires', 'P1.5 button unclickable', { timeout: 10000 });
        await page.waitForTimeout(400);
        if (!reported.has('pin-chooser-wires')) {
          const wired = await page.evaluate(() => {
            const m = window.__circuit.parts.find(q => q.kind === 'mcu');
            return window.__circuit.wires.some(w =>
              (w.from.part === m.id && w.from.terminal === 'P1.5') || (w.to.part === m.id && w.to.terminal === 'P1.5'));
          });
          verdict('pin-chooser-wires', wired,
            'chosen pin completes the tap wire',
            'chooser click produced no wire');
        }
      } else {
        fail('pin-chooser-wires', 'chosen pin completes the tap wire: not attempted (the chooser never opened)');
      }
    }
  }
}

// 11. Selectors panel collapse/expand (left sidebar)
// The UI collapses the entire selectors column via the ‹ toggle button.
{
  const toggle = page.locator('[data-selectors-toggle]');
  if (await toggle.count()) {
    // Measure expanded state
    const rail = page.locator('[data-selectors-rail]');
    const beforeBox = await rail.boundingBox();
    const beforeW = beforeBox?.width ?? 0;
    // Click collapse
    await toggle.click();
    await page.waitForTimeout(250);
    const afterBox = await rail.boundingBox();
    const afterW = afterBox?.width ?? 999;
    verdict('selectors-collapse', afterW < 30,
      `selectors collapse: ${Math.round(afterW)}px < 30px`,
      `selectors collapsed to ${Math.round(afterW)}px, expected < 30px`);
    // Click expand — should restore
    await toggle.click();
    await page.waitForTimeout(250);
    const restoredBox = await rail.boundingBox();
    const restoredW = restoredBox?.width ?? 0;
    const drift = Math.abs(restoredW - beforeW);
    verdict('selectors-restore', drift < 20,
      `selectors expand restores width (drift ${Math.round(drift)}px)`,
      `selectors restore drifted ${Math.round(drift)}px from ${Math.round(beforeW)}px`);
  } else {
    // Not "skipped": the toggle is part of the UI this gate describes. If it
    // is gone, say so as a failure rather than passing two empty lines.
    failAll(['selectors-collapse', 'selectors-restore'],
      'no [data-selectors-toggle] in the DOM — the collapsible selectors column is gone');
  }
}

// ── 12–15. The instruments (D21, D31, D24, X2.6) ─────────────────────────
// One bench for all four: a 1 kHz function generator across a resistor, in
// Sim. Built fresh, because these scenarios are about READINGS and the
// accumulated clutter of eleven earlier scenarios only obscures them.
const INSTRUMENT_IDS = ['meter-board-intact', 'scope-vdiv-per-channel', 'spectrum-answers', 'spectrum-peak',
  'sweep-progress', 'sweep-canvas-live'];
try {
  if (!await reloadOrFailRest()) await rollCall();
  if (!await readyOrFailRest(() => window.__circuit && window.__circuit.parts.length > 0,
    60000, 'the instrument bench never remounted')) await rollCall();
  await page.waitForTimeout(800);
  await openInstruments();
  const cb3 = await page.locator('[data-canvas]').boundingBox();
  const place = async (label, x, y) => {
    const el = page.getByText(label, { exact: false }).first();
    // A palette that is still re-rendering never becomes "stable", and on a
    // loaded box that is a timeout for a scroll the click would have done
    // anyway. Not fatal, and never silently skipped — the placement that
    // follows either works or the scenario below says what it could not find.
    try { await el.scrollIntoViewIfNeeded({ timeout: 10000 }); } catch { /* click scrolls too */ }
    await el.click({ timeout: 20000 });
    await page.waitForTimeout(200);
    await page.mouse.move(x, y, { steps: 4 });
    await page.mouse.click(x, y);
    await page.waitForTimeout(250);
  };
  const gx = cb3.x + cb3.width * 0.25, gy = cb3.y + cb3.height * 0.75;
  await place('Function Gen', gx, gy);
  await place('Resistor 1kΩ', gx + 140, gy);
  const freeDots = async () => await page.evaluate(() => [...document.querySelectorAll('svg circle')]
    .filter(el => el.getAttribute('stroke') === '#e74c3c' && el.getAttribute('r') === '8')
    .map(el => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
  const dots3 = await freeDots();
  const near3 = (px, py) => dots3.slice().sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py))[0];
  const fg3 = await page.locator('div').filter({ hasText: /^.*1000 Hz.*$/ }).last().boundingBox();
  const r3 = await page.locator('wokwi-resistor').last().boundingBox();
  const nb3 = (bx, dx, dy) => near3(bx.x + bx.width / 2 + dx, bx.y + bx.height / 2 + dy);
  const wire3 = async (a, b) => {
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
    await page.waitForTimeout(200);
  };
  await wire3(nb3(fg3, -24, 32), nb3(r3, -34, 0));
  await wire3(nb3(fg3, 24, 32), nb3(r3, 34, 0));
  await pressOrFail(page.getByRole('radio', { name: /Sim/i }).first(), 'meter-board-intact', 'Sim toggle unreachable');
  await page.waitForTimeout(400);

  // 12. D21 — a placed multimeter must not destroy the board it measures.
  //     Until 2026-08-29 the meter was filtered out of the netlist while its
  //     probe terminals stayed in the nets, so bw-board's validator rejected
  //     the WHOLE netlist and the engine went to zero parts. Measured before
  //     the fix on a five-part bench: 5 engine parts before the probes were
  //     wired, 0 after, and the meter then read a fabricated 0 V.
  if (!reported.has('meter-board-intact')) {
    const enginePartsBefore = await page.evaluate(() => window.__circuit?.board?.parts?.length ?? -1);
    await place('Multimeter', gx + 60, gy - 140);
    const meterDots = (await freeDots()).filter(d => Math.abs(d.y - (gy - 140)) < 90);
    const target = (await freeDots()).sort((a, b) => Math.hypot(a.x - gx - 140, a.y - gy) - Math.hypot(b.x - gx - 140, b.y - gy))[0];
    if (meterDots.length && target) await wire3(meterDots[0], target);
    const after = await page.evaluate(() => ({
      parts: window.__circuit?.board?.parts?.length ?? -1,
      err: window.__circuit?.netlistError ?? null,
    }));
    verdict('meter-board-intact', after.parts >= enginePartsBefore && !after.err,
      `meter probes leave the board intact (${enginePartsBefore} → ${after.parts} engine parts)`,
      `wiring a meter emptied the board: ${enginePartsBefore} → ${after.parts} parts, ${after.err}`);
  }

  // 13. D31 — two channels, two INDEPENDENT vertical scales, both stated.
  if (await page.locator('[data-scope-panel]').count() === 0) {
    await clickOrFail(page.getByRole('button', { name: SCOPE_TOGGLE }).first(),
      'scope-vdiv-per-channel', 'scope toggle unclickable', { timeout: 20000 });
    await page.locator('[data-scope-panel]')
      .waitFor({ state: 'attached', timeout: 20000 }).catch(() => { /* reported below */ });
  }
  const sp = page.locator('[data-scope-panel]');
  if (await sp.count() !== 1) {
    failAll(['scope-vdiv-per-channel', 'spectrum-answers', 'spectrum-peak'],
      `no scope panel for the instrument scenarios (found ${await sp.count()})`);
  } else {
    const netSel = () => sp.locator('select').last();
    const offered = await netSel().locator('option').evaluateAll(os => os.map(o => o.value).filter(Boolean));
    // Channel 1 must be the net the GENERATOR drives, asked for by name rather
    // than guessed: "the newest net_*" picked the meter's own probe wire here,
    // and a spectrum of an isolated 0 V net peaks in bin 1 and proves nothing.
    const fgNet = await page.evaluate(() => {
      const c = window.__circuit;
      // The LAST vsource: the demo board this harness starts from may already
      // carry one, and the first match is then not the generator just placed.
      const src = (c?.parts || []).filter(p => p.kind === 'vsource').at(-1);
      if (!src) return null;
      const n = (c.board.getNets() || []).find(net =>
        (net.terminals || []).some(t => t.part === src.id && t.terminal === 'pos'));
      return n ? n.id : null;
    });
    const pick = [fgNet, offered.find(v => v !== fgNet)].filter(v => v && offered.includes(v));
    for (const v of pick) {
      await netSel().selectOption(v);
      await aimedPress(sp.getByText('+ channel'));   // a miss shows up as a missing channel below
      await page.waitForTimeout(400);
    }
    const v0 = page.locator('[data-testid=bw-scope-vdiv-0]');
    const v1 = page.locator('[data-testid=bw-scope-vdiv-1]');
    if (await v0.count() === 1 && await v1.count() === 1) {
      await v0.selectOption('5');
      await v1.selectOption('0.05');
      await page.waitForTimeout(300);
      const s0 = (await page.locator('[data-testid=bw-scope-span-0]').innerText()).trim();
      const s1 = (await page.locator('[data-testid=bw-scope-span-1]').innerText()).trim();
      // 5 V/div against 0.05 V/div: a hundredfold difference, which under one
      // global setting could not exist. Both are STATED, which is the other
      // half — a scale nobody can read is a scale nobody can reason about.
      const span = (s) => { const m = s.match(/(-?[\d.]+)\s*…\s*(-?[\d.]+)/); return m ? Math.abs(+m[2] - +m[1]) : NaN; };
      verdict('scope-vdiv-per-channel', Math.abs(span(s0) / span(s1) - 100) < 1 && /\/div/.test(s0) && /\/div/.test(s1),
        `per-channel V/div: ch1 "${s0}" spans ${(span(s0) / span(s1)).toFixed(0)}× ch2 "${s1}"`,
        `the two channels do not scale independently: "${s0}" vs "${s1}"`);
    } else {
      fail('scope-vdiv-per-channel', `per-channel V/div controls missing (${await v0.count()} + ${await v1.count()})`);
    }

    // 14. D24 — the spectrum view of the generator's own 1 kHz tone.
    await clickOrFail(page.locator('[data-testid=bw-scope-view-spectrum]'), 'spectrum-answers', 'spectrum toggle unclickable', { timeout: 20000 });
    await page.waitForTimeout(6000);
    const specBox = page.locator('[data-testid=bw-scope-spectrum]');
    const specText = (await specBox.count()) ? (await specBox.innerText()).trim() : '';
    if (!reported.has('spectrum-answers')) {
      verdict('spectrum-answers', specText.length > 0,
        'spectrum view states a result or a refusal, never a blank plot',
        'spectrum view showed nothing at all');
    }
    // The generator is 1 kHz. Accept the peak anywhere within ±5 %, and accept
    // an HONEST refusal ("the trace is incomplete") on a box too slow to have
    // filled the ring — what is refused is a SILENT wrong answer.
    const peak = specText.match(/peak\s+([\d.]+)\s*(kHz|Hz)/i);
    if (peak) {
      const hz = parseFloat(peak[1]) * (/k/i.test(peak[2]) ? 1000 : 1);
      verdict('spectrum-peak', Math.abs(hz - 1000) < 50,
        `spectrum peaks at ${hz.toFixed(1)} Hz on a 1000 Hz generator`,
        `spectrum peaks at ${hz.toFixed(1)} Hz, generator is 1000 Hz `
          + `(ch1 net ${fgNet}, offered ${offered.length}) — ${specText.replace(/\n/g, ' | ')}`);
    } else if (/incomplete|never written|samples|capture/i.test(specText)) {
      pass('spectrum-peak', `spectrum refuses honestly while the series fills: "${specText.slice(0, 90)}"`);
    } else {
      fail('spectrum-peak', `spectrum neither peaked nor refused: "${specText.slice(0, 120)}"`);
    }
  }

  // 15. X2.6 — the sweep runs off the critical path: progress is a number and
  //     the canvas still drags while it runs. The old synchronous call left no
  //     moment at which either could happen.
  //
  //     Back to the time view first, and not to be tidy: a spectrum tap puts a
  //     solve point on every sample instant, so leaving it open costs the sim
  //     ~30 000 solves per simulated second and the page has no time left to
  //     answer a click. That is the honest cost of the second tap and the
  //     reason it exists only while the view is open.
  if (await page.locator('[data-testid=bw-scope-view-time]').count()) {
    try { await page.locator('[data-testid=bw-scope-view-time]').click({ timeout: 10000 }); } catch { /* reported by 15 */ }
    await page.waitForTimeout(600);
  }
  if (await page.locator('[data-testid=bw-sweep-panel]').count() === 0) {
    await clickOrFail(page.locator('[data-testid=bw-sweep-toggle]'), 'sweep-progress', 'sweep toggle unclickable', { timeout: 20000 });
    await page.locator('[data-testid=bw-sweep-panel]')
      .waitFor({ state: 'attached', timeout: 20000 }).catch(() => { /* reported below */ });
  }
  const swp = page.locator('[data-testid=bw-sweep-panel]');
  if (await swp.count() !== 1) {
    failAll(['sweep-progress', 'sweep-canvas-live'], `no sweep panel after toggling it on (found ${await swp.count()})`);
  } else {
    // RECORD the run button's label instead of sampling it. Polling every
    // 500 ms and asking "does it say N/60 right now" races a sweep that may
    // be over in under a second on a quiet runner: the sweep ran, reported
    // every point, finished, and the poll saw only "▶ Sweep" at both ends and
    // called that "no per-point progress". A MutationObserver installed
    // BEFORE the run cannot miss a label the button ever wore.
    await page.evaluate(() => {
      window.__sweepLabels = [];
      const read = () => (document.querySelector('[data-testid=bw-sweep-run]')?.innerText || '').trim();
      const push = () => {
        const t = read();
        if (t && window.__sweepLabels[window.__sweepLabels.length - 1] !== t) window.__sweepLabels.push(t);
      };
      push();
      const panel = document.querySelector('[data-testid=bw-sweep-panel]');
      window.__sweepObs = new MutationObserver(push);
      window.__sweepObs.observe(panel, { childList: true, subtree: true, characterData: true });
    });
    await clickOrFail(swp.locator('[data-testid=bw-sweep-run]'), 'sweep-progress', 'sweep run unclickable', { timeout: 30000 });

    // The drag goes FIRST, immediately, while the sweep is still working —
    // that is the whole claim of X2.6 and the reason this scenario exists.
    // Whether it was still running is recorded, not assumed: a drag that
    // happens after the sweep has finished proves nothing about the sweep,
    // and this scenario says so rather than passing on it.
    const running = async () => await swp.locator('[data-testid=bw-sweep-stop]').count() > 0;
    const runningBefore = await running();
    const rb = await page.locator('wokwi-resistor').first().boundingBox();
    const x0 = rb.x;
    await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2);
    await page.mouse.down();
    for (let s = 1; s <= 8; s++) {
      await page.mouse.move(rb.x + rb.width / 2 + s * 15, rb.y + rb.height / 2);
      await page.waitForTimeout(20);
    }
    await page.mouse.up();
    await page.waitForTimeout(300);
    const rb2 = await page.locator('wokwi-resistor').first().boundingBox();
    const moved = rb2.x - x0;
    if (!runningBefore) {
      fail('sweep-canvas-live',
        `the sweep was not running when the canvas was dragged (moved ${moved.toFixed(0)} px) — `
        + 'a drag against an idle page proves nothing about a sweep off the critical path');
    } else {
      verdict('sweep-canvas-live', moved > 60,
        `canvas dragged ${moved.toFixed(0)} px DURING a running sweep`,
        `canvas froze during the sweep (moved ${moved.toFixed(0)} px)`);
    }

    // Let it finish (or give up saying so), then read what the button wore.
    for (let i = 0; i < 60 && await running(); i++) await page.waitForTimeout(500);
    const labels = await page.evaluate(() => {
      try { window.__sweepObs.disconnect(); } catch { /* already gone */ }
      return window.__sweepLabels || [];
    });
    const rowCount = await swp.locator('[data-testid=bw-sweep-readout]').count();
    if (!reported.has('sweep-progress')) {
      verdict('sweep-progress', labels.some(l => /\d+\s*\/\s*\d+/.test(l)),
        `sweep reports progress while running: ${labels.filter(l => /\d+\s*\/\s*\d+/.test(l)).length} `
          + `per-point labels, last "${labels.filter(l => /\d+\s*\/\s*\d+/.test(l)).at(-1)}"`,
        `sweep showed no per-point progress — the run button only ever read `
          + `${JSON.stringify(labels)} (readout panels: ${rowCount}, still running: ${await running()})`);
    }
    // Leave nothing running into the page-error check.
    const stop = page.locator('[data-testid=bw-sweep-stop]');
    if (await stop.count()) { try { await stop.click({ timeout: 2000 }); } catch { /* finished already */ } }
    await page.waitForTimeout(500);
  }
} catch (e) {
  // Whatever else, the run reaches its roll-call. An aborted block is a
  // FAILURE, named — the same rule as clickOrFail, one level up. Every
  // instrument scenario the block never reached is failed by name rather
  // than left unreported, so the roll-call below stays a count assertion
  // instead of collapsing into "the harness crashed".
  failAll(INSTRUMENT_IDS, `the instrument scenarios could not be set up: ${String(e).split('\n')[0]}`);
}

// ── 16–17. X2.1: the small-signal path, and its region honesty ───────────
// The Bode sweep has two methods and they are two different MEASUREMENTS:
// `runAc` linearises the circuit at its DC operating point, `runAcSweep`
// drives a real sine in and correlates it out. The panel used to offer one
// checkbox reading "measure like a scope would (slower)", which named one side
// and described the difference as speed.
//
// The bench is chosen so the second scenario can fail: an op-amp open loop
// with a 1 V bias on its + input. Its default gain is 1e6, so the ideal output
// is 1e6 V and the stage sits ON its rail. Its small-signal transfer is then
// exactly zero — the output cannot move — and reporting that as a smooth
// −∞-free curve is precisely the plausible wrong answer this exists to catch.
// (That the flag is ABSENT on a linear bench is asserted in
// test/sweep-small-signal.test.js, where the same op-amp with a 1 µV bias
// reports its 120 dB open-loop gain and carries no flag at all.)
const AC_IDS = ['sweep-ac-method', 'sweep-ac-region'];
const RAILED_BENCH = {
  vcc: 5.0,
  parts: [
    { id: 'GND1', kind: 'gnd', params: {}, x: 120, y: 300 },
    { id: 'V1', kind: 'vsource', params: { volts: 1 }, x: 120, y: 180 },
    { id: 'U1', kind: 'opamp', params: {}, x: 300, y: 180 },
    { id: 'RL1', kind: 'resistor', params: { ohms: 10000 }, x: 460, y: 240 },
  ],
  wires: [
    { from: 'V1', fromTerminal: 'pos', to: 'U1', toTerminal: 'inp' },
    { from: 'U1', fromTerminal: 'inn', to: 'GND1', toTerminal: 'gnd' },
    { from: 'V1', fromTerminal: 'neg', to: 'GND1', toTerminal: 'gnd' },
    { from: 'U1', fromTerminal: 'out', to: 'RL1', toTerminal: 'a' },
    { from: 'RL1', fromTerminal: 'b', to: 'GND1', toTerminal: 'gnd' },
  ],
};
try {
  if (!await reloadOrFailRest()) await rollCall();
  if (!await readyOrFailRest(() => typeof window.__setCircuitData === 'function',
    60000, 'the dev harness never exposed its circuit-load hook')) await rollCall();
  // Through the REAL circuitData path, the same door verify-a2-sim.mjs uses —
  // not a side entrance that skips the loader this bench has to survive.
  await page.evaluate((d) => window.__setCircuitData(d), RAILED_BENCH);
  await page.waitForTimeout(1200);
  const bench = await page.evaluate(() => {
    const c = window.__circuit;
    const nets = c?.board?.getNets?.() || [];
    const netOf = (part, terminal) => nets.find(n =>
      (n.terminals || []).some(t => t.part === part && t.terminal === terminal))?.id ?? null;
    return {
      err: c?.netlistError ? String(c.netlistError).slice(0, 140) : null,
      parts: (c?.parts || []).length,
      inNet: netOf('V1', 'pos'),
      outNet: netOf('U1', 'out'),
    };
  });
  if (bench.err || !bench.inNet || !bench.outNet) {
    failAll(AC_IDS, `the railed op-amp bench did not load: err=${bench.err} `
      + `parts=${bench.parts} in=${bench.inNet} out=${bench.outNet}`);
  } else {
    await openInstruments();
    if (await page.locator('[data-testid=bw-sweep-panel]').count() === 0) {
      await clickOrFail(page.locator('[data-testid=bw-sweep-toggle]'), 'sweep-ac-method',
        'sweep toggle unclickable', { timeout: 20000 });
      await page.locator('[data-testid=bw-sweep-panel]')
        .waitFor({ state: 'attached', timeout: 20000 }).catch(() => { /* reported below */ });
    }
    const swp = page.locator('[data-testid=bw-sweep-panel]');
    if (await swp.count() !== 1) {
      failAll(AC_IDS, `no sweep panel for the AC scenarios (found ${await swp.count()})`);
    } else {
      await clickOrFail(swp.getByRole('button', { name: /^Bode$/ }), 'sweep-ac-method',
        'the Bode mode button is unclickable', { timeout: 20000 });
      await page.waitForTimeout(300);

      // 16. Both methods are OFFERED and both are NAMED for what they are.
      const small = swp.locator('[data-testid=bw-sweep-smallsignal-method]');
      const scope = swp.locator('[data-testid=bw-sweep-scope-method]');
      const what = swp.locator('[data-testid=bw-sweep-method-what]');
      const methods = {
        small: await small.count(), scope: await scope.count(),
        selected: await small.count() ? await small.getAttribute('data-selected') : 'absent',
        smallTitle: await small.count() ? (await small.getAttribute('title')) || '' : '',
        scopeTitle: await scope.count() ? (await scope.getAttribute('title')) || '' : '',
        blurb: await what.count() ? (await what.innerText()).trim() : '',
      };
      verdict('sweep-ac-method',
        methods.small === 1 && methods.scope === 1 && methods.selected === 'yes'
          && /operating point/i.test(methods.smallTitle)
          && /correlat/i.test(methods.scopeTitle)
          && methods.blurb.length > 20,
        `both AC methods offered and named: small-signal selected, "${methods.blurb.slice(0, 60)}…"`,
        `the AC methods are not honestly offered: ${JSON.stringify(methods)}`);

      // 17. A sweep at a bias that saturates the stage SAYS SO, per point.
      const selects = swp.locator('select');
      if (await selects.count() < 3) {
        fail('sweep-ac-region', `the Bode net choosers are missing (${await selects.count()} selects)`);
      } else {
        await selects.nth(1).selectOption(bench.inNet);
        await selects.nth(2).selectOption(bench.outNet);
        // A short range: this scenario is about the VERDICT, not the sweep.
        const nums = swp.locator('input[type=number]');
        await nums.nth(0).fill('1000');
        await nums.nth(1).fill('10000');
        await page.waitForTimeout(200);
        await clickOrFail(swp.locator('[data-testid=bw-sweep-run]'), 'sweep-ac-region',
          'sweep run unclickable', { timeout: 30000 });
        for (let i = 0; i < 60 && await swp.locator('[data-testid=bw-sweep-stop]').count(); i++) {
          await page.waitForTimeout(500);
        }
        const warn = swp.locator('[data-testid=bw-sweep-region-warning]');
        const flagged = swp.locator('[data-testid=bw-sweep-row-nonlinear]');
        const seen = {
          warning: await warn.count() ? (await warn.innerText()).replace(/\s+/g, ' ').trim() : '',
          // The PER-POINT sentence, off the row itself — the banner is only a
          // summary, and "the sweep might be unreliable somewhere" is the
          // thing this replaced.
          rowSays: await flagged.count()
            ? (await flagged.first().locator('td').last().getAttribute('title')) || ''
            : '',
          flaggedRows: await flagged.count(),
          plainRows: await swp.locator('[data-testid=bw-sweep-row]').count(),
          table: await swp.locator('[data-testid=bw-sweep-readout]').count()
            ? (await swp.locator('[data-testid=bw-sweep-readout]').innerText()).replace(/\s+/g, ' ').trim()
            : '',
          // The STATUS LINE specifically, not the panel's whole text: the
          // method buttons are in that text too, so asking the panel would
          // pass whether or not the status said which method it used.
          status: await swp.locator('[data-testid=bw-sweep-status]').count()
            ? (await swp.locator('[data-testid=bw-sweep-status]').innerText()).replace(/\s+/g, ' ').trim()
            : '',
        };
        verdict('sweep-ac-region',
          /not in its linear region at this point/.test(seen.warning)
            && /U1:high/.test(seen.warning)
            && /not in its linear region at this point/.test(seen.rowSays)
            && /positive rail/.test(seen.rowSays)
            && /not the stage's gain/.test(seen.rowSays)
            && seen.flaggedRows >= 1 && seen.plainRows === 0
            && /U1:high/.test(seen.table) && /−∞/.test(seen.table)
            && /Small-signal/.test(seen.status) && /points/.test(seen.status),
          `a railed stage is reported as one: ${seen.flaggedRows} flagged rows, `
            + `"${seen.warning.slice(0, 80)}" / row says "${seen.rowSays.slice(0, 80)}"`,
          `the railed stage produced a silent ideal number: flagged=${seen.flaggedRows} `
            + `plain=${seen.plainRows} warning="${seen.warning.slice(0, 120)}" `
            + `table="${seen.table.slice(0, 100)}" row="${seen.rowSays.slice(0, 80)}" `
            + `status="${seen.status.slice(0, 60)}"`);
      }
    }
  }
} catch (e) {
  failAll(AC_IDS, `the AC scenarios could not be set up: ${String(e).split('\n')[0]}`);
}

// BEGIN instrument-fault-browser-proof
const FAULT_IDS = ['instrument-fault-held-trace', 'instrument-fault-sticky-recovery', 'instrument-fault-fresh-capture'];
const faultPage = await browser.newPage({viewport: {width: 1200, height: 800}});
faultPage.on('pageerror', e => errors.push(`instrument fault fixture: ${e.message}`));
try {
  await faultPage.goto(`http://localhost:${PORT}/dev/measurement-fault.html`, {waitUntil: 'networkidle'});
  const fixture = faultPage.getByTestId('measurement-fault-fixture');
  await fixture.waitFor();
  const signal = await fixture.getAttribute('data-signal');
  const scope = faultPage.locator('[data-scope-panel]');
  await faultPage.getByRole('button', {name: 'Probe A signal', exact: true}).click();
  await faultPage.getByRole('button', {name: 'Probe B ground', exact: true}).click();
  await faultPage.getByTestId('bw-meter-value').filter({hasText: /^1\.000$/}).waitFor();
  const addChannel = async () => {
    await scope.locator('select').last().selectOption(signal);
    await scope.getByRole('button', {name: '+ channel', exact: true}).click();
    await faultPage.getByRole('button', {name: 'Acquire 100 ms', exact: true}).click();
  };
  const tracePixels = () => scope.locator('canvas').evaluate(canvas => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i + 1] > 70 && pixels[i + 1] > pixels[i] * 1.5 && pixels[i + 1] > pixels[i + 2] * 1.2) count++;
    return count;
  });
  await addChannel();
  await faultPage.waitForFunction(() => {
    const canvas = document.querySelector('[data-scope-panel] canvas');
    const p = canvas?.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    if (!p) return false;
    for (let i = 0; i < p.length; i += 4) if (p[i + 1] > 70 && p[i + 1] > p[i] * 1.5 && p[i + 1] > p[i + 2] * 1.2) return true;
    return false;
  });
  await scope.getByRole('button', {name: 'RUN', exact: true}).click();
  const heldPixels = await tracePixels();
  const heldImage = await scope.locator('canvas').evaluate(canvas => canvas.toDataURL());
  await faultPage.getByRole('button', {name: 'Raise healthy source', exact: true}).click();
  await faultPage.getByRole('button', {name: 'Acquire 100 ms', exact: true}).click();
  await faultPage.getByTestId('bw-meter-value').filter({hasText: /^2\.000$/}).waitFor();
  await faultPage.waitForTimeout(300);
  const validHoldUnchanged = heldImage === await scope.locator('canvas').evaluate(canvas => canvas.toDataURL());
  await faultPage.getByRole('button', {name: 'Restore healthy source', exact: true}).click();
  await faultPage.getByRole('button', {name: 'Acquire 100 ms', exact: true}).click();
  await faultPage.getByTestId('bw-meter-value').filter({hasText: /^1\.000$/}).waitFor();
  await faultPage.getByRole('button', {name: 'Introduce constraint fault', exact: true}).click();
  await faultPage.getByTestId('bw-meter-value').filter({hasText: /^---$/}).waitFor();
  await scope.getByTestId('bw-scope-capture-error').filter({hasText: /solve failed.*VBAD/}).waitFor();
  await faultPage.waitForFunction(() => document.querySelector('[data-testid="bw-scope-trace-csv-download"]')?.disabled);
  verdict(FAULT_IDS[0], validHoldUnchanged && heldPixels > 0 && await tracePixels() === 0
    && /Cannot read voltage/.test(await faultPage.getByTestId('bw-meter-note').innerText()),
    'real constraint fault clears held waveform and refuses meter/export', 'fault concealed by a stale held trace or numeric meter');

  await faultPage.getByRole('button', {name: 'Repair constraint', exact: true}).click();
  verdict(FAULT_IDS[1], await scope.getByTestId('bw-scope-capture-error').count() === 1
    && (await faultPage.getByTestId('bw-meter-value').innerText()).trim() === '---'
    && await tracePixels() === 0,
    'repair does not fabricate a valid old capture or meter interval', 'repair resurrected invalid history');

  await faultPage.getByRole('button', {name: 'Probe A ground', exact: true}).click();
  await faultPage.getByRole('button', {name: 'Probe B signal', exact: true}).click();
  await faultPage.getByTestId('bw-meter-value').filter({hasText: /^-1\.000$/}).waitFor();
  await scope.getByRole('button', {name: '✕', exact: true}).click();
  await scope.getByRole('button', {name: 'HOLD', exact: true}).click();
  await addChannel();
  await scope.getByTestId('bw-scope-capture-error').waitFor({state: 'detached'});
  await faultPage.waitForTimeout(300);
  verdict(FAULT_IDS[2], await tracePixels() > 0 && !await scope.getByTestId('bw-scope-trace-csv-download').isDisabled(),
    'fresh reversed meter and explicit recapture recover genuine readings', 'fresh acquisition did not recover');
} catch (error) {
  failAll(FAULT_IDS, `real instrument fixture: ${String(error).split('\n')[0]}`);
} finally {await faultPage.close();}
// END instrument-fault-browser-proof

// A fresh MCU starter must not lend its teaching notes or program claim to an
// unrelated analog file. Use the actual chooser and transport, not load hooks.
const CONTEXT_IDS = ['analog-import-context', 'own-clock-status', 'scope-sim-reset-epoch', 'component-limit-editing',
  'scope-acquisition-readout', 'scope-viewport-warning', 'scope-display-raw-and-hold'];
const contextPage = await browser.newPage({viewport: {width: 1600, height: 1000}});
contextPage.on('pageerror', e => errors.push(`analog import context: ${e.message}`));
try {
  await contextPage.goto(`http://localhost:${PORT}/?examples=none`, {waitUntil: 'domcontentloaded'});
  await contextPage.waitForFunction(() => window.__circuit && window.__board);
  const starterNote = contextPage.locator('[data-canvas-svg] text').filter({hasText: /STC12C5A60S2: seated/});
  await starterNote.waitFor(); // positive control: absence after load cannot be vacuous
  const fixture = {
    parts: [
      {id: 'analog-v', kind: 'vsource', x: 100, y: 100, params: {volts: 1}},
      {id: 'analog-r', kind: 'resistor', x: 250, y: 100, params: {ohms: 1000}},
      {id: 'analog-g', kind: 'gnd', x: 100, y: 230, params: {}},
    ],
    nets: [
      {id: 'signal', terminals: [{part: 'analog-v', terminal: 'pos'}, {part: 'analog-r', terminal: 'a'}]},
      {id: 'ground', terminals: [{part: 'analog-v', terminal: 'neg'}, {part: 'analog-r', terminal: 'b'}, {part: 'analog-g', terminal: 'gnd'}]},
    ],
  };
  await contextPage.getByRole('button', {name: 'More circuit controls', exact: true}).click();
  const choosing = contextPage.waitForEvent('filechooser');
  await contextPage.getByRole('button', {name: /^Open…$/}).click();
  await (await choosing).setFiles({name: 'analog-context.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(fixture))});
  await contextPage.waitForFunction(() => window.__circuit.parts.length === 3
    && window.__circuit.parts.some(p => p.id === 'analog-r'));
  await starterNote.waitFor({state: 'detached'});
  verdict(CONTEXT_IDS[0], await contextPage.locator('[data-canvas-svg] text').filter({hasText: /active.low|STC12C5A60S2/}).count() === 0,
    'file chooser replaces MCU starter with analog circuit and removes starter notes', 'starter teaching context survived analog import');
  await contextPage.getByRole('radio', {name: /Sim/i}).first().click();
  await contextPage.getByText('SIMULATING — circuit', {exact: true}).waitFor();
  if (!await contextPage.locator('[data-instruments-column]').count()) {
    await contextPage.getByRole('button', {name: /Expand instruments panel/i}).click();
  }
  // Keyboard activation avoids waiting for visual stability during live ticks.
  await contextPage.getByRole('button', {name: /Pause simulation/i}).press('Enter');
  await contextPage.getByText('PAUSED — circuit simulation', {exact: true}).waitFor();
  const pausedAt = await contextPage.evaluate(() => {
    if (typeof window.__board.timeNs !== 'bigint') throw new Error('actual board clock unavailable');
    return String(window.__board.timeNs);
  });
  await contextPage.waitForTimeout(150);
  if (await contextPage.evaluate(() => String(window.__board.timeNs)) !== pausedAt) throw new Error('paused clock advanced');
  await contextPage.getByRole('button', {name: /Resume simulation/i}).press('Enter');
  await contextPage.getByText('SIMULATING — circuit', {exact: true}).waitFor();
  await contextPage.waitForFunction(before => String(window.__board.timeNs) !== before, pausedAt);
  verdict(CONTEXT_IDS[1], true, 'own-board status follows running/pause/resume and actual clock', 'unreachable');
  await contextPage.getByRole('button', {name: /Pause simulation/i}).press('Enter');
  await contextPage.getByText('PAUSED — circuit simulation', {exact: true}).waitFor();
  const scope = contextPage.locator('[data-scope-panel]');
  if (!await scope.count()) await contextPage.getByRole('button', {name: SCOPE_TOGGLE}).first().click();
  await scope.waitFor();
  await scope.getByTestId('bw-scope-record').selectOption('100000');
  const picker = scope.locator('select').last();
  const signalNet = await contextPage.evaluate(() => window.__board.getNets().find(n =>
    n.terminals.some(t => t.part === 'analog-v' && t.terminal === 'pos'))?.id);
  if (!signalNet) throw new Error('actual analog source net unavailable');
  await picker.selectOption(signalNet);
  await scope.getByText('+ channel', {exact: false}).click();
  const handle = await contextPage.evaluate(() => {
    const b = window.__board, handles = b.getScopeChannels();
    if (handles.length !== 1 || b.getTime() <= 0n) throw new Error('late attached scope positive control missing');
    return handles[0];
  });
  await contextPage.getByRole('button', {name: /Step one tick|Advance one 50/i}).press('Enter');
  await contextPage.waitForFunction(h => window.__board.getScopeData(h).count >= 5000, handle);
  // These real mode controls invoke the designer's shared arming/reset path.
  // Paused state is retained, so no timer can obscure the empty reset epoch.
  await contextPage.getByRole('radio', {name: 'Build mode', exact: true}).click();
  await contextPage.getByRole('radio', {name: 'Sim mode', exact: true}).click();
  await contextPage.getByText('PAUSED — circuit simulation', {exact: true}).waitFor();
  await contextPage.waitForFunction(() => window.__board.getTime() === 0n);
  const reset = await contextPage.evaluate(h => {
    const b = window.__board, d = b.getScopeData(h);
    return b.getScopeChannels().length === 1 && b.getScopeChannels()[0] === h
      && d.count === 0 && d.writeIndex === 0 && [...d.samples].every(Number.isNaN);
  }, handle);
  if (!reset) throw new Error('mode reset retained old scope history or replaced its handle');
  await contextPage.getByRole('button', {name: /Step one tick|Advance one 50/i}).press('Enter');
  await contextPage.waitForFunction(() => window.__board.getTime() === 50000000n);
  const complete = await contextPage.evaluate(h => {
    const d = window.__board.getScopeData(h);
    return d.count === 5000 && d.startTNs === 0n && [...d.samples.slice(0, 10000)].every(Number.isFinite);
  }, handle);
  verdict(CONTEXT_IDS[2], complete,
    'real scope picker and Build/Sim reset retain handle and capture all first 5000 envelopes',
    'first post-reset 50ms capture is incomplete or carries old timestamps');

  const stepCapture = async expectedCount => {
    const control = contextPage.getByRole('button', {name: /Step one tick|Advance one 50/i});
    const ready = async () => contextPage.waitForFunction(button =>
      !!button && button.isConnected && !button.disabled, await control.elementHandle());
    await ready();
    const before = await contextPage.evaluate(() => String(window.__board.getTime()));
    const target = String(BigInt(before) + 50000000n);
    await control.click(); // actionability waits for the real enabled control
    try {
      await contextPage.waitForFunction(({h, count, time}) => {
        const b = window.__board;
        return String(b.getTime()) === time && b.getScopeData(h).count === count;
      }, {h: handle, count: expectedCount, time: target});
      await ready(); // cooperative completion, not merely return from the click
    } catch (error) {
      const actual = await contextPage.evaluate(h => {
        try {return {time: String(window.__board.getTime()), count: window.__board.getScopeData(h).count};}
        catch (e) {return {error: String(e)};}
      }, handle);
      throw new Error(`scope step expected time=${target}/count=${expectedCount}, actual=${JSON.stringify(actual)}: ${String(error).split('\n')[0]}`);
    }
  };
  // Readouts describe this actual retained capture, not the rate selector.
  const readout = scope.getByTestId('bw-scope-acquisition-0');
  await contextPage.waitForFunction(() => document.querySelector('[data-testid="bw-scope-acquisition-0"]')
    ?.getAttribute('data-retained') === '5000');
  if (await readout.getAttribute('data-capture') !== 'envelope'
      || await readout.getAttribute('data-interval-ns') !== '10000'
      || await readout.getAttribute('data-depth') !== '8192'
      || !/Min\/max envelope.*10 µs.*5000\/8192 stored/.test(await readout.textContent())
      || /Nyquist/.test(await readout.textContent())) throw new Error('scope prefix metadata does not match the actual capture');
  const limits = await scope.getByTestId('bw-scope-sampling-limits').textContent();
  if (!/alias above Nyquist/.test(limits) || !/no analog anti-alias filter/.test(limits)) {
    throw new Error('sampling/anti-alias limits are absent');
  }
  const downloadCsv = async () => {
    const [download] = await Promise.all([contextPage.waitForEvent('download'),
      scope.getByTestId('bw-scope-trace-csv-download').click()]);
    const stream = await download.createReadStream();
    const chunks = []; for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
  };
  const beforeDisplay = await downloadCsv();
  if (!beforeDisplay.includes('capture=envelope') || !beforeDisplay.includes('elapsed_seconds')) {
    throw new Error('actual scope CSV positive control missing');
  }
  await scope.getByTestId('bw-scope-vdiv-0').selectOption('0.05');
  await scope.getByTestId('bw-scope-center-0').fill('0');
  const overrange = scope.getByTestId('bw-scope-overrange-0');
  await overrange.filter({hasText: 'Above viewport'}).waitFor();
  await scope.getByTestId('bw-scope-vdiv-0').selectOption('5');
  await overrange.waitFor({state: 'detached'});
  if (await downloadCsv() !== beforeDisplay) throw new Error('display controls altered raw scope CSV');
  verdict(CONTEXT_IDS[5], true, 'real vertical controls warn and clear without changing raw CSV', 'unreachable');

  await stepCapture(10000);
  await contextPage.waitForFunction(scopeReadoutMatchesActualRecord,
    {handle, channelIndex: 0, count: 10000});
  await contextPage.waitForFunction(() => document.querySelector('[data-testid="bw-scope-acquisition-0"]')
    ?.getAttribute('data-wrapped') === 'true');
  const wrappedStart = await readout.getAttribute('data-start-time-ns');
  const wrappedData = await contextPage.evaluate(h => {
    const d = window.__board.getScopeData(h);
    return {count: d.count, start: String(d.startTNs)};
  }, handle);
  if (wrappedData.count !== 10000 || wrappedData.start !== wrappedStart
      || await readout.getAttribute('data-retained') !== '8192') throw new Error('ring-wrap readout is not the actual record');

  await scope.getByTestId('bw-scope-hold').click();
  const heldText = await readout.textContent();
  const heldPixels = await scope.locator('canvas').evaluate(c => c.toDataURL());
  // A constant/periodic signal can redraw to the same pixels. Request a new
  // viewport during HOLD, then require a visibly different picture on RUN.
  await scope.getByTestId('bw-scope-center-0').fill('2');
  await stepCapture(15000);
  if (await contextPage.evaluate(h => window.__board.getScopeData(h).count, handle) !== 15000) {
    throw new Error('HOLD positive control did not advance the actual capture');
  }
  if (await readout.textContent() !== heldText || await scope.locator('canvas').evaluate(c => c.toDataURL()) !== heldPixels) {
    throw new Error('HOLD followed live data instead of the frozen display');
  }
  const freshStart = await contextPage.evaluate(h => String(window.__board.getScopeData(h).startTNs), handle);
  if (freshStart === wrappedStart) throw new Error('actual record origin did not advance');
  if (await readout.getAttribute('data-wrapped') !== 'true'
      || await contextPage.evaluate(scopeReadoutMatchesActualRecord,
        {handle, channelIndex: 0, count: 15000})) {
    throw new Error('held wrapped readout was mistaken for the current actual record');
  }
  await scope.getByTestId('bw-scope-hold').click();
  await contextPage.waitForFunction(scopeReadoutMatchesActualRecord,
    {handle, channelIndex: 0, count: 15000});
  await contextPage.waitForFunction(expected => {
    const el = document.querySelector('[data-testid="bw-scope-acquisition-0"]');
    return !!el && el.getAttribute('data-start-time-ns') === expected;
  }, freshStart);
  await contextPage.waitForFunction(old => {
    const canvas = document.querySelector('[data-scope-panel] canvas');
    return !!canvas && canvas.toDataURL() !== old;
  }, heldPixels);
  verdict(CONTEXT_IDS[6], true, 'HOLD freezes picture/readout despite live capture and viewport requests; RUN visibly redraws', 'unreachable');

  await scope.getByTestId('bw-scope-view-spectrum').click();
  await contextPage.waitForFunction(() => window.__board.getScopeChannels()
    .some(h => window.__board.getScopeData(h).capture === 'sample'));
  await stepCapture(20000);
  await contextPage.waitForFunction(() => {
    const el = document.querySelector('[data-testid="bw-scope-acquisition-0"]');
    return el?.getAttribute('data-capture') === 'sample' && /Point samples.*Nyquist/.test(el.textContent)
      && Number(el.getAttribute('data-retained')) > 0;
  });
  const pointCount = await contextPage.evaluate(() => {
    const point = window.__board.getScopeChannels().map(h => window.__board.getScopeData(h))
      .find(d => d.capture === 'sample');
    return point ? point.count : null;
  });
  if (pointCount !== 500 || await readout.getAttribute('data-retained') !== '500') {
    throw new Error('point readout did not retain the completed 50ms capture');
  }
  verdict(CONTEXT_IDS[4], true, 'actual prefix, wrapped envelope and separate point-sample/Nyquist metadata are explicit', 'unreachable');
  await scope.getByTestId('bw-scope-view-time').click();

  await contextPage.getByTestId('bw-components-toggle').click();
  const measurements = contextPage.getByTestId('bw-component-measurements');
  const label = await contextPage.evaluate(() => {
    const p = window.__circuit.getPart('analog-r'); return p.label || p.id;
  });
  await measurements.getByRole('button', {name: label, exact: true}).click();
  const current = measurements.getByTestId('bw-component-limit-currentAmps');
  const readLimit = () => contextPage.evaluate(() => window.__circuit.getPart('analog-r').limits);
  await current.fill(''); await current.pressSequentially('0.001');
  if (await current.inputValue() !== '0.001' || (await readLimit())?.currentAmps !== undefined) {
    throw new Error('typing a fractional rating changed the saved limit or lost its draft');
  }
  await current.press('Enter');
  await contextPage.waitForFunction(() => window.__circuit.getPart('analog-r').limits?.currentAmps === .001);
  for (const bad of ['0', '-1', '1e']) {
    await current.fill(bad); await current.press('Enter');
    await measurements.getByRole('alert').filter({hasText: /Invalid component limit/}).waitFor();
    if ((await readLimit()).currentAmps !== .001) throw new Error(`invalid ${bad} replaced the saved limit`);
  }
  await current.press('Escape');
  if (await current.inputValue() !== '0.001') throw new Error('Escape did not restore the saved rating');
  await measurements.getByRole('alert').filter({hasText: /Invalid component limit/}).waitFor({state: 'detached'});
  const power = measurements.getByTestId('bw-component-limit-powerWatts');
  await power.fill(''); await power.pressSequentially('0.125'); await power.press('Tab');
  const restoredLimits = await contextPage.evaluate(async () => {
    const {Circuit} = await import('/src/model/circuit.js');
    return Circuit.fromJSON(window.__circuit.toJSON()).getPart('analog-r').limits;
  });
  if (restoredLimits.powerWatts !== .125 || restoredLimits.currentAmps !== .001) {
    throw new Error('applied fractional ratings did not survive circuit Save/Open');
  }
  await current.fill(''); await current.press('Tab');
  if ((await readLimit()).currentAmps !== undefined || (await readLimit()).powerWatts !== .125) {
    throw new Error('clearing one rating did not preserve the other rating');
  }
  verdict(CONTEXT_IDS[3], true,
    'real typing, Enter/blur, invalid drafts, Escape, clearing and circuit Save/Open preserve ratings', 'unreachable');
} catch (error) {
  failAll(CONTEXT_IDS, `analog file context/transport: ${String(error).split('\n')[0]}`);
} finally {await contextPage.close();}

// Import real SPICE files and click the actual OP control. Loaded saturation
// witnesses have a unique load-line solution; no floating cutoff node or
// engine-generated expected value is used as the acceptance oracle.
for (const grounded of [false, true]) {
  const id = grounded ? 'pmos-ground-bulk-import-op' : 'pmos-source-bulk-import-op';
  const pmosPage = await browser.newPage({viewport: {width: 1600, height: 1000}});
  pmosPage.on('pageerror', error => errors.push(`${id}: ${error.message}`));
  try {
    const source = grounded ? -2 : 10, rail = grounded ? -5 : 0;
    const cards = ['* authored loaded PMOS browser control',
      `VS source 0 ${source}`, `VG gate 0 ${source - 2}`,
      ...(grounded ? ['VR rail 0 -5'] : []),
      `R1 out ${grounded ? 'rail' : '0'} 4k`,
      `M1 out gate source ${grounded ? '0' : 'source'} PM W=5u L=2u`,
      '.model PM PMOS(LEVEL=1 VTO=-1 KP=100u LAMBDA=.02)', '.op', '.end'];
    await pmosPage.goto(`http://localhost:${PORT}/?examples=none`, {waitUntil: 'domcontentloaded'});
    await pmosPage.waitForFunction(() => window.__circuit && window.__board);
    await pmosPage.getByRole('button', {name: 'More circuit controls', exact: true}).click();
    await pmosPage.getByRole('button', {name: 'Import', exact: true}).click();
    const choosing = pmosPage.waitForEvent('filechooser');
    await pmosPage.locator('[data-import-format="spice"]').click();
    await (await choosing).setFiles({name: `${id}.cir`, mimeType: 'text/plain',
      buffer: Buffer.from(cards.join('\n'))});
    await pmosPage.waitForFunction(() => window.__circuit.parts.some(p => p.id === 'M1' && p.kind === 'pmos'));
    const topology = await pmosPage.evaluate(() => {
      const circuit = window.__circuit, part = circuit.getPart('M1');
      const net = terminal => circuit.resolvedNets.find(n =>
        n.terminals.some(t => t.part === 'M1' && t.terminal === terminal));
      return {terminals: part.terminals, model: part.params.model,
        legacy: part.params.bulkAtGround || part.params.bulkOnSource,
        drain: net('drain')?.id, bulk: net('bulk')?.terminals,
        grounds: circuit.parts.filter(p => p.kind === 'gnd').map(p => p.id)};
    });
    if (topology.model !== 'level1' || topology.legacy || !topology.terminals?.includes('bulk')
        || !topology.drain || !topology.bulk?.some(t => grounded
          ? topology.grounds.includes(t.part) : t.part === 'M1' && t.terminal === 'source')) {
      throw new Error(`authored fourth-terminal identity lost: ${JSON.stringify(topology)}`);
    }
    await pmosPage.getByRole('radio', {name: /Sim/i}).first().click();
    if (!await pmosPage.locator('[data-instruments-column]').count()) {
      await pmosPage.getByRole('button', {name: /Expand instruments panel/i}).click();
    }
    await pmosPage.getByText('Circuit analysis', {exact: true}).click();
    await pmosPage.getByTestId('bw-operating-point-run').click();
    const result = pmosPage.getByTestId('bw-operating-point-result');
    await result.waitFor();
    const shown = await result.innerText();
    const read = (name, unit) => {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = shown.match(new RegExp(`${escaped}:\\s+([-+0-9.e]+) ${unit}(?:\\s|$)`));
      if (!match || !Number.isFinite(Number(match[1]))) throw new Error(`missing actual ${name} ${unit}: ${shown}`);
      return Number(match[1]);
    };
    const predicted = rail + .5 * (1 + .02 * (source - rail)) / 1.01;
    if (!shown.includes('positive-into-part-terminal')
        || Math.abs(read(topology.drain, 'V') - predicted) > 5e-6
        || Math.abs(read('VS.pos', 'A') + (predicted - rail) / 4000) > 5e-10) {
      throw new Error(`actual displayed OP violates independent loaded law: ${shown}`);
    }
    verdict(id, true, 'actual SPICE chooser, fourth bulk connection and displayed signed DC readings match loaded law', 'unreachable');
  } catch (error) {
    fail(id, `actual PMOS import/DC OP: ${String(error).split('\n')[0]}`);
  } finally {await pmosPage.close();}
}

// One actual imported bench, shipping ScopePanel and installed Board. Mutants
// change exactly one served UI expression, then must reach its named assertion.
const ADC_IDS = ['scope-adc-primary-selection', 'scope-adc-render-and-raw', 'scope-adc-trigger',
  'scope-adc-csv-and-hold', 'scope-adc-reset-and-refusal'];
async function exerciseADC(adcPage, report = () => {}) {
  const requireADC = (condition, message) => {if (!condition) throw new Error(message);};
  await adcPage.goto(`http://localhost:${PORT}/?examples=none`, {waitUntil: 'domcontentloaded'});
  await adcPage.waitForFunction(() => window.__circuit && window.__board);
  const fixture = {parts: [
    {id:'adc-v',kind:'vsource',x:100,y:100,params:{volts:.4}},
    {id:'adc-r',kind:'resistor',x:250,y:100,params:{ohms:1000}},
    {id:'adc-g',kind:'gnd',x:100,y:230,params:{}},
    {id:'adc-bad',kind:'vsource',x:320,y:230,params:{volts:0}},
  ], nets: [
    {id:'signal',terminals:[{part:'adc-v',terminal:'pos'},{part:'adc-r',terminal:'a'}]},
    {id:'ground',terminals:[{part:'adc-v',terminal:'neg'},{part:'adc-r',terminal:'b'},
      {part:'adc-g',terminal:'gnd'},{part:'adc-bad',terminal:'pos'},{part:'adc-bad',terminal:'neg'}]},
  ]};
  await adcPage.getByRole('button',{name:'More circuit controls',exact:true}).click();
  const choosing=adcPage.waitForEvent('filechooser');
  await adcPage.getByRole('button',{name:/^Open…$/}).click();
  await (await choosing).setFiles({name:'ideal-adc-bench.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await adcPage.waitForFunction(()=>window.__circuit.parts.some(p=>p.id==='adc-v'));
  await adcPage.getByRole('radio',{name:/Sim/i}).first().click();
  await adcPage.getByText('SIMULATING — circuit',{exact:true}).waitFor();
  if (!await adcPage.locator('[data-instruments-column]').count()) await adcPage.getByRole('button',{name:/Expand instruments panel/i}).click();
  await adcPage.getByRole('button',{name:/Pause simulation/i}).press('Enter');
  await adcPage.getByText('PAUSED — circuit simulation',{exact:true}).waitFor();
  const scope=adcPage.locator('[data-scope-panel]');
  if (!await scope.count()) await adcPage.getByRole('button',{name:SCOPE_TOGGLE}).first().click();
  await scope.waitFor();
  // Start this finite imported bench at an actual fresh Board epoch. The
  // designer remains paused; the later reset/advance ABA stays below 5ms.
  await adcPage.evaluate(()=>window.__board.reset());
  requireADC(await scope.getByTestId('bw-scope-time-capture').inputValue()==='envelope'
    && await scope.getByTestId('bw-scope-adc-enabled').isDisabled(),'ADC_DEFAULT_CAPTURE_CHANGED');
  await scope.getByTestId('bw-scope-time-capture').selectOption('sample');
  await scope.getByTestId('bw-scope-record').selectOption('100000');
  const nets=await adcPage.evaluate(()=>window.__board.getNets().reduce((r,n)=>{
    if(n.terminals.some(t=>t.part==='adc-v'&&t.terminal==='pos'))r.signal=n.id;
    if(n.terminals.some(t=>t.part==='adc-g'))r.ground=n.id;return r;
  },{}));
  requireADC(nets.signal&&nets.ground,'ADC_REAL_NETS_MISSING');
  await scope.getByTestId('bw-scope-reference-net').selectOption(nets.ground);
  await scope.getByTestId('bw-scope-probe-preset').selectOption('10x');
  await scope.locator('select').last().selectOption(nets.signal);
  await scope.getByText('+ channel',{exact:false}).click();
  let handle=await adcPage.evaluate(()=>window.__board.getScopeChannels()[0]);
  await adcPage.evaluate(()=>window.__board.advanceTo(window.__board.getTime()+1000000n));
  await adcPage.waitForFunction(h=>window.__board.getScopeData(h).count>=90,handle);
  requireADC(await adcPage.evaluate(h=>window.__board.getScopeData(h).capture==='sample',handle)
    && await scope.getByTestId('bw-scope-time-capture').isDisabled(),'ADC_PRIMARY_SAMPLE_NOT_EXPLICIT');
  report(ADC_IDS[0],'explicit primary point acquisition with one loaded probe; envelope remains default');
  await scope.getByTestId('bw-scope-vdiv-0').selectOption('0.5');
  await scope.getByTestId('bw-scope-center-0').fill('0');
  await adcPage.waitForTimeout(300); // one real display publication, no engine advance
  const tracePixels=()=>scope.locator('canvas').first().evaluate(c=>{
    const image=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let found=0;
    for(let y=12;y<c.height-12;y++)for(let x=0;x<c.width;x++){
      const i=(y*c.width+x)*4;if(image[i+1]>70&&image[i+1]>image[i]*1.5&&image[i+1]>image[i+2]*1.2)found++;
    }return found;
  });
  requireADC(await tracePixels()>0,'ADC_RAW_CANVAS_CONTROL_MISSING');
  const rawCanvas=await scope.locator('canvas').first().evaluate(c=>c.toDataURL());
  const rawIdentity=()=>adcPage.evaluate(h=>{
    const b=window.__board,d=b.getScopeData(h);
    return JSON.stringify({clock:String(b.getTime()),handles:b.getScopeChannels(),count:d.count,
      writeIndex:d.writeIndex,start:String(d.startTNs),samples:Array.from(d.samples),
      loads:b._solveParts.filter(p=>String(p.id).startsWith('@scope:')).map(p=>({id:p.id,kind:p.kind,params:p.params})),
      caps:[...b.capVoltages].filter(([id])=>String(id).startsWith('@scope:'))});
  },handle);
  const before=await rawIdentity(), physical=JSON.parse(before);
  requireADC(physical.handles.length===1 && physical.loads.length===2
    && physical.loads.some(p=>p.kind==='resistor'&&p.params.ohms===10000000)
    && physical.loads.some(p=>p.kind==='capacitor'&&p.params.farads===15e-12),'ADC_LOADED_PROBE_CONTROL_MISSING');
  await scope.getByTestId('bw-scope-adc-enabled').check();
  await scope.getByTestId('bw-scope-adc-bits').fill('1');
  await scope.getByTestId('bw-scope-adc-high').fill('1');
  await adcPage.waitForFunction(()=>document.querySelector('[data-testid="bw-scope-acquisition-0"]')?.getAttribute('data-adc-bits')==='1');
  const readout=scope.getByTestId('bw-scope-acquisition-0');
  requireADC(await readout.getAttribute('data-adc-first-code')==='0'
    && Number(await readout.getAttribute('data-adc-first-volts'))===0
    && Math.abs(Number(await readout.getAttribute('data-adc-first-input'))-.4)<1e-9,'ADC_READOUT_CODE');
  requireADC(await rawIdentity()===before,'ADC_VIEW_ALTERED_RAW_CLOCK_OR_PROBE');
  requireADC(await tracePixels()>0,'ADC_MODELED_CANVAS_EMPTY');
  requireADC(await scope.locator('canvas').first().evaluate(c=>c.toDataURL())!==rawCanvas,'ADC_CANVAS_RAW_BYPASS');
  report(ADC_IDS[1],'raw .4V becomes displayed code0/0V without changing clock, ring, handle or 10MΩ/15pF load');
  const downloadCSV=async()=>{
    const [download]=await Promise.all([adcPage.waitForEvent('download'),scope.getByTestId('bw-scope-trace-csv-download').click()]);
    const stream=await download.createReadStream();const chunks=[];for await(const c of stream)chunks.push(c);
    return Buffer.concat(chunks).toString('utf8');
  };
  const csv=await downloadCSV(), lines=csv.split('\n');
  const header=lines.findIndex(line=>line==='elapsed_seconds,input_volts,adc_code,volts,clipping');
  requireADC(header>=0&&csv.includes('ideal-uniform-adc'),'ADC_CSV_FORMAT');
  const row=lines[header+1]?.split(',');
  requireADC(row&&Math.abs(Number(row[1])-.4)<1e-9&&row[2]==='0'&&Number(row[3])===0&&row[4]==='none','ADC_CSV_VALUES');
  await scope.getByTestId('bw-scope-adc-high').fill('0');
  await scope.getByTestId('bw-scope-adc-error').waitFor();
  const invalidRange={exportDisabled:await scope.getByTestId('bw-scope-trace-csv-download').isDisabled(),
    readouts:await scope.getByTestId('bw-scope-acquisition-0').count()};
  requireADC(invalidRange.exportDisabled&&invalidRange.readouts===0,
    `ADC_INVALID_RANGE_EXPORTED ${JSON.stringify(invalidRange)}`);
  await scope.getByTestId('bw-scope-adc-high').fill('1');
  await adcPage.waitForFunction(()=>document.querySelector('[data-testid="bw-scope-acquisition-0"]')?.getAttribute('data-adc-bits')==='1');
  requireADC(await rawIdentity()===before,'ADC_RANGE_REFUSAL_CHANGED_PHYSICS');
  // The raw waveform never crosses .75V, while the reconstructed .4→.6
  // transition is 0→1V. This is a digital-view trigger, not analog hardware.
  await scope.getByTestId('bw-scope-trigger-mode').selectOption('rising');
  await scope.getByTestId('bw-scope-trigger-level').fill('.75');
  await adcPage.evaluate(()=>{window.__board.setControl('adc-v',.6);window.__board.advanceTo(window.__board.getTime()+1000000n);});
  await adcPage.waitForFunction(()=>document.querySelector('[data-testid="bw-scope-trigger-status"]')?.getAttribute('data-triggered')==='true');
  requireADC(await adcPage.evaluate(h=>{
    const d=window.__board.getScopeData(h);return [...d.samples].filter(Number.isFinite).every(v=>v<.75);
  },handle),'ADC_RAW_TRIGGER_CONTROL');
  report(ADC_IDS[2],'trigger observes reconstructed 0→1V crossing while every raw point stays below .75V');
  await scope.getByTestId('bw-scope-hold').click();
  requireADC(await scope.getByTestId('bw-scope-adc-bits').isDisabled()
    && await scope.getByTestId('bw-scope-adc-enabled').isDisabled(),'ADC_HELD_CONFIG_EDITABLE');
  const held=await downloadCSV(), heldText=await readout.textContent();
  const heldCanvas=await scope.locator('canvas').first().evaluate(c=>c.toDataURL());
  await adcPage.evaluate(()=>{window.__board.setControl('adc-v',1.25);window.__board.advanceTo(window.__board.getTime()+1000000n);});
  requireADC(await downloadCSV()===held&&await readout.textContent()===heldText
    &&await scope.locator('canvas').first().evaluate(c=>c.toDataURL())===heldCanvas,'ADC_HOLD_RELABELLED_LIVE_CAPTURE');
  await scope.getByTestId('bw-scope-hold').click();
  await adcPage.waitForFunction(()=>{
    const el=document.querySelector('[data-testid="bw-scope-adc-readout-0"]');return el&&/0\/[1-9]/.test(el.textContent);
  });
  requireADC((await downloadCSV()).split('\n').some(line=>{
    const cells=line.split(',');return cells[4]==='above'&&Number(cells[1])>1&&cells[2]==='1'&&Number(cells[3])===1;
  }),'ADC_SATURATION_NOT_EXPORTED');
  report(ADC_IDS[3],'paired CSV carries raw/code/volts/clipping and HOLD remains byte-stable while real simulation advances');
  await scope.getByTestId('bw-scope-hold').click();
  await adcPage.evaluate(()=>{const b=window.__board,after=b.getTime()+1000000n;b.reset();b.advanceTo(after);});
  await scope.getByTestId('bw-scope-adc-error').waitFor();
  requireADC(await scope.getByTestId('bw-scope-trace-csv-download').isDisabled()
    &&await scope.getByTestId('bw-scope-acquisition-0').count()===0,'ADC_RESET_ABA_RETAINED_HELD_CAPTURE');
  await scope.getByTestId('bw-scope-hold').click();
  await adcPage.waitForFunction(()=>document.querySelector('[data-testid="bw-scope-acquisition-0"]')?.getAttribute('data-adc-bits')==='1');
  // Changing the actual acquisition mode is an explicit remove/rearm, unlike
  // any ADC view update. Each new handle starts a new record with one R/C load.
  const sampleHandle=handle;
  await scope.getByText('✕',{exact:true}).click();
  await scope.getByTestId('bw-scope-time-capture').selectOption('envelope');
  requireADC(!await scope.getByTestId('bw-scope-adc-enabled').isChecked()
    &&await scope.getByTestId('bw-scope-adc-enabled').isDisabled(),'ADC_MODE_CHANGE_NOT_EXPLICIT');
  await scope.locator('select').last().selectOption(nets.signal);
  await scope.getByText('+ channel',{exact:false}).click();
  handle=await adcPage.evaluate(()=>window.__board.getScopeChannels()[0]);
  requireADC(handle!==sampleHandle&&await adcPage.evaluate(h=>window.__board.getScopeData(h).capture==='envelope'
    &&window.__board.getScopeData(h).count===0,handle),'ADC_ENVELOPE_REARM_REUSED_RECORD');
  await adcPage.evaluate(()=>window.__board.advanceTo(window.__board.getTime()+1000000n));
  const envelopeHandle=handle;
  await scope.getByText('✕',{exact:true}).click();
  await scope.getByTestId('bw-scope-time-capture').selectOption('sample');
  await scope.locator('select').last().selectOption(nets.signal);
  await scope.getByText('+ channel',{exact:false}).click();
  handle=await adcPage.evaluate(()=>window.__board.getScopeChannels()[0]);
  requireADC(handle!==envelopeHandle&&await adcPage.evaluate(h=>window.__board.getScopeData(h).capture==='sample'
    &&window.__board.getScopeData(h).count===0,handle),'ADC_POINT_REARM_REUSED_RECORD');
  await adcPage.evaluate(()=>window.__board.advanceTo(window.__board.getTime()+1000000n));
  await scope.getByTestId('bw-scope-adc-enabled').check();
  await adcPage.waitForFunction(()=>document.querySelector('[data-testid="bw-scope-acquisition-0"]')?.getAttribute('data-adc-bits')==='1');
  requireADC(await adcPage.evaluate(()=>window.__board.getScopeChannels().length===1
    &&window.__board._solveParts.filter(p=>String(p.id).startsWith('@scope:')).length===2),'ADC_REARM_DUPLICATED_PROBE');
  // Deliberate metadata fault: keep the actual source values, but return an
  // envelope label. The view must inspect the real returned mode, not UI state.
  await adcPage.evaluate(()=>{const b=window.__board;window.__adcOriginalData=b.getScopeData;
    b.getScopeData=function(h){const d=window.__adcOriginalData.call(this,h);return d?{...d,capture:'envelope'}:d;};});
  await scope.getByTestId('bw-scope-adc-error').waitFor();
  requireADC(await scope.getByTestId('bw-scope-trace-csv-download').isDisabled(),'ADC_ENVELOPE_RELABEL_ACCEPTED');
  await adcPage.evaluate(()=>{window.__board.getScopeData=window.__adcOriginalData;delete window.__adcOriginalData;});
  await adcPage.waitForFunction(()=>document.querySelector('[data-testid="bw-scope-acquisition-0"]')?.getAttribute('data-adc-bits')==='1');
  await adcPage.evaluate(()=>{try{window.__board.setControl('adc-bad',5);}catch{/* actual failed solve remains observable */}});
  await scope.getByTestId('bw-scope-capture-error').waitFor();
  requireADC(await scope.getByTestId('bw-scope-trace-csv-download').isDisabled(),'ADC_FAILED_SOURCE_EXPORTED');
  report(ADC_IDS[4],'reset/advance ABA, wrong capture label and actual ideal-source conflict invalidate the derived display');
}
const adcPage=await browser.newPage({viewport:{width:1600,height:1000}});
adcPage.on('pageerror',e=>errors.push(`ideal ADC view: ${e.message}`));
try {await exerciseADC(adcPage,(id,message)=>pass(id,message));}
catch(error){failAll(ADC_IDS,`actual ADC view: ${String(error).split('\n')[0]}`);}
finally{await adcPage.close();}
for(const [name,expected] of [['canvas','ADC_CANVAS_RAW_BYPASS'],['readout','ADC_READOUT_CODE'],['export','ADC_CSV_FORMAT']]){
  const id=`scope-adc-${name}-mutant`, mutatedPage=await browser.newPage({viewport:{width:1600,height:1000}});
  const pageErrors=[];mutatedPage.on('pageerror',e=>pageErrors.push(e.message));let applied=0;
  await mutatedPage.route('**/src/components/ScopePanel.jsx*',async route=>{
    const response=await route.fetch();let body=await response.text();
    const pattern=name==='canvas'? /const data = chData\[ci\];/g
      :name==='readout'? /code: data\.adc\.codes\[index\],/g
      :/data:\s*\{\s*\.\.\.c\.data,\s*adc:\s*\{\s*\.\.\.c\.data\.adc,\s*held:\s*!running,\s*observerEpoch:\s*c\.observerEpoch\s*\}\s*\}/g;
    const matches=[...body.matchAll(pattern)];
    if(matches.length!==1) {pageErrors.push(`mutant ${name} anchor count ${matches.length}`);await route.fulfill({response});return;}
    const replacement=name==='canvas'?'const data = board.getScopeData(c.handle);'
      :name==='readout'?'code: -9,'
      :'data: {capture:c.data.capture,channelType:c.data.channelType,startTNs:c.data.startTNs,sampleIntervalNs:c.data.sampleIntervalNs,count:c.data.count,writeIndex:c.data.writeIndex,samples:c.data.adc.rawSamples}';
    body=body.replace(pattern,replacement);applied++;await route.fulfill({response,body});
  });
  try{
    let caught='';try{await exerciseADC(mutatedPage);}catch(error){caught=String(error.message||error);}
    verdict(id,applied===1&&pageErrors.length===0&&caught===expected,
      `one real served ${name} mutation reached named ${expected} assertion`,
      `mutant did not reach its causal assertion: applied=${applied} errors=${pageErrors.join(';')} caught=${caught}`);
  }finally{await mutatedPage.close();}
}

const APERTURE_IDS = ['scope-aperture-acquisition', 'scope-aperture-audio-lifecycle'];
const aperturePage = await browser.newPage({viewport: {width: 1600, height: 1000}});
aperturePage.on('pageerror', error => errors.push(`aperture scope: ${error.message}`));
try {
  const outcomes = await verifyScopeAperture(aperturePage, `http://localhost:${PORT}`);
  APERTURE_IDS.forEach((id, i) => verdict(id, true, outcomes[i], 'unreachable'));
} catch (error) {
  failAll(APERTURE_IDS, `actual aperture scope: ${String(error).split('\n')[0]}`);
} finally {await aperturePage.close();}

verdict('zero-page-errors', errors.length === 0,
  'zero page errors',
  `page errors: ${errors.join(' | ')}`);

await rollCall();
