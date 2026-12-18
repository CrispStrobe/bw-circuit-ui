import './_setup.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isMcuKind,
  normalizePeripheralRole,
  inferPeripheralRole,
  computePinHudTelemetry,
  formatPinVoltage,
  formatPwmDuty,
  formatPinHudLines,
  PIN_HUD_LABELS,
} from '../src/model/pin-hud.js';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

describe('HUD-PINVIEW: live MCU pin HUD model', () => {
  it('identifies MCU kinds and excludes passive/peripheral parts', () => {
    for (const kind of ['mcu', 'arduino_uno', 'arduino_nano', 'pi_pico', 'stm32f103', 'stm32f030', 'esp32_c3', 'blue_pill']) {
      assert.equal(isMcuKind(kind), true, `${kind} should be recognized as MCU`);
    }
    for (const kind of ['resistor', 'led', 'mcp23017', 'sht3x', 'pcf8574', '', null, undefined]) {
      assert.equal(isMcuKind(kind), false, `${kind} should not be recognized as MCU`);
    }
  });

  it('normalizes peripheral role tokens across I2C, SPI, UART, ADC, PWM, and GPIO', () => {
    assert.equal(normalizePeripheralRole('sda'), 'I2C SDA');
    assert.equal(normalizePeripheralRole('i2c0_scl'), 'I2C SCL');
    assert.equal(normalizePeripheralRole('mosi'), 'SPI MOSI');
    assert.equal(normalizePeripheralRole('spi1_miso'), 'SPI MISO');
    assert.equal(normalizePeripheralRole('sck'), 'SPI SCK');
    assert.equal(normalizePeripheralRole('csn'), 'SPI CS');
    assert.equal(normalizePeripheralRole('tx1'), 'UART TX');
    assert.equal(normalizePeripheralRole('uart0_rx'), 'UART RX');
    assert.equal(normalizePeripheralRole('adc3'), 'ADC');
    assert.equal(normalizePeripheralRole('pwm2a'), 'PWM');
    assert.equal(normalizePeripheralRole('gpio'), 'GPIO');
  });

  it('resolves functional pin aliases for Uno, Pico, STM32F103, and ESP32-C3', () => {
    assert.equal(inferPeripheralRole('arduino_uno', 'A4').role, 'I2C SDA');
    assert.equal(inferPeripheralRole('arduino_uno', 'A5').role, 'I2C SCL');
    assert.equal(inferPeripheralRole('arduino_uno', 'D11').role, 'SPI MOSI');
    assert.equal(inferPeripheralRole('arduino_uno', 'D12').role, 'SPI MISO');
    assert.equal(inferPeripheralRole('arduino_uno', 'D13').role, 'SPI SCK');
    assert.equal(inferPeripheralRole('arduino_uno', 'D10').role, 'SPI CS');
    assert.equal(inferPeripheralRole('arduino_uno', 'D1').role, 'UART TX');
    assert.equal(inferPeripheralRole('arduino_uno', 'D0').role, 'UART RX');
    assert.equal(inferPeripheralRole('arduino_uno', 'A0').role, 'ADC');
    assert.equal(inferPeripheralRole('arduino_uno', 'GND').role, 'POWER');

    const picoGp0 = inferPeripheralRole('pi_pico', 'GP0');
    assert.ok(picoGp0.alternates.includes('UART TX'));
    assert.ok(picoGp0.alternates.includes('I2C SDA'));
    assert.ok(picoGp0.alternates.includes('SPI MISO'));
    const picoGp26 = inferPeripheralRole('pi_pico', 'GP26');
    assert.ok(picoGp26.alternates.includes('ADC'));
    assert.ok(picoGp26.alternates.includes('I2C SDA'));

    assert.equal(inferPeripheralRole('stm32f103', 'PB6').role, 'I2C SCL');
    assert.equal(inferPeripheralRole('stm32f103', 'PB7').role, 'I2C SDA');
    assert.equal(inferPeripheralRole('stm32f103', 'PA9').role, 'UART TX');

    assert.equal(inferPeripheralRole('esp32_c3', 'GPIO8').role, 'I2C SDA');
    assert.equal(inferPeripheralRole('esp32_c3', 'GPIO9').role, 'I2C SCL');
    assert.equal(inferPeripheralRole('esp32_c3', 'GPIO21').role, 'UART TX');
    assert.equal(inferPeripheralRole('esp32_c3', 'GPIO20').role, 'UART RX');
  });

  it('computes voltage, logic state (HIGH/LOW/Hi-Z/ANALOG), direction, PWM duty, and role', () => {
    const uno = { id: 'u1', kind: 'arduino_uno' };

    // Driven HIGH output with PWM duty (fractional 0..1)
    const pwmPin = computePinHudTelemetry({
      part: uno,
      pin: 'D9',
      vcc: 5,
      voltage: 2.5,
      pinState: { direction: 'OUT', high: true, pwmDuty: 0.375 },
    });
    assert.equal(pwmPin.voltage, 2.5);
    assert.equal(pwmPin.logicState, 'HIGH');
    assert.equal(pwmPin.direction, 'OUT');
    assert.equal(pwmPin.pwmDuty, 37.5);
    assert.equal(pwmPin.role, 'PWM');

    // Hi-Z floating input on plain GPIO pin (no alternates)
    const hizPin = computePinHudTelemetry({
      part: uno,
      pin: 'D4',
      vcc: 5,
      voltage: 2.1,
      pinState: { mode: 'hiz' },
      sidecarFunctions: ['gpio'],
    });
    assert.equal(hizPin.direction, 'IN');
    assert.equal(hizPin.logicState, 'Hi-Z');
    assert.equal(hizPin.role, 'GPIO');

    // Analog input pin
    const adcPin = computePinHudTelemetry({
      part: uno,
      pin: 'A0',
      vcc: 5,
      voltage: 1.65,
      pinState: { mode: 'analog' },
    });
    assert.equal(adcPin.direction, 'ANALOG');
    assert.equal(adcPin.logicState, 'ANALOG');
    assert.equal(adcPin.role, 'ADC');

    // Driven LOW with explicit active I2C role
    const i2cPin = computePinHudTelemetry({
      part: uno,
      pin: 'A4',
      vcc: 5,
      voltage: 0.08,
      pinState: { direction: 'OUT', role: 'I2C SDA' },
    });
    assert.equal(i2cPin.logicState, 'LOW');
    assert.equal(i2cPin.role, 'I2C SDA');

    // Unavailable voltage stays null (never fabricated)
    const missing = computePinHudTelemetry({ part: uno, pin: 'D4' });
    assert.equal(missing.voltage, null);
    assert.equal(missing.logicState, null);
    assert.equal(missing.pwmDuty, null);
  });

  it('reads live telemetry from a circuit/board object when provided', () => {
    const fakeCircuit = {
      vcc: 3.3,
      nodeVoltage: (partId, pin) => (partId === 'pico1' && pin === 'GP2' ? 3.28 : null),
      board: {
        getPinState: (pin) => (pin === 'GP2' ? { direction: 'OUT', high: true, pwmDuty: 75, pwmUnit: 'percent', role: 'SPI SCK' } : null),
      },
    };
    const t = computePinHudTelemetry({
      part: { id: 'pico1', kind: 'pi_pico' },
      pin: 'GP2',
      circuit: fakeCircuit,
    });
    assert.equal(t.voltage, 3.28);
    assert.equal(t.logicState, 'HIGH');
    assert.equal(t.direction, 'OUT');
    assert.equal(t.pwmDuty, 75);
    assert.equal(t.role, 'SPI SCK');
  });

  it('formats EN and DE HUD labels and decimal separators accurately', () => {
    assert.equal(formatPinVoltage(3.3, false), '3.30 V');
    assert.equal(formatPinVoltage(3.3, true), '3,30 V');
    assert.equal(formatPinVoltage(null, false), '—');
    assert.equal(formatPwmDuty(37.5, false), '37.5%');
    assert.equal(formatPwmDuty(37.5, true), '37,5 %');
    assert.equal(formatPwmDuty(50, false), '50%');

    const telemetry = computePinHudTelemetry({
      part: { id: 'mcu1', kind: 'arduino_uno' },
      pin: 'D10',
      vcc: 5,
      voltage: 4.95,
      pinState: { direction: 'OUT', high: true, pwmDuty: 0.42 },
    });

    const en = formatPinHudLines(telemetry, 'en');
    assert.equal(en.title, 'mcu1 · D10');
    assert.ok(en.lines.includes('Voltage: 4.95 V'));
    assert.ok(en.lines.includes('State: HIGH'));
    assert.ok(en.lines.includes('Direction: OUT'));
    assert.ok(en.lines.includes('PWM Duty: 42%'));
    assert.ok(en.lines.includes('Role: SPI CS'));

    const de = formatPinHudLines(telemetry, 'de');
    assert.equal(de.title, 'mcu1 · D10');
    assert.ok(de.lines.includes('Spannung: 4,95 V'));
    assert.ok(de.lines.includes('Pegel: HIGH'));
    assert.ok(de.lines.includes('Richtung: AUS'));
    assert.ok(de.lines.includes('PWM-Tastgrad: 42 %'));
    assert.ok(de.lines.includes('Funktion: SPI CS'));
    assert.ok(PIN_HUD_LABELS.de.directions.IN === 'EIN');
  });

  it('wires PinHudOverlay into BoardCanvas for hovered MCU pins', () => {
    const canvas = read('src/components/BoardCanvas.jsx');
    assert.match(canvas, /import \{ PinHudOverlay \} from '\.\/PinHudOverlay\.jsx'/);
    assert.match(canvas, /<PinHudOverlay/);
    const overlay = read('src/components/PinHudOverlay.jsx');
    assert.match(overlay, /computePinHudTelemetry/);
    assert.match(overlay, /formatPinHudLines/);
  });
});
