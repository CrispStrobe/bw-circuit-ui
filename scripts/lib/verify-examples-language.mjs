import assert from 'node:assert/strict';

/** Exercise the real ExamplesBrowser with a host-supplied language catalogue. */
export async function verifyExamplesLanguage(browser, base) {
  const checks = [];
  for (const scene of [
    {name: 'desktop English', lang: 'en', width: 1440, height: 900, mobile: false},
    {name: 'phone German', lang: 'de', width: 430, height: 930, mobile: true},
  ]) {
    const context = await browser.newContext({
      viewport: {width: scene.width, height: scene.height},
      isMobile: scene.mobile, hasTouch: scene.mobile,
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(new URL(`test/browser/examples-language-harness.html?lang=${scene.lang}`, `${base.replace(/\/$/, '')}/`).href);
      const open = async id => {
        const titles = {
          'pico2-languages': 'Pico 2 language qualification',
          'unrestricted-language': 'Legacy unrestricted language',
          'plain-example': 'Legacy example without variants',
        };
        await page.locator(`[data-example-id="${id}"]`).getByRole('button', {name: titles[id], exact: true}).click();
        await page.getByRole('dialog').waitFor({state: 'visible'});
      };
      const device = page.locator('[data-device-chooser-select]');
      const language = page.locator('[data-example-variant-select]');
      const options = () => language.locator('option').evaluateAll(nodes => nodes.map(node => node.value));
      const loads = () => page.evaluate(() => window.__exampleLanguageLoads);
      const accept = async () => {
        await page.getByRole('dialog').getByRole('button', {name: 'OK', exact: true}).click();
        await page.getByRole('dialog').waitFor({state: 'detached'});
      };
      const passed = name => checks.push(`${scene.name}: ${name}`);

      await open('pico2-languages');
      assert.equal(await device.inputValue(), 'pico2');
      assert.deepEqual(await options(), ['cpp', 'asm'], 'PICO2_AVAILABLE_LANGUAGES');
      assert.equal(await device.locator('option[value="pico2"]').textContent(), 'Pico 2');
      passed('Pico 2 is named and offers only its supported languages');
      await language.selectOption('asm');
      await accept();
      assert.deepEqual((await loads()).at(-1), {id: 'pico2-languages', options: {variant: 'asm'}});
      passed('authored Pico 2 assembly loads without unintended retargeting');

      await open('pico2-languages');
      await language.selectOption('asm');
      await device.selectOption('pico');
      assert.deepEqual(await options(), ['cpp', 'python'], 'PICO_AVAILABLE_LANGUAGES');
      assert.equal(await language.inputValue(), 'cpp', 'unsupported language falls back to the first supported choice');
      await accept();
      assert.deepEqual((await loads()).at(-1), {
        id: 'pico2-languages', options: {device: 'pico', bench: 'pico-bench', variant: 'cpp'},
      });
      passed('changing boards replaces an unsupported language and preserves the selected bench');

      await open('pico2-languages');
      await language.selectOption('cpp');
      await device.selectOption('pico');
      assert.equal(await language.inputValue(), 'cpp', 'a supported selection survives the board change');
      await language.selectOption('python');
      await accept();
      assert.deepEqual((await loads()).at(-1), {
        id: 'pico2-languages', options: {device: 'pico', bench: 'pico-bench', variant: 'python'},
      });
      passed('a supported choice remains selected and MicroPython loads only for Pico');

      const count = (await loads()).length;
      await open('pico2-languages');
      await device.selectOption('microbit');
      assert.deepEqual(await options(), [], 'UNAVAILABLE_LANGUAGE_OPTIONS');
      assert.equal(await page.getByRole('dialog').getByRole('button', {name: 'OK', exact: true}).isDisabled(), true);
      await page.getByRole('dialog').press('Enter');
      await page.getByRole('dialog').waitFor({state: 'detached'});
      assert.equal((await loads()).length, count, 'Enter cannot bypass the unavailable-language guard');
      passed('no supported language disables loading and rejects the Enter shortcut');

      await open('unrestricted-language');
      await device.selectOption('arduino-uno');
      assert.deepEqual(await options(), ['common'], 'a missing device restriction remains compatible');
      await accept();
      const unrestricted = (await loads()).at(-1);
      assert.equal(unrestricted.options.device, 'arduino-uno');
      assert.equal(unrestricted.options.variant, 'common');
      passed('legacy unrestricted language metadata stays available on another board');

      await open('plain-example');
      assert.equal(await language.count(), 0);
      await accept();
      const plain = (await loads()).at(-1);
      assert.equal(plain.id, 'plain-example');
      assert.equal(plain.options, undefined);
      passed('legacy examples without variants retain their authored pairing');
      assert.deepEqual(errors, []);
      passed('the actual component reports no page errors');
    } finally { await context.close(); }
  }
  assert.equal(checks.length, 16, 'all device/language scenarios ran in both layouts');
  return checks;
}
