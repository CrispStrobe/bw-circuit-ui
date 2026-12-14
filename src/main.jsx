/**
 * Dev harness — renders the CircuitDesigner as a standalone page.
 *
 * URL params for testing:
 *   ?debug=live      — external board, running
 *   ?debug=paused    — external board, halted, skewNs=0 (frozen sim)
 *   ?debug=snapshot  — external board, halted, skewNs=4.2s (stale)
 *   ?debug=hardware  — simulationOnly=false (live hardware, no sim values)
 *   ?examples=none   — omit the curriculum `examples` prop, so CircuitDesigner
 *                      falls back to InferPanel and its numbered presets
 *                      (01 Blink … 09 Shift Reg, 04 Brightness). Those presets
 *                      are what the browser render tests assert engine values
 *                      against — the active-low LED at ~14.5% beside the
 *                      active-high one at under 1%, which is the comparison
 *                      the simulator exists to make. Adding three curriculum
 *                      examples to this harness displaced that panel, and the
 *                      tests had no way back to it.
 *   ?lesson=386dx    — editable Intel386 DX memory and POST lesson
 *   ?lesson=386dx-com1 — wired COM1 echo lesson when supplied by bw-board
 *   ?lang=de         — the German designer
 *   (default)        — standalone demo mode
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import './model/sidecar-loader.js';

import { setEngine } from './engine.js';
import { BoardImpl } from 'bw-board/board.js';
import { inferNetlist, checkWiring } from 'bw-board/infer-netlist.js';
import { registerAllDevices } from 'bw-board/register-all.js';
import { getDevice } from 'bw-board/devices.js';
import { runDcSweep, runAcSweep, logSpace } from 'bw-board/sweep.js';
import { extractCp1Machine } from 'bw-board/cp1-extract.js';
import * as wired386DXBoard from 'bw-board/experimental/i80386dx-memory-board.js';
import { createI80386DXLesson, WIRED_386DX_COM1 } from './model/i80386dx-wired-lesson.js';

// The dev app must register devices like production (lite) does, or every
// registered kind (keypad_4x4, at24c02, …) rejects the netlist and the
// board sits empty — found by the A2 Playwright acceptance, 2026-08-18.
registerAllDevices();
// getDevice makes the engine's device model the AUTHORITY for terminal
// names. Without it the catalog invents terminals bw-board does not have
// (addPart('vreg') minted a/b against in/out/gnd) and checkWiring rejects
// the netlist WHOLE — one part, no wires, and the board renders empty.
// The sweep instrument was UNREACHABLE in this harness until 2026-08-29: the
// three functions SweepPanel needs were never injected, so every run refused
// with "this build has no DC sweep wired" and no browser scenario could touch
// the panel. An export nobody calls is a bug; so is a panel nobody can reach.
//
// createSweepWorker is the X2.6 half: with it the sweep runs on another thread
// and the canvas keeps dragging through a slow point; without it the panel
// falls back to running the same points chunked on this one.
setEngine({
  BoardImpl, inferNetlist, checkWiring, getDevice, extractCp1Machine,
  runDcSweep, runAcSweep, logSpace,
  createSweepWorker: () =>
    new Worker(new URL('../dev/sweep-worker.js', import.meta.url), { type: 'module' }),
});

import { CircuitDesigner } from './components/CircuitDesigner.jsx';

const params = new URLSearchParams(window.location.search);
const debugMode = params.get('debug');
const loadCOM1 = params.get('lesson') === '386dx-com1';
const load386DX = loadCOM1 || params.get('lesson') === '386dx';
const {createI80386DXMemoryBoard} = wired386DXBoard;
const createEchoROM = Reflect.get(wired386DXBoard, 'createI80386DXCOM1EchoROM');

function getDebugProps() {
  switch (debugMode) {
    case 'live':
      return { board: new BoardImpl(5.0) };
    case 'paused':
      return { board: new BoardImpl(5.0), debugState: {
        halted: true, skewNs: 0n, haltReason: 'breakpoint', bwMs: 82.3,
        tasks: [
          { name: 'bw_task0', state: 3, blockId: 'control_repeat' },
          { name: 'bw_task1', state: 1, blockId: 'stc12_setpin' },
        ],
      }};
    case 'snapshot':
      return { board: new BoardImpl(5.0), debugState: {
        halted: true, skewNs: 4_200_000_000n, haltReason: 'user', bwMs: 1250.7,
        tasks: [
          { name: 'bw_task0', state: 5, blockId: 'control_wait' },
        ],
        capabilities: { step: false, breakpoint: false, skewNs: 'non-zero' },
      }};
    case 'hardware':
      return { board: new BoardImpl(5.0), simulationOnly: false };
    default:
      return {};
  }
}

function App() {
  const debugProps = load386DX ? {} : getDebugProps();
  // Test hook: scripts/verify-a2-sim.mjs injects authored example circuit
  // files here so they travel the REAL circuitData load path (legacy/rich
  // detection and all), not a bespoke side door.
  const [circuitData, setCircuitData] = React.useState(() =>
    loadCOM1 && typeof createEchoROM !== 'function' ? null :
      load386DX ? createI80386DXLesson(createI80386DXMemoryBoard,
        loadCOM1 ? {profile: WIRED_386DX_COM1} : undefined) : null);
  React.useEffect(() => { window.__setCircuitData = setCircuitData; }, []);
  if (loadCOM1 && typeof createEchoROM !== 'function') {
    return <p role="alert">This build does not include the wired 386DX COM1 board.</p>;
  }
  return (
    <div style={{ height: '100%', overflow: 'clip',
      background: '#1a1a2e',
      color: '#e0e0e0',
      minHeight: '100vh',
    }}>
      <CircuitDesigner
        // ?lang=de shows the German designer (the host passes its locale the same way).
        lang={new URLSearchParams(location.search).get('lang') === 'de' ? 'de' : 'en'}
        onBoardReady={(b) => { window.__board = b; }}
        onCircuitReady={(c) => { window.__circuit = c; }}
        createWired386DXBoard={createI80386DXMemoryBoard}
        createWired386DXEchoROM={createEchoROM}
        project={load386DX || params.has('nopins') ? { pins: [] } : {
          device: new URLSearchParams(location.search).get('device') || 'STC12C5A60S2',
          clock: 11059200,
          pins: [
            { name: 'led1', port: 1, bit: 0, direction: 'output', activeLow: true },
          ],
        }}
        {...(new URLSearchParams(location.search).get('examples') === 'none' ? {} : {
          examples: [
            { id: 'ex-blink', title: { en: 'Blink LED' }, category: 'basics', difficulty: 1 },
            { id: 'ex-button', title: { en: 'Button' }, category: 'basics', difficulty: 1 },
            { id: 'ex-pot', title: { en: 'Potentiometer' }, category: 'analog', difficulty: 2 },
          ],
        })}
        onLoadExample={(ex) => { console.log('load example', ex.id); }}
        {...(circuitData ? { circuitData } : {})}
        {...debugProps}
      />
    </div>
  );
}

const root = createRoot(document.getElementById('root'));
root.render(<App />);
