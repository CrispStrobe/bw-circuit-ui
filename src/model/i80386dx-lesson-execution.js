import {createI80386DXLessonRunner, WIRED_386DX_COM1, WIRED_386DX_IRQ, wired386DXProfile} from './i80386dx-wired-lesson.js';

const SLICE_PHASES = 16;
const MAX_PHASES = 512;
const MAX_QUEUED_BYTES = 256;

export function startI80386DXLessonExecution(document, createBoard, publish, {
  schedule = callback => setTimeout(callback, 0), cancel = clearTimeout, createEchoROM, createInterruptROM, onSerial
} = {}) {
  let runner;
  let pending;
  let receipt = {status: 'running', phases: 0, postByte: null};
  const profile = wired386DXProfile(document?.parts ?? []);
  const com1 = profile === WIRED_386DX_COM1;
  const irq = profile === WIRED_386DX_IRQ;
  const waitingForInterrupt = cpu => irq && cpu.status === 'halted' && Boolean(cpu.eflags & 0x200);
  const input = [];
  let receiveDeadline = null;
  const report = (status, error) => {
    const snapshot = runner?.snapshot();
    receipt = {status, phases: snapshot?.phases ?? 0, postByte: snapshot?.postByte ?? null, error};
    if (irq && snapshot) {
      receipt.irq = {waiting: waitingForInterrupt(snapshot.cpu), count: snapshot.cpu.interruptCount,
        vector: snapshot.cpu.lastVector, pending: snapshot.pic?.irr, inService: snapshot.pic?.isr};
    }
    publish(receipt);
  };
  const requestSlice = () => {
    if (pending === undefined && receipt.status === 'running') pending = schedule(slice);
  };
  function slice() {
    pending = undefined;
    if (receipt.status !== 'running') return;
    try {
      const now = runner.snapshot().phases;
      if (com1 && receiveDeadline === null) {
        runner.serialIn(input.shift());
        receiveDeadline = now + MAX_PHASES;
      }
      const deadline = com1 ? receiveDeadline : MAX_PHASES;
      const snapshot = runner.runPhases(Math.min(SLICE_PHASES, deadline - now));
      if (snapshot.cpu.status === 'halted' && !waitingForInterrupt(snapshot.cpu)) {
        report('halted');
        return;
      }
      if (com1) {
        const output = runner.drainSerial();
        if (output.length) {
          receiveDeadline = null;
          for (const byte of output) onSerial?.(byte);
        }
      }
      if (snapshot.phases === deadline && (!com1 || receiveDeadline !== null)) {
        report('faulted', com1 ? `COM1 did not transmit within ${MAX_PHASES} bus phases.` :
          waitingForInterrupt(snapshot.cpu) ? '386DX halted and did not receive a timer interrupt.' :
            `386DX did not halt within ${MAX_PHASES} bus phases.`);
      } else if (!com1 || receiveDeadline !== null || input.length) {
        if (irq) report('running');
        requestSlice();
      }
    } catch (error) {
      report('faulted', error.message);
    }
  }
  try {
    runner = createI80386DXLessonRunner(document, createBoard, {netBackend: 'compiled', createEchoROM, createInterruptROM});
    runner.stepPhase({reset: true});
    if (!com1) requestSlice();
    report('running');
  } catch (error) {
    report('faulted', error.message);
  }
  const stop = ({silent = false} = {}) => {
    if (receipt.status !== 'running') return;
    if (pending !== undefined) cancel(pending);
    if (silent) receipt = {...receipt, status: 'stopped'};
    else report('stopped');
  };
  stop.sendSerialBytes = bytes => {
    if (!com1 || receipt.status !== 'running' || !(bytes instanceof Uint8Array) ||
        bytes.length === 0 || bytes.length > MAX_QUEUED_BYTES - input.length) return false;
    input.push(...bytes);
    requestSlice();
    return true;
  };
  stop.sendSerial = byte => Number.isInteger(byte) && byte >= 0 && byte <= 255 &&
    stop.sendSerialBytes(Uint8Array.of(byte));
  return stop;
}
