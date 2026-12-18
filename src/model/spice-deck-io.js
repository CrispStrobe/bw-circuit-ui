/**
 * SPICE3 netlist deck import/export bridge (SPICE-DECK-IMPORT-UI).
 *
 * Provides a self-contained, deterministic round-trip bridge between standard
 * SPICE3 netlist decks (ngspice-compatible) and `bw-circuit-ui` circuit JSON
 * (`{ parts, wires, annotations }`):
 *
 *   - `importSpiceDeckToCircuit(deckText, opts)` parses `.title`, `*`/`;`
 *     comments, `+` continuation lines, SPICE SI suffixes
 *     (`T/G/MEG/K/M/U/N/P/F`), `.model` declarations, analysis cards
 *     (`.op`/`.tran`/`.ac`/`.dc`), and common SPICE3 elements
 *     (`R`, `C`, `L`, `V`, `I`, `D`, `Q`, `M`, `E`, `G`, `H`, `F`) into a
 *     valid `bw-circuit-ui` circuit JSON object with clean grid auto-layout
 *     and deterministic orthogonal wire routing. Every unsupported or
 *     malformed card is reported in `warnings` — nothing is silently dropped.
 *
 *   - `exportCircuitToSpiceDeck(circuitJson, opts)` serializes a
 *     `bw-circuit-ui` circuit JSON (`parts` + `wires`) into a clean,
 *     ngspice-valid SPICE3 netlist string with title line first, `0` ground
 *     reference net, element cards, required `.model` cards, optional
 *     `.op`/`.tran`/`.ac` analysis card, and `.end`.
 *
 * @module
 */

import { parseSpiceValue, formatSpiceValue } from './si.js';
import { wireEndpoint } from './wire-endpoints.js';

const GRID_STEP = 20;
const DEFAULT_ORIGIN_X = 120;
const DEFAULT_ORIGIN_Y = 100;
const DEFAULT_COL_SPACING = 160;
const DEFAULT_ROW_SPACING = 120;
const TITLE_ANNOTATION_COLOR = '#bfdbfe';

const GROUND_ALIASES = new Set(['0', 'gnd']);

const SUPPORTED_MODEL_TYPES = new Set(['D', 'NPN', 'PNP', 'NMOS', 'PMOS']);

const DEFAULT_MODELS = {
  diode: { name: 'DMOD', type: 'D', params: { IS: 1e-14, N: 1 } },
  zener: { name: 'DZMOD', type: 'D', params: { IS: 1e-14, N: 1, BV: 5.1, IBV: 1e-3 } },
  npn: { name: 'QNPN', type: 'NPN', params: { BF: 100, IS: 1e-14 } },
  pnp: { name: 'QPNP', type: 'PNP', params: { BF: 100, IS: 1e-14 } },
  nmos: { name: 'MNMOD', type: 'NMOS', params: { VTO: 1.5, KP: 2e-3 } },
  pmos: { name: 'MPMOD', type: 'PMOS', params: { VTO: -1.5, KP: 2e-3 } },
};

const KNOWN_PNP_HINT = /(?:^|[^a-z])(pnp|2n3906|2n2907|2n4403|bc556|bc557|bc558|bc327|s8550)/i;
const KNOWN_PMOS_HINT = /(?:^|[^a-z])(pmos|pfet|bs250|irf9\d+|vp\d+|tp06)/i;

/**
 * Parse a SPICE3 numeric value with SI suffixes (`T`, `G`, `MEG`, `K`, `M`,
 * `U`/`µ`/`μ`, `N`, `P`, `F`) and optional trailing unit letters.
 *
 * @param {string|number} token
 * @returns {number} NaN if not a valid SPICE number
 */
export function parseSpiceDeckValue(token) {
  if (typeof token === 'number') return Number.isFinite(token) ? token : NaN;
  if (typeof token !== 'string') return NaN;
  return parseSpiceValue(token);
}

/**
 * Format a finite number using unambiguous SPICE3 suffixes (`MEG` for 1e6,
 * `m` for 1e-3, etc.).
 *
 * @param {number} value
 * @returns {string}
 */
export function formatSpiceDeckValue(value) {
  return formatSpiceValue(value);
}

/** Snap a coordinate to the board grid. */
function snapGrid(n) {
  return Math.round(n / GRID_STEP) * GRID_STEP;
}

/** Strip inline `;` comments outside single/double quotes. */
function stripInlineComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === ';' && !inSingle && !inDouble) return line.slice(0, i);
  }
  return line;
}

/**
 * Preprocess a raw SPICE3 deck into `{ title, cards, warnings }`.
 * Handles title line, `.title`, `*` and `;` comments, `+` continuation lines,
 * and stops at `.end`.
 */
function preprocessSpiceDeck(deckText, opts = {}) {
  const rawLines = String(deckText).split(/\r?\n/);
  const warnings = [];
  const cards = [];
  let title = '';
  let startIdx = 0;

  // SPICE3 rule: line 1 is the title line unless explicitly disabled or a
  // non-.title dot directive starts the file.
  if (rawLines.length > 0 && opts.hasTitle !== false) {
    const first = rawLines[0];
    const firstTrim = first.trim();
    if (/^\.title\b/i.test(firstTrim)) {
      title = firstTrim.replace(/^\.title\b\s*/i, '').trim();
      startIdx = 1;
    } else if (firstTrim.startsWith('*')) {
      title = firstTrim.replace(/^\*+\s*/, '').trim();
      startIdx = 1;
    } else if (firstTrim && !firstTrim.startsWith('.') && !firstTrim.startsWith(';')) {
      title = firstTrim;
      startIdx = 1;
    }
  }

  for (let i = startIdx; i < rawLines.length; i++) {
    const lineNo = i + 1;
    const raw = rawLines[i];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    // Full-line comments (* or ;)
    if (trimmed.startsWith('*') || trimmed.startsWith(';')) continue;

    // Continuation line (+)
    if (trimmed.startsWith('+')) {
      const rest = stripInlineComment(trimmed.slice(1)).trim();
      if (cards.length === 0) {
        warnings.push({
          line: lineNo,
          card: trimmed,
          code: 'orphan-continuation',
          message: `Line ${lineNo}: continuation line '+' has no preceding card`,
        });
      } else if (rest) {
        cards[cards.length - 1].text += ' ' + rest;
      }
      continue;
    }

    const cleaned = stripInlineComment(trimmed).trim();
    if (!cleaned) continue;

    // Standalone .end terminates deck parsing
    if (/^\.end(?:\s|$)/i.test(cleaned)) {
      break;
    }

    // Explicit .title directive anywhere in deck
    if (/^\.title\b/i.test(cleaned)) {
      title = cleaned.replace(/^\.title\b\s*/i, '').trim();
      continue;
    }

    cards.push({ line: lineNo, text: cleaned });
  }

  return { title, cards, warnings };
}

/**
 * Tokenize a SPICE card while keeping parenthesized expressions like
 * `SIN(0 5 1k)` or `(IS=1e-14 BF=200)` intact as single tokens.
 */
function tokenizeCard(text) {
  const tokens = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    while (i < n && /[\s,]/.test(text[i])) i++;
    if (i >= n) break;
    let tok = '';
    let depth = 0;
    while (i < n) {
      const ch = text[i];
      if (ch === '(') {
        depth++;
        tok += ch;
        i++;
      } else if (ch === ')') {
        depth = Math.max(0, depth - 1);
        tok += ch;
        i++;
      } else if (depth === 0 && /[\s,]/.test(ch)) {
        break;
      } else {
        tok += ch;
        i++;
      }
    }
    if (tok) tokens.push(tok);
  }
  return tokens;
}

/** Parse `key=val` pairs from a string or list of tokens. */
function parseKeyValuePairs(str) {
  const out = {};
  const re = /([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^\s,()]+)/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    const key = m[1].toUpperCase();
    const num = parseSpiceDeckValue(m[2]);
    out[key] = Number.isFinite(num) ? num : m[2];
  }
  return out;
}

/** Parse a `.model <name> <type> [(params...)]` card. */
function parseModelCard(card, warnings) {
  const m = /^\.model\s+([^\s(]+)\s+([^\s(]+)(.*)$/i.exec(card.text);
  if (!m) {
    warnings.push({
      line: card.line,
      card: card.text,
      code: 'malformed-model',
      message: `Line ${card.line}: malformed .model card`,
    });
    return null;
  }
  const name = m[1];
  const type = m[2].toUpperCase();
  const rest = m[3].trim();
  const params = parseKeyValuePairs(rest);
  if (!SUPPORTED_MODEL_TYPES.has(type)) {
    warnings.push({
      line: card.line,
      card: card.text,
      code: 'unsupported-model-type',
      message: `Line ${card.line}: unsupported .model type "${type}" for "${name}"`,
    });
  }
  return { name, type, params };
}

/**
 * Parse independent source specification tokens (V or I) after the two nodes.
 * Supports: plain value, `DC <val>`, `AC <mag> [phase]`, `SIN(...)`,
 * `PULSE(...)`, `EXP(...)`, `PWL(...)`.
 */
function parseSourceSpec(tokens, valueKey) {
  const params = {};
  const specParts = [];
  let hasValue = false;
  let i = 0;

  while (i < tokens.length) {
    const tok = tokens[i];
    const upper = tok.toUpperCase();

    if (upper === 'DC' && i + 1 < tokens.length) {
      const v = parseSpiceDeckValue(tokens[i + 1]);
      if (Number.isFinite(v)) {
        params[valueKey] = v;
        specParts.push(`DC ${formatSpiceDeckValue(v)}`);
        hasValue = true;
        i += 2;
        continue;
      }
    }

    if (upper === 'AC') {
      const mag = i + 1 < tokens.length ? parseSpiceDeckValue(tokens[i + 1]) : NaN;
      if (Number.isFinite(mag)) {
        params.acMag = mag;
        let acStr = `AC ${formatSpiceDeckValue(mag)}`;
        i += 2;
        const phase = i < tokens.length ? parseSpiceDeckValue(tokens[i]) : NaN;
        if (Number.isFinite(phase)) {
          params.acPhase = phase;
          acStr += ` ${formatSpiceDeckValue(phase)}`;
          i += 1;
        }
        specParts.push(acStr);
        hasValue = true;
        continue;
      }
    }

    const fnMatch = /^(SIN|PULSE|EXP|PWL)\((.*)\)$/i.exec(tok);
    if (fnMatch) {
      const fnName = fnMatch[1].toUpperCase();
      const args = fnMatch[2].trim().split(/[\s,]+/).filter(Boolean).map(parseSpiceDeckValue);
      if (args.length > 0 && args.every(Number.isFinite)) {
        if (fnName === 'SIN') {
          params.waveform = 'sine';
          params.offset = args[0] ?? 0;
          params.amplitude = args[1] ?? 1;
          params.freq = args[2] ?? 1000;
          if (!hasValue) params[valueKey] = params.offset;
        } else if (fnName === 'PULSE') {
          params.waveform = 'pulse';
          params.v1 = args[0] ?? 0;
          params.v2 = args[1] ?? 5;
          if (args[2] !== undefined) params.td = args[2];
          if (args[3] !== undefined) params.tr = args[3];
          if (args[4] !== undefined) params.tf = args[4];
          if (args[5] !== undefined) params.pw = args[5];
          if (args[6] !== undefined) params.per = args[6];
          if (!hasValue) params[valueKey] = params.v1;
        } else {
          params.waveform = fnName.toLowerCase();
          if (!hasValue) params[valueKey] = args[0] ?? 0;
        }
        specParts.push(`${fnName}(${args.map(formatSpiceDeckValue).join(' ')})`);
        hasValue = true;
        i += 1;
        continue;
      }
    }

    // Handle `SIN` followed by `(args...)` as separate tokens
    if (/^(SIN|PULSE|EXP|PWL)$/i.test(upper) && i + 1 < tokens.length && tokens[i + 1].startsWith('(')) {
      const merged = `${upper}${tokens[i + 1]}`;
      tokens = [...tokens.slice(0, i), merged, ...tokens.slice(i + 2)];
      continue;
    }

    const num = parseSpiceDeckValue(tok);
    if (Number.isFinite(num) && params[valueKey] === undefined) {
      params[valueKey] = num;
      specParts.push(`DC ${formatSpiceDeckValue(num)}`);
      hasValue = true;
      i += 1;
      continue;
    }

    return { ok: false, badToken: tok };
  }

  if (!hasValue) return { ok: false, badToken: '' };
  if (params[valueKey] === undefined) params[valueKey] = 0;
  if (specParts.length > 0) params.spiceSpec = specParts.join(' ');
  return { ok: true, params };
}

/**
 * Import a SPICE3 netlist deck string into a valid `bw-circuit-ui` circuit JSON
 * object `{ vcc, title, parts, wires, annotations, models, analyses, warnings }`.
 *
 * @param {string} deckText
 * @param {object} [opts={}]
 * @param {boolean} [opts.hasTitle=true]
 * @param {number} [opts.originX=120]
 * @param {number} [opts.originY=100]
 * @param {number} [opts.colSpacing=160]
 * @param {number} [opts.rowSpacing=120]
 * @param {number} [opts.maxCols]
 * @returns {{
 *   vcc: number,
 *   title: string,
 *   parts: Array<object>,
 *   wires: Array<object>,
 *   annotations: Array<object>,
 *   models: Array<object>,
 *   analyses: string[],
 *   warnings: Array<{ line: number, card: string, code: string, message: string }>,
 * }}
 */
export function importSpiceDeckToCircuit(deckText, opts = {}) {
  const originX = Number.isFinite(opts.originX) ? opts.originX : DEFAULT_ORIGIN_X;
  const originY = Number.isFinite(opts.originY) ? opts.originY : DEFAULT_ORIGIN_Y;
  const colSpacing = Number.isFinite(opts.colSpacing) ? opts.colSpacing : DEFAULT_COL_SPACING;
  const rowSpacing = Number.isFinite(opts.rowSpacing) ? opts.rowSpacing : DEFAULT_ROW_SPACING;

  if (typeof deckText !== 'string' || !deckText.trim()) {
    return {
      vcc: 5,
      title: '',
      parts: [],
      wires: [],
      annotations: [],
      models: [],
      analyses: [],
      warnings: [{
        line: 1,
        card: '',
        code: 'empty-deck',
        message: 'Empty SPICE deck input',
      }],
    };
  }

  const { title, cards, warnings } = preprocessSpiceDeck(deckText, opts);
  const modelMap = new Map(); // lowercase name -> { name, type, params }
  const models = [];
  const analyses = [];
  const elementCards = [];

  // Pass 1: collect .model and analysis directives; report unsupported directives
  for (const card of cards) {
    if (card.text.startsWith('.')) {
      const directive = card.text.split(/\s+/)[0].toLowerCase();
      if (directive === '.model') {
        const parsed = parseModelCard(card, warnings);
        if (parsed) {
          modelMap.set(parsed.name.toLowerCase(), parsed);
          models.push(parsed);
        }
      } else if (directive === '.op' || directive === '.tran' || directive === '.ac' || directive === '.dc') {
        analyses.push(card.text);
      } else {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'unsupported-directive',
          message: `Line ${card.line}: unsupported SPICE directive "${directive}" skipped`,
        });
      }
      continue;
    }
    elementCards.push(card);
  }

  // Canonical case-insensitive node registry (0 / GND -> '0')
  const canonicalNodeMap = new Map(); // lowercase -> canonical spelling
  const nodeOrder = []; // canonical spellings in first-seen order
  let hasGround = false;

  function canonNode(rawName) {
    const lower = String(rawName).trim().toLowerCase();
    if (GROUND_ALIASES.has(lower)) {
      hasGround = true;
      return '0';
    }
    if (!canonicalNodeMap.has(lower)) {
      canonicalNodeMap.set(lower, rawName.trim());
      nodeOrder.push(rawName.trim());
    }
    return canonicalNodeMap.get(lower);
  }

  // Track unique part IDs
  const usedIds = new Set();
  function uniqueId(rawId) {
    const base = rawId.trim();
    if (!usedIds.has(base)) {
      usedIds.add(base);
      return base;
    }
    let idx = 2;
    while (usedIds.has(`${base}_${idx}`)) idx++;
    const id = `${base}_${idx}`;
    usedIds.add(id);
    return id;
  }

  // Pass 2: parse element cards
  const rawParts = []; // { part, connections: [{ terminal, node }] }

  for (const card of elementCards) {
    const tokens = tokenizeCard(card.text);
    if (tokens.length === 0) continue;
    const refdes = tokens[0];
    const letter = refdes[0].toUpperCase();

    if (letter === 'R' || letter === 'C' || letter === 'L') {
      if (tokens.length < 4) {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'malformed-card',
          message: `Line ${card.line}: ${letter} card "${refdes}" requires 2 nodes and a value`,
        });
        continue;
      }
      const val = parseSpiceDeckValue(tokens[3]);
      if (!Number.isFinite(val)) {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'invalid-value',
          message: `Line ${card.line}: ${letter} card "${refdes}" has unparseable value "${tokens[3]}"`,
        });
        continue;
      }
      const kind = letter === 'R' ? 'resistor' : (letter === 'C' ? 'capacitor' : 'inductor');
      const paramKey = letter === 'R' ? 'ohms' : (letter === 'C' ? 'farads' : 'henrys');
      const params = { [paramKey]: val };
      if (tokens.length > 4) {
        const extra = parseKeyValuePairs(tokens.slice(4).join(' '));
        if (typeof extra.IC === 'number') params.ic = extra.IC;
      }
      const id = uniqueId(refdes);
      rawParts.push({
        part: { id, kind, params, terminals: ['a', 'b'], x: 0, y: 0, rotation: 0 },
        connections: [
          { terminal: 'a', node: canonNode(tokens[1]) },
          { terminal: 'b', node: canonNode(tokens[2]) },
        ],
      });
      continue;
    }

    if (letter === 'V' || letter === 'I') {
      if (tokens.length < 4) {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'malformed-card',
          message: `Line ${card.line}: ${letter} source "${refdes}" requires 2 nodes and a value/waveform`,
        });
        continue;
      }
      const valueKey = letter === 'V' ? 'volts' : 'amps';
      const parsed = parseSourceSpec(tokens.slice(3), valueKey);
      if (!parsed.ok) {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'invalid-source',
          message: `Line ${card.line}: ${letter} source "${refdes}" has unsupported/invalid spec "${parsed.badToken}"`,
        });
        continue;
      }
      const id = uniqueId(refdes);
      const kind = letter === 'V' ? 'vsource' : 'isource';
      // SPICE I-card current flows from node1 to node2; bw-board isource
      // current flows from neg to pos, so map node1->neg, node2->pos.
      const connections = letter === 'V'
        ? [
          { terminal: 'pos', node: canonNode(tokens[1]) },
          { terminal: 'neg', node: canonNode(tokens[2]) },
        ]
        : [
          { terminal: 'neg', node: canonNode(tokens[1]) },
          { terminal: 'pos', node: canonNode(tokens[2]) },
        ];
      rawParts.push({
        part: { id, kind, params: parsed.params, terminals: ['pos', 'neg'], x: 0, y: 0, rotation: 0 },
        connections,
      });
      continue;
    }

    if (letter === 'D') {
      if (tokens.length < 4) {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'malformed-card',
          message: `Line ${card.line}: diode "${refdes}" requires anode, cathode, and model name`,
        });
        continue;
      }
      const modelName = tokens[3];
      const model = modelMap.get(modelName.toLowerCase());
      const isZener = Boolean(model && typeof model.params.BV === 'number');
      const kind = isZener ? 'zener' : 'diode';
      const params = { modelName };
      if (model) {
        if (typeof model.params.IS === 'number') params.is = model.params.IS;
        if (typeof model.params.N === 'number') params.n = model.params.N;
        if (typeof model.params.RS === 'number') params.rs = model.params.RS;
        if (typeof model.params.BV === 'number') params.vz = model.params.BV;
      }
      const id = uniqueId(refdes);
      rawParts.push({
        part: { id, kind, params, terminals: ['anode', 'cathode'], x: 0, y: 0, rotation: 0 },
        connections: [
          { terminal: 'anode', node: canonNode(tokens[1]) },
          { terminal: 'cathode', node: canonNode(tokens[2]) },
        ],
      });
      continue;
    }

    if (letter === 'Q') {
      if (tokens.length < 5) {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'malformed-card',
          message: `Line ${card.line}: BJT "${refdes}" requires C, B, E nodes and model name`,
        });
        continue;
      }
      let modelName = tokens[4];
      // Detect optional 4th substrate node when tokens[5] is a known model
      if (tokens.length >= 6 && !modelMap.has(modelName.toLowerCase()) && modelMap.has(tokens[5].toLowerCase())) {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'bjt-substrate-ignored',
          message: `Line ${card.line}: BJT "${refdes}" 4th substrate node "${tokens[4]}" ignored (3-terminal UI BJT)`,
        });
        modelName = tokens[5];
      }
      const model = modelMap.get(modelName.toLowerCase());
      const isPnp = model
        ? model.type === 'PNP'
        : KNOWN_PNP_HINT.test(modelName);
      const kind = isPnp ? 'pnp' : 'npn';
      const params = { modelName };
      if (model) {
        if (typeof model.params.BF === 'number') params.beta = model.params.BF;
        if (typeof model.params.IS === 'number') params.is = model.params.IS;
        if (typeof model.params.VAF === 'number') params.vaf = model.params.VAF;
      }
      const id = uniqueId(refdes);
      rawParts.push({
        part: { id, kind, params, terminals: ['base', 'collector', 'emitter'], x: 0, y: 0, rotation: 0 },
        connections: [
          { terminal: 'collector', node: canonNode(tokens[1]) },
          { terminal: 'base', node: canonNode(tokens[2]) },
          { terminal: 'emitter', node: canonNode(tokens[3]) },
        ],
      });
      continue;
    }

    if (letter === 'M') {
      if (tokens.length < 5) {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'malformed-card',
          message: `Line ${card.line}: MOSFET "${refdes}" requires D, G, S, [B] nodes and model name`,
        });
        continue;
      }
      // Standard SPICE3 MOSFET has 4 nodes (D G S B) + model; allow 3-node shorthand
      // if tokens.length === 5 and tokens[4] is not a key=val param.
      let bulkRaw = null;
      let modelIdx = 5;
      if (tokens.length === 5 || (tokens.length >= 5 && modelMap.has(tokens[4].toLowerCase()) && !modelMap.has((tokens[5] || '').toLowerCase()))) {
        modelIdx = 4;
      } else {
        bulkRaw = tokens[4];
        modelIdx = 5;
      }
      if (modelIdx >= tokens.length) {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'malformed-card',
          message: `Line ${card.line}: MOSFET "${refdes}" missing model name`,
        });
        continue;
      }
      const modelName = tokens[modelIdx];
      const model = modelMap.get(modelName.toLowerCase());
      const isPmos = model
        ? model.type === 'PMOS'
        : KNOWN_PMOS_HINT.test(modelName);
      const kind = isPmos ? 'pmos' : 'nmos';
      const params = { modelName };
      if (model) {
        if (typeof model.params.VTO === 'number') params.vth = model.params.VTO;
        if (typeof model.params.KP === 'number') params.kp = model.params.KP;
        if (typeof model.params.LAMBDA === 'number') params.lambda = model.params.LAMBDA;
      }
      if (tokens.length > modelIdx + 1) {
        const kv = parseKeyValuePairs(tokens.slice(modelIdx + 1).join(' '));
        if (typeof kv.W === 'number') params.w = kv.W;
        if (typeof kv.L === 'number') params.l = kv.L;
      }
      const drainNode = canonNode(tokens[1]);
      const gateNode = canonNode(tokens[2]);
      const sourceNode = canonNode(tokens[3]);
      if (bulkRaw !== null) {
        const bulkNode = canonNode(bulkRaw);
        params.bulkNode = bulkNode;
        if (bulkNode !== sourceNode) {
          warnings.push({
            line: card.line,
            card: card.text,
            code: 'mosfet-bulk-recorded',
            message: `Line ${card.line}: MOSFET "${refdes}" bulk node "${bulkNode}" differs from source "${sourceNode}" (stored in params.bulkNode)`,
          });
        }
      }
      const id = uniqueId(refdes);
      rawParts.push({
        part: { id, kind, params, terminals: ['gate', 'drain', 'source'], x: 0, y: 0, rotation: 0 },
        connections: [
          { terminal: 'drain', node: drainNode },
          { terminal: 'gate', node: gateNode },
          { terminal: 'source', node: sourceNode },
        ],
      });
      continue;
    }

    if (letter === 'E' || letter === 'G') {
      if (tokens.length < 6) {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'malformed-card',
          message: `Line ${card.line}: ${letter} controlled source "${refdes}" requires 4 nodes and a gain`,
        });
        continue;
      }
      const gain = parseSpiceDeckValue(tokens[5]);
      if (!Number.isFinite(gain)) {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'invalid-value',
          message: `Line ${card.line}: ${letter} controlled source "${refdes}" has unparseable gain "${tokens[5]}"`,
        });
        continue;
      }
      const id = uniqueId(refdes);
      const kind = letter === 'E' ? 'vcvs' : 'vccs';
      const params = letter === 'E' ? { gain } : { gm: gain };
      // Match bw-board sign convention: G-card current flows from node1 to node2,
      // while bw-board vccs positive gm injects into outp from outn.
      const connections = letter === 'E'
        ? [
          { terminal: 'outp', node: canonNode(tokens[1]) },
          { terminal: 'outn', node: canonNode(tokens[2]) },
          { terminal: 'inp', node: canonNode(tokens[3]) },
          { terminal: 'inn', node: canonNode(tokens[4]) },
        ]
        : [
          { terminal: 'outn', node: canonNode(tokens[1]) },
          { terminal: 'outp', node: canonNode(tokens[2]) },
          { terminal: 'inp', node: canonNode(tokens[3]) },
          { terminal: 'inn', node: canonNode(tokens[4]) },
        ];
      rawParts.push({
        part: { id, kind, params, terminals: ['outp', 'outn', 'inp', 'inn'], x: 0, y: 0, rotation: 0 },
        connections,
      });
      continue;
    }

    if (letter === 'H' || letter === 'F') {
      if (tokens.length < 5) {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'malformed-card',
          message: `Line ${card.line}: ${letter} controlled source "${refdes}" requires 2 nodes, control Vsource, and gain`,
        });
        continue;
      }
      const controlSource = tokens[3];
      const gainVal = parseSpiceDeckValue(tokens[4]);
      if (!Number.isFinite(gainVal)) {
        warnings.push({
          line: card.line,
          card: card.text,
          code: 'invalid-value',
          message: `Line ${card.line}: ${letter} controlled source "${refdes}" has unparseable gain "${tokens[4]}"`,
        });
        continue;
      }
      const id = uniqueId(refdes);
      const kind = letter === 'H' ? 'ccvs' : 'cccs';
      const params = letter === 'H'
        ? { controlSource, transresistance: gainVal }
        : { controlSource, gain: gainVal };
      rawParts.push({
        part: { id, kind, params, terminals: ['outp', 'outn'], x: 0, y: 0, rotation: 0 },
        connections: [
          { terminal: 'outp', node: canonNode(tokens[1]) },
          { terminal: 'outn', node: canonNode(tokens[2]) },
        ],
      });
      continue;
    }

    // Any other element card is unsupported: warn explicitly, never silently drop.
    warnings.push({
      line: card.line,
      card: card.text,
      code: 'unsupported-element',
      message: `Line ${card.line}: unsupported SPICE element "${refdes}" skipped`,
    });
  }

  // Pass 3: clean deterministic grid auto-layout
  // Place independent sources in the leftmost column, then remaining elements
  // in rows/columns, and GND1 centered below the grid.
  const sourceEntries = rawParts.filter(e => e.part.kind === 'vsource' || e.part.kind === 'isource');
  const otherEntries = rawParts.filter(e => e.part.kind !== 'vsource' && e.part.kind !== 'isource');

  const maxCols = Number.isInteger(opts.maxCols) && opts.maxCols > 0
    ? opts.maxCols
    : Math.max(2, Math.min(4, Math.ceil(Math.sqrt(Math.max(1, otherEntries.length)))));

  const hasSources = sourceEntries.length > 0;
  const bodyColOffset = hasSources ? 1 : 0;

  let maxRowUsed = 0;
  let maxColUsed = 0;

  sourceEntries.forEach((entry, idx) => {
    entry.part.x = snapGrid(originX);
    entry.part.y = snapGrid(originY + idx * rowSpacing);
    if (idx > maxRowUsed) maxRowUsed = idx;
  });

  otherEntries.forEach((entry, idx) => {
    const col = bodyColOffset + (idx % maxCols);
    const row = Math.floor(idx / maxCols);
    entry.part.x = snapGrid(originX + col * colSpacing);
    entry.part.y = snapGrid(originY + row * rowSpacing);
    if (row > maxRowUsed) maxRowUsed = row;
    if (col > maxColUsed) maxColUsed = col;
  });

  const parts = rawParts.map(e => e.part);

  // Add GND part when node 0 / GND is referenced
  let gndPart = null;
  if (hasGround) {
    const gndId = uniqueId('GND1');
    const centerX = snapGrid(originX + (maxColUsed * colSpacing) / 2);
    const gndY = snapGrid(originY + (maxRowUsed + 1) * rowSpacing);
    gndPart = {
      id: gndId,
      kind: 'gnd',
      params: {},
      terminals: ['gnd'],
      x: centerX,
      y: gndY,
      rotation: 0,
    };
    parts.push(gndPart);
  }

  // Pass 4: deterministic wire routing between shared net nodes
  const partById = new Map(parts.map(p => [p.id, p]));
  const netEndpoints = new Map(); // canonical node -> Array<{ part, terminal }>

  function addNetEndpoint(node, ep) {
    if (!netEndpoints.has(node)) netEndpoints.set(node, []);
    const list = netEndpoints.get(node);
    if (!list.some(x => x.part === ep.part && x.terminal === ep.terminal)) {
      list.push(ep);
    }
  }

  if (gndPart) {
    addNetEndpoint('0', { part: gndPart.id, terminal: 'gnd' });
  }
  for (const entry of rawParts) {
    for (const conn of entry.connections) {
      addNetEndpoint(conn.node, { part: entry.part.id, terminal: conn.terminal });
    }
  }

  // Ordered net keys: '0' first (if present), then first-seen non-ground nets
  const orderedNodes = [];
  if (netEndpoints.has('0')) orderedNodes.push('0');
  for (const n of nodeOrder) {
    if (netEndpoints.has(n)) orderedNodes.push(n);
  }

  const wires = [];
  let wireSeq = 1;

  for (const node of orderedNodes) {
    const eps = netEndpoints.get(node);
    if (!eps || eps.length < 2) continue;

    // Sort endpoints deterministically: GND anchor first for node 0, otherwise
    // left-to-right then top-to-bottom so chain segments stay short & tidy.
    const sorted = [...eps].sort((a, b) => {
      if (node === '0') {
        if (gndPart && a.part === gndPart.id) return -1;
        if (gndPart && b.part === gndPart.id) return 1;
      }
      const pa = partById.get(a.part);
      const pb = partById.get(b.part);
      if (pa.x !== pb.x) return pa.x - pb.x;
      if (pa.y !== pb.y) return pa.y - pb.y;
      if (a.part !== b.part) return a.part.localeCompare(b.part);
      return a.terminal.localeCompare(b.terminal);
    });

    for (let i = 0; i < sorted.length - 1; i++) {
      const from = sorted[i];
      const to = sorted[i + 1];
      const pFrom = partById.get(from.part);
      const pTo = partById.get(to.part);
      const wire = {
        id: `w_${wireSeq++}`,
        netId: node,
        from: { part: from.part, terminal: from.terminal },
        to: { part: to.part, terminal: to.terminal },
      };
      // Deterministic orthogonal L-route bend point when not collinear
      if (pFrom.x !== pTo.x && pFrom.y !== pTo.y) {
        wire.waypoints = [{ x: pTo.x, y: pFrom.y }];
      }
      wires.push(wire);
    }
  }

  // Title annotation (compatible with annotations.js schema)
  const annotations = [];
  if (title) {
    annotations.push({
      id: 'note_1',
      x: snapGrid(originX),
      y: snapGrid(Math.max(20, originY - 60)),
      text: title,
      color: TITLE_ANNOTATION_COLOR,
    });
  }

  // Infer bench vcc from first DC voltage source if available
  const firstDcV = sourceEntries.find(e => e.part.kind === 'vsource' && Number.isFinite(e.part.params.volts) && e.part.params.volts > 0);
  const vcc = firstDcV ? firstDcV.part.params.volts : 5;

  return {
    vcc,
    title,
    parts,
    wires,
    annotations,
    models,
    analyses,
    warnings,
  };
}

// ── Export: bw-circuit-ui circuit JSON → ngspice-valid SPICE3 deck ──────────

/** Sanitize a string for use as a SPICE node or refdes identifier. */
function sanitizeSpiceIdent(str, fallback) {
  const cleaned = String(str ?? '').trim().replace(/[^A-Za-z0-9_]/g, '_');
  return cleaned || fallback;
}

/** Ensure refdes starts with the required SPICE element prefix letter. */
function spiceRefdes(prefix, partId, usedRefdes) {
  const clean = sanitizeSpiceIdent(partId, `${prefix}1`);
  let base = clean[0].toUpperCase() === prefix ? clean : `${prefix}${clean}`;
  if (!usedRefdes.has(base.toLowerCase())) {
    usedRefdes.add(base.toLowerCase());
    return base;
  }
  let idx = 2;
  while (usedRefdes.has(`${base}_${idx}`.toLowerCase())) idx++;
  const candidate = `${base}_${idx}`;
  usedRefdes.add(candidate.toLowerCase());
  return candidate;
}

/** Build union-find net partition from circuit wires. */
function resolveCircuitNets(parts, wires) {
  const parent = new Map();
  const find = (k) => {
    if (!parent.has(k)) parent.set(k, k);
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r);
    let cur = k;
    while (parent.get(cur) !== r) {
      const next = parent.get(cur);
      parent.set(cur, r);
      cur = next;
    }
    return r;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  const epKey = (part, terminal) => `${part}:${terminal}`;
  const netIdAnchor = new Map(); // wire.netId -> first endpoint key
  const rootPreferredName = new Map(); // root -> netId hint

  for (const w of wires || []) {
    const from = wireEndpoint(w, 'from');
    const to = wireEndpoint(w, 'to');
    if (!from || !to || from.board || to.board) continue;
    const fk = epKey(from.part, from.terminal);
    const tk = epKey(to.part, to.terminal);
    union(fk, tk);
    if (typeof w.netId === 'string' && w.netId.trim()) {
      const nid = w.netId.trim();
      if (netIdAnchor.has(nid)) {
        union(netIdAnchor.get(nid), fk);
      } else {
        netIdAnchor.set(nid, fk);
      }
    }
  }

  // Record preferred netId hints after all unions complete
  for (const [nid, anchorKey] of netIdAnchor) {
    const root = find(anchorKey);
    if (!rootPreferredName.has(root)) rootPreferredName.set(root, nid);
  }

  // Identify ground root(s):
  // 1. Any net attached to a gnd/earth part
  const groundRoots = new Set();
  for (const p of parts) {
    if (p.kind === 'gnd' || p.kind === 'earth') {
      const term = (p.terminals && p.terminals[0]) || 'gnd';
      const k = epKey(p.id, term);
      if (parent.has(k)) groundRoots.add(find(k));
    }
  }
  // 2. Fallback: net explicitly named '0' or 'gnd'
  if (groundRoots.size === 0) {
    for (const [root, hint] of rootPreferredName) {
      if (GROUND_ALIASES.has(hint.toLowerCase())) {
        groundRoots.add(root);
      }
    }
  }
  // 3. Fallback: negative terminal of first vsource / battery
  if (groundRoots.size === 0) {
    const firstVs = parts.find(p => p.kind === 'vsource' || p.kind === 'battery');
    if (firstVs) {
      const k = epKey(firstVs.id, 'neg');
      if (parent.has(k)) groundRoots.add(find(k));
    }
  }

  // Assign deterministic SPICE node names to every root
  const rootToNode = new Map();
  const usedNodeNames = new Set(['0']);
  let autoNetIdx = 1;

  function nodeNameForRoot(root) {
    if (rootToNode.has(root)) return rootToNode.get(root);
    if (groundRoots.has(root)) {
      rootToNode.set(root, '0');
      return '0';
    }
    const hint = rootPreferredName.get(root);
    if (hint) {
      const clean = sanitizeSpiceIdent(hint, '');
      if (clean && !GROUND_ALIASES.has(clean.toLowerCase()) && !usedNodeNames.has(clean.toLowerCase())) {
        usedNodeNames.add(clean.toLowerCase());
        rootToNode.set(root, clean);
        return clean;
      }
    }
    while (usedNodeNames.has(`n${autoNetIdx}`)) autoNetIdx++;
    const name = `n${autoNetIdx++}`;
    usedNodeNames.add(name);
    rootToNode.set(root, name);
    return name;
  }

  // Pre-seed deterministic names in wire/part order
  for (const p of parts) {
    for (const t of p.terminals || []) {
      const k = epKey(p.id, t);
      if (parent.has(k)) nodeNameForRoot(find(k));
    }
  }

  return function getNode(partId, terminal) {
    const k = epKey(partId, terminal);
    if (parent.has(k)) return nodeNameForRoot(find(k));
    // Unconnected pin gets a unique floating node name
    const base = `nc_${sanitizeSpiceIdent(partId, 'p')}_${sanitizeSpiceIdent(terminal, 't')}`;
    return base;
  };
}

/** Format a `.model` card from `{ name, type, params }`. */
function formatModelCard(model) {
  const entries = Object.entries(model.params || {})
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${typeof v === 'number' ? formatSpiceDeckValue(v) : v}`);
  return entries.length > 0
    ? `.model ${model.name} ${model.type}(${entries.join(' ')})`
    : `.model ${model.name} ${model.type}`;
}

/** Format an analysis option (string or structured object) into a SPICE directive. */
function formatAnalysisCard(analysis) {
  if (typeof analysis === 'string') {
    const trimmed = analysis.trim();
    if (!trimmed) return null;
    return trimmed.startsWith('.') ? trimmed : `.${trimmed}`;
  }
  if (!analysis || typeof analysis !== 'object') return null;
  const type = String(analysis.type || '').toLowerCase();
  if (type === 'op') return '.op';
  if (type === 'tran') {
    const step = typeof analysis.step === 'number' ? formatSpiceDeckValue(analysis.step) : (analysis.step || '1u');
    const stop = typeof analysis.stop === 'number' ? formatSpiceDeckValue(analysis.stop) : (analysis.stop || '1m');
    const parts = ['.tran', step, stop];
    if (analysis.start !== undefined) {
      parts.push(typeof analysis.start === 'number' ? formatSpiceDeckValue(analysis.start) : String(analysis.start));
      if (analysis.maxStep !== undefined) {
        parts.push(typeof analysis.maxStep === 'number' ? formatSpiceDeckValue(analysis.maxStep) : String(analysis.maxStep));
      }
    }
    if (analysis.uic) parts.push('uic');
    return parts.join(' ');
  }
  if (type === 'ac') {
    const variation = (analysis.variation || 'dec').toLowerCase();
    const points = analysis.points ?? 10;
    const fstart = typeof analysis.fstart === 'number' ? formatSpiceDeckValue(analysis.fstart) : (analysis.fstart || '1');
    const fstop = typeof analysis.fstop === 'number' ? formatSpiceDeckValue(analysis.fstop) : (analysis.fstop || '1MEG');
    return `.ac ${variation} ${points} ${fstart} ${fstop}`;
  }
  return null;
}

/**
 * Format independent source (V or I) value/waveform tail.
 */
function formatSourceTail(params, valueKey, defaultVal) {
  if (typeof params.spiceSpec === 'string' && params.spiceSpec.trim()) {
    return params.spiceSpec.trim();
  }
  const segments = [];
  const dcVal = Number.isFinite(Number(params[valueKey])) ? Number(params[valueKey]) : defaultVal;
  if (params.waveform === 'sine') {
    const vo = Number.isFinite(Number(params.offset)) ? Number(params.offset) : dcVal;
    const va = Number.isFinite(Number(params.amplitude)) ? Number(params.amplitude) : 1;
    const freq = Number.isFinite(Number(params.freq)) ? Number(params.freq) : 1000;
    segments.push(`SIN(${formatSpiceDeckValue(vo)} ${formatSpiceDeckValue(va)} ${formatSpiceDeckValue(freq)})`);
  } else if (params.waveform === 'pulse') {
    const args = [
      params.v1 ?? 0,
      params.v2 ?? 5,
      params.td ?? 0,
      params.tr ?? 1e-9,
      params.tf ?? 1e-9,
      params.pw ?? 5e-4,
      params.per ?? 1e-3,
    ].map(v => formatSpiceDeckValue(Number(v)));
    segments.push(`PULSE(${args.join(' ')})`);
  } else {
    segments.push(`DC ${formatSpiceDeckValue(dcVal)}`);
  }
  if (Number.isFinite(Number(params.acMag))) {
    const acPart = Number.isFinite(Number(params.acPhase))
      ? `AC ${formatSpiceDeckValue(Number(params.acMag))} ${formatSpiceDeckValue(Number(params.acPhase))}`
      : `AC ${formatSpiceDeckValue(Number(params.acMag))}`;
    segments.push(acPart);
  }
  return segments.join(' ');
}

/**
 * Export a `bw-circuit-ui` circuit JSON (`{ parts, wires, annotations? }`) or
 * `Circuit` instance into a clean, ngspice-valid SPICE3 netlist string.
 *
 * @param {object} circuitJson
 * @param {object} [opts={}]
 * @param {string} [opts.title]
 * @param {string|object|false|null} [opts.analysis] - `.op`, `.tran ...`, `.ac ...`, or structured object
 * @param {boolean} [opts.includeDefaultOp=true]
 * @returns {string}
 */
export function exportCircuitToSpiceDeck(circuitJson, opts = {}) {
  const data = (circuitJson && typeof circuitJson.toJSON === 'function')
    ? circuitJson.toJSON()
    : (circuitJson || {});

  const parts = Array.isArray(data.parts) ? data.parts : [];
  const wires = Array.isArray(data.wires) ? data.wires : [];
  const annotations = Array.isArray(data.annotations) ? data.annotations : [];

  const rawTitle = (typeof opts.title === 'string' && opts.title.trim())
    || (typeof data.title === 'string' && data.title.trim())
    || (annotations[0] && typeof annotations[0].text === 'string' && annotations[0].text.trim())
    || 'bw-circuit-ui SPICE3 netlist';
  const titleLine = `* ${rawTitle.replace(/[\r\n]+/g, ' ').trim()}`;

  const getNode = resolveCircuitNets(parts, wires);
  const usedRefdes = new Set();

  // Seed declared models from circuitJson.models if present
  const declaredModels = new Map(); // lowercase name -> { name, type, params }
  for (const m of data.models || []) {
    if (m && typeof m.name === 'string' && typeof m.type === 'string') {
      declaredModels.set(m.name.toLowerCase(), {
        name: m.name,
        type: m.type.toUpperCase(),
        params: { ...(m.params || {}) },
      });
    }
  }

  const emittedModels = new Map(); // lowercase name -> { name, type, params }
  function ensureModel(kind, partParams) {
    const def = DEFAULT_MODELS[kind];
    const requestedName = typeof partParams.modelName === 'string' && partParams.modelName.trim()
      ? sanitizeSpiceIdent(partParams.modelName, def.name)
      : def.name;
    const key = requestedName.toLowerCase();
    if (!emittedModels.has(key)) {
      const existing = declaredModels.get(key);
      if (existing) {
        emittedModels.set(key, existing);
      } else {
        const params = { ...def.params };
        if (kind === 'diode' || kind === 'zener') {
          if (Number.isFinite(Number(partParams.is))) params.IS = Number(partParams.is);
          if (Number.isFinite(Number(partParams.n))) params.N = Number(partParams.n);
          if (Number.isFinite(Number(partParams.rs))) params.RS = Number(partParams.rs);
          if (Number.isFinite(Number(partParams.vz))) params.BV = Number(partParams.vz);
        } else if (kind === 'npn' || kind === 'pnp') {
          if (Number.isFinite(Number(partParams.beta))) params.BF = Number(partParams.beta);
          if (Number.isFinite(Number(partParams.is))) params.IS = Number(partParams.is);
          if (Number.isFinite(Number(partParams.vaf))) params.VAF = Number(partParams.vaf);
        } else if (kind === 'nmos' || kind === 'pmos') {
          if (Number.isFinite(Number(partParams.vth))) params.VTO = Number(partParams.vth);
          if (Number.isFinite(Number(partParams.kp))) params.KP = Number(partParams.kp);
          if (Number.isFinite(Number(partParams.lambda))) params.LAMBDA = Number(partParams.lambda);
        }
        emittedModels.set(key, { name: requestedName, type: def.type, params });
      }
    }
    return emittedModels.get(key).name;
  }

  const elementLines = [];
  const emittedVccRails = new Set();

  for (const part of parts) {
    if (!part || !part.kind) continue;
    const params = part.params || {};
    const kind = part.kind;

    if (kind === 'gnd' || kind === 'earth' || kind === 'breadboard' || kind === 'meter') {
      continue;
    }

    if (kind === 'vcc') {
      const rail = getNode(part.id, (part.terminals && part.terminals[0]) || 'vcc');
      if (rail !== '0' && !emittedVccRails.has(rail)) {
        emittedVccRails.add(rail);
        const ref = spiceRefdes('V', part.id, usedRefdes);
        const volts = Number.isFinite(Number(params.volts))
          ? Number(params.volts)
          : (Number.isFinite(Number(data.vcc)) ? Number(data.vcc) : 5);
        elementLines.push(`${ref} ${rail} 0 DC ${formatSpiceDeckValue(volts)}`);
      }
      continue;
    }

    if (kind === 'resistor') {
      const ref = spiceRefdes('R', part.id, usedRefdes);
      const ohms = Number.isFinite(Number(params.ohms)) ? Number(params.ohms) : 1000;
      elementLines.push(`${ref} ${getNode(part.id, 'a')} ${getNode(part.id, 'b')} ${formatSpiceDeckValue(ohms)}`);
      continue;
    }

    if (kind === 'capacitor' || kind === 'polarized_cap') {
      const ref = spiceRefdes('C', part.id, usedRefdes);
      const farads = Number.isFinite(Number(params.farads)) ? Number(params.farads) : 1e-6;
      const ic = Number.isFinite(Number(params.ic)) ? ` IC=${formatSpiceDeckValue(Number(params.ic))}` : '';
      elementLines.push(`${ref} ${getNode(part.id, 'a')} ${getNode(part.id, 'b')} ${formatSpiceDeckValue(farads)}${ic}`);
      continue;
    }

    if (kind === 'inductor') {
      const ref = spiceRefdes('L', part.id, usedRefdes);
      const henrys = Number.isFinite(Number(params.henrys)) ? Number(params.henrys) : 1e-3;
      const ic = Number.isFinite(Number(params.ic)) ? ` IC=${formatSpiceDeckValue(Number(params.ic))}` : '';
      elementLines.push(`${ref} ${getNode(part.id, 'a')} ${getNode(part.id, 'b')} ${formatSpiceDeckValue(henrys)}${ic}`);
      continue;
    }

    if (kind === 'vsource' || kind === 'battery') {
      const ref = spiceRefdes('V', part.id, usedRefdes);
      const tail = formatSourceTail(params, 'volts', 5);
      elementLines.push(`${ref} ${getNode(part.id, 'pos')} ${getNode(part.id, 'neg')} ${tail}`);
      continue;
    }

    if (kind === 'isource') {
      const ref = spiceRefdes('I', part.id, usedRefdes);
      const tail = formatSourceTail(params, 'amps', 1e-3);
      // Match SPICE I-card current direction (node1 -> node2 = neg -> pos)
      elementLines.push(`${ref} ${getNode(part.id, 'neg')} ${getNode(part.id, 'pos')} ${tail}`);
      continue;
    }

    if (kind === 'diode' || kind === 'zener') {
      const ref = spiceRefdes('D', part.id, usedRefdes);
      const modelName = ensureModel(kind, params);
      elementLines.push(`${ref} ${getNode(part.id, 'anode')} ${getNode(part.id, 'cathode')} ${modelName}`);
      continue;
    }

    if (kind === 'npn' || kind === 'pnp') {
      const ref = spiceRefdes('Q', part.id, usedRefdes);
      const modelName = ensureModel(kind, params);
      elementLines.push(`${ref} ${getNode(part.id, 'collector')} ${getNode(part.id, 'base')} ${getNode(part.id, 'emitter')} ${modelName}`);
      continue;
    }

    if (kind === 'nmos' || kind === 'pmos') {
      const ref = spiceRefdes('M', part.id, usedRefdes);
      const modelName = ensureModel(kind, params);
      const ns = getNode(part.id, 'source');
      const nbulk = (typeof params.bulkNode === 'string' && params.bulkNode.trim())
        ? sanitizeSpiceIdent(params.bulkNode, ns)
        : ns;
      const extra = [];
      if (Number.isFinite(Number(params.w))) extra.push(`W=${formatSpiceDeckValue(Number(params.w))}`);
      if (Number.isFinite(Number(params.l))) extra.push(`L=${formatSpiceDeckValue(Number(params.l))}`);
      const tail = extra.length ? ` ${extra.join(' ')}` : '';
      elementLines.push(`${ref} ${getNode(part.id, 'drain')} ${getNode(part.id, 'gate')} ${ns} ${nbulk} ${modelName}${tail}`);
      continue;
    }

    if (kind === 'vcvs') {
      const ref = spiceRefdes('E', part.id, usedRefdes);
      const gain = Number.isFinite(Number(params.gain)) ? Number(params.gain) : 1;
      elementLines.push(
        `${ref} ${getNode(part.id, 'outp')} ${getNode(part.id, 'outn')} `
        + `${getNode(part.id, 'inp')} ${getNode(part.id, 'inn')} ${formatSpiceDeckValue(gain)}`
      );
      continue;
    }

    if (kind === 'vccs') {
      const ref = spiceRefdes('G', part.id, usedRefdes);
      const gm = Number.isFinite(Number(params.gm)) ? Number(params.gm) : 1e-3;
      // Match SPICE G-card current direction (node1 -> node2 = outn -> outp)
      elementLines.push(
        `${ref} ${getNode(part.id, 'outn')} ${getNode(part.id, 'outp')} `
        + `${getNode(part.id, 'inp')} ${getNode(part.id, 'inn')} ${formatSpiceDeckValue(gm)}`
      );
      continue;
    }

    if (kind === 'ccvs') {
      const ref = spiceRefdes('H', part.id, usedRefdes);
      const ctrl = sanitizeSpiceIdent(params.controlSource || 'V1', 'V1');
      const rm = Number.isFinite(Number(params.transresistance)) ? Number(params.transresistance) : 1;
      elementLines.push(`${ref} ${getNode(part.id, 'outp')} ${getNode(part.id, 'outn')} ${ctrl} ${formatSpiceDeckValue(rm)}`);
      continue;
    }

    if (kind === 'cccs') {
      const ref = spiceRefdes('F', part.id, usedRefdes);
      const ctrl = sanitizeSpiceIdent(params.controlSource || 'V1', 'V1');
      const gain = Number.isFinite(Number(params.gain)) ? Number(params.gain) : 1;
      elementLines.push(`${ref} ${getNode(part.id, 'outp')} ${getNode(part.id, 'outn')} ${ctrl} ${formatSpiceDeckValue(gain)}`);
      continue;
    }

    if (kind === 'opamp') {
      const ref = spiceRefdes('E', part.id, usedRefdes);
      const gain = Number.isFinite(Number(params.gain)) ? Number(params.gain) : 1e5;
      elementLines.push(`${ref} ${getNode(part.id, 'out')} 0 ${getNode(part.id, 'inp')} ${getNode(part.id, 'inn')} ${formatSpiceDeckValue(gain)}`);
      continue;
    }
  }

  const lines = [titleLine, ...elementLines];

  for (const model of emittedModels.values()) {
    lines.push(formatModelCard(model));
  }

  // Analysis card(s)
  if (opts.analysis !== false && opts.analysis !== null) {
    if (opts.analysis !== undefined) {
      const list = Array.isArray(opts.analysis) ? opts.analysis : [opts.analysis];
      for (const item of list) {
        const card = formatAnalysisCard(item);
        if (card) lines.push(card);
      }
    } else if (Array.isArray(data.analyses) && data.analyses.length > 0) {
      for (const a of data.analyses) {
        const card = formatAnalysisCard(a);
        if (card) lines.push(card);
      }
    } else if (opts.includeDefaultOp !== false) {
      lines.push('.op');
    }
  }

  lines.push('.end');
  return lines.join('\n') + '\n';
}
