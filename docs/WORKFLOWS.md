# Circuit editor and instrument workflows

## Build and inspect a circuit

1. Start the [local workshop](../README.md#run-locally) or open the Circuit
   workspace in Brickwright. Load a gallery example such as a voltage divider.
2. Select breadboard or schematic view to follow the same electrical
   connections. Inspect the readings and circuit warnings after changing a
   component. Keep the same test points when comparing two runs.
3. Save the circuit JSON when you need to repeat a measurement from the CLI.

The [logic and computer ladders](LADDERS.md) give a sequence of examples.
The circuit-specific guides cover
[CARDIAC](CARDIAC-CIRCUITS.md), [KIM-1](KIM1-CIRCUITS.md), and
[Microtronic](MICROTRONIC-CIRCUITS.md).

## Import, inspect, and export a design

Open the source file and inspect the import report before attempting an
analysis. Look for unmapped parts, missing models, unresolved symbols and
changes to connectivity. For LTspice, the
[ASC/ASY guide](LTSPICE-IMPORT.md) explains how retained schematic documents
and executable circuit models are represented.

To inspect a file from the terminal, run `node bin/bwc.mjs info input.cir`.
To try an interchange conversion, run
`node bin/bwc.mjs convert input.cir --to kicad-sch -o output.kicad_sch`.
Verify the result in the receiving editor, including pin order and values.
See the [supported importer](../src/importers/index.js) and
[exporter registry](../src/model/exporters/registry.js) for format IDs.

## Command-line instruments

From a checkout, run `node bin/bwc.mjs --help`; the installed package exposes
the same command as `bwc`.

```sh
# Inspect an included circuit
node bin/bwc.mjs info test/fixtures/cli-measure-divider.json

# Capture a waveform and a voltage reading
node bin/bwc.mjs measure test/fixtures/cli-measure-divider.json \
  --scope RT.b,GND.gnd --meter voltage:RT.b,GND.gnd \
  --duration 20ms --rate 100kHz --json
```

Commands include `info`, `op`, `analyze`, `measure`, `dc-sweep`,
`verify-receipt`, `convert`, `render` and `audit`.
Measurements support text/JSON, CSV traces, live simulation-clock output,
explicit waveform/meter references and optional provenance receipts.
DC sweeps use fresh strict operating points and can compare complete signed
voltage/current curves against a supplied reference.

Read [CLI instruments](CLI-INSTRUMENTS.md) for selectors, acquisition
profiles, limits, schemas and exit codes, and
[source analysis](SOURCE-ANALYSIS.md) for supported analysis domains.

## Embed in a React application

Install compatible `bw-circuit-ui` and `bw-board` revisions together with
React 18. Pin Git dependencies to full commit SHAs and commit the lockfile
so the host builds with reproducible dependencies.

```jsx
import { CircuitDesigner, setEngine } from 'bw-circuit-ui';
import {
  BoardImpl, inferNetlist, checkWiring, getDevice, registerAllDevices,
} from 'bw-board';

registerAllDevices();
setEngine({ BoardImpl, inferNetlist, checkWiring, getDevice });

export function Workshop() {
  return <CircuitDesigner project={{ pins: [] }} />;
}
```

An optional `board` prop connects an externally driven emulator instead of
the standalone scripted simulation. The host owns program loading, persistence
and application layout. See [component props](../src/components/CircuitDesigner.jsx),
[engine injection](../src/engine.js) and [public exports](../src/index.js).
Repository and consumer responsibilities are described in
[UPSTREAM-WIP](UPSTREAM-WIP.md).

## Tests and further documentation

```sh
npm test
npm run test:source-precision
npm run test:render
```

Browser interaction checks and optional independent-oracle checks have their
own setup requirements. See [test registration](TEST-REGISTRATION.md),
[schematic verification](SCHEMATIC-AUDIT.md) and the
[CI results](https://github.com/CrispStrobe/bw-circuit-ui/actions).
Development plans live in [ROADMAP.md](../ROADMAP.md) and [PLAN.md](../PLAN.md).
