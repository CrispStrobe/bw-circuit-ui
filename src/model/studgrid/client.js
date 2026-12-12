/**
 * Run a Stud Grid conversion in a module worker, or synchronously where a
 * worker cannot run (Node tests, a bundler that did not emit it, a part
 * sidecar that cannot be cloned). Same function, same result either way:
 * the worker runs `convertToStudGrid` from the same modules.
 *
 * One conversion at a time: a new request while one is running terminates
 * that worker (its circuit is already stale) and starts a fresh one.
 *
 * @module
 */
import { convertToStudGrid } from './index.js';
import { getSidecar } from '../parts-registry.js';
import { catalogueKind } from './catalogue.js';
import { plainPart, plainNet, plateCacheKey, adoptPrecomputed } from './precomputed.js';

let worker = null;
let unavailable = typeof Worker === 'undefined';
let pending = null; // { id, resolve, reject }
let seq = 0;


function runHere(parts, nets, opts) {
  return Promise.resolve().then(() => ({ engine: 'main', result: convertToStudGrid(parts, nets, opts) }));
}

function startWorker() {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }) => {
    if (!pending || data.id !== pending.id) return;
    const p = pending; pending = null;
    if (data.error) p.reject(new Error(data.error));
    else p.resolve({ engine: 'worker', result: data.result });
  };
  w.onerror = (e) => {
    // The worker script itself failed (not emitted, not loadable): stop
    // trying workers and run this and every later request here.
    e.preventDefault?.();
    unavailable = true;
    worker = null;
    const p = pending; pending = null;
    if (p) p.fallback();
  };
  return w;
}

/**
 * @param {Array} parts  circuit parts
 * @param {Array} nets   the engine's resolved nets
 * @param {object} [opts] convertToStudGrid options
 * @returns {Promise<{engine: 'worker'|'main', result: object}>}
 */
export function convertInBackground(parts, nets, opts = {}) {
  const plainParts = parts.map(plainPart);
  const plainNets = nets.map(plainNet);
  if (unavailable) return runHere(plainParts, plainNets, opts);
  if (pending) {
    // Superseded: the old circuit's plate is no longer wanted.
    worker?.terminate();
    worker = null;
    pending.reject(Object.assign(new Error('superseded'), { superseded: true }));
    pending = null;
  }
  // Both the part's kind and the name the catalogue looks it up under: a
  // footprint may live under either, and the worker's registry starts empty.
  const kinds = new Set(plainParts.flatMap(p => [p.kind, catalogueKind(p.kind)]));
  const sidecars = [...new Set([...kinds].map(getSidecar).filter(Boolean))];
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const fallback = () => runHere(plainParts, plainNets, opts).then(resolve, reject);
    try {
      worker ??= startWorker();
      pending = { id, resolve, reject, fallback };
      worker.postMessage({ id, parts: plainParts, nets: plainNets, opts, sidecars });
    } catch {
      // DataCloneError (a sidecar holding a function) or no Worker support.
      pending = null;
      fallback();
    }
  });
}

/**
 * The plate for a circuit: a precomputed one from the host when it has one
 * for exactly this input (precomputed.js), otherwise a live conversion.
 *
 * @param {Array} parts  circuit parts
 * @param {Array} nets   the engine's resolved nets
 * @param {object} [opts] convertToStudGrid options
 * @param {object} [how]
 * @param {(key: string) => (object|null|Promise<object|null>)} [how.getPrecomputedPlate]
 *   the host's lookup; may throw or reject (a miss)
 * @param {typeof convertInBackground} [how.convert]  the live conversion (tests stub it)
 * @returns {Promise<{engine: 'precomputed'|'worker'|'main', key: string, result: object}>}
 */
export async function resolvePlate(parts, nets, opts = {}, { getPrecomputedPlate = null, convert = convertInBackground } = {}) {
  // Snapshot now: the designer mutates its parts in place, and an edit during
  // the host's lookup must not mix into this circuit's key or result.
  parts = parts.map(p => ({ ...plainPart(p), params: { ...(p.params ?? {}) } }));
  nets = nets.map(plainNet);
  const key = plateCacheKey(parts, nets, opts);
  if (typeof getPrecomputedPlate === 'function') {
    let entry = null;
    try { entry = await getPrecomputedPlate(key); } catch { entry = null; }
    let result = null;
    try { result = adoptPrecomputed(entry, key, { parts, nets, opts }); } catch { result = null; }
    if (result) return { engine: 'precomputed', key, result };
  }
  const { engine, result } = await convert(parts, nets, opts);
  return { engine, key, result };
}
