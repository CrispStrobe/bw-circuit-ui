/**
 * Signal-instrument capture bindings (ENG-04 / BASE-05).
 *
 * The editor's live audio and video instruments feed the engine's
 * SignalCapture contract:
 *   - the scope audio tap is an analogue/wire-level voltage capture with a
 *     `scope:<net>` source and simulated-time timestamps;
 *   - a machine video face is a register-rendered frame source (so a
 *     wire-level measurement with `requireWire: true` refuses it unless the
 *     caller explicitly labels a wire/decoded source);
 *   - disconnecting a binding clears live samples/frames, and a lost video
 *     signal records an invalid frame so a stale picture cannot be replayed.
 */
import { SignalCapture } from 'bw-board/signal-capture.js';
import { scopeAudio } from '../audio/scope-audio.js';

export function createInstrumentSignalCapture(options) {
  return new SignalCapture(options);
}

export class ScopeAudioSignalBinding {
  constructor(capture, { name = 'scope-audio', source = null, rendering = 'analog' } = {}) {
    this.capture = capture || new SignalCapture();
    this.name = name;
    this.source = source;
    this.rendering = rendering;
    this._attachedSource = null;
    this._attachedRate = null;
    this._lastEndMs = null;
  }

  /** Change the active net/source; a source change drops stale audio. */
  setSource(source) {
    if (source === this.source) return this;
    this.disconnect();
    this.source = source || null;
    return this;
  }

  _ensureAttached(sampleRate) {
    if (this._attachedSource === this.source && this._attachedRate === sampleRate
        && this.capture.channel(this.name)?.connected) return;
    this.capture.attach({
      name: this.name, type: 'audio', source: this.source,
      rendering: this.rendering, sampleRate,
    });
    this._attachedSource = this.source;
    this._attachedRate = sampleRate;
  }

  /** Capture the current scope window into timestamped audio chunks. */
  record(data, { bandwidthHz, tMs, source } = {}) {
    if (source !== undefined) this.setSource(source);
    if (!this.source) throw new Error('scope audio capture has no active input source');
    const audio = scopeAudio(data, { bandwidthHz });
    const sampleRate = audio.sampleRateHz;
    this._ensureAttached(sampleRate);
    let startMs = tMs != null ? Number(tMs)
      : (data?.startTNs != null ? Number(data.startTNs) / 1e6 : (this._lastEndMs ?? 0));
    if (!Number.isFinite(startMs) || startMs < 0) startMs = 0;
    const toleranceMs = 0.5 / sampleRate * 1000;
    if (tMs == null && this._lastEndMs != null && startMs < this._lastEndMs - toleranceMs) {
      // The scope ring window overlaps a previous live capture: continue the
      // instrument timeline rather than moving timestamps backwards.
      startMs = this._lastEndMs;
    }
    const ok = this.capture.recordAudio(this.name, audio.samples, { tMs: startMs });
    const channel = this.capture.channel(this.name);
    if (channel?.tEndMs != null) this._lastEndMs = channel.tEndMs;
    return {
      ok, audio, samples: audio.samples,
      metadata: { ...this.capture.metadata(this.name), sampleCount: audio.samples.length },
    };
  }

  disconnect() {
    this._attachedSource = null;
    this._attachedRate = null;
    this._lastEndMs = null;
    return this.capture.disconnect(this.name);
  }

  metadata() {
    return this.capture.channel(this.name) ? this.capture.metadata(this.name) : null;
  }

  measure(options) {
    return this.capture.measure(this.name, options);
  }
}

export function createScopeAudioBinding(capture, options) {
  return new ScopeAudioSignalBinding(capture || new SignalCapture(), options);
}

export class VideoSignalBinding {
  constructor(capture, { name = 'video', source = 'video', rendering = 'register' } = {}) {
    this.capture = capture || new SignalCapture();
    this.name = name;
    this.source = source;
    this.rendering = rendering;
    this._attachedKey = null;
  }

  /** Change source/rendering; a change drops stale frames. */
  setSource(source, rendering = this.rendering) {
    if (source === this.source && rendering === this.rendering) return this;
    this.disconnect();
    this.source = source || 'video';
    this.rendering = rendering;
    return this;
  }

  _ensureAttached() {
    const key = `${this.source}\0${this.rendering}`;
    if (this._attachedKey === key && this.capture.channel(this.name)?.connected) return;
    this.capture.attach({
      name: this.name, type: 'video', source: this.source, rendering: this.rendering,
    });
    this._attachedKey = key;
  }

  /**
   * Record one frame (or an invalid/loss-of-sync frame when frame is null,
   * incomplete or signal:false). Returns capture metadata and latest frame.
   */
  record(frame, { tMs, source, rendering } = {}) {
    if (source !== undefined || rendering !== undefined) {
      this.setSource(source ?? this.source, rendering ?? this.rendering);
    }
    this._ensureAttached();
    const stamp = tMs != null ? Number(tMs) : Number(frame?.tMs ?? 0);
    const ok = this.capture.recordFrame(this.name, frame, {
      tMs: Number.isFinite(stamp) && stamp >= 0 ? stamp : 0,
    });
    return {
      ok,
      metadata: this.capture.metadata(this.name),
      frame: this.capture.latestFrame(this.name),
    };
  }

  loseSync(tMs) {
    return this.record({ signal: false }, { tMs });
  }

  disconnect() {
    this._attachedKey = null;
    return this.capture.disconnect(this.name);
  }

  latestFrame() {
    return this.capture.latestFrame(this.name);
  }

  metadata() {
    return this.capture.channel(this.name) ? this.capture.metadata(this.name) : null;
  }

  measure(options) {
    return this.capture.measure(this.name, options);
  }
}

export function createVideoBinding(capture, options) {
  return new VideoSignalBinding(capture || new SignalCapture(), options);
}
