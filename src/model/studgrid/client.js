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

let worker = null;
let unavailable = typeof Worker === 'undefined';
let pending = null; // { id, resolve, reject }
let seq = 0;

/** What the conversion reads from a part, as plain data. */
const plainPart = (p) => ({
  id: p.id, kind: p.kind, params: p.params ?? {}, label: p.label, declName: p.declName,
  terminals: p.terminals ? [...p.terminals] : [],
});
const plainNet = (n) => ({ id: n.id, terminals: n.terminals.map(t => ({ part: t.part, terminal: t.terminal })) });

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
