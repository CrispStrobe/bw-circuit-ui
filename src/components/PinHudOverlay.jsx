/**
 * PinHudOverlay — live floating HUD for hovered MCU pins (HUD-PINVIEW).
 *
 * Displays live voltage, logic state (HIGH / LOW / Hi-Z / ANALOG), direction
 * (IN / OUT / ANALOG / POWER), PWM duty cycle (%), and active peripheral role
 * (I2C SDA/SCL, SPI MOSI/MISO/SCK/CS, UART TX/RX, ADC, GPIO) in EN/DE.
 *
 * All electrical readings come from the simulation engine; nothing is fabricated.
 */

import React from 'react';
import { computePinHudTelemetry, formatPinHudLines, isMcuKind } from '../model/pin-hud.js';

const STATE_COLORS = {
  HIGH: { bg: '#14532d', fg: '#86efac', border: '#22c55e' },
  LOW: { bg: '#1e293b', fg: '#94a3b8', border: '#475569' },
  'Hi-Z': { bg: '#422006', fg: '#fde047', border: '#eab308' },
  ANALOG: { bg: '#1e1b4b', fg: '#c4b5fd', border: '#8b5cf6' },
};

/**
 * @param {{
 *   part: object | null,
 *   pin: string | null,
 *   circuit: object | null,
 *   x: number,
 *   y: number,
 *   lang?: string,
 *   visible?: boolean,
 * }} props
 */
export function PinHudOverlay({ part, pin, circuit, x, y, lang = 'en', visible = true }) {
  if (!visible || !part || !pin || !isMcuKind(part.kind)) return null;

  const telemetry = computePinHudTelemetry({ part, pin, circuit });
  const { title, rows } = formatPinHudLines(telemetry, lang);
  const badgeStyle = telemetry.logicState ? STATE_COLORS[telemetry.logicState] : null;

  return (
    <div
      data-pin-hud=""
      data-pin-hud-pin={pin}
      style={{
        position: 'fixed',
        left: (x ?? 0) + 14,
        top: (y ?? 0) - 10,
        background: 'rgba(13, 19, 33, 0.96)',
        color: '#e2e8f0',
        border: '1px solid #334155',
        borderRadius: 6,
        padding: '6px 9px',
        fontSize: 10.5,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        pointerEvents: 'none',
        zIndex: 1100,
        minWidth: 168,
        maxWidth: 260,
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.45)',
      }}
    >
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        borderBottom: '1px solid #1e293b',
        paddingBottom: 4,
        marginBottom: 4,
      }}>
        <span style={{ fontWeight: 700, color: '#f8fafc', fontSize: 11 }}>{title}</span>
        {badgeStyle && (
          <span style={{
            background: badgeStyle.bg,
            color: badgeStyle.fg,
            border: `1px solid ${badgeStyle.border}`,
            borderRadius: 3,
            padding: '0 4px',
            fontSize: 9.5,
            fontWeight: 700,
          }}>
            {telemetry.logicState}
          </span>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 10px' }}>
        {rows.map((row) => (
          <React.Fragment key={row.key}>
            <span style={{ color: '#94a3b8' }}>{row.label}</span>
            <span style={{
              color: row.key === 'role' ? '#38bdf8' : '#f1f5f9',
              textAlign: 'right',
              fontWeight: row.key === 'voltage' || row.key === 'role' ? 600 : 400,
            }}>
              {row.value}
            </span>
          </React.Fragment>
        ))}
      </div>

      {telemetry.pwmDuty !== null && (
        <div style={{
          marginTop: 5,
          height: 4,
          background: '#1e293b',
          borderRadius: 2,
          overflow: 'hidden',
        }}>
          <div style={{
            width: `${Math.max(0, Math.min(100, telemetry.pwmDuty))}%`,
            height: '100%',
            background: '#38bdf8',
          }} />
        </div>
      )}
    </div>
  );
}
