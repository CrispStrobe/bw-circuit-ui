import assert from 'node:assert/strict';

/** Real editor journey: choose the adapter, drag its header, reopen, press. */
export async function verifyKeypadCarrier(page, baseUrl) {
  await page.goto(baseUrl, {waitUntil: 'domcontentloaded', timeout: 90000});
  await page.waitForFunction(() => window.__circuit && window.__setCircuitData, undefined, {timeout: 60000});
  await page.evaluate(() => window.__setCircuitData({version: 1, parts: [], wires: []}));
  await page.waitForFunction(() => window.__circuit?.parts.length === 0);
  const canvas = await page.locator('[data-canvas]').boundingBox();
  assert.ok(canvas, 'the editor canvas mounted');
  const place = async (label, x, y) => {
    await page.getByRole('button', {name: label, exact: true}).first().click();
    await page.mouse.move(x, y, {steps: 4});
    await page.mouse.click(x, y);
  };
  await place('Breadboard', canvas.x + canvas.width / 2, canvas.y + canvas.height * 0.65);
  await page.waitForFunction(() => window.__circuit.parts.some(part => part.kind === 'breadboard'));
  await place('4×4 Keypad', canvas.x + canvas.width * 0.65, canvas.y + canvas.height * 0.30);
  await page.locator('[data-keypad-membrane]').waitFor({state: 'visible'});
  assert.equal(await page.locator('[data-keypad-header]').count(), 0, 'a bare membrane has no header');
  await page.locator('[data-carrier-select]').selectOption('keypad-ribbon-header8');
  const face = page.locator('[data-keypad][data-carrier="keypad-ribbon-header8"]');
  const membrane = face.locator('[data-keypad-membrane]');
  const from = await membrane.boundingBox();
  const pin = await face.locator('[data-carrier-pin="1"]').boundingBox();
  const header = await face.locator('[data-keypad-header]').boundingBox();
  const hole = await page.locator('[data-hole="a18"]').first().boundingBox();
  assert.ok(from && pin && header && hole, 'membrane, connector and target hole are visible');
  assert.ok(from.y + from.height < header.y - 10, 'the membrane is separated from the seated connector');
  const start = {x: from.x + from.width / 2, y: from.y + from.height / 2};
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + hole.x + hole.width / 2 - pin.x - pin.width / 2,
    start.y + hole.y + hole.height / 2 - pin.y - pin.height / 2, {steps: 10});
  await page.mouse.up();
  await page.waitForFunction(() => window.__circuit.parts.find(part => part.kind === 'keypad_4x4')?.seat);
  const saved = await page.evaluate(() => window.__circuit.toJSON());
  const keypad = saved.parts.find(part => part.kind === 'keypad_4x4');
  const names = ['r0', 'r1', 'r2', 'r3', 'c0', 'c1', 'c2', 'c3'];
  assert.deepEqual(keypad.terminals, names);
  assert.equal(Object.keys(keypad.seat.leadMap).length, 8);
  for (const [index, name] of names.entries()) {
    const contact = await face.locator(`[data-carrier-pin="${index + 1}"]`).boundingBox();
    const occupied = await page.locator(`[data-hole="${keypad.seat.leadMap[name]}"]`).first().boundingBox();
    assert.ok(contact && occupied, `header ${name} is drawn`);
    assert.ok(Math.hypot(contact.x + contact.width / 2 - occupied.x - occupied.width / 2,
      contact.y + contact.height / 2 - occupied.y - occupied.height / 2) < 1,
    `${name} lands in its actual occupied breadboard hole`);
  }
  for (let pass = 0; pass < 2; pass++) {
    await page.evaluate(() => window.__setCircuitData(JSON.parse(JSON.stringify(window.__circuit.toJSON()))));
    await page.waitForFunction(id => window.__circuit.parts.find(part => part.id === id)?.seat, keypad.id);
    const reopened = await page.evaluate(id => window.__circuit.parts.find(part => part.id === id), keypad.id);
    assert.deepEqual(reopened.seat, keypad.seat);
    assert.equal(reopened.carrier, 'keypad-ribbon-header8');
    assert.deepEqual(reopened.terminals, names);
  }
  await page.getByRole('radio', {name: 'Sim mode', exact: true}).click();
  const key = page.locator(`[data-keypad="${keypad.id}"] [data-key-index="9"]`);
  const keyBox = await key.boundingBox();
  assert.ok(keyBox, 'key 9 is reachable after reopening');
  await page.mouse.move(keyBox.x + keyBox.width / 2, keyBox.y + keyBox.height / 2);
  await page.mouse.down();
  await page.waitForFunction(id => window.__circuit.parts.find(part => part.id === id)?.params.pressed === 9
    && window.__board.getDeviceState(id)?._pressed === 9, keypad.id);
  // Captured release outside the membrane must also clear the real device.
  await page.mouse.move(canvas.x + canvas.width - 30, canvas.y + canvas.height - 30);
  await page.mouse.up();
  await page.waitForFunction(id => window.__circuit.parts.find(part => part.id === id)?.params.pressed === -1
    && window.__board.getDeviceState(id)?._pressed === -1, keypad.id);
  await page.getByRole('radio', {name: 'Build mode', exact: true}).click();
  await membrane.click();
  await page.locator('[data-carrier-select]').selectOption('');
  await page.waitForFunction(id => {
    const part = window.__circuit.parts.find(item => item.id === id);
    return part && !part.carrier && !part.seat;
  }, keypad.id);
  assert.equal(await page.locator('[data-keypad-header]').count(), 0);
  return 'selected and dragged the explicit adapter; all 8 header pins align with real holes; '
    + 'two save/reopen cycles preserve every terminal; key 9 press and captured release reach the engine; removal unseats';
}
