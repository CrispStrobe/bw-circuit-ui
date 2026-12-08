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
  const toggle = src.slice(src.indexOf('onModeChange={nextMode => {'), src.indexOf('onSimulationStop?.();'));
  assert.ok(toggle.includes("nextMode === 'simulate'"), 'the SIM branch is where the test looks');
  assert.doesNotMatch(toggle, /setRightOpen\(true\)/);
});

test('run and stop tokens only switch the mode', () => {
  const tokens = src.slice(src.indexOf('const lastRunToken = useRef(0);'), src.indexOf('}, [stopToken]);'));
  assert.doesNotMatch(tokens, /setRightOpen/);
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
