// BASE-05: the editor's live audio and video instruments bind to the engine's
// SignalCapture contract. Captures carry timestamps and sources; removing an
// input clears live audio/frames; register-rendered video cannot satisfy a
// wire-level measurement.
import './_setup.js';
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Circuit, resetIds } from '../src/model/circuit.js';
import { SignalCapture } from 'bw-board/signal-capture.js';
import {
  createInstrumentSignalCapture, createScopeAudioBinding, createVideoBinding,
} from '../src/model/signal-instruments.js';

const read = name => readFileSync(join(import.meta.dirname, '..', name), 'utf8');
beforeEach(() => resetIds());

function toneBench({ wave = 'sine', freq = 1000, amplitude = 2, offset = 2.5 } = {}) {
  const c = new Circuit(5.0);
  const gnd = c.addPart('gnd', {}, 0, 0);
  const src = c.addPart('vsource', { wave, freq, amplitude, offset }, 0, 0);
  const r = c.addPart('resistor', { ohms: 1000 }, 0, 0);
  c.addWire(src.id, 'pos', r.id, 'a');
  c.addWire(r.id, 'b', gnd.id, 'gnd');
  c.addWire(src.id, 'neg', gnd.id, 'gnd');
  const sig = c.board.getNets().find(n =>
    (n.terminals || []).some(t => t.part === src.id && t.terminal === 'pos'));
  return { c, sigNet: sig.id };
}

function frame(width = 4, height = 4, lit = 3) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = 1; rgba[i * 4 + 1] = 2; rgba[i * 4 + 2] = 3; rgba[i * 4 + 3] = 255;
  }
  for (let i = 1; i <= lit; i++) {
    rgba[i * 4] = 255; rgba[i * 4 + 1] = 0; rgba[i * 4 + 2] = 0;
  }
  return { width, height, rgba, frame: 7, mode: 'graphics2', signal: true };
}

describe('scope audio instrument capture', () => {
  it('records timestamped analogue scope audio with its source net and rate', () => {
    const { c, sigNet } = toneBench();
    const ch = c.board.addScopeChannel({
      type: 'voltage', netId: sigNet, sampleRateHz: 10_000, depth: 8192, capture: 'sample',
    });
    c.advanceTo(950_000_000n); // 0.95 s: the 8192-sample ring at 10 kHz holds 0.819 s
    const data = c.board.getScopeData(ch);
    const capture = createInstrumentSignalCapture();
    const binding = createScopeAudioBinding(capture, {
      name: 'scope-audio', source: `scope:${sigNet}`, rendering: 'analog',
    });
    const first = binding.record(data);
    assert.equal(first.ok, true);
    assert.equal(first.metadata.source, `scope:${sigNet}`);
    assert.equal(first.metadata.rendering, 'analog');
    assert.equal(first.metadata.sampleRate, 10_000);
    assert.equal(first.metadata.sampleCount, first.samples.length);
    assert.ok(first.samples.length > 0);
    assert.ok(first.metadata.tStartMs != null && first.metadata.tEndMs >= first.metadata.tStartMs);
    assert.equal(first.metadata.gapCount, 0);
    const wire = binding.measure({ requireWire: true });
    assert.equal(wire.ok, true, 'scope tap is an analogue wire-level source');
    assert.equal(wire.source, `scope:${sigNet}`);
    assert.equal(wire.rendering, 'analog');
    assert.equal(capture.audioSamples('scope-audio').length, first.samples.length);

    // Replaying the same ring window continues the capture timeline (no
    // backwards timestamp error, no false gap).
    const second = binding.record(data);
    assert.equal(second.ok, true);
    assert.equal(second.metadata.gapCount, 0);
    assert.equal(second.metadata.chunks, 2);
    assert.equal(second.metadata.sampleCount, first.samples.length);
    assert.ok(second.metadata.tStartMs >= first.metadata.tStartMs);
  });

  it('removing the scope input disconnects and silences the capture', () => {
    const { c, sigNet } = toneBench();
    const ch = c.board.addScopeChannel({
      type: 'voltage', netId: sigNet, sampleRateHz: 100_000, depth: 8192, capture: 'sample',
    });
    c.advanceTo(30_000_000n);
    const capture = new SignalCapture();
    const binding = createScopeAudioBinding(capture, { name: 'scope-audio', source: `scope:${sigNet}` });
    binding.record(c.board.getScopeData(ch));
    assert.ok(capture.audioSamples('scope-audio').length > 0);
    binding.setSource(null); // channel removed / no active audio input
    assert.equal(capture.audioSamples('scope-audio').length, 0, 'disconnected audio is silent');
    assert.equal(binding.measure().code, 'disconnected');
    assert.throws(() => binding.record(c.board.getScopeData(ch)), /no active input source/);
    assert.equal(binding.measure({ requireWire: true }).code, 'disconnected');
  });

  it('changing source drops old-net samples before the new net records', () => {
    const { c, sigNet } = toneBench();
    const ch = c.board.addScopeChannel({
      type: 'voltage', netId: sigNet, sampleRateHz: 100_000, depth: 8192, capture: 'sample',
    });
    c.advanceTo(30_000_000n);
    const capture = new SignalCapture();
    const binding = createScopeAudioBinding(capture, { name: 'scope-audio', source: `scope:${sigNet}` });
    binding.record(c.board.getScopeData(ch));
    binding.setSource('scope:other');
    assert.equal(capture.audioSamples('scope-audio').length, 0);
    assert.equal(binding.measure().code, 'disconnected');
    binding.record(c.board.getScopeData(ch));
    assert.equal(capture.metadata('scope-audio').source, 'scope:other');
  });
});

describe('video instrument capture', () => {
  it('records timestamped register-rendered frames with source and refuses wire-level measurement', () => {
    const capture = new SignalCapture();
    const binding = createVideoBinding(capture, {
      name: 'video', source: 'vdp1', rendering: 'register',
    });
    const recorded = binding.record(frame(), { tMs: 12.5 });
    assert.equal(recorded.ok, true);
    assert.equal(recorded.metadata.source, 'vdp1');
    assert.equal(recorded.metadata.rendering, 'register');
    assert.equal(recorded.metadata.width, 4);
    assert.equal(recorded.metadata.height, 4);
    assert.equal(recorded.metadata.activePixels, 3);
    assert.equal(recorded.metadata.tStartMs, 12.5);
    assert.equal(recorded.frame.frame, 7);
    assert.equal(binding.latestFrame().frame, 7);
    const live = binding.measure();
    assert.equal(live.ok, true);
    assert.equal(live.rendering, 'register');
    assert.equal(live.tMs, 12.5);
    const refused = binding.measure({ requireWire: true });
    assert.equal(refused.ok, false, 'a register-rendered frame cannot be a wire-level measurement');
    assert.equal(refused.code, 'register-rendered');
    assert.match(refused.reason, /wire-level measurement/);
  });

  it('loss of sync invalidates the live frame and removal clears it', () => {
    const capture = new SignalCapture();
    const binding = createVideoBinding(capture, { name: 'video', source: 'crtc1', rendering: 'register' });
    assert.equal(binding.record(frame(), { tMs: 10 }).ok, true);
    assert.ok(binding.latestFrame());
    const lost = binding.record({ width: 4, height: 4, signal: false }, { tMs: 20 });
    assert.equal(lost.ok, false);
    assert.equal(lost.frame, null, 'sync loss clears the live frame');
    assert.equal(binding.measure().code, 'no-frame');
    assert.equal(binding.metadata().invalidatedFrames, 1);
    binding.record(frame(), { tMs: 30 });
    assert.ok(binding.latestFrame());
    binding.disconnect();
    assert.equal(binding.latestFrame(), null, 'removed video input clears captured frames');
    assert.equal(binding.measure().code, 'disconnected');
    assert.equal(capture.metadata('video').invalidatedFrames, 1);
  });

  it('allows a wire/decoded video source for wire-level measurement', () => {
    const capture = new SignalCapture();
    const wire = createVideoBinding(capture, { name: 'wire', source: 'probe1', rendering: 'wire' });
    wire.record(frame(), { tMs: 1 });
    assert.equal(wire.measure({ requireWire: true }).ok, true);
    const decoded = createVideoBinding(capture, { name: 'decoded', source: 'vga', rendering: 'decoded' });
    decoded.record(frame(), { tMs: 1 });
    assert.equal(decoded.measure({ requireWire: true }).ok, true);
  });
});

describe('live instrument UIs use the capture contract', () => {
  it('ScopePanel records scope audio with source/rendering and clears on input removal', () => {
    const src = read('src/components/ScopePanel.jsx');
    assert.match(src, /from 'bw-board\/signal-capture\.js'/);
    assert.match(src, /from '\.\.\/model\/signal-instruments\.js'/);
    assert.match(src, /createScopeAudioBinding\(instrumentCapture/);
    assert.match(src, /name: 'scope-audio', rendering: 'analog'/);
    assert.match(src, /const activeAudioSource = activeAudioNet/);
    assert.match(src, /`scope:\$\{activeAudioNet\}/);
    assert.match(src, /recordInstrumentAudio\(data\)/);
    assert.match(src, /data-testid="bw-scope-audio-capture"/);
    assert.match(src, /data-source=\{audioCaptureInfo\.source\}/);
    assert.match(src, /data-rendering=\{audioCaptureInfo\.rendering\}/);
    assert.match(src, /audioSignalBinding\.disconnect\(\)/);
    assert.match(src, /audioSignalBinding\.setSource\(activeAudioSource\)/);
  });

  it('VdpScreen records frames (and sync loss) with source/rendering and disconnects on unmount', () => {
    const src = read('src/components/VdpScreen.jsx');
    assert.match(src, /from 'bw-board\/signal-capture\.js'/);
    assert.match(src, /from '\.\.\/model\/signal-instruments\.js'/);
    assert.match(src, /createVideoBinding\(instrumentCapture/);
    assert.match(src, /videoBindingRef\.current\.record\(v, \{ tMs: captureNow\(\) \}\)/);
    assert.match(src, /videoBindingRef\.current\.record\(\{ \.\.\.\(v \|\| \{\}\), signal: false \}/);
    assert.match(src, /videoBinding\.disconnect\(\)/);
    assert.match(src, /data-video-capture-source=\{videoSource\}/);
    assert.match(src, /data-video-capture-rendering=\{videoRendering\}/);
    assert.match(src, /videoRendering = 'register'/);
    const designer = read('src/components/CircuitDesigner.jsx');
    assert.match(designer, /videoSource=\{debugState\.videoSource \|\| 'machine-video'\}/);
    assert.match(designer, /videoRendering=\{debugState\.videoRendering \|\| 'register'\}/);
  });
});
