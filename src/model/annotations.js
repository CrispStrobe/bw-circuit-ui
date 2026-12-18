/**
 * Board text annotations model (UI-ANNOTATE).
 *
 * Lightweight draggable, serializable non-electrical board notes stored on
 * `circuit.annotations`: `[{ id, x, y, text, color }]`.
 *
 * Backward-compatibility guarantees:
 *   - Circuits saved without `annotations` deserialize to `[]`.
 *   - Empty `annotations` omit the key during serialization so legacy
 *     circuit JSON files remain byte-for-byte compatible.
 *   - Annotations are purely visual; they never enter the electrical netlist,
 *     MNA solver, DRC, or schematic projection.
 *
 * @module
 */

export const DEFAULT_ANNOTATION_COLOR = '#fef08a';

export const ANNOTATION_COLORS = [
  '#fef08a', // yellow
  '#bfdbfe', // blue
  '#bbf7d0', // green
  '#fecaca', // red
  '#e9d5ff', // purple
  '#fed7aa', // orange
];

const SAFE_COLOR_RE = /^#[0-9a-fA-F]{3,8}$|^(?:rgb|hsl)a?\([\d\s.,%]+\)$|^[a-zA-Z]{3,20}$/;

/**
 * Sanitize a CSS color value, falling back to DEFAULT_ANNOTATION_COLOR.
 * @param {unknown} color
 * @returns {string}
 */
export function sanitizeAnnotationColor(color) {
  if (typeof color === 'string') {
    const trimmed = color.trim();
    if (SAFE_COLOR_RE.test(trimmed)) return trimmed;
  }
  return DEFAULT_ANNOTATION_COLOR;
}

/**
 * Generate a unique annotation ID (`note_1`, `note_2`, ...) given existing notes.
 * @param {Array<{ id?: string }>} [existing=[]]
 * @returns {string}
 */
export function nextAnnotationId(existing = []) {
  const used = new Set((Array.isArray(existing) ? existing : []).map(a => a?.id).filter(Boolean));
  let n = 1;
  while (used.has(`note_${n}`)) n++;
  return `note_${n}`;
}

/**
 * Normalize a raw annotation record into `{ id, x, y, text, color }`, or null if invalid.
 * @param {unknown} raw
 * @param {string} [fallbackId]
 * @returns {{ id: string, x: number, y: number, text: string, color: string } | null}
 */
export function normalizeAnnotation(raw, fallbackId) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id.trim()
    ? raw.id.trim()
    : (fallbackId || '');
  if (!id) return null;

  const x = Number(raw.x);
  const y = Number(raw.y);
  return {
    id,
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0,
    text: typeof raw.text === 'string' ? raw.text : '',
    color: sanitizeAnnotationColor(raw.color),
  };
}

/**
 * Normalize a list of raw annotations, filtering invalid entries and deduplicating IDs.
 * @param {unknown} list
 * @returns {Array<{ id: string, x: number, y: number, text: string, color: string }>}
 */
export function normalizeAnnotations(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const candidateId = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : nextAnnotationId(out);
    const id = seen.has(candidateId) ? nextAnnotationId(out) : candidateId;
    const norm = normalizeAnnotation({ ...raw, id }, id);
    if (!norm) continue;
    seen.add(norm.id);
    out.push(norm);
  }
  return out;
}

/**
 * Create a new board annotation with safe defaults and a unique ID.
 * @param {{ id?: string, x?: number, y?: number, text?: string, color?: string }} [opts={}]
 * @param {Array<{ id: string }>} [existing=[]]
 * @returns {{ id: string, x: number, y: number, text: string, color: string }}
 */
export function createAnnotation(opts = {}, existing = []) {
  const used = new Set((Array.isArray(existing) ? existing : []).map(a => a?.id).filter(Boolean));
  const requestedId = typeof opts.id === 'string' && opts.id.trim() ? opts.id.trim() : null;
  const id = requestedId && !used.has(requestedId) ? requestedId : nextAnnotationId(existing);
  return normalizeAnnotation({
    id,
    x: opts.x ?? 0,
    y: opts.y ?? 0,
    text: opts.text ?? '',
    color: opts.color ?? DEFAULT_ANNOTATION_COLOR,
  }, id);
}

/**
 * Return a new annotations array with the matching note patched.
 * @param {Array<object>} annotations
 * @param {string} id
 * @param {{ x?: number, y?: number, text?: string, color?: string }} patch
 * @returns {Array<object>}
 */
export function updateAnnotation(annotations, id, patch) {
  if (!Array.isArray(annotations) || !patch || typeof patch !== 'object') return [];
  return annotations.map((note) => {
    if (note.id !== id) return { ...note };
    const nextX = patch.x !== undefined ? Number(patch.x) : note.x;
    const nextY = patch.y !== undefined ? Number(patch.y) : note.y;
    return {
      id: note.id,
      x: Number.isFinite(nextX) ? nextX : note.x,
      y: Number.isFinite(nextY) ? nextY : note.y,
      text: patch.text !== undefined ? String(patch.text) : note.text,
      color: patch.color !== undefined ? sanitizeAnnotationColor(patch.color) : note.color,
    };
  });
}

/**
 * Return a new annotations array with the matching note moved to (x, y).
 * @param {Array<object>} annotations
 * @param {string} id
 * @param {number} x
 * @param {number} y
 * @returns {Array<object>}
 */
export function moveAnnotation(annotations, id, x, y) {
  return updateAnnotation(annotations, id, { x, y });
}

/**
 * Return a new annotations array with the matching note removed.
 * @param {Array<object>} annotations
 * @param {string} id
 * @returns {Array<object>}
 */
export function removeAnnotation(annotations, id) {
  if (!Array.isArray(annotations)) return [];
  return annotations.filter(note => note.id !== id).map(note => ({ ...note }));
}

/**
 * Serialize annotations for `circuit.json`.
 * Returns `undefined` when empty so callers can omit the `annotations` field
 * for 100% backward compatibility with existing circuits.
 *
 * @param {Array<object> | null | undefined} annotations
 * @returns {Array<{ id: string, x: number, y: number, text: string, color: string }> | undefined}
 */
export function serializeAnnotations(annotations) {
  const norm = normalizeAnnotations(annotations);
  return norm.length > 0 ? norm : undefined;
}

/**
 * Deserialize annotations from a parsed `circuit.json` object (or array).
 * Always returns an array (`[]` when absent or invalid).
 *
 * @param {object | Array<object> | null | undefined} data
 * @returns {Array<{ id: string, x: number, y: number, text: string, color: string }>}
 */
export function deserializeAnnotations(data) {
  if (Array.isArray(data)) return normalizeAnnotations(data);
  if (data && typeof data === 'object' && Array.isArray(data.annotations)) {
    return normalizeAnnotations(data.annotations);
  }
  return [];
}
