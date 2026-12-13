/**
 * Running code (green flag / Code Run) and switching SIM on change the mode
 * only: the instrument column stays as the user left it (owner, 2026-12-08).
 * Panels that need it (debugger, bench, trainers, retro CPUs, Microtronic)
 * still open it when they appear.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/components/CircuitDesigner.jsx', import.meta.url), 'utf8');

test('the green flag switches to SIM without opening the instruments', () => {
  const flag = src.slice(src.indexOf('const onGreenFlag = () => {'), src.indexOf('const onStopAll = () => {'));
  assert.match(flag, /setMode\('simulate'\)/);
  assert.doesNotMatch(flag, /setRightOpen\(true\)/);
});

test('switching SIM on keeps the instrument column as it was', () => {
  const toggle = src.slice(src.indexOf('const handleModeChange = nextMode => {'), src.indexOf('onSimulationStop?.();'));
  assert.ok(toggle.includes("nextMode === 'simulate'"), 'the SIM branch is where the test looks');
  assert.doesNotMatch(toggle, /setRightOpen\(true\)/);
});

test('run and stop tokens leave the instruments where the user left them', () => {
  const start = src.indexOf('const lastRunToken = useRef(0);');
  const end = src.indexOf('// THE RAIL STARTS CLOSED ON A PHONE', start);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(src.slice(start, end), /setRightOpen/);
});

test('current-flow dots move only in SIM mode', () => {
  const canvas = readFileSync(new URL('../src/components/BoardCanvas.jsx', import.meta.url), 'utf8');
  assert.match(canvas, /\{flowing && nodeVoltages && \(\(\) => \{/);
  assert.match(canvas, /flowing=\{!!simulate\}/);
});

test('the Microtronic and the circuit run and halt together', () => {
  const panel = readFileSync(new URL('../src/components/MicrotronicPanel.jsx', import.meta.url), 'utf8');
  assert.match(panel, /onHaltClock\?\.\(\)/, 'HALT on the panel reports the halt');
  assert.match(src, /if \(detail\.halt\) \{[\s\S]{0,80}setMode\('build'\)/, 'a halt from the Controller returns to Build');
  assert.match(src, /if \(nextMode === 'simulate'\) pressMicrotronics\('run'\);/, 'SIM presses RUN');
  assert.match(src, /else if \(mode === 'simulate'\) pressMicrotronics\('halt'\);/, 'leaving SIM presses HALT');
});

test('the mode is the power switch and Circuit Check still reports in Build', () => {
  const canvas = readFileSync(new URL('../src/components/BoardCanvas.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(canvas, /data-power-toggle/, 'no separate power switch in the toolbar');
  assert.doesNotMatch(canvas, /'Power on'/, 'no power rows in the ⋯ menu');
  assert.match(src, /const on = mode === 'simulate';[\s\S]{0,300}setPower\(on\)/, 'SIM powers, Build switches off');
  assert.match(src, /if \(live\.circuit && !live\.circuit\.powered\) live\.circuit\.setPower\(true\);/,
    'the green flag powers the board before arming it');
  assert.match(src, /const copy = Circuit\.fromJSON\(circuit\.toJSON\(\)\);[\s\S]{0,120}copy\.setPower\(true\)/,
    'Circuit Check runs on a powered copy while Build is unpowered');
});

test('a narrow toolbar shows the panel and view groups as dropdowns', () => {
  const canvas = readFileSync(new URL('../src/components/BoardCanvas.jsx', import.meta.url), 'utf8');
  assert.match(canvas, /toolbarCompact && React\.isValidElement\(panelNav\)[\s\S]{0,200}data-circuit-panel-dropdown/);
  assert.match(canvas, /toolbarCompact && React\.isValidElement\(viewNav\)[\s\S]{0,600}data-circuit-view-dropdown/);
  const menu = readFileSync(new URL('../src/components/CircuitMenu.jsx', import.meta.url), 'utf8');
  assert.match(menu, /data-toolbar-more-menu=\{trigger \? undefined : ''\}/, 'only the ⋯ menu is the more-menu');
});

test('a simulation error stays visible while the instruments are collapsed', () => {
  // The Instruments column starts collapsed, so the reason a simulation
  // stopped must not live only there: the canvas shows it under its toolbar.
  const prop = /statusAlert=\{(mode === 'simulate' && simClockError \? [^\n]*? : null)\}\n/.exec(src);
  assert.ok(prop, 'CircuitDesigner passes the error to BoardCanvas');
  const strings = { simStopped: 'Simulation stopped:' };
  const read = (mode, simClockError) => new Function('mode', 'simClockError', 't', 'lang', `return ${prop[1]};`)(
    mode, simClockError, key => strings[key], 'en');
  assert.equal(read('simulate', 'transient-solve-not-converged at t = 19.9 us'),
    'Simulation stopped: transient-solve-not-converged at t = 19.9 us');
  assert.equal(read('simulate', null), null);
  assert.equal(read('build', 'stale'), null, 'Build shows no stale simulation error');

  const canvas = readFileSync(new URL('../src/components/BoardCanvas.jsx', import.meta.url), 'utf8');
  assert.match(canvas, /^  statusAlert,$/m, 'BoardCanvas takes the prop');
  const alertAt = canvas.indexOf('<div role="alert" data-circuit-status-alert');
  assert.ok(alertAt > 0, 'BoardCanvas renders it as an alert');
  assert.ok(alertAt > canvas.indexOf('<span data-circuit-status'), 'after the status line');
  assert.ok(alertAt < canvas.indexOf('data-canvas\n'), 'above the canvas, outside the toolbar row');
  assert.match(canvas.slice(alertAt - 60, alertAt), /\{statusAlert \? \(\s*$/, 'rendered only when there is one');

  // With the canvas showing, the Instruments copy would announce twice.
  const start = src.indexOf('<section data-simulation-controls');
  const controls = src.slice(start, src.indexOf('{showScope ?', start));
  assert.match(controls, /\{simClockError && \(showSchematic \|\| showBoard\) &&\s*<div role="alert">/);
});
