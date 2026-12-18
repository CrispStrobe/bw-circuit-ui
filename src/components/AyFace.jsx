import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AyPattern } from 'bw-board/ay-pattern.js';

/**
 * AyFace — circuits-editor face for the W65C02 music workstation.
 *
 * Polls the machine's audio face (array of {hz, on, vol}) beside the VDP
 * screen and shows the selected voice plus the extracted register map
 * (AY $4000/$4001, TMS9918 $6000/$6001, VIA $7000). The label states that
 * this is register-rendered machine audio, not a probe voltage. Below it is
 * the four-bar tracker/score for the AY workstation: rows are editable, saved
 * with the tempo in localStorage, and can render a deterministic step trace.
 */
const DEFAULT_PERSIST_KEY = 'bw-ay-pattern-v1';

function seededPattern() {
    const pattern = new AyPattern({ bars: 4, stepsPerBar: 16, tempo: 120 });
    const bars = [
        ['C-4', 'E-4', 'G-4', 'C-5'],
        ['A-3', 'C-4', 'E-4', 'A-4'],
        ['F-3', 'A-3', 'C-4', 'F-4'],
        ['G-3', 'B-3', 'D-4', 'G-4'],
    ];
    bars.forEach((notes, bar) => notes.forEach((note, beat) => {
        pattern.setNote(bar * 16 + beat * 4, 0, note);
    }));
    return pattern;
}

function loadPattern(initialPattern, persistKey) {
    if (initialPattern) {
        try { return AyPattern.fromJSON(initialPattern); } catch { /* fall through */ }
    }
    if (persistKey) {
        try {
            const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(persistKey) : null;
            if (raw) return AyPattern.fromJSON(JSON.parse(raw));
        } catch { /* corrupt or unavailable storage starts a fresh pattern */ }
    }
    return seededPattern();
}

export function AyFace({ audioFn, readMemFn, viaAt, registerLines = [], lang = 'en',
    initialPattern = null, persistKey = DEFAULT_PERSIST_KEY, onPatternChange = null }) {
    const [voices, setVoices] = useState([]);
    const [viaB, setViaB] = useState(null);
    const [pattern, setPattern] = useState(() => loadPattern(initialPattern, persistKey));
    const [editError, setEditError] = useState('');
    const [trace, setTrace] = useState(null);
    const sigRef = useRef('');
    const german = /^de/i.test(lang);

    const poll = useCallback(() => {
        let next = [];
        try { next = typeof audioFn === 'function' ? (audioFn() || []) : []; } catch { next = []; }
        let nextVia = null;
        if (Number.isInteger(viaAt) && typeof readMemFn === 'function') {
            try {
                const bytes = readMemFn('mem', viaAt, 1);
                if (bytes && bytes.length) nextVia = bytes[0] & 0xff;
            } catch { /* no memory reading in this target */ }
        }
        const sig = JSON.stringify(next) + '|' + (nextVia == null ? '' : nextVia);
        if (sig !== sigRef.current) {
            sigRef.current = sig;
            setVoices(next);
            setViaB(nextVia);
        }
    }, [audioFn, readMemFn, viaAt]);

    useEffect(() => {
        poll();
        const timer = setInterval(poll, 100);
        return () => clearInterval(timer);
    }, [poll]);

    const persist = useCallback((next) => {
        if (persistKey && typeof localStorage !== 'undefined') {
            try { localStorage.setItem(persistKey, JSON.stringify(next.toJSON())); } catch { /* storage unavailable */ }
        }
        if (typeof onPatternChange === 'function') {
            try { onPatternChange(next.toJSON()); } catch { /* host callback is optional */ }
        }
    }, [persistKey, onPatternChange]);

    const commitNote = useCallback((step, voice, raw) => {
        const next = AyPattern.fromJSON(pattern.toJSON());
        try {
            next.setNote(step, voice, raw);
            setEditError('');
            setPattern(next);
            setTrace(null);
            persist(next);
        } catch (error) {
            setEditError(error.message);
        }
    }, [pattern, persist]);

    const commitTempo = useCallback((raw) => {
        const next = AyPattern.fromJSON(pattern.toJSON());
        try {
            next.setTempo(raw);
            setEditError('');
            setPattern(next);
            setTrace(null);
            persist(next);
        } catch (error) {
            setEditError(error.message);
        }
    }, [pattern, persist]);

    const replay = useCallback(() => {
        const rendered = pattern.renderAudio({ clockHz: 1_000_000, sampleRate: 8000 });
        setTrace({
            tempo: rendered.tempo,
            stepMs: rendered.stepMs,
            steps: rendered.steps.map((step) => ({
                index: step.index,
                notes: step.notes,
                hz: step.tones.map((tone) => tone.hz),
            })),
        });
    }, [pattern]);

    const labels = ['A', 'B', 'C'];
    const selected = voices.findIndex((v) => v && v.on);
    const chips = registerLines.filter((l) => /^CHIP /.test(l));
    const rows = useMemo(() => pattern.scoreRows(), [pattern]);
    const bars = useMemo(() => Array.from({ length: pattern.bars }, (_, bar) => {
        const start = bar * pattern.stepsPerBar;
        return {
            bar: bar + 1,
            voices: [0, 1, 2].map((voice) => pattern.steps
                .slice(start, start + pattern.stepsPerBar)
                .map((row) => row[voice] || '---')),
        };
    }), [pattern]);

    return (
        <section data-audio-face style={{
            width: '100%', flex: '0 0 auto', boxSizing: 'border-box',
            background: '#0f172a', border: '1px solid #475569', borderRadius: 6,
            padding: 8, color: '#cbd5e1', fontFamily: 'monospace', fontSize: 11,
        }}>
            <div style={{ color: '#93c5fd', fontWeight: 700 }}>
                AY-3-8912 · {german ? 'Maschinen-Audio (Register-erzeugt, keine Probespannung)' : 'machine audio (register-rendered, not a probe voltage)'}
            </div>
            {chips.length > 0 ? (
                <div style={{ color: '#94a3b8', fontSize: 10, marginTop: 3 }}>
                    {chips.map((line, i) => <div key={i}>{line}</div>)}
                </div>
            ) : (
                <div style={{ color: '#94a3b8', fontSize: 10, marginTop: 3 }}>
                    AY $4000/$4001 · TMS9918 $6000/$6001 · VIA $7000
                </div>
            )}
            <div data-audio-voices style={{ marginTop: 5 }}>
                {[0, 1, 2].map((i) => {
                    const v = voices[i] || { hz: 0, on: false, vol: 0 };
                    const isSel = i === selected;
                    return (
                        <div key={i} data-audio-voice={labels[i]} data-selected={isSel ? 'true' : 'false'}
                            style={{ display: 'grid', gridTemplateColumns: '20px 60px 58px 42px',
                                padding: '1px 4px', borderRadius: 3,
                                background: isSel ? '#1e3a5f' : 'transparent',
                                color: v.on ? '#86efac' : '#64748b' }}>
                            <span>{labels[i]}</span>
                            <span>{v.hz} Hz</span>
                            <span>{v.on ? (german ? 'AN' : 'ON') : (german ? 'AUS' : 'OFF')}</span>
                            <span>vol {v.vol}</span>
                        </div>
                    );
                })}
            </div>
            {viaB != null && (
                <div data-audio-viab style={{ color: '#fde68a', marginTop: 4 }}>
                    VIA B = ${viaB.toString(16).toUpperCase().padStart(2, '0')}
                </div>
            )}
            <div data-ay-pattern style={{ marginTop: 8, borderTop: '1px solid #334155', paddingTop: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ color: '#93c5fd', fontWeight: 700 }}>4-bar pattern · score / tracker</span>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        tempo
                        <input data-testid="bw-ay-tempo" type="number" min="30" max="300"
                            key={`tempo-${pattern.tempo}`} defaultValue={pattern.tempo}
                            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                            onBlur={e => commitTempo(e.currentTarget.value)}
                            style={{ width: 52, background: '#1e293b', color: '#fde68a', border: '1px solid #475569', borderRadius: 3 }} />
                        BPM
                    </label>
                    <button type="button" data-testid="bw-ay-replay" onClick={replay}
                        style={{ background: '#1d4ed8', color: '#fff', border: 'none', borderRadius: 3, padding: '2px 8px', cursor: 'pointer' }}>
                        {german ? 'Ablauf' : 'Replay trace'}
                    </button>
                </div>
                <div data-score style={{ marginTop: 5, color: '#c4b5fd', fontSize: 10 }}>
                    {bars.map(({ bar, voices: lines }) => (
                        <div key={bar} data-score-bar={bar}>
                            <div>Bar {bar}</div>
                            {lines.map((notes, voice) => (
                                <div key={voice} data-score-voice={`${bar}:${labels[voice]}`}>
                                    {labels[voice]}: {notes.join(' ')}
                                </div>
                            ))}
                        </div>
                    ))}
                </div>
                <div data-ay-tracker style={{ maxHeight: 132, overflowY: 'auto', marginTop: 5, border: '1px solid #334155', borderRadius: 3 }}>
                    {rows.map((row) => (
                        <div key={row.index} data-tracker-row={row.index} data-bar={row.bar}
                            style={{ display: 'grid', gridTemplateColumns: '30px 20px repeat(3, 46px)', gap: 2,
                                alignItems: 'center', padding: '1px 3px',
                                background: row.stepInBar % 4 === 0 ? '#172554' : 'transparent' }}>
                            <span style={{ color: '#94a3b8' }}>{String(row.index).padStart(2, '0')}</span>
                            <span style={{ color: '#64748b' }}>{row.bar}.{String(row.stepInBar + 1).padStart(2, '0')}</span>
                            {[0, 1, 2].map((voice) => (
                                <input key={`${row.index}:${voice}:${row.notes[voice] || ''}`}
                                    data-tracker-cell={`${row.index}:${voice}`} defaultValue={row.notes[voice] || '---'}
                                    aria-label={`step ${row.index} voice ${labels[voice]}`}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') e.currentTarget.blur();
                                        else if (e.key === 'Escape') { e.currentTarget.value = row.notes[voice] || '---'; e.currentTarget.blur(); }
                                    }}
                                    onBlur={e => {
                                        const next = e.currentTarget.value.trim().toUpperCase();
                                        if (next !== (row.notes[voice] || '---')) commitNote(row.index, voice, next);
                                    }}
                                    style={{ width: 42, background: '#0b1220', color: '#e2e8f0', border: '1px solid #334155',
                                        borderRadius: 2, padding: '1px 2px', fontFamily: 'monospace', fontSize: 10 }} />
                            ))}
                        </div>
                    ))}
                </div>
                {editError && <div data-tracker-error style={{ color: '#f87171', marginTop: 3 }}>{editError}</div>}
                {trace && (
                    <div data-ay-trace style={{ marginTop: 5, color: '#a7f3d0', fontSize: 10 }}>
                        <div>trace · {trace.tempo} BPM · {trace.stepMs.toFixed(1)} ms/step</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {trace.steps.map((step) => (
                                <span key={step.index} data-ay-trace-step={step.index}>
                                    {step.index}:{step.notes[0] || '---'}@{step.hz[0]}Hz
                                </span>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}
