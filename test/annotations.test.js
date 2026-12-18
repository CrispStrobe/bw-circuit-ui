import './_setup.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ANNOTATION_COLOR,
  ANNOTATION_COLORS,
  sanitizeAnnotationColor,
  createAnnotation,
  normalizeAnnotation,
  normalizeAnnotations,
  updateAnnotation,
  moveAnnotation,
  removeAnnotation,
  serializeAnnotations,
  deserializeAnnotations,
} from '../src/model/annotations.js';
import { Circuit } from '../src/model/circuit.js';

describe('UI-ANNOTATE: board text annotations model', () => {
  it('creates, updates, moves, and removes notes immutably with unique IDs', () => {
    const n1 = createAnnotation({ x: 40, y: 80, text: 'I2C pull-ups 4.7k' });
    assert.equal(n1.id, 'note_1');
    assert.equal(n1.x, 40);
    assert.equal(n1.y, 80);
    assert.equal(n1.text, 'I2C pull-ups 4.7k');
    assert.equal(n1.color, DEFAULT_ANNOTATION_COLOR);

    const n2 = createAnnotation({ x: 120, y: 200, text: '3.3V only', color: ANNOTATION_COLORS[1] }, [n1]);
    assert.equal(n2.id, 'note_2');
    assert.equal(n2.color, ANNOTATION_COLORS[1]);

    const moved = moveAnnotation([n1, n2], 'note_1', 150, 95);
    assert.equal(moved[0].x, 150);
    assert.equal(moved[0].y, 95);
    assert.equal(n1.x, 40, 'original note is not mutated');

    const patched = updateAnnotation(moved, 'note_2', { text: '3.3V rail', color: '#bbf7d0' });
    assert.equal(patched[1].text, '3.3V rail');
    assert.equal(patched[1].color, '#bbf7d0');

    const removed = removeAnnotation(patched, 'note_1');
    assert.equal(removed.length, 1);
    assert.equal(removed[0].id, 'note_2');
  });

  it('sanitizes invalid colors, coordinates, and duplicate IDs safely', () => {
    assert.equal(sanitizeAnnotationColor('#bfdbfe'), '#bfdbfe');
    assert.equal(sanitizeAnnotationColor('javascript:alert(1)'), DEFAULT_ANNOTATION_COLOR);
    assert.equal(sanitizeAnnotationColor(null), DEFAULT_ANNOTATION_COLOR);

    assert.equal(normalizeAnnotation(null), null);
    assert.equal(normalizeAnnotation('bad'), null);

    const list = normalizeAnnotations([
      { id: 'dup', x: 10, y: 20, text: 'first', color: '#fecaca' },
      { id: 'dup', x: Number.NaN, y: Infinity, text: 'second', color: 'not a color!!' },
      null,
      42,
    ]);
    assert.equal(list.length, 2);
    assert.equal(list[0].id, 'dup');
    assert.notEqual(list[1].id, 'dup');
    assert.equal(list[1].x, 0);
    assert.equal(list[1].y, 0);
    assert.equal(list[1].color, DEFAULT_ANNOTATION_COLOR);
  });

  it('omits empty annotations on serialize and defaults absent field to [] on deserialize', () => {
    assert.equal(serializeAnnotations([]), undefined);
    assert.equal(serializeAnnotations(null), undefined);
    assert.deepEqual(deserializeAnnotations({ vcc: 5, parts: [], wires: [] }), []);
    assert.deepEqual(deserializeAnnotations(null), []);

    const notes = [{ id: 'note_1', x: 12, y: 34, text: 'Test', color: '#fef08a' }];
    assert.deepEqual(serializeAnnotations(notes), notes);
    assert.deepEqual(deserializeAnnotations({ annotations: notes }), notes);
  });

  it('round-trips through Circuit.toJSON / Circuit.fromJSON and preserves 100% backward compatibility', () => {
    // Existing circuit without annotations: toJSON() must NOT add an annotations key
    const legacyJson = {
      vcc: 5,
      parts: [
        { id: 'vcc1', kind: 'vcc', params: {}, x: 0, y: 0 },
        { id: 'gnd1', kind: 'gnd', params: {}, x: 100, y: 0 },
      ],
      wires: [],
    };
    const legacyCircuit = Circuit.fromJSON(legacyJson);
    assert.deepEqual(legacyCircuit.annotations, []);
    const reserialized = legacyCircuit.toJSON();
    assert.equal('annotations' in reserialized, false, 'empty annotations omitted for backward compatibility');

    // Adding, moving, editing, and round-tripping annotations
    const added = legacyCircuit.addAnnotation({ x: 50, y: 60, text: 'Power rail', color: '#bfdbfe' });
    assert.equal(legacyCircuit.annotations.length, 1);
    assert.equal(legacyCircuit.parts.length, 2, 'annotations never pollute parts');
    assert.equal(legacyCircuit.wires.length, 0, 'annotations never pollute wires');

    legacyCircuit.moveAnnotation(added.id, 180, 90);
    legacyCircuit.updateAnnotation(added.id, { text: '5V power rail' });

    const saved = legacyCircuit.toJSON();
    assert.equal(saved.annotations.length, 1);
    assert.deepEqual(saved.annotations[0], {
      id: added.id,
      x: 180,
      y: 90,
      text: '5V power rail',
      color: '#bfdbfe',
    });

    const reloaded = Circuit.fromJSON(saved);
    assert.deepEqual(reloaded.annotations, saved.annotations);

    // Undo / redo support
    assert.equal(legacyCircuit.removeAnnotation(added.id), true);
    assert.equal(legacyCircuit.annotations.length, 0);
    assert.equal(legacyCircuit.undo(), true);
    assert.equal(legacyCircuit.annotations.length, 1);
    assert.equal(legacyCircuit.annotations[0].text, '5V power rail');
    assert.equal(legacyCircuit.redo(), true);
    assert.equal(legacyCircuit.annotations.length, 0);
  });
});
