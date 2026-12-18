/**
 * PartTooltip — shows part info and live readings on hover.
 *
 * All values come from the engine. Nothing is fabricated.
 */

import React from 'react';
import { partLabel, fmtOhms } from '../model/format.js';
import { formatNrf24Status } from '../model/nrf24-status.js';

/**
 * @param {{ part, circuit, visible, x, y }} props
 */
export function PartTooltip({ part, circuit, visible, x, y, lang = 'en' }) {
  if (!visible || !part) return null;
  const de = /^de/i.test(String(lang || ''));

  const lines = [];
  lines.push(partLabel(part));

  // Live readings from the engine (if available)
  try {
    switch (part.kind) {
      // A light path: the light its receiver gets through it (full light = 100 %).
      case 'light_path': {
        const rep = circuit.opticalReport?.();
        const rx = rep && (Object.entries(rep.receivers).find(([id]) => id === part.params?.to)
          ?? Object.entries(rep.receivers)[0]);
        if (rx) {
          const pct = (rx[1].light * 100).toFixed(1);
          lines.push(de ? `Licht am Empfänger: ${pct.replace('.', ',')} %` : `Light at receiver: ${pct}%`);
        }
        break;
      }
      case 'led': {
        const b = circuit.ledBrightness(part.id);
        lines.push(de ? `Helligkeit: ${(b * 100).toFixed(1).replace('.', ',')} %` : `Brightness: ${(b * 100).toFixed(1)}%`);
        if (b > 0.001) {
          lines.push(de ? `Strom: ${(b * 20).toFixed(2).replace('.', ',')} mA` : `Current: ${(b * 20).toFixed(2)} mA`);
        }
        break;
      }
      case 'buzzer':
      case 'piezo':
      // The coil transducers also report loudness (level 0..1, 1 = rated
      // power) and the RMS coil current that sets it.
      case 'speaker':
      case 'earphone': {
        const tone = circuit.buzzerTone(part.id);
        lines.push(tone?.on ? `${tone.hz.toFixed(0)} Hz` : (de ? 'Aus' : 'Off'));
        if (tone?.on && typeof tone.level === 'number') {
          const pct = (tone.level * 100).toFixed(0);
          lines.push(de ? `Lautstärke: ${pct} %` : `Level: ${pct}%`);
        }
        if (tone?.on && typeof tone.amps === 'number') {
          const mA = tone.amps * 1000;
          const s = mA >= 1 ? mA.toFixed(1) : mA.toFixed(3);
          lines.push(de ? `Strom: ${s.replace('.', ',')} mA eff.` : `Current: ${s} mA RMS`);
        }
        break;
      }
      case 'resistor':
        lines.push(`${fmtOhms(part.params.ohms)}`);
        break;
      // Sensing transducers (bw-board sensing-transducers.js): the readouts
      // their device models publish on the device state.
      case 'thermocouple': {
        const s = circuit.board?.getDeviceState?.(part.id);
        if (s && Number.isFinite(s.emfV)) {
          const mv = (s.emfV * 1000).toFixed(2);
          lines.push(de ? `Thermospannung: ${mv.replace('.', ',')} mV` : `EMF: ${mv} mV`);
          lines.push(de ? `Lötstelle ${Math.round(s.hotC)} °C, Umgebung ${Math.round(s.coldC)} °C`
            : `Junction ${Math.round(s.hotC)} °C, bench ${Math.round(s.coldC)} °C`);
        }
        break;
      }
      case 'air_coil': {
        const s = circuit.board?.getDeviceState?.(part.id);
        if (s && Number.isFinite(s.amps)) {
          const mA = (s.amps * 1000).toFixed(1);
          const mT = (s.fieldT * 1000).toFixed(3);
          lines.push(de ? `Strom: ${mA.replace('.', ',')} mA` : `Current: ${mA} mA`);
          lines.push(de ? `Feld innen: ${mT.replace('.', ',')} mT` : `Field inside: ${mT} mT`);
          lines.push(de ? `Kompass: ${s.compassDeg.toFixed(0)}° ausgelenkt` : `Compass: ${s.compassDeg.toFixed(0)}° deflected`);
        }
        break;
      }
      case 'induction_loop': {
        const s = circuit.board?.getDeviceState?.(part.id);
        if (s && Number.isFinite(s.distanceCm)) {
          const f = (x, n) => (de ? x.toFixed(n).replace('.', ',') : x.toFixed(n));
          lines.push(de ? `Abstand zur Aufnahmespule ${f(s.distanceCm, 1)} cm` : `${f(s.distanceCm, 1)} cm from the pickup coil`);
          if (s.mutualH) lines.push(de ? `Gegeninduktivität ${f(s.mutualH * 1e6, 2)} µH` : `Mutual inductance ${f(s.mutualH * 1e6, 2)} µH`);
        }
        break;
      }
      case 'coil_pendulum': {
        const s = circuit.board?.getDeviceState?.(part.id);
        if (s && Number.isFinite(s.angleDeg)) {
          const f = (x, n) => (de ? x.toFixed(n).replace('.', ',') : x.toFixed(n));
          lines.push(de ? `Ausschlag ${f(s.amplitudeDeg, 1)}°, jetzt ${f(s.angleDeg, 1)}°` : `Swing ${f(s.amplitudeDeg, 1)}°, now ${f(s.angleDeg, 1)}°`);
          lines.push(de ? `Eigenfrequenz ${f(s.naturalHz, 2)} Hz${s.periodSec > 0 ? `, Periode ${f(s.periodSec, 2)} s` : ''}`
            : `Natural ${f(s.naturalHz, 2)} Hz${s.periodSec > 0 ? `, period ${f(s.periodSec, 2)} s` : ''}`);
        }
        break;
      }
      case 'ptc_sensor': {
        const s = circuit.board?.getDeviceState?.(part.id);
        if (s && Number.isFinite(s.ohms)) {
          const k = (s.ohms / 1000).toFixed(3);
          lines.push(de ? `${k.replace('.', ',')} kΩ bei ${s.celsius.toFixed(1).replace('.', ',')} °C` : `${k} kΩ at ${s.celsius.toFixed(1)} °C`);
        }
        break;
      }
      case 'bending_ruler': {
        const s = circuit.board?.getDeviceState?.(part.id);
        if (s && Number.isFinite(s.deflectionMm)) {
          const f = (x, n) => (de ? x.toFixed(n).replace('.', ',') : x.toFixed(n));
          lines.push(de ? `Last ${Math.round(s.loadG)} g, Durchbiegung ${f(s.deflectionMm, 2)} mm` : `Load ${Math.round(s.loadG)} g, bend ${f(s.deflectionMm, 2)} mm`);
          lines.push(de ? `Magnet ${f(s.distanceMm, 1)} mm über dem Sensor, ${f(s.fieldMt, 1)} mT` : `Magnet ${f(s.distanceMm, 1)} mm above the sensor, ${f(s.fieldMt, 1)} mT`);
        }
        break;
      }
      case 'spark_gap': {
        const s = circuit.board?.getDeviceState?.(part.id);
        if (s && Number.isFinite(s.sparks)) lines.push(de ? `Funken: ${s.sparks}` : `Sparks: ${s.sparks}`);
        break;
      }
      case 'sa612': {
        const s = circuit.board?.getDeviceState?.(part.id);
        if (s && Number.isFinite(s.iTail)) {
          const f = (x, n) => (de ? x.toFixed(n).replace('.', ',') : x.toFixed(n));
          lines.push(de ? `Strom ${f(s.iTail * 1e3, 2)} mA, Ausgänge ${f(s.iOutA * 1e3, 2)} / ${f(s.iOutB * 1e3, 2)} mA`
            : `Tail ${f(s.iTail * 1e3, 2)} mA, outputs ${f(s.iOutA * 1e3, 2)} / ${f(s.iOutB * 1e3, 2)} mA`);
        }
        break;
      }
      case 'fm_if': {
        const s = circuit.board?.getDeviceState?.(part.id);
        if (s && Number.isFinite(s.quadHz)) {
          const mhz = (s.quadHz / 1e6).toFixed(3);
          lines.push(de ? `Quadraturkreis ${mhz.replace('.', ',')} MHz` : `Quadrature coil ${mhz} MHz`);
        }
        break;
      }
      case 'cd4046': {
        const s = circuit.board?.getDeviceState?.(part.id);
        if (s && Number.isFinite(s.vcoHz)) {
          lines.push(`VCO: ${s.vcoHz.toFixed(0)} Hz`);
          lines.push(s.locked ? (de ? 'eingerastet' : 'locked') : (de ? 'nicht eingerastet' : 'not locked'));
        }
        break;
      }
      case 'electrolysis_cell': {
        const s = circuit.board?.getDeviceState?.(part.id);
        if (s && Number.isFinite(s.amps)) {
          const uA = Math.abs(s.faradaicAmps * 1e6);
          const shown = uA >= 100 ? uA.toFixed(0) : uA.toFixed(2);
          lines.push(de ? `Elektrolyse: ${shown.replace('.', ',')} µA` : `Electrolysis: ${shown} µA`);
          const taste = { none: de ? 'nichts' : 'nothing', faint: de ? 'schwach' : 'faint', strong: de ? 'deutlich' : 'strong' }[s.taste];
          lines.push(de ? `Geschmack: ${taste}` : `Taste: ${taste}`);
        }
        break;
      }
      case 'humidity_comb': {
        const s = circuit.board?.getDeviceState?.(part.id);
        if (s && Number.isFinite(s.ohms) && s.ohms > 0) {
          lines.push(de ? `Luftfeuchte: ${Math.round(s.humidityPct)} %` : `Humidity: ${Math.round(s.humidityPct)} %`);
          lines.push(de ? `Salzfilm: ${fmtOhms(s.ohms)}` : `Salt film: ${fmtOhms(s.ohms)}`);
        }
        break;
      }
      case 'dual_gate_mosfet': {
        const s = circuit.board?.getDeviceState?.(part.id);
        if (s && Number.isFinite(s.vg1s)) {
          const f = (v) => (de ? v.toFixed(2).replace('.', ',') : v.toFixed(2));
          lines.push(`U(G1S) ${f(s.vg1s)} V, U(G2S) ${f(s.vg2s)} V, U(DS) ${f(s.vds)} V`);
          const by = { gate1: 'Gate 1', gate2: 'Gate 2', both: de ? 'beide Gates' : 'both gates' }[s.pinchedBy];
          lines.push(by ? (de ? `Kanal abgeschnürt von ${by}` : `Channel pinched off by ${by}`) : (de ? 'Kanal leitet' : 'Channel conducts'));
        }
        break;
      }
      case 'nrf24l01': {
        const s = circuit.board?.getDeviceState?.(part.id);
        for (const line of formatNrf24Status(s, de)) lines.push(line);
        break;
      }
      case 'potentiometer':
        lines.push(`${fmtOhms(part.params.ohms)} ${de ? 'Poti' : 'pot'}`);
        break;
      case 'capacitor':
        lines.push(`${part.params.farads} F`);
        break;
      default:
        break;
    }
  } catch {
    // Part might not be wired to engine yet
  }

  return (
    <div style={{
      position: 'fixed',
      left: x + 15,
      top: y - 10,
      background: '#0a0a1a',
      border: '1px solid #3498db',
      borderRadius: '4px',
      padding: '6px 8px',
      fontFamily: 'monospace',
      fontSize: '10px',
      color: '#ecf0f1',
      pointerEvents: 'none',
      zIndex: 100,
      whiteSpace: 'nowrap',
      boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
    }}>
      {lines.map((line, i) => (
        <div key={i} style={{
          color: i === 0 ? '#3498db' : '#bdc3c7',
          fontWeight: i === 0 ? 'bold' : 'normal',
        }}>{line}</div>
      ))}
    </div>
  );
}
