import {useCallback, useLayoutEffect, useRef, useState} from 'react';
import {isI80386DXLesson} from '../model/i80386dx-wired-lesson.js';
import {startI80386DXLessonExecution} from '../model/i80386dx-lesson-execution.js';

export function useWired386DXLesson(circuit, revision, externalBoard, createBoard) {
  const ownsRun = !externalBoard && isI80386DXLesson(circuit.parts);
  const [receipt, setReceipt] = useState(null);
  const cancel = useRef(null);

  useLayoutEffect(() => {
    setReceipt(null);
    return () => {
      cancel.current?.({silent: true});
      cancel.current = null;
    };
  }, [circuit, circuit.parts, circuit.wires, revision, ownsRun, createBoard]);

  const setRunning = useCallback(running => {
    if (!ownsRun) return false;
    if (!running) cancel.current?.();
    else {
      cancel.current?.({silent: true});
      cancel.current = null;
      if (typeof createBoard === 'function') {
        cancel.current = startI80386DXLessonExecution(circuit.toJSON(), createBoard, setReceipt);
      } else {
        setReceipt({status: 'faulted', error: 'Wired 386DX execution is unavailable in this build.'});
      }
    }
    return true;
  }, [circuit, ownsRun, createBoard]);
  return {ownsRun, receipt, setRunning};
}
