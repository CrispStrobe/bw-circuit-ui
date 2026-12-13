import {createI80386DXLessonRunner} from './i80386dx-wired-lesson.js';

const SLICE_PHASES = 16;
const MAX_PHASES = 512;

export function startI80386DXLessonExecution(document, createBoard, publish, {
  schedule = callback => setTimeout(callback, 0), cancel = clearTimeout
} = {}) {
  let board;
  let pending;
  let receipt = {status: 'running', phases: 0, postByte: null};
  const report = (status, error) => {
    const snapshot = board?.snapshot();
    receipt = {status, phases: snapshot?.phases ?? 0, postByte: snapshot?.postByte ?? null, error};
    publish(receipt);
  };
  function slice() {
    pending = undefined;
    if (receipt.status !== 'running') return;
    try {
      const remaining = MAX_PHASES - board.snapshot().phases;
      const snapshot = board.runPhases(Math.min(SLICE_PHASES, remaining));
      if (snapshot.cpu.status === 'halted') report('halted');
      else if (snapshot.phases === MAX_PHASES) report('faulted', `386DX did not halt within ${MAX_PHASES} bus phases.`);
      else pending = schedule(slice);
    } catch (error) {
      report('faulted', error.message);
    }
  }
  try {
    board = createI80386DXLessonRunner(document, createBoard, {netBackend: 'compiled'});
    board.stepPhase({reset: true});
    pending = schedule(slice);
    report('running');
  } catch (error) {
    report('faulted', error.message);
  }
  return ({silent = false} = {}) => {
    if (receipt.status !== 'running') return;
    if (pending !== undefined) cancel(pending);
    if (silent) receipt = {...receipt, status: 'stopped'};
    else report('stopped');
  };
}
