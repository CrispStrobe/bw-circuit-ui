#!/usr/bin/env node
// Vendor bw-parts sidecar JSONs into src/parts-data/ — the same vendoring
// contract the rest of the ecosystem uses. Source of truth stays bw-parts;
// this repo carries a synced copy so the loader can import it eagerly and
// production bundles need no external fetch.
//
//   node scripts/sync-parts-data.mjs [--dir ../bw-parts] [--check] [--only kind]
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const dirIdx = args.indexOf('--dir');
const onlyIdx = args.indexOf('--only');
const onlyKind = onlyIdx !== -1 ? args[onlyIdx + 1] : null;
if (onlyIdx !== -1 && (!onlyKind || onlyKind.startsWith('--'))) {
  console.error('sync-parts-data: --only requires one part kind');
  process.exit(2);
}
const src = join(HERE, '..', dirIdx !== -1 ? args[dirIdx + 1] : '../bw-parts', 'parts');
const dst = join(HERE, '..', 'src', 'parts-data');
const check = args.includes('--check');

if (!existsSync(src)) {
  console.error(`sync-parts-data: source not found: ${src}`);
  process.exit(1);
}
mkdirSync(dst, { recursive: true });
// Delete files that no longer exist upstream (handles renames).
// A sync that only copies forward leaves both old and new names in place.
/**
 * Sidecars bw-parts carries that the DESIGNER deliberately does not offer.
 *
 * A sidecar here becomes a palette entry, and a palette entry with no engine
 * device empties the board the moment someone seats it — which is what
 * test/palette-engine-coverage.test.js exists to prevent, and why its
 * KNOWN_GAPS list is empty rather than a place to park things. bw-parts is
 * the wider catalogue on purpose: it holds parts that are drawable but not
 * yet modelled, and PARTS-CATALOG.md marks them so.
 *
 * Remove a line here in the same commit that gives the kind an engine device.
 */
const NOT_OFFERED = new Map([
  ['ads1115.json', 'no engine device — 4-channel I2C ADC, drawable only'],
  ['max6675.json', 'no engine device — thermocouple front end, drawable only'],
  ['microbit_arcade.json', 'no engine device — a board, not a component'],
  ['seven_seg_8.json', 'no engine device; the engine models `sevenseg8`, the decoded 13-pin '
    + 'variant, and this is the raw 16-pin one with eight separate commons'],
]);

/**
 * Sidecars the designer DOES offer, but whose upstream terminal NAMES disagree
 * with the engine. Copying them renames pins under every circuit that uses the
 * part: taking char_lcd's upstream names broke the PRECHIN-A2 board preset,
 * which wires lcd.vcc where bw-parts now says vdd. Held at the designer's
 * copy until someone reconciles engine, sidecar and circuits together — the
 * same drift test/terminal-crosscheck.test.js counts per kind.
 *
 * These stay in the index and are NOT stale-swept; only the copy is skipped.
 */
/**
 * DEFAULT IS ADD-ONLY. Pass --overwrite to replace sidecars that already exist.
 *
 * The bulk sync is not a safe routine operation, which took a CI round to
 * learn. bw-parts has drifted toward DATASHEET terminal names while the
 * engine kept friendly ones — 74HC283 calls its bits a0-a3 where the sidecar
 * says a1-a4, cd4511 says bi/e where the engine says bl/qa — and vendoring
 * that wholesale renames pins under every circuit using those parts. It also
 * un-passes hd44780-terminal-parity, which is the gate that measures exactly
 * this. The old vendored copies happened to agree with the engine; the drift
 * is real and belongs in a pass that can move engine, sidecar and circuits
 * together (test/terminal-crosscheck.test.js counts it per kind).
 *
 * So: bringing in a NEW part is routine and this script does it. Updating an
 * existing one is a decision, and needs the flag.
 */
const ADD_ONLY = !process.argv.includes('--overwrite');

/**
 * Sidecars that live HERE and not upstream, which the stale sweep must not
 * delete. The sweep assumes bw-parts is a superset of this directory, and it
 * is not: a part can be added to the designer before (or without) being
 * catalogued upstream. stm32f030 was added on 2026-08-26 and the first
 * add-only sync silently removed both its files.
 */
const LOCAL_ONLY = new Set([
  // Original whole-system schematic connector, generated locally; no product artwork.
  'kosmos-cp1.json', 'kosmos-cp1.svg',
  'busch-microtronic.json', 'busch-microtronic.svg',
  'cardiac.json', 'cardiac.svg',
  'kim-1.json', 'kim-1.svg',
  'i80386dx_pga.json', 'i80386dx_pga.svg',
  'stm32f030.json', 'stm32f030.svg',
  'ds1307.json', 'ds1307.svg',
  'qmi8658c.json', 'qmi8658c.svg',
  'mfrc522.json', 'mfrc522.svg',
  'water_level_probe.json', 'water_level_probe.svg',
  // The MakeCode boards. Their faces are pxt-calliope / pxt-adafruit simulator
  // art (MIT); provenance is recorded in ART-PROVENANCE.md and THIRD-PARTY.md
  // below the synced sections.
  'calliopemini.json', 'calliopemini.svg',
  'circuit_playground_express.json', 'circuit_playground_express.svg',
  // Measured absent from bw-parts/parts on 2026-09-25, so the stale sweep
  // would have deleted them exactly as it once deleted stm32f030.
  'pybadge.json', 'pybadge.svg', 'tang_nano_20k.json', 'tang_nano_20k.svg',
  // Schematic abstractions, not orderable packages. Their local geometry
  // keeps four distinct electrical terminals wireable on the free canvas.
  'vcvs.json', 'vcvs.svg', 'vccs.json', 'vccs.svg',
]);

const HELD_BACK = new Map([
  ['microbit_breakout.json', 'local V2 drawing and model add P13/P14/P15 SPI contacts to the original breakout'],
  ['microbit_breakout.svg', 'the original art lacks the three contacts defined in the local V2 sidecar'],
  // char_lcd came off this list on 2026-08-27: bw-parts ff2fc7d renamed its
  // terminals to the engine's spelling, so vendoring it no longer renames
  // pins under the PRECHIN-A2 preset. The entry is removed rather than kept
  // "just in case" — a stale hold-back is a lie about what the sync will do.
  // simplevga_card came off this list on 2026-08-27: bw-parts carries `bank`
  // again, so the two sidecars are byte-identical and vendoring cannot drop a
  // pin the engine needs. Removed rather than kept "just in case", per the
  // note above — a stale hold-back is a lie about what the sync will do.
]);

const skip = (f) => NOT_OFFERED.has(f) || NOT_OFFERED.has(f.replace(/\.svg$/, '.json'));
const held = (f) => HELD_BACK.has(f);
const selected = (f) => !onlyKind || f === `${onlyKind}.json` || f === `${onlyKind}.svg`;

const upstreamJsons = new Set(readdirSync(src).filter(f => f.endsWith('.json') && !skip(f) && selected(f)));
const upstreamSvgs = new Set(readdirSync(src).filter(f => f.endsWith('.svg') && !skip(f) && selected(f)));
let deleted = 0;
// A scoped sync cannot interpret every unselected destination file as stale.
if (!check && !onlyKind) {
  for (const f of readdirSync(dst).filter(f => f.endsWith('.json'))) {
    if (!upstreamJsons.has(f) && !LOCAL_ONLY.has(f)) { unlinkSync(join(dst, f)); deleted++; }
  }
  for (const f of readdirSync(dst).filter(f => f.endsWith('.svg'))) {
    if (!upstreamSvgs.has(f) && !LOCAL_ONLY.has(f)) { unlinkSync(join(dst, f)); deleted++; }
  }
}
let changed = 0, total = 0;
for (const f of readdirSync(src).filter(f => f.endsWith('.json') && !skip(f) && selected(f))) {
  total++;
  if (held(f)) continue;
  if (ADD_ONLY && existsSync(join(dst, f))) continue;
  const body = readFileSync(join(src, f), 'utf8');
  JSON.parse(body); // refuse to vendor broken JSON
  const target = join(dst, f);
  const prev = existsSync(target) ? readFileSync(target, 'utf8') : null;
  if (prev !== body) {
    changed++;
    if (!check) writeFileSync(target, body);
  }
}
// Also vendor SVG art files — same sync, same check
let svgChanged = 0, svgTotal = 0;
for (const f of readdirSync(src).filter(f => f.endsWith('.svg') && !skip(f) && selected(f))) {
  if (held(f)) continue;
  if (ADD_ONLY && existsSync(join(dst, f))) continue;
  svgTotal++;
  const body = readFileSync(join(src, f), 'utf8');
  const target = join(dst, f);
  const prev = existsSync(target) ? readFileSync(target, 'utf8') : null;
  if (prev !== body) {
    svgChanged++;
    if (!check) writeFileSync(target, body);
  }
}
// Copy provenance files so licensing travels with the art.
//
// The copy REPLACES the file, which would silently erase the provenance of a
// LOCAL_ONLY part — third-party art whose licence notice lives only here. So
// everything from LOCAL_PROVENANCE_MARKER to the end of the existing file is
// carried across the copy: upstream owns the top, this repo owns the tail.
const LOCAL_PROVENANCE_MARKER = '<!-- bw-circuit-ui local provenance: kept by scripts/sync-parts-data.mjs -->';
for (const prov of onlyKind ? [] : ['ART-PROVENANCE.md', 'THIRD-PARTY.md']) {
  const provSrc = join(src, '..', prov);
  if (existsSync(provSrc)) {
    const target = join(dst, prov);
    const prev = existsSync(target) ? readFileSync(target, 'utf8') : null;
    const localAt = prev ? prev.indexOf(LOCAL_PROVENANCE_MARKER) : -1;
    const upstream = readFileSync(provSrc, 'utf8');
    const body = localAt === -1 ? upstream
      : `${upstream.replace(/\s*$/, '')}\n\n${prev.slice(localAt)}`;
    if (prev !== body) { if (!check) writeFileSync(target, body); }
  }
}
// Emit a static import index: works under ANY bundler (vite, webpack, esbuild)
// - import.meta.glob is a vite-ism and lite builds with webpack.
if (!check) {
  const files = readdirSync(dst).filter(f => f.endsWith('.json')).sort();
  const lines = [
    '// GENERATED by scripts/sync-parts-data.mjs - do not edit.',
    '// Static imports so every bundler can resolve them; no vite-isms here.',
    ...files.map((f, i) => `import s${i} from './${f}';`),
    '',
    `export const SIDECARS = [${files.map((_, i) => `s${i}`).join(', ')}];`,
    '',
  ];
  writeFileSync(join(dst, 'index.js'), lines.join('\n'));
}

if (check && changed > 0) {
  console.error(`sync-parts-data --check: ${changed}/${total} sidecars drifted — re-run the sync`);
  process.exit(1);
}
console.log(`sync-parts-data: ${total} sidecars (${changed} ${check ? 'drifted' : 'updated'}), ${svgTotal} SVGs (${svgChanged} ${check ? 'drifted' : 'updated'}), ${deleted} stale files removed`);
