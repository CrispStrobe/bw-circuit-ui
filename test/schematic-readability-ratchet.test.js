// Readability ratchet: corpus totals of each legibility defect may only fall.
//
// The truth gates (schematic-geometry-corpus, the correspondence gates) say a
// drawing is CORRECT. They cannot say it is READABLE, and the drawings were
// not: 11 of 2,902 brickwright circuits scored zero legibility defects when
// this gate was introduced. See docs/SCHEMATIC-READABILITY-PLAN.md.
//
// Totals only mean something against one corpus, so the ratchet names the
// sb3-creator sha it was measured at and refuses to judge any other: a
// different corpus moves every number for reasons that are not the code.
// Lowering a total is part of the change that earns it: run
//   node scripts/schematic-readability.mjs --write-ratchet docs/schematic-readability-ratchet.json
// against the pinned corpus and commit the file with the change.
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findCorpus } from './corpus-root.mjs';
import { scoreCorpus, totalsOf, DEFECT_KEYS } from '../scripts/schematic-readability.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ratchet = JSON.parse(readFileSync(path.join(here, '..', 'docs', 'schematic-readability-ratchet.json'), 'utf8'));
const root = findCorpus(here);

function corpusShaOf(dir) {
  try {
    return execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

const sha = root ? corpusShaOf(root) : null;
const skip = !root ? 'no corpus found'
  : sha !== ratchet.corpusSha ? `corpus at ${sha ?? 'unknown sha'}, ratchet measured at ${ratchet.corpusSha}`
  : false;

test('readability defects never rise above the ratchet', { skip }, async () => {
  const { rows, failed } = await scoreCorpus(root);
  assert.deepEqual(failed, [], 'every corpus circuit must load');
  const now = totalsOf(rows);
  assert.equal(now.circuits, ratchet.totals.circuits, 'scored population changed');
  const risen = DEFECT_KEYS.filter(k => now[k] > ratchet.totals[k])
    .map(k => `${k}: ${ratchet.totals[k]} -> ${now[k]}`);
  assert.deepEqual(risen, [], 'legibility regressed');
  assert.ok(now.defectFree >= ratchet.totals.defectFree,
    `defect-free drawings fell: ${ratchet.totals.defectFree} -> ${now.defectFree}`);
  const fallen = DEFECT_KEYS.filter(k => now[k] < ratchet.totals[k]);
  if (fallen.length) {
    console.log(`# readability improved (${fallen.join(', ')}): lower the ratchet in this change`);
  }
});
