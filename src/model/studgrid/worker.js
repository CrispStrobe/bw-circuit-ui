/**
 * Stud Grid conversion off the main thread.
 *
 * The layout search takes from a few hundred milliseconds to several seconds
 * on large circuits; on the main thread that froze the page. The client
 * (`client.js`) posts plain parts, nets and the part sidecars those parts
 * need (the parts registry is filled at runtime on the main thread, so a
 * worker starts with an empty one), and gets the plain result back.
 *
 * @module
 */
import { convertToStudGrid } from './index.js';
import { registerSidecar } from '../parts-registry.js';

self.onmessage = ({ data }) => {
  const { id, parts, nets, opts, sidecars } = data;
  try {
    for (const sc of sidecars ?? []) registerSidecar(sc);
    self.postMessage({ id, result: convertToStudGrid(parts, nets, opts) });
  } catch (e) {
    self.postMessage({ id, error: String(e?.message ?? e) });
  }
};
