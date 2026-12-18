/**
 * AyFace — Playwright acceptance test for the music-workstation editor face.
 *
 * Renders the real AyFace with mutable audio voices and VIA memory readback,
 * checks live AY voice/register updates and the machine-audio/probe-voltage
 * distinction in EN and DE.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
let chromium, browser, server;

try { ({ chromium } = await import('playwright')); } catch { /* not installed */ }

const PORT = 3199;

describe('AyFace live music-workstation audio face', { skip: !chromium && 'playwright not available' }, () => {
  before(async () => {
    server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], {
      stdio: 'ignore', detached: false, cwd: path.join(here, '..'),
    });
    for (let i = 0; i < 40; i++) {
      try { const r = await fetch(`http://localhost:${PORT}/`); if (r.ok) break; } catch {}
      await new Promise(r => setTimeout(r, 500));
    }
    browser = await chromium.launch();
  });

  after(async () => {
    if (browser) await browser.close();
    if (server) try { server.kill('SIGTERM'); } catch {}
  });

  it('shows live AY voices, VIA B and chip register lines, updating when the machine changes', async () => {
    const page = await browser.newPage({ viewport: { width: 640, height: 420 } });
    await page.goto(`http://localhost:${PORT}/test/ay-face.html`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__ayReady === true, { timeout: 15000 });
    const face = page.locator('[data-audio-face]');
    await face.waitFor({ state: 'visible', timeout: 5000 });
    assert.match(await face.textContent(), /machine audio \(register-rendered, not a probe voltage\)/i);
    assert.match(await face.textContent(), /CHIP ay1 = AY38912 AT \$4000/);
    assert.match(await face.locator('[data-audio-viab]').textContent(), /\$55/);
    assert.equal(await page.locator('[data-audio-voice="A"]').getAttribute('data-selected'), 'false');

    await page.evaluate(() => {
      window.__voices = [
        { hz: 440, on: true, vol: 15 },
        { hz: 220, on: false, vol: 0 },
        { hz: 110, on: false, vol: 0 }
      ];
      window.__viaB = 0x10;
    });
    await page.waitForFunction(() => {
      const a = document.querySelector('[data-audio-voice="A"]');
      const v = document.querySelector('[data-audio-viab]');
      return a?.textContent?.includes('440') && v?.textContent?.includes('$10');
    }, { timeout: 5000 });
    assert.equal(await page.locator('[data-audio-voice="A"]').getAttribute('data-selected'), 'true');
    assert.match(await page.locator('[data-audio-voice="A"]').textContent(), /440 Hz.*ON.*vol 15/);
    await page.close();
  });

  it('localizes the machine-audio label in German', async () => {
    const page = await browser.newPage({ viewport: { width: 640, height: 420 } });
    await page.goto(`http://localhost:${PORT}/test/ay-face.html?lang=de`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__ayReady === true, { timeout: 15000 });
    const face = page.locator('[data-audio-face]');
    await face.waitFor({ state: 'visible', timeout: 5000 });
    assert.match(await face.textContent(), /Maschinen-Audio \(Register-erzeugt, keine Probespannung\)/i);
    assert.match(await page.locator('[data-audio-voice="A"]').textContent(), /AUS/);
    await page.close();
  });

  it('edits tracker and tempo, replays only the changed step, and reopens from storage', async () => {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    await page.goto(`http://localhost:${PORT}/test/ay-face.html?patternKey=test-ay-pattern`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__ayReady === true, { timeout: 15000 });
    await page.evaluate(() => localStorage.removeItem('test-ay-pattern'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__ayReady === true, { timeout: 15000 });
    const face = page.locator('[data-audio-face]');
    await face.waitFor({ state: 'visible', timeout: 5000 });
    assert.match(await page.locator('[data-score-voice="1:A"]').textContent(),
      /C-4 --- --- --- E-4 --- --- --- G-4 --- --- --- C-5/);
    const untouched = await page.locator('[data-tracker-cell="0:0"]').inputValue();

    await page.locator('[data-testid="bw-ay-replay"]').click();
    await page.waitForSelector('[data-ay-trace]');
    const traceBefore = await page.locator('[data-ay-trace-step]').allTextContents();
    assert.equal(traceBefore.length, 64);

    const cell = page.locator('[data-tracker-cell="5:0"]');
    await cell.fill('E-4');
    await cell.press('Enter');
    await page.waitForFunction(() => document.querySelector('[data-ay-trace-step="5"]') === null &&
      document.querySelector('[data-tracker-cell="5:0"]')?.value === 'E-4');
    assert.match(await page.locator('[data-score-voice="1:A"]').textContent(),
      /C-4 --- --- --- E-4 E-4 --- --- G-4/);
    assert.equal(await page.locator('[data-tracker-cell="0:0"]').inputValue(), untouched);

    await page.locator('[data-testid="bw-ay-replay"]').click();
    await page.waitForSelector('[data-ay-trace]');
    const traceAfter = await page.locator('[data-ay-trace-step]').allTextContents();
    assert.match(traceAfter[5], /E-4@329Hz/);
    assert.match(await page.locator('[data-ay-trace]').textContent(), /120 BPM · 125\.0 ms\/step/);
    for (let i = 0; i < 64; i++) {
      if (i === 5) assert.notEqual(traceAfter[i], traceBefore[i]);
      else assert.equal(traceAfter[i], traceBefore[i], `unchanged step ${i}`);
    }

    const tempo = page.locator('[data-testid="bw-ay-tempo"]');
    await tempo.fill('150');
    await tempo.press('Enter');
    await page.waitForFunction(() => document.querySelector('[data-testid="bw-ay-tempo"]')?.value === '150');
    await page.locator('[data-testid="bw-ay-replay"]').click();
    await page.waitForSelector('[data-ay-trace]');
    assert.match(await page.locator('[data-ay-trace]').textContent(), /150 BPM · 100\.0 ms\/step/);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__ayReady === true, { timeout: 15000 });
    assert.equal(await page.locator('[data-tracker-cell="5:0"]').inputValue(), 'E-4');
    assert.equal(await page.locator('[data-testid="bw-ay-tempo"]').inputValue(), '150');
    await page.close();
  });

});
