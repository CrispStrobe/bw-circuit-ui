import React, { useCallback, useEffect, useRef, useState } from 'react';

/**
 * AyFace — circuits-editor face for the W65C02 music workstation.
 *
 * Polls the machine's audio face (array of {hz, on, vol}) beside the VDP
 * screen and shows the selected voice plus the extracted register map
 * (AY $4000/$4001, TMS9918 $6000/$6001, VIA $7000). The label states that
 * this is register-rendered machine audio, not a probe voltage.
 */
export function AyFace({ audioFn, readMemFn, viaAt, registerLines = [], lang = 'en' }) {
    const [voices, setVoices] = useState([]);
    const [viaB, setViaB] = useState(null);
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

    const labels = ['A', 'B', 'C'];
    const selected = voices.findIndex((v) => v && v.on);
    const chips = registerLines.filter((l) => /^CHIP /.test(l));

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
        </section>
    );
}
