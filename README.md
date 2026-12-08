# bw-circuit-ui

A React circuit workshop for Brickwright: build and wire circuits, inspect them
as breadboards or schematics, and measure their simulated behavior. It also
provides the `bwc` command-line tools for import, analysis and instrument tests.

Electrical simulation comes from [bw-board](https://github.com/CrispStrobe/bw-board).
This repository owns the circuit editor, import/export adapters, instrument UI
and CLI. The host application handles project storage and deployment.

## Run locally

Use Node.js 20 or newer and npm:

```sh
npm ci
npm run dev
```

Open http://localhost:3100. The development app supplies the engine integration;
embedding the library in another app requires the setup below.

## Choose a workflow

| I want to | Start here |
| --- | --- |
| Wire an example and trace its connections | [Circuit editor walkthrough](docs/WORKFLOWS.md#build-and-inspect-a-circuit) |
| Build a computer from gates, rung by rung | The gallery's logic ladder (l0..l10) and computer ladder (c0..c17), in [`gallery/`](gallery/) |
| Open a foreign schematic and check a conversion | [Import and export](docs/WORKFLOWS.md#import-inspect-and-export-a-design) |
| Capture voltage, current, or a waveform from the terminal | [CLI quick start](docs/WORKFLOWS.md#command-line-instruments) and [instrument reference](docs/CLI-INSTRUMENTS.md) |
| Run a source sweep or compare against a reference | [Source analysis](docs/SOURCE-ANALYSIS.md) and [receipt verification](docs/CLI-INSTRUMENTS.md#verify-a-saved-receipt-before-comparing-a-replay) |
| Add the editor to a React application | [Engine injection and component setup](docs/WORKFLOWS.md#embed-in-a-react-application) |
| Verify a contribution | [Local test commands](docs/WORKFLOWS.md#tests-and-further-documentation) and [test registration](docs/TEST-REGISTRATION.md) |

Readings depend on the imported circuit and the selected component models.
Use the [PCB guide](docs/PCB-SUPPORT-PLAN.md) for board-file coverage and the
[schematic audit](docs/SCHEMATIC-AUDIT.md) for electrical and rendering checks.

## License

MIT. See [LICENSE](LICENSE) and [third-party notices](THIRD-PARTY.md).

## Affiliation and trademarks

bw-circuit-ui is an independent project and is not affiliated with, authorized
by, or endorsed by the makers of the circuit and board file formats it imports
and exports (among them SPICE, LTspice, KiCad, EAGLE, EasyEDA, Fritzing and
Wokwi) or of any hardware it models. Those names describe file formats and
devices only; all trademarks belong to their respective owners.
