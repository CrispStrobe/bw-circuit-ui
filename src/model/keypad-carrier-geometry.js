/**
 * One membrane body, eight ribbon leads and a separate 0.1-inch header.
 * The part anchor is the header centre. Canvas pins, drawing, picking and
 * auto-fit use the same transform; seated pins are the actual board holes.
 */
import { carrierForPart } from './carriers.js';
import { getSidecar } from './parts-registry.js';
import { BB_PITCH } from '../interaction/breadboard-snap.js';

export const KEYPAD_BODY_SIZE = 82;

export function keypadCarrierGeometry(part) {
  if (part?.carrier !== 'keypad-ribbon-header8' || !carrierForPart(part)) return null;
  const names = getSidecar(part.kind).terminals.map(terminal => terminal.name);
  const localTerminals = Object.fromEntries(names.map((name, index) =>
    [name, { x: (index - 3.5) * BB_PITCH, y: 0 }]));
  let x = part.x || 0, y = part.y || 0;
  const angle = (part.rotation || 0) * Math.PI / 180;
  const flip = part.flipped ? -1 : 1;
  let a = Math.cos(angle) * flip, b = Math.sin(angle) * flip;
  let c = -Math.sin(angle), d = Math.cos(angle);
  const seated = part.seat && part._seatTerminals;
  if (seated?.[names[0]] && seated?.[names.at(-1)]) {
    const first = seated[names[0]], last = seated[names.at(-1)];
    const length = Math.hypot(last.x - first.x, last.y - first.y);
    if (length > 0) {
      x = (first.x + last.x) / 2; y = (first.y + last.y) / 2;
      a = (last.x - first.x) / length; b = (last.y - first.y) / length;
      c = -b; d = a;
    }
  }
  const world = (point) => ({ x: x + a * point.x + c * point.y, y: y + b * point.x + d * point.y });
  const terminals = Object.fromEntries(names.map(name => [name, seated?.[name] || world(localTerminals[name])]));
  const membrane = { x: 0, y: -83, w: KEYPAD_BODY_SIZE, h: KEYPAD_BODY_SIZE };
  const extent = { left: -56, right: 56, top: -124, bottom: 18 };
  const corners = [
    {x: extent.left, y: extent.top}, {x: extent.right, y: extent.top},
    {x: extent.left, y: extent.bottom}, {x: extent.right, y: extent.bottom},
  ].map(world);
  const bounds = {
    minX: Math.min(...corners.map(p => p.x)), maxX: Math.max(...corners.map(p => p.x)),
    minY: Math.min(...corners.map(p => p.y)), maxY: Math.max(...corners.map(p => p.y)),
  };
  return {x, y, a, b, c, d, membrane, localTerminals, terminals, bounds, extent};
}
