import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const [modulePath, ...flags] = process.argv.slice(2);
if (!modulePath || flags.some(flag => flag !== '--check')) {
    console.error('Usage: node scripts/generate-i80386dx-pga.mjs /path/to/bw-board/src/experimental/i80386dx-pga.js [--check]');
    process.exit(2);
}

const {I80386DX_PGA132: pinout} = await import(pathToFileURL(resolve(modulePath)));
const kind = 'i80386dx_pga';
const columns = 'PNMLKJHGFEDCBA'; // Intel top-side view, with the A1 chamfer at the right
const size = 372;
const pitch = 24;
const margin = 30;
const coord = index => margin + (index * pitch);
const names = {ready_n: 'READY#', busy_n: 'BUSY#', error_n: 'ERROR#', ads_n: 'ADS#', bs16_n: 'BS16#',
    lock_n: 'LOCK#', na_n: 'NA#', d_c: 'D/C#', w_r: 'W/R#', m_io: 'M/IO#'};

function makePads(map) {
    const pads = [];
    for (let row = 1; row <= 14; row++) {
        for (let col = 0; col < columns.length; col++) {
            const name = `${columns[col]}${row}`;
            if (!Object.hasOwn(map, name)) continue;
            const signal = map[name];
            if (signal !== null && (typeof signal !== 'string' || !/^[a-z][a-z0-9_]*$/.test(signal))) {
                throw new Error(`Invalid signal at ${name}`);
            }
            const label = signal === null ? 'NC' : names[signal] ?? signal.toUpperCase().replace(/_N$/, '#');
            pads.push({name, x: coord(col), y: coord(row - 1), signal, label});
        }
    }
    if (pads.length !== 132 || Object.keys(map).length !== 132 || pads.filter(pad => pad.signal === null).length !== 8) {
        throw new Error('Expected Intel PGA-132 package with eight NC pads');
    }
    return pads;
}

const pads = makePads(pinout);
const terminals = pads.filter(pad => pad.signal !== null);
const sidecar = {
    kind, w: size, h: size,
    _pinmap_source: 'Intel 231630-011, Table 1-1, Figure 1-1; bw-board I80386DX_PGA132',
    _note: 'Top-side pin diagram. NC pads are shown and are excluded from wire terminals.',
    terminals
};
const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    '<title>Intel386 DX · PGA-132 top-side pin diagram</title>',
    '<path d="M10 10H343L362 29V362H10Z" fill="#232834" stroke="#111827" stroke-width="2"/>',
    '<path d="M16 16H341L356 31V356H16Z" fill="none" stroke="#64748b"/>',
    '<rect x="99" y="115" width="174" height="142" rx="8" fill="#181e29" stroke="#75839b"/>',
    '<path d="M338 17h10l10 10v10z" fill="#f3c878"/>',
    '<g fill="#e2e8f0" font-family="monospace" text-anchor="middle" font-size="8">',
    ...[...columns].map((col, i) => `<text x="${coord(i)}" y="12">${col}</text>`),
    ...Array.from({length: 14}, (_, i) => `<text x="8" y="${coord(i) + 3}">${i + 1}</text>`),
    '</g>',
    '<g text-anchor="middle" font-family="system-ui, sans-serif">',
    '<text x="186" y="176" fill="#f8fafc" font-size="30" font-weight="700">386DX</text>',
    '<text x="186" y="202" fill="#e0b56c" font-family="monospace" font-size="14">PGA-132</text>',
    '<text x="186" y="226" fill="#b9c7d9" font-size="11">Top-side pin diagram</text>',
    '</g>',
    '<g text-anchor="middle" font-family="monospace" font-size="7.5">',
    ...pads.map(({name, x, y, signal, label}) => {
        const color = signal === 'vcc' ? '#f89482' : signal === 'vss' ? '#95caff'
            : signal === null ? '#7a8698' : '#f3c878';
        const fill = signal === null ? 'none' : '#191e28';
        return `<g><title>${name} · ${label}</title><circle cx="${x}" cy="${y}" r="4" fill="${fill}" stroke="${color}" stroke-width="1.5"/><text x="${x}" y="${y + 12}" fill="${color}">${label}</text></g>`;
    }),
    '</g>',
    '</svg>',
    ''
].join('\n');

for (const [extension, content] of [['json', `${JSON.stringify(sidecar, null, 2)}\n`], ['svg', svg]]) {
    const path = new URL(`../src/parts-data/${kind}.${extension}`, import.meta.url);
    if (flags.includes('--check')) {
        if (readFileSync(path, 'utf8') !== content) throw new Error(`Stale artifact: ${path.pathname}`);
    } else writeFileSync(path, content);
}
