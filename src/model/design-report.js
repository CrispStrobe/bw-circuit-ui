/**
 * Self-contained HTML Design Verification Reports & Zero-Backend Sharing (UI-REPORTS-SHARE):
 * - Selectable-section, zero-external-dependency, XSS-safe offline HTML design
 *   verification report generator with printable CSS, AbortSignal cancellation,
 *   and progress reporting
 * - Deterministic URL-fragment (`#cw1=...`) circuit share link encoder/decoder
 *   using UTF-8 Base64URL with version tag and size/schema validation
 *
 * Zero dependencies; safe in both browser and Node.js.
 * @module
 */

/** Ordered list of supported report section identifiers. */
export const REPORT_SECTIONS = Object.freeze([
  'schematicSvg',
  'bom',
  'energyLedger',
  'derating',
  'analyses',
  'toleranceYield',
  'measures',
  'diagnostics',
]);

/** Versioned URL fragment prefix for zero-backend circuit sharing. */
export const SHARE_FRAGMENT_VERSION = 'cw1';
export const SHARE_FRAGMENT_PREFIX = `#${SHARE_FRAGMENT_VERSION}=`;

/** Default maximum serialized byte size for URL-fragment share payloads (64 KiB). */
export const DEFAULT_MAX_SHARE_BYTES = 64 * 1024;

// ── HTML & SVG Escaping / Sanitization ──────────────────────────────────────

/**
 * Escape untrusted text for safe HTML interpolation (text content and attributes).
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Sanitize an inline SVG string so embedded schematics/plots cannot execute
 * scripts or trigger event handlers in the offline HTML report.
 *
 * Strips `<script>`, `<foreignObject>`, `<iframe>`, `<object>`, `<embed>`,
 * inline `on*` event handler attributes, and `javascript:` / `vbscript:` /
 * `data:text/html` URLs.
 *
 * @param {string} svg
 * @returns {string}
 */
export function sanitizeSvg(svg) {
  if (typeof svg !== 'string') return '';
  let clean = svg;
  // Strip dangerous elements with content
  clean = clean.replace(/<\s*(script|foreignObject|iframe|object|embed|style\s+[^>]*expression)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  // Strip self-closing or unclosed dangerous tags
  clean = clean.replace(/<\s*(script|foreignObject|iframe|object|embed)\b[^>]*\/?>/gi, '');
  // Strip inline event handler attributes (onload=, onclick=, onerror=, etc.)
  clean = clean.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // Neutralize javascript:/vbscript:/data:text/html in href / xlink:href / src
  clean = clean.replace(
    /(\s(?:xlink:)?(?:href|src)\s*=\s*)(["'])\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"']*\2/gi,
    '$1$2#$2',
  );
  clean = clean.replace(
    /(\s(?:xlink:)?(?:href|src)\s*=\s*)(?:javascript|vbscript):[^\s>]+/gi,
    '$1"#"',
  );
  return clean.trim();
}

// ── Formatting Helpers ──────────────────────────────────────────────────────

function formatNumber(val, digits = 3) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return String(val ?? '—');
  if (val === 0) return '0';
  const abs = Math.abs(val);
  if (abs >= 1e6 || abs < 1e-3) return val.toExponential(digits);
  return Number(val.toPrecision(digits + 1)).toString();
}

function formatPowerW(watts) {
  if (typeof watts !== 'number' || !Number.isFinite(watts)) return '—';
  const abs = Math.abs(watts);
  if (abs === 0) return '0 W';
  if (abs < 1e-6) return `${(watts * 1e9).toFixed(2)} nW`;
  if (abs < 1e-3) return `${(watts * 1e6).toFixed(2)} µW`;
  if (abs < 1) return `${(watts * 1e3).toFixed(2)} mW`;
  return `${watts.toFixed(3)} W`;
}

function makeAbortError() {
  const err = new Error('Design report generation was aborted');
  err.name = 'AbortError';
  return err;
}

function checkAborted(signal) {
  if (signal && signal.aborted) {
    throw makeAbortError();
  }
}

function resolveEnabledSections(payload, sectionsOpt) {
  if (Array.isArray(sectionsOpt)) {
    const allowed = new Set(sectionsOpt.map((s) => String(s)));
    return REPORT_SECTIONS.filter((s) => allowed.has(s));
  }
  if (sectionsOpt && typeof sectionsOpt === 'object') {
    return REPORT_SECTIONS.filter((s) => Boolean(sectionsOpt[s]));
  }
  // Default: include every section present in payload
  return REPORT_SECTIONS.filter((s) => {
    const val = payload?.[s];
    if (val === undefined || val === null) return false;
    if (typeof val === 'string') return val.trim().length > 0;
    if (Array.isArray(val)) return val.length > 0;
    if (typeof val === 'object') return Object.keys(val).length > 0;
    return Boolean(val);
  });
}

// ── Section Renderers ───────────────────────────────────────────────────────

function renderSchematicSection(svg) {
  if (typeof svg !== 'string' || !svg.trim()) {
    return `<section class="cw-section" data-section="schematicSvg">
  <h2>Schematic</h2>
  <p class="cw-empty">No schematic SVG provided.</p>
</section>`;
  }
  return `<section class="cw-section" data-section="schematicSvg">
  <h2>Schematic</h2>
  <figure class="cw-schematic">${sanitizeSvg(svg)}</figure>
</section>`;
}

function renderBomSection(bom) {
  const rows = Array.isArray(bom) ? bom : (Array.isArray(bom?.rows) ? bom.rows : []);
  if (rows.length === 0) {
    return `<section class="cw-section" data-section="bom">
  <h2>Bill of Materials</h2>
  <p class="cw-empty">No BOM items recorded.</p>
</section>`;
  }

  const body = rows.map((row) => {
    const ref = row.ref ?? row.refs ?? row.id ?? row.designator ?? '—';
    const refStr = Array.isArray(ref) ? ref.join(', ') : String(ref);
    const kind = row.kind ?? row.type ?? row.category ?? '—';
    const value = row.value ?? row.spec ?? '—';
    const qty = row.qty ?? row.quantity ?? row.count ?? 1;
    const notes = row.notes ?? row.footprint ?? row.package ?? '';
    return `<tr>
      <td>${escapeHtml(refStr)}</td>
      <td>${escapeHtml(kind)}</td>
      <td>${escapeHtml(value)}</td>
      <td class="cw-num">${escapeHtml(qty)}</td>
      <td>${escapeHtml(notes)}</td>
    </tr>`;
  }).join('\n');

  return `<section class="cw-section" data-section="bom">
  <h2>Bill of Materials</h2>
  <table class="cw-table">
    <thead><tr><th>Reference</th><th>Kind</th><th>Value</th><th class="cw-num">Qty</th><th>Notes</th></tr></thead>
    <tbody>${body}</tbody>
  </table>
</section>`;
}

function renderEnergyLedgerSection(ledger) {
  if (!ledger || typeof ledger !== 'object') {
    return `<section class="cw-section" data-section="energyLedger">
  <h2>Energy &amp; Power Ledger</h2>
  <p class="cw-empty">No energy ledger data provided.</p>
</section>`;
  }

  const kpis = [
    { label: 'Total Sourced', value: formatPowerW(ledger.totalSourcedW) },
    { label: 'Total Load', value: formatPowerW(ledger.totalLoadW) },
    { label: 'Total Dissipated', value: formatPowerW(ledger.totalDissipatedW) },
    {
      label: 'Efficiency',
      value: typeof ledger.efficiencyPct === 'number' && Number.isFinite(ledger.efficiencyPct)
        ? `${ledger.efficiencyPct.toFixed(1)}%`
        : '—',
    },
    { label: 'Conservation Residual', value: formatPowerW(ledger.conservationResidualW) },
  ];

  const kpiHtml = kpis.map((k) =>
    `<div class="cw-kpi"><div class="cw-kpi-label">${escapeHtml(k.label)}</div><div class="cw-kpi-val">${escapeHtml(k.value)}</div></div>`,
  ).join('');

  const entries = Array.isArray(ledger.entries) ? ledger.entries : [];
  const tableHtml = entries.length > 0
    ? `<table class="cw-table">
    <thead><tr><th>Part</th><th>Kind</th><th>Role</th><th class="cw-num">Power</th><th class="cw-num">Rated</th><th>Status</th></tr></thead>
    <tbody>${entries.map((e) => {
      const status = e.overRated
        ? '<span class="cw-badge cw-fail">OVER-RATED</span>'
        : '<span class="cw-badge cw-pass">OK</span>';
      return `<tr>
        <td>${escapeHtml(e.id)}</td>
        <td>${escapeHtml(e.kind)}</td>
        <td>${escapeHtml(e.role ?? '—')}</td>
        <td class="cw-num">${escapeHtml(formatPowerW(e.powerW))}</td>
        <td class="cw-num">${e.ratedPowerW != null ? escapeHtml(formatPowerW(e.ratedPowerW)) : '—'}</td>
        <td>${status}</td>
      </tr>`;
    }).join('\n')}</tbody>
  </table>`
    : '';

  return `<section class="cw-section" data-section="energyLedger">
  <h2>Energy &amp; Power Ledger</h2>
  <div class="cw-kpi-grid">${kpiHtml}</div>
  ${tableHtml}
</section>`;
}

function renderDeratingSection(derating) {
  const rows = Array.isArray(derating) ? derating : (Array.isArray(derating?.entries) ? derating.entries : []);
  if (rows.length === 0) {
    return `<section class="cw-section" data-section="derating">
  <h2>Component Derating</h2>
  <p class="cw-empty">No derating entries recorded.</p>
</section>`;
  }

  const body = rows.map((r) => {
    const util = typeof r.utilizationPct === 'number'
      ? r.utilizationPct
      : (typeof r.utilization === 'number' ? r.utilization * 100 : null);
    const statusRaw = r.status ?? (util != null ? (util > 100 ? 'FAIL' : util > 80 ? 'WARN' : 'PASS') : 'INFO');
    const upper = String(statusRaw).toUpperCase();
    const cls = upper === 'FAIL' || upper === 'OVER' ? 'cw-fail' : upper === 'WARN' ? 'cw-warn' : 'cw-pass';
    return `<tr>
      <td>${escapeHtml(r.part ?? r.id ?? '—')}</td>
      <td>${escapeHtml(r.parameter ?? r.metric ?? 'Power')}</td>
      <td class="cw-num">${escapeHtml(r.actual ?? '—')}</td>
      <td class="cw-num">${escapeHtml(r.rated ?? r.limit ?? '—')}</td>
      <td class="cw-num">${util != null && Number.isFinite(util) ? `${util.toFixed(1)}%` : '—'}</td>
      <td><span class="cw-badge ${cls}">${escapeHtml(upper)}</span></td>
    </tr>`;
  }).join('\n');

  return `<section class="cw-section" data-section="derating">
  <h2>Component Derating</h2>
  <table class="cw-table">
    <thead><tr><th>Part</th><th>Parameter</th><th class="cw-num">Actual</th><th class="cw-num">Rated</th><th class="cw-num">Utilization</th><th>Status</th></tr></thead>
    <tbody>${body}</tbody>
  </table>
</section>`;
}

function renderAnalysesSection(analyses) {
  const list = Array.isArray(analyses) ? analyses : [];
  if (list.length === 0) {
    return `<section class="cw-section" data-section="analyses">
  <h2>Simulation Analyses</h2>
  <p class="cw-empty">No simulation analyses recorded.</p>
</section>`;
  }

  const cards = list.map((a) => {
    const title = a.title ?? a.name ?? a.type ?? 'Analysis';
    const summary = a.summary ? `<p class="cw-note">${escapeHtml(a.summary)}</p>` : '';
    const metrics = a.metrics && typeof a.metrics === 'object'
      ? `<dl class="cw-kv">${Object.entries(a.metrics).map(([k, v]) =>
        `<div class="cw-kv-item"><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(typeof v === 'number' ? formatNumber(v) : v)}</dd></div>`,
      ).join('')}</dl>`
      : '';
    const plot = typeof a.svg === 'string' && a.svg.trim()
      ? `<div class="cw-plot">${sanitizeSvg(a.svg)}</div>`
      : '';
    return `<article class="cw-card">
      <h3>${escapeHtml(title)}</h3>
      ${summary}
      ${metrics}
      ${plot}
    </article>`;
  }).join('\n');

  return `<section class="cw-section" data-section="analyses">
  <h2>Simulation Analyses</h2>
  ${cards}
</section>`;
}

function renderToleranceYieldSection(ty) {
  if (!ty || typeof ty !== 'object') {
    return `<section class="cw-section" data-section="toleranceYield">
  <h2>Tolerance &amp; Yield Analysis</h2>
  <p class="cw-empty">No tolerance yield data provided.</p>
</section>`;
  }

  const totalRuns = ty.totalRuns ?? ty.runs ?? (Array.isArray(ty.corners) ? ty.corners.length : 0);
  const passRuns = ty.passRuns ?? ty.passed ?? (Array.isArray(ty.corners) ? ty.corners.filter((c) => c.pass !== false).length : 0);
  const yieldPct = typeof ty.yieldPct === 'number' && Number.isFinite(ty.yieldPct)
    ? ty.yieldPct
    : (totalRuns > 0 ? (passRuns / totalRuns) * 100 : 0);

  const kpis = [
    { label: 'Yield', value: `${yieldPct.toFixed(1)}%` },
    { label: 'Passing Runs', value: `${passRuns} / ${totalRuns}` },
    ...(ty.worstMin !== undefined ? [{ label: 'Worst Min', value: formatNumber(ty.worstMin) }] : []),
    ...(ty.worstMax !== undefined ? [{ label: 'Worst Max', value: formatNumber(ty.worstMax) }] : []),
  ];

  const kpiHtml = kpis.map((k) =>
    `<div class="cw-kpi"><div class="cw-kpi-label">${escapeHtml(k.label)}</div><div class="cw-kpi-val">${escapeHtml(k.value)}</div></div>`,
  ).join('');

  const corners = Array.isArray(ty.corners) ? ty.corners : [];
  const cornerTable = corners.length > 0
    ? `<table class="cw-table">
    <thead><tr><th>Corner</th><th>Metric</th><th class="cw-num">Value</th><th>Verdict</th></tr></thead>
    <tbody>${corners.map((c) => {
      const pass = c.pass !== false;
      return `<tr>
        <td>${escapeHtml(c.label ?? c.id ?? '—')}</td>
        <td>${escapeHtml(c.metric ?? '—')}</td>
        <td class="cw-num">${escapeHtml(typeof c.value === 'number' ? formatNumber(c.value) : (c.value ?? '—'))}</td>
        <td><span class="cw-badge ${pass ? 'cw-pass' : 'cw-fail'}">${pass ? 'PASS' : 'FAIL'}</span></td>
      </tr>`;
    }).join('\n')}</tbody>
  </table>`
    : '';

  return `<section class="cw-section" data-section="toleranceYield">
  <h2>Tolerance &amp; Yield Analysis</h2>
  <div class="cw-kpi-grid">${kpiHtml}</div>
  ${cornerTable}
</section>`;
}

function renderMeasuresSection(measures) {
  const list = Array.isArray(measures) ? measures : [];
  if (list.length === 0) {
    return `<section class="cw-section" data-section="measures">
  <h2>Verification Measures</h2>
  <p class="cw-empty">No verification measures recorded.</p>
</section>`;
  }

  const body = list.map((m) => {
    const pass = m.pass === true || String(m.status || '').toUpperCase() === 'PASS';
    const verdict = pass ? 'PASS' : 'FAIL';
    const cls = pass ? 'cw-pass' : 'cw-fail';
    const valStr = typeof m.value === 'number'
      ? `${formatNumber(m.value)}${m.unit ? ` ${m.unit}` : ''}`
      : String(m.value ?? '—');
    return `<tr>
      <td>${escapeHtml(m.name ?? m.id ?? '—')}</td>
      <td class="cw-num">${escapeHtml(valStr)}</td>
      <td>${escapeHtml(m.spec ?? m.target ?? '—')}</td>
      <td class="cw-num">${escapeHtml(m.margin ?? '—')}</td>
      <td><span class="cw-badge ${cls}">${verdict}</span></td>
    </tr>`;
  }).join('\n');

  return `<section class="cw-section" data-section="measures">
  <h2>Verification Measures</h2>
  <table class="cw-table">
    <thead><tr><th>Measure</th><th class="cw-num">Measured</th><th>Specification</th><th class="cw-num">Margin</th><th>Verdict</th></tr></thead>
    <tbody>${body}</tbody>
  </table>
</section>`;
}

function renderDiagnosticsSection(diagnostics) {
  const list = Array.isArray(diagnostics) ? diagnostics : [];
  if (list.length === 0) {
    return `<section class="cw-section" data-section="diagnostics">
  <h2>Diagnostics &amp; DRC</h2>
  <p class="cw-empty">No diagnostics reported.</p>
</section>`;
  }

  const items = list.map((d) => {
    const sev = String(d.severity ?? d.level ?? 'info').toUpperCase();
    const cls = sev === 'ERROR' || sev === 'FAIL' ? 'cw-fail' : sev === 'WARN' || sev === 'WARNING' ? 'cw-warn' : 'cw-info';
    const code = d.code ? `<code>${escapeHtml(d.code)}</code> ` : '';
    const loc = d.part ?? d.node ?? d.location;
    const locHtml = loc ? ` <span class="cw-muted">(${escapeHtml(loc)})</span>` : '';
    return `<li class="cw-diag-item"><span class="cw-badge ${cls}">${escapeHtml(sev)}</span> ${code}${escapeHtml(d.message ?? String(d))}${locHtml}</li>`;
  }).join('\n');

  return `<section class="cw-section" data-section="diagnostics">
  <h2>Diagnostics &amp; DRC</h2>
  <ul class="cw-diag-list">${items}</ul>
</section>`;
}

const REPORT_CSS = `
:root {
  --bg: #ffffff;
  --fg: #0f172a;
  --muted: #475569;
  --border: #cbd5e1;
  --surface: #f8fafc;
  --pass-bg: #dcfce7;
  --pass-fg: #166534;
  --fail-bg: #fee2e2;
  --fail-fg: #991b1b;
  --warn-bg: #fef3c7;
  --warn-fg: #92400e;
  --info-bg: #e0f2fe;
  --info-fg: #075985;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 24px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 14px;
  line-height: 1.5;
  color: var(--fg);
  background: var(--bg);
}
.cw-report { max-width: 1040px; margin: 0 auto; }
.cw-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  padding-bottom: 16px;
  margin-bottom: 20px;
  border-bottom: 2px solid var(--fg);
}
.cw-header h1 { margin: 0 0 4px; font-size: 22px; }
.cw-meta { color: var(--muted); font-size: 12px; }
.cw-section { margin: 20px 0; break-inside: avoid; }
.cw-section h2 {
  margin: 0 0 10px;
  font-size: 16px;
  border-bottom: 1px solid var(--border);
  padding-bottom: 4px;
}
.cw-schematic, .cw-plot {
  margin: 0;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  overflow-x: auto;
}
.cw-schematic svg, .cw-plot svg { max-width: 100%; height: auto; display: block; margin: 0 auto; }
.cw-table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
.cw-table th, .cw-table td {
  padding: 6px 10px;
  border: 1px solid var(--border);
  text-align: left;
}
.cw-table th { background: var(--surface); font-weight: 600; }
.cw-num { text-align: right; font-variant-numeric: tabular-nums; }
.cw-kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
  margin-bottom: 10px;
}
.cw-kpi {
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
}
.cw-kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
.cw-kpi-val { font-size: 16px; font-weight: 600; margin-top: 2px; font-variant-numeric: tabular-nums; }
.cw-card {
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
  margin-bottom: 10px;
  break-inside: avoid;
}
.cw-card h3 { margin: 0 0 6px; font-size: 14px; }
.cw-kv { display: flex; flex-wrap: wrap; gap: 12px; margin: 6px 0; }
.cw-kv-item { background: var(--surface); padding: 4px 8px; border-radius: 4px; border: 1px solid var(--border); }
.cw-kv-item dt { font-size: 11px; color: var(--muted); }
.cw-kv-item dd { margin: 0; font-weight: 600; }
.cw-badge {
  display: inline-block;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
}
.cw-pass { background: var(--pass-bg); color: var(--pass-fg); }
.cw-fail { background: var(--fail-bg); color: var(--fail-fg); }
.cw-warn { background: var(--warn-bg); color: var(--warn-fg); }
.cw-info { background: var(--info-bg); color: var(--info-fg); }
.cw-diag-list { list-style: none; padding: 0; margin: 0; }
.cw-diag-item { padding: 6px 0; border-bottom: 1px solid var(--border); }
.cw-empty, .cw-muted, .cw-note { color: var(--muted); }
.cw-footer { margin-top: 28px; padding-top: 10px; border-top: 1px solid var(--border); font-size: 11px; color: var(--muted); }
@media print {
  body { padding: 0; font-size: 11pt; }
  .cw-report { max-width: none; }
  .cw-section, .cw-card, .cw-table tr { break-inside: avoid; page-break-inside: avoid; }
  .cw-kpi, .cw-schematic, .cw-table th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`.trim();

/**
 * Generate a self-contained, zero-external-dependency, XSS-safe offline HTML
 * design verification report.
 *
 * @param {object} payload Report data payload
 * @param {string} [payload.title]
 * @param {string} [payload.subtitle]
 * @param {string} [payload.author]
 * @param {string} [payload.timestamp]
 * @param {string} [payload.schematicSvg]
 * @param {Array<object>} [payload.bom]
 * @param {object} [payload.energyLedger]
 * @param {Array<object>} [payload.derating]
 * @param {Array<object>} [payload.analyses]
 * @param {object} [payload.toleranceYield]
 * @param {Array<object>} [payload.measures]
 * @param {Array<object>} [payload.diagnostics]
 * @param {{
 *   title?: string,
 *   sections?: Array<string> | Record<string, boolean>,
 *   signal?: AbortSignal,
 *   onProgress?: (info: { completed: number, total: number, section: string, fraction: number }) => void,
 * }} [opts]
 * @returns {string} Standalone HTML5 document string
 */
export function generateHtmlDesignReport(payload = {}, opts = {}) {
  const data = payload && typeof payload === 'object' ? payload : {};
  const signal = opts?.signal;
  const onProgress = typeof opts?.onProgress === 'function' ? opts.onProgress : null;

  checkAborted(signal);

  const title = opts?.title ?? data.title ?? data.name ?? 'Circuit Design Verification Report';
  const subtitle = opts?.subtitle ?? data.subtitle ?? '';
  const author = opts?.author ?? data.author ?? '';
  const timestamp = opts?.timestamp ?? data.timestamp ?? '';

  const enabledSections = resolveEnabledSections(data, opts?.sections);
  const total = enabledSections.length;

  const renderers = {
    schematicSvg: () => renderSchematicSection(data.schematicSvg),
    bom: () => renderBomSection(data.bom),
    energyLedger: () => renderEnergyLedgerSection(data.energyLedger),
    derating: () => renderDeratingSection(data.derating),
    analyses: () => renderAnalysesSection(data.analyses),
    toleranceYield: () => renderToleranceYieldSection(data.toleranceYield),
    measures: () => renderMeasuresSection(data.measures),
    diagnostics: () => renderDiagnosticsSection(data.diagnostics),
  };

  const renderedSections = [];
  for (let i = 0; i < total; i++) {
    checkAborted(signal);
    const sec = enabledSections[i];
    const fn = renderers[sec];
    if (fn) {
      renderedSections.push(fn());
    }
    if (onProgress) {
      onProgress({
        completed: i + 1,
        total,
        section: sec,
        fraction: total > 0 ? (i + 1) / total : 1,
      });
    }
  }

  checkAborted(signal);

  // Overall pass/fail summary badge if measures are present
  let overallBadge = '';
  if (Array.isArray(data.measures) && data.measures.length > 0) {
    const passCount = data.measures.filter(
      (m) => m.pass === true || String(m.status || '').toUpperCase() === 'PASS',
    ).length;
    const allPass = passCount === data.measures.length;
    overallBadge = `<div class="cw-verdict"><span class="cw-badge ${allPass ? 'cw-pass' : 'cw-fail'}">${
      allPass ? 'ALL PASS' : `${passCount}/${data.measures.length} PASS`
    }</span></div>`;
  }

  const metaParts = [];
  if (subtitle) metaParts.push(escapeHtml(subtitle));
  if (author) metaParts.push(`Author: ${escapeHtml(author)}`);
  if (timestamp) metaParts.push(`Generated: ${escapeHtml(timestamp)}`);
  const metaHtml = metaParts.length > 0
    ? `<div class="cw-meta">${metaParts.join(' &middot; ')}</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
${REPORT_CSS}
</style>
</head>
<body>
<main class="cw-report">
  <header class="cw-header">
    <div>
      <h1>${escapeHtml(title)}</h1>
      ${metaHtml}
    </div>
    ${overallBadge}
  </header>
  ${renderedSections.join('\n  ')}
  <footer class="cw-footer">Generated offline as a self-contained HTML design verification report.</footer>
</main>
</body>
</html>`;
}

// ── Zero-Backend URL-Fragment Circuit Sharing (#cw1=...) ────────────────────

const BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const BASE64URL_LOOKUP = (() => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < BASE64URL_ALPHABET.length; i++) {
    table[BASE64URL_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

/**
 * Pure-JS UTF-8 Uint8Array -> Base64URL (unpadded) encoder.
 * Identical across browser and Node.js without Buffer/btoa quirks.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function bytesToBase64Url(bytes) {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < len;
    const hasB2 = i + 2 < len;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64URL_ALPHABET[(triple >> 18) & 0x3f];
    out += BASE64URL_ALPHABET[(triple >> 12) & 0x3f];
    if (hasB1) out += BASE64URL_ALPHABET[(triple >> 6) & 0x3f];
    if (hasB2) out += BASE64URL_ALPHABET[triple & 0x3f];
  }
  return out;
}

/**
 * Pure-JS Base64URL (unpadded) -> Uint8Array decoder with strict validation.
 * @param {string} str
 * @returns {Uint8Array}
 */
function base64UrlToBytes(str) {
  if (typeof str !== 'string' || str.length === 0) {
    throw new Error('decodeCircuitShareFragment: empty payload');
  }
  if (str.length % 4 === 1) {
    throw new Error('decodeCircuitShareFragment: invalid base64url length');
  }
  const outLen = Math.floor((str.length * 3) / 4);
  const out = new Uint8Array(outLen);
  let outIdx = 0;

  for (let i = 0; i < str.length; i += 4) {
    const c0 = str.charCodeAt(i);
    const c1 = str.charCodeAt(i + 1);
    const c2 = i + 2 < str.length ? str.charCodeAt(i + 2) : -1;
    const c3 = i + 3 < str.length ? str.charCodeAt(i + 3) : -1;

    const v0 = c0 < 128 ? BASE64URL_LOOKUP[c0] : -1;
    const v1 = c1 < 128 ? BASE64URL_LOOKUP[c1] : -1;
    const v2 = c2 === -1 ? 0 : (c2 < 128 ? BASE64URL_LOOKUP[c2] : -1);
    const v3 = c3 === -1 ? 0 : (c3 < 128 ? BASE64URL_LOOKUP[c3] : -1);

    if (v0 === -1 || v1 === -1 || v2 === -1 || v3 === -1) {
      throw new Error('decodeCircuitShareFragment: invalid base64url character');
    }

    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    out[outIdx++] = (triple >> 16) & 0xff;
    if (c2 !== -1 && outIdx < outLen) out[outIdx++] = (triple >> 8) & 0xff;
    if (c3 !== -1 && outIdx < outLen) out[outIdx++] = triple & 0xff;
  }

  return out;
}

/**
 * Recursively canonicalize plain objects with sorted keys so serialization is
 * deterministic regardless of property insertion order.
 */
function canonicalizeValue(val, seen = new WeakSet()) {
  if (val === null || typeof val !== 'object') return val;
  if (seen.has(val)) {
    throw new Error('encodeCircuitShareFragment: circular reference in circuit JSON');
  }
  seen.add(val);
  try {
    if (Array.isArray(val)) {
      return val.map((item) => canonicalizeValue(item, seen));
    }
    const sorted = {};
    const keys = Object.keys(val).sort();
    for (const k of keys) {
      if (val[k] !== undefined) {
        sorted[k] = canonicalizeValue(val[k], seen);
      }
    }
    return sorted;
  } finally {
    seen.delete(val);
  }
}

function validateCircuitSchema(obj, caller) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error(`${caller}: circuit payload must be a plain JSON object`);
  }
  if (!Array.isArray(obj.parts)) {
    throw new Error(`${caller}: circuit payload must contain a "parts" array`);
  }
  if (obj.wires !== undefined && !Array.isArray(obj.wires)) {
    throw new Error(`${caller}: circuit payload "wires" must be an array when present`);
  }
  if (obj.nets !== undefined && !Array.isArray(obj.nets)) {
    throw new Error(`${caller}: circuit payload "nets" must be an array when present`);
  }
}

/**
 * Deterministically encode a circuit JSON object (or JSON string) into a
 * zero-backend URL fragment (`#cw1=<base64url-utf8-json>`).
 *
 * Validates schema and serialized UTF-8 byte size against `maxBytes`.
 *
 * @param {object | string} circuitJson
 * @param {{ maxBytes?: number }} [opts]
 * @returns {string} URL fragment starting with `#cw1=`
 */
export function encodeCircuitShareFragment(circuitJson, opts = {}) {
  const maxBytes = typeof opts?.maxBytes === 'number' && opts.maxBytes > 0
    ? Math.floor(opts.maxBytes)
    : DEFAULT_MAX_SHARE_BYTES;

  let obj = circuitJson;
  if (typeof obj === 'string') {
    try {
      obj = JSON.parse(obj);
    } catch {
      throw new Error('encodeCircuitShareFragment: invalid JSON string');
    }
  }

  validateCircuitSchema(obj, 'encodeCircuitShareFragment');

  const canonical = canonicalizeValue(obj);
  const jsonText = JSON.stringify(canonical);
  const bytes = new TextEncoder().encode(jsonText);

  if (bytes.byteLength > maxBytes) {
    throw new Error(
      `encodeCircuitShareFragment: circuit payload (${bytes.byteLength} bytes) exceeds maxBytes (${maxBytes})`,
    );
  }

  return `${SHARE_FRAGMENT_PREFIX}${bytesToBase64Url(bytes)}`;
}

/**
 * Decode a `#cw1=...` URL fragment (or full URL containing `#cw1=...`) back
 * into a validated circuit JSON object.
 *
 * Enforces version tag, Base64URL syntax, byte-size cap, UTF-8 validity,
 * JSON syntax, and circuit schema.
 *
 * @param {string} fragment
 * @param {{ maxBytes?: number }} [opts]
 * @returns {object} Decoded circuit JSON object
 */
export function decodeCircuitShareFragment(fragment, opts = {}) {
  if (typeof fragment !== 'string' || !fragment.trim()) {
    throw new Error('decodeCircuitShareFragment: fragment must be a non-empty string');
  }

  const maxBytes = typeof opts?.maxBytes === 'number' && opts.maxBytes > 0
    ? Math.floor(opts.maxBytes)
    : DEFAULT_MAX_SHARE_BYTES;

  let raw = fragment.trim();
  const hashIdx = raw.indexOf('#');
  if (hashIdx !== -1) {
    raw = raw.slice(hashIdx + 1);
  }

  const eqIdx = raw.indexOf('=');
  if (eqIdx === -1) {
    throw new Error('decodeCircuitShareFragment: missing version prefix (expected "#cw1=...")');
  }

  const version = raw.slice(0, eqIdx);
  if (version !== SHARE_FRAGMENT_VERSION) {
    throw new Error(
      `decodeCircuitShareFragment: unsupported share fragment version "${version}" (expected "${SHARE_FRAGMENT_VERSION}")`,
    );
  }

  const encoded = raw.slice(eqIdx + 1);
  if (!encoded) {
    throw new Error('decodeCircuitShareFragment: empty encoded payload');
  }

  // Upper bound check before allocating decoded buffer
  const maxEncodedLen = Math.ceil((maxBytes * 4) / 3);
  if (encoded.length > maxEncodedLen) {
    throw new Error(
      `decodeCircuitShareFragment: encoded payload exceeds maxBytes (${maxBytes})`,
    );
  }

  const bytes = base64UrlToBytes(encoded);
  if (bytes.byteLength > maxBytes) {
    throw new Error(
      `decodeCircuitShareFragment: decoded payload (${bytes.byteLength} bytes) exceeds maxBytes (${maxBytes})`,
    );
  }

  let jsonText;
  try {
    jsonText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('decodeCircuitShareFragment: payload is not valid UTF-8');
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('decodeCircuitShareFragment: payload is not valid JSON');
  }

  validateCircuitSchema(parsed, 'decodeCircuitShareFragment');
  return parsed;
}
