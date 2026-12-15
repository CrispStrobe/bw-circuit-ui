/**
 * useCircuit — React hook wrapping the Circuit model.
 *
 * Provides reactive state: any mutation triggers a re-render
 * with fresh instrument readings from the engine.
 */

import { useState, useCallback, useRef } from 'react';
import { Circuit, resetIds } from '../model/circuit.js';

/**
 * @param {number} [vcc=5.0]
 * @returns {object} circuit API for React components
 */
export function useCircuit(vcc = 5.0) {
  const circuitRef = useRef(null);
  if (!circuitRef.current) {
    resetIds();
    circuitRef.current = new Circuit(vcc);
  }

  // Revision counter to trigger re-renders after mutations.
  const [rev, setRev] = useState(0);
  const bump = useCallback(() => setRev(r => r + 1), []);

  const circuit = circuitRef.current;

  const addPart = useCallback((kind, params, x, y, declName) => {
    const p = circuit.addPart(kind, params, x, y, declName);
    bump();
    return p;
  }, [circuit, bump]);

  // An array removes a selection as one undo step.
  const removePart = useCallback((partId) => {
    const ok = Array.isArray(partId) ? circuit.removeParts(partId) > 0 : circuit.removePart(partId);
    if (ok) bump();
    return ok;
  }, [circuit, bump]);

  const movePart = useCallback((partId, x, y) => {
    const ok = circuit.movePart(partId, x, y);
    if (ok) bump();
    return ok;
  }, [circuit, bump]);

  /** Arrow-key move for a seated part: whole holes, atomically or not at all. */
  const nudgeSeated = useCallback((partId, dcol, drow) => {
    if (circuit.nudgeSeated(partId, dcol, drow)) bump();
  }, [circuit, bump]);

  // Each takes one id, or an array: a selection edited as one undo step.
  const duplicatePart = useCallback((partId) => {
    const p = Array.isArray(partId)
      ? circuit.batch(() => partId.map(id => circuit.duplicatePart(id)).filter(Boolean))
      : circuit.duplicatePart(partId);
    if (Array.isArray(p) ? p.length : p) bump();
    return p;
  }, [circuit, bump]);

  const rotatePart = useCallback((partId) => {
    const ok = Array.isArray(partId)
      ? circuit.batch(() => partId.map(id => circuit.rotatePart(id)).some(Boolean))
      : circuit.rotatePart(partId);
    if (ok) bump();
    return ok;
  }, [circuit, bump]);

  const flipPart = useCallback((partId) => {
    const ok = Array.isArray(partId)
      ? circuit.batch(() => partId.map(id => circuit.flipPart(id)).some(Boolean))
      : circuit.flipPart(partId);
    if (ok) bump();
    return ok;
  }, [circuit, bump]);

  const updateParams = useCallback((partId, newParams) => {
    const ok = circuit.updateParams(partId, newParams);
    if (ok) bump();
    return ok;
  }, [circuit, bump]);

  const setPartLimits = useCallback((partId, limits) => {
    const ok = circuit.setPartLimits(partId, limits);
    if (ok) bump();
    return ok;
  }, [circuit, bump]);

  const setCarrier = useCallback((partId, carrier) => {
    const ok = circuit.setCarrier(partId, carrier);
    if (ok) bump();
    return ok;
  }, [circuit, bump]);

  const bindPhysicalPackage = useCallback((partId, binding) => {
    const ok = circuit.bindPhysicalPackage(partId, binding);
    if (ok) bump();
    return ok;
  }, [circuit, bump]);

  // Board placement overrides (circuit.pcb, docs/PCB-SUPPORT-PLAN.md
  // Phase 6). Placement only — nothing in here may state connectivity.
  const setPcbOverrides = useCallback((pcb) => {
    circuit.pcb = pcb;
    bump();
  }, [circuit, bump]);

  // Plate-view piece moves (circuit.studgrid): one undo step each.
  const setStudGrid = useCallback((studgrid) => {
    const ok = circuit.setStudGrid(studgrid);
    if (ok) bump();
    return ok;
  }, [circuit, bump]);

  // Plate → circuit (the Plate view's "Edit plate" mode): the whole circuit
  // replaced by the one read back from the plate, one undo step.
  const replaceFromPlate = useCallback((data, studgrid) => {
    const ok = circuit.replaceFromPlate(data, studgrid);
    if (ok) bump();
    return ok;
  }, [circuit, bump]);

  const addWire = useCallback((fromPart, fromTerm, toPart, toTerm) => {
    const w = circuit.addWire(fromPart, fromTerm, toPart, toTerm);
    if (w) bump();
    return w;
  }, [circuit, bump]);

  const addTapWire = useCallback((partId, terminal, boardId, hole, color) => {
    const w = circuit.addTapWire(partId, terminal, boardId, hole, color);
    if (w) setRev(r => r + 1);
    return w;
  }, [circuit]);

  const addHoleWire = useCallback((boardId, a, b, color) => {
    const ref = circuit.addHoleWire(boardId, a, b, color);
    if (ref) setRev(r => r + 1);
    return ref;
  }, [circuit]);

  const removeWire = useCallback((wireId) => {
    // Jumper refs ("bbw:board:wire") route to the board model.
    if (typeof wireId === 'string' && wireId.startsWith('bbw:')) {
      circuit.removeHoleWire(wireId);
      setRev(r => r + 1);
      return;
    }
    const ok = circuit.removeWire(wireId);
    if (ok) bump();
    return ok;
  }, [circuit, bump]);

  const updateWire = useCallback((wireId, props) => {
    const ok = (typeof wireId === 'string' && wireId.startsWith('bbw:'))
      ? circuit.updateHoleWire(wireId, props)
      : circuit.updateWire(wireId, props);
    if (ok) bump();
    return ok;
  }, [circuit, bump]);

  const setControl = useCallback((partId, value) => {
    circuit.setControl(partId, value);
    bump();
  }, [circuit, bump]);

  /** Named device param (e.g. keypad `pressed`); re-solves like setControl. */
  const setPartParam = useCallback((partId, param, value) => {
    circuit.setPartParam(partId, param, value);
    bump();
  }, [circuit, bump]);

  const setPin = useCallback((pin, mode, driveHigh) => {
    circuit.setPin(pin, mode, driveHigh);
    bump();
  }, [circuit, bump]);

  const advanceTo = useCallback((tNs) => {
    circuit.advanceTo(tNs);
    bump();
  }, [circuit, bump]);

  const advanceBy = useCallback((deltaNs) => {
    circuit.advanceBy(deltaNs);
    bump();
  }, [circuit, bump]);

  const advanceToLive = useCallback((tNs, options) => {
    try { return circuit.advanceToLive(tNs, options); }
    finally { bump(); }
  }, [circuit, bump]);

  const setPower = useCallback((on) => {
    circuit.setPower(on);
    bump();
    // Power off while a debug session is attached = MCU loses power.
    // The circuit-tab listener stops the runner and clears the status panel.
    if (!on && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bw-power-off'));
    }
  }, [circuit, bump]);

  /**
   * Load an inferred circuit (boundary C).
   * Replaces all parts and wires with the inferred ones.
   */
  const loadInferred = useCallback((parts, nets) => {
    // Clear existing.
    //
    // The BREADBOARDS have to go too, and used not to. A breadboard is not in
    // `parts`, so clearing parts and wires left the previous circuit's board
    // behind — and its strips go on resolving nets that name the parts just
    // deleted. `_syncNetlist` then emits nets like
    // `breadboard_1:n-col-b1 references unknown part "led_13"`, the engine
    // refuses the whole netlist, and the canvas shows `netlist-rejected` with
    // the board inactive: loading an example killed the simulation.
    //
    // handleClear in CircuitDesigner.jsx has always done this (`circuit
    // .breadboards = new Map()`); this path simply never did. Found by the
    // browser render test asserting the LED junction voltage — the value was
    // missing because nothing was solved at all. That test had never run: see
    // docs/TEST-REGISTRATION.md.
    circuit.parts.length = 0;
    circuit.wires.length = 0;
    circuit.breadboards = new Map();

    // Add inferred parts (they already have x, y from inference.js)
    for (const p of parts) {
      circuit.parts.push({ ...p });
    }

    // Convert nets to wires
    for (const net of nets) {
      for (let i = 1; i < net.terminals.length; i++) {
        circuit.wires.push({
          id: `inferred_${net.id}_${i}`,
          netId: net.id,
          from: net.terminals[0],
          to: net.terminals[i],
        });
      }
    }

    // An inferred circuit replaces the canvas: start it fresh at time 0.
    circuit._syncNetlist({ fresh: true });
    bump();
  }, [circuit, bump]);

  const undo = useCallback(() => {
    if (circuit.undo()) bump();
  }, [circuit, bump]);

  const redo = useCallback(() => {
    if (circuit.redo()) bump();
  }, [circuit, bump]);

  const saveHistory = useCallback(() => {
    circuit._saveHistory();
  }, [circuit]);

  const syncWithExternalNets = useCallback((nets) => {
    circuit.syncWithExternalNets(nets);
    bump();
  }, [circuit, bump]);

  const setBreadboard = useCallback(() => {
    // Removed: boards are per-part models now (circuit.breadboards). Kept as
    // a no-op one release so stale callers fail soft; delete next pass.
  }, [circuit]);

  // Read-only accessors — these read from the engine, never fabricate.
  const ledBrightness = useCallback((partId) => {
    return circuit.ledBrightness(partId);
  }, [circuit]);

  const buzzerTone = useCallback((partId) => {
    return circuit.buzzerTone(partId);
  }, [circuit]);

  const nodeVoltage = useCallback((netId) => {
    return circuit.nodeVoltage(netId);
  }, [circuit]);

  return {
    // State (read on each render, rev forces refresh)
    parts: circuit.parts,
    wires: circuit.wires,
    powered: circuit.powered,
    rev,

    // Mutations
    addPart,
    removePart,
    movePart,
    nudgeSeated,
    duplicatePart,
    rotatePart,
    flipPart,
    updateParams,
    setPartLimits,
    bindPhysicalPackage,
    setCarrier,
    setPcbOverrides,
    setStudGrid,
    replaceFromPlate,
    addWire,
    removeWire,
    addHoleWire,
    addTapWire,
    updateWire,
    setControl,
    setPartParam,
    setPin,
    advanceTo,
    advanceBy,
    advanceToLive,
    setPower,
    loadInferred,
    undo,
    redo,
    saveHistory,
    syncWithExternalNets,
    setBreadboard,
    canUndo: circuit.history.canUndo,
    canRedo: circuit.history.canRedo,

    // Instruments (from engine)
    ledBrightness,
    buzzerTone,
    nodeVoltage,

    // Raw circuit for advanced access
    circuit,
  };
}
