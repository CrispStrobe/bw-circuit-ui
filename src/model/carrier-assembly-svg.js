/**
 * Deterministic, printable top-view assembly legends for explicit carriers.
 *
 * These are assembly aids, not manufacturer drawings: dimensions state only
 * the package and header pitches in the carrier contract.  Pad dimensions,
 * board outline and supplier part numbers are deliberately not invented.
 */

import { carrierForPart } from './carriers.js';
import { getSidecar } from './parts-registry.js';

const esc = (value) => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&apos;');

function pinPositions(carrier) {
  if (carrier.layout === 'dip') {
    const half = carrier.pinCount / 2;
    return Array.from({ length: carrier.pinCount }, (_, index) => {
      const left = index < half;
      const row = left ? index : carrier.pinCount - 1 - index;
      return { x: left ? 145 : 655, y: 150 + row * 42, anchor: left ? 'end' : 'start' };
    });
  }
  const span = Math.max(1, carrier.pinCount - 1);
  return Array.from({ length: carrier.pinCount }, (_, index) => ({
    x: 160 + index * (480 / span), y: 255, anchor: 'middle',
  }));
}

/** Return a standalone SVG assembly legend for one mounted physical device. */
export function carrierAssemblySvg(part) {
  const carrier = carrierForPart(part);
  const terminals = getSidecar(part?.kind)?.terminals || [];
  if (!carrier || terminals.length !== carrier.pinCount) {
    throw new Error('carrier assembly legend requires a compatible physical part and carrier');
  }
  const positions = pinPositions(carrier);
  const ribbon = part.carrier === 'keypad-ribbon-header8';
  const bodyHeight = ribbon ? 46 : carrier.layout === 'dip'
    ? Math.max(120, (carrier.pinCount / 2 - 1) * 42 + 70) : 120;
  const bodyY = ribbon ? 232 : carrier.layout === 'dip' ? 125 : 195;
  const bodyX = carrier.layout === 'dip' ? 245 : 110;
  const bodyWidth = carrier.layout === 'dip' ? 310 : 580;
  const pinMarkup = terminals.map((terminal, index) => {
    const p = positions[index];
    const labelY = carrier.layout === 'dip' ? p.y + 5 : p.y + 42;
    return `<g data-pin="${index + 1}" data-terminal="${esc(terminal.name)}">`
      + `<circle cx="${p.x}" cy="${p.y}" r="13" fill="#fff" stroke="#111" stroke-width="2"/>`
      + `<text x="${p.x}" y="${p.y + 5}" text-anchor="middle" font-size="13">${index + 1}</text>`
      + `<text x="${p.x + (p.anchor === 'end' ? -22 : p.anchor === 'start' ? 22 : 0)}" y="${labelY}" text-anchor="${p.anchor}" font-size="13">${esc(terminal.name)}</text>`
      + '</g>';
  }).join('');
  const membraneMarkup = ribbon
    ? '<g data-membrane-keypad="true"><rect x="350" y="95" width="100" height="100" rx="4" fill="#e8edf2" stroke="#111"/>'
      + Array.from({length: 16}, (_, index) => `<rect x="${360 + index % 4 * 22}" y="${105 + Math.floor(index / 4) * 22}" width="14" height="14" fill="#fff" stroke="#111"/>`).join('')
      + terminals.map((terminal, index) => `<path data-ribbon-lead="${esc(terminal.name)}" d="M ${365 + index * 10} 195 L ${positions[index].x} 232" fill="none" stroke="#555"/>`).join('')
      + '</g>' : '';
  const inputPitch = carrier.inputPitchMm == null ? '' : ` ${carrier.inputPitchMm} mm`;
  const height = Math.max(430, bodyY + bodyHeight + 115);
  return `<?xml version="1.0" encoding="UTF-8"?>\n`
    + `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="${height}" viewBox="0 0 800 ${height}" role="img" aria-labelledby="title desc">`
    + `<title id="title">${esc(part.kind)} on ${esc(part.carrier)} assembly legend</title>`
    + `<desc id="desc">Top view. Pin 1 marker and one-to-one physical pin labels. Vendor-neutral assembly aid, not a fabrication drawing.</desc>`
    + '<rect width="100%" height="100%" fill="#fff"/>'
    + `<text x="400" y="38" text-anchor="middle" font-size="22" font-family="monospace">${esc(part.kind)} · ${esc(carrier.label)}</text>`
    + `<text x="400" y="65" text-anchor="middle" font-size="14" font-family="monospace">${esc(carrier.package)}${inputPitch} → ${carrier.headerPitchMm} mm header · ${carrier.sourcing}</text>`
    + membraneMarkup
    + `<rect x="${bodyX}" y="${bodyY}" width="${bodyWidth}" height="${bodyHeight}" rx="10" fill="#e8edf2" stroke="#111" stroke-width="3"/>`
    + `<circle cx="${bodyX + 24}" cy="${bodyY + 24}" r="8" fill="#111" data-pin-one-marker="true"/>`
    + pinMarkup
    + `<text x="400" y="${height - 52}" text-anchor="middle" font-size="13" font-family="monospace">TOP VIEW · ${ribbon ? 'connect each named ribbon lead individually; verify the keypad pinout' : 'verify the chosen carrier datasheet before assembly'}</text>`
    + `<text x="400" y="${height - 28}" text-anchor="middle" font-size="12" font-family="monospace">No manufacturer, board outline, or pad dimensions are prescribed.</text>`
    + '</svg>\n';
}
