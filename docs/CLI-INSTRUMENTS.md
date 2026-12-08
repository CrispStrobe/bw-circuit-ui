# CLI oscilloscope and multimeter

`bwc measure` runs the same circuit model and instrument APIs as the browser,
with optional `--max-step 2us` to cap internal integration steps independently
of the output sample grid. For example, `--rate 100kHz --max-step 2us` still
observes every 10 microseconds, but integrates with steps no larger than
2 microseconds. Smaller steps cost more work; existing solver work limits still
apply, and the command may refuse rather than exceed them. The flag narrows
the selected profile only: finite positive durations at least its minimum
step and no larger than its maximum are accepted. Default behavior is unchanged
when the flag is absent. This is not a tolerance override or a global-accuracy
certificate; compare the resulting trace with a separately qualified reference.

`bwc measure` reports measurements as text or JSON. It accepts Brickwright circuit JSON
and every foreign schematic format already accepted by `bwc info`.

Probe endpoints are explicit. Use `<part>.<terminal>` or `net:<engine-net-id>`;
the command refuses unknown and ambiguous selectors rather than guessing.

Measurements also require a valid circuit solve. Batch and watch capture refuse
failed solves instead of reporting fallback 0 V or 0 A. An invalid analog scope
interval remains unavailable even if the circuit later recovers; start a new
capture after correcting the circuit. Valid, determinate zeros remain numeric.
Precision admission may refuse an unsupported ideal-source cycle before capture.
Solver exceptions also invalidate existing measurement history; correcting the
circuit does not retrospectively make the failed interval valid. Start a new
capture after recovery. Watch mode may emit valid early samples before a later
fault, but then exits with an error rather than a successful final report.

Native placeable analog meter state uses `available: false`, `reading: null`
and a reason when measurement is unavailable; an analog needle's `deflection`
is null too. This state contract does not imply additional face rendering.

```sh
# Ideal scope tap and a voltage reading
bwc measure examples/50-rc-scope/circuit.json \
  --scope R1.b,GND.gnd \
  --meter voltage:R1.b,GND.gnd \
  --duration 20ms --rate 100kHz

# A real passive-probe approximation; 10x and 1x require an explicit reference
bwc measure divider.json \
  --scope RT.b,GND.gnd --probe 10x \
  --duration 1ms --rate 10kHz --json

# Signed current and power-off resistance
bwc measure divider.json \
  --meter current:RT.a \
  --meter resistance:RT.a,RT.b

# Uniform true samples for another tool
bwc measure divider.json --scope RT.b --duration 10ms --rate 20kHz \
  --csv trace.csv

# Watch the actual simulation clock advance (newline-delimited JSON)
bwc measure sine.cir --scope V1.pos,V1.neg \
  --meter voltage:V1.pos,V1.neg --duration 1ms --rate 100kHz --watch

# Compare every timestamp and voltage with a reviewed analytical/oracle trace
bwc measure sine.cir --scope V1.pos,V1.neg \
  --duration 1ms --rate 100kHz --expect expected-waveform.json --json
```

Repeat `--scope` and `--meter` for multiple channels/readings. Scope traces
can be checked with `--expect`; meter-only captures now also support
`--expect-meters meter-reference.json` in batch and `--watch` modes.

### Static operating-point conservation

```sh
bwc op divider.cir --kcl --json
```

This opt-in audit uses the native static operating point and actual resolved
topology. It reports every mapped terminal current (positive **into** the part),
and signed current sums for every net, including ground, and every part.
Ground labels are references, not current injections. Missing, nonfinite,
unmapped, conflicting or indeterminate authority refuses the audit; unavailable
currents are never replaced with zero or counted as partial passes.

Each sum must satisfy `abs(sum(I)) <= 1e-9 A + 1e-6 * sum(abs(I))`.
These are diagnostic numerical allowances, not changed solver tolerances.
Exit codes are 0 for complete conservation, 1 for a residual failure, and 2 for
unavailable authority or invalid input. Text output is available without
`--json`; ordinary `op` output is unchanged. Time-varying sources and `--kcl`
on commands other than static `op` are refused.

Conservation is not an independent oracle, a physical-device certificate or a
transient check. Balanced model errors or uniformly reversed current conventions
can still conserve current. Focused tests separately compare signed observations
with authored controls and ngspice; this does not imply that a corpus batch has
been audited, or that the CLI itself invokes ngspice.

Programmatic source-analysis consumers can request
`runSourceAnalyses(imported, {nativeStaticKcl: true})`. For an admitted `.op`,
the separate `nativeStaticKcl` field audits the **same** full solved point before
selected observations are normalized; it adds no second solve. Its
`pointAuthority: 'same-native-op-point'` and `waveformBias: 'dc-value'` identify
the source-analysis adapter's existing DC bias semantics, including waveform
sources evaluated at their authored DC bias—not their transient waveform.
This differs from the narrower CLI `op --kcl` source admission above.

Non-OP analyses and unavailable OP points explicitly report this diagnostic as
`not-run`; failed/refused conservation does not overwrite ordinary analysis
status or masquerade as oracle agreement. Callers must judge both fields.
The option defaults to false, leaving ordinary result shapes unchanged, and
requires a boolean. No corpus coverage is implied by enabling the API.

### Diodes and LEDs that declare only `vf`

```sh
bwc op blink.json --derive-junctions
bwc op blink.json --derive-junctions --kcl --json
```

Static `op` admits only explicit Shockley cards (`model: 'shockley'` with `is`,
`n`, `rs`), so a corpus LED that declares only `vf` and `color` is refused by
default. `--derive-junctions` (bw-board `operatingPoint({junctions: 'engine'})`)
solves such a part with the card the transient engine already stamps for it:
`n` and `rs` from the part class, and `Is` calibrated so that the junction plus
`rs` drop exactly `vf` at 20 mA. This is the 25 C card. The bench temperature
shifts it as it shifts any stated `Is`. Every derived card is printed
(`derived : led1 IS=… N=… RS=… from vf=2 V at 20 mA`), or listed under
`derivedJunctions` with `--json`. The same calibration is what
`bwc convert --to spice` writes, so ngspice sees the same device.

The flag derives only what the engine routes to the exponential path. A part on
the piecewise knee (`model: 'pwl'`, or the `pwl`/`headroom` junction routing),
or one carrying optical or thermal coupling parameters (`light`, `heatedBy`, …),
is still refused, and the refusal names the reason. Without the flag, output and
refusals are unchanged.

### Full-grid AC reference checks

`analyze` can compare its existing source-declared AC results with an explicit
complex-voltage reference:

```sh
bwc analyze filter.cir --profile precision-v1 --expect-ac ac-reference.json --json
```

The input needs a supported `.ac` card and explicit independent AC excitation.
The source-analysis adapter's native model, grid and convergence refusals are
unchanged. `precision-v1` is the command's existing explicit profile selection;
it does not turn AC analysis into a transient capture.

Reference schema (an illustrative one-node, two-frequency result):

```json
{
  "schemaVersion": 1,
  "provenance": {"kind": "reviewed-reference"},
  "analyses": [{
    "analysisId": "0:ac",
    "frequenciesHz": [10, 100],
    "frequencyToleranceHz": 0.000000001,
    "nodes": [{
      "id": "n0", "unit": "V",
      "absoluteTolerance": 0.000000001, "relativeTolerance": 0.000001,
      "real": [1, 1], "imaginary": [0, 0]
    }]
  }]
}
```

Include **every** AC analysis and every reported node in report order. Analysis
ids include their ordinal among all source analysis cards; canonical node ids
(`n0`, `n1`, ...) are source-topology identities, not original SPICE names.
Review the report's topology when building an independent reference. The
comparison does not certify source-file identity or the correctness of this
mapping. It supplies no source-file identity attestation.

Each observation is a ground-referenced complex voltage in volts. Reported
magnitude/phase is converted to real/imaginary components, then compared by
complex Euclidean error against `absoluteTolerance + relativeTolerance *
hypot(expectedReal, expectedImaginary)`. Relative allowance uses the reference,
not the actual reading. Equivalent phases such as -180 and +180 degrees agree;
finite zero magnitude is phase-insensitive. Nonfinite readings, negative
magnitude or overflowed allowance fail, not pass. Terminal-current and
differential-voltage references are not supplied by this adapter.

Frequency identity is checked independently with the explicit nonnegative
absolute Hz allowance (default 1e-9 Hz). No interpolation, grid resampling,
analysis/node omission or compared-zero pass. All AC results must be successful;
any refused non-AC source analysis also retains the command's failure status.
Reference bounds: 4 MiB, 1–8 analyses, 1–128 nodes each, 1–4096 positive strictly
increasing frequencies each, and 200,000 complex observations total. Node ids
and analysis ids must be unique within their respective scopes; every node
needs an explicit `V` unit and finite nonnegative absolute tolerance. Relative
tolerance defaults to zero. Every real/imaginary entry must be finite.

JSON adds `acComparison` without altering native `results`; text prints its
summary. Exit 0 means execution and reference comparison succeeded, exit 1
means a numerical/structural mismatch or native refusal, and exit 2 means invalid
arguments/reference input. At most 20 mismatch details are included; failure
totals remain complete. Without `--expect-ac`, existing output is unchanged.
User-written provenance is untrusted metadata: agreement with supplied values
does not assert that an independent oracle ran or establish hardware fidelity.

The focused CLI tests run one RC and one resonant RLC circuit against live
ngspice and independent complex-impedance controls: 201 frequencies per circuit,
402 frequency points and 1,005 complex node-voltage observations altogether.
Changing reference point 137 fails exactly that point in each curve. These are
two deliberately constructed circuits, not a corpus-wide qualification.

### Strict DC source curves

```sh
bwc dc-sweep divider.cir --source V1 --from -1 --to 1 --points 201 \
  --observe R1.b,GND1.gnd --current V1.pos --json

bwc dc-sweep diode.cir --source V1 --from 0 --to 5 --points 201 \
  --observe R1.b,GND1.gnd --current D1.anode --expect dc-reference.json --json
```

`--from`/`--to` are finite voltages (plain numbers, including scientific notation);
`--points` includes both endpoints. Ascending and descending grids are supported.
Defaults are 0 to 5 V, 21 points. The selected source must be one uniquely named
`vsource`, not a supply part. Each point clones the imported circuit, sets only
that source's `volts`, and calls public strict `operatingPoint`. No previous
point's storage, meter history or nonlinear solver state is reused. This is a
static curve, **not** a time trace, oscilloscope acquisition or temperature sweep.

Repeat `--observe tip[,reference]` and `--current part.terminal`. Voltages are
differential or relative to engine ground; currents retain the native signed
terminal convention. `--current` belongs only to `dc-sweep`; other commands
refuse it before reading the input or creating measurement output. For transient
current measurements, use `measure --meter current:<part>.<terminal>` instead.
Limits: 2–501 points, 1–32 parts, at most 32 nets and
1–8 observations, endpoints within ±1000 V. A grid that collapses at floating
point resolution refuses. The engine's strict DC supported-kind/parameter
domain remains authoritative. Non-DC source waveforms, selected-source explicit
`dcBias`, semantic import losses and retained blockers refuse rather than being
silently overridden. Any unconverged/conflicting or nonfinite point aborts with
its index and swept voltage; no successful partial JSON curve is printed.

`--expect` uses this curve schema, distinct from transient/meter references.
This illustrative reference is for a **two-point divider** sweep from -1 to
1 V; the 201-point commands above require their own full matching references:

```json
{
  "schemaVersion": 1,
  "sourceId": "V1",
  "observations": [
    {"kind": "voltage", "selector": "R1.b", "reference": "GND1.gnd",
     "unit": "V", "absoluteTolerance": 0.000001, "relativeTolerance": 0},
    {"kind": "current", "selector": "V1.pos", "reference": "",
     "unit": "A", "absoluteTolerance": 0.000000001, "relativeTolerance": 0}
  ],
  "sourceVoltageTolerance": 0.000000000001,
  "samples": [
    {"sourceVolts": -1, "values": [-0.5, 0.0005]},
    {"sourceVolts": 1, "values": [0.5, -0.0005]}
  ]
}
```

Voltage observations precede current observations, with command order retained
within each group. Reference channel identity/order, SI units, grid and sample
counts must match; values are not interpolated or dropped. Every channel needs
an explicit nonnegative absolute tolerance; relative tolerance defaults to 0
and scales the **expected** magnitude. Reference size is bounded at 4 MiB,
501 points and 8 channels. A mismatch exits 1 with full result and at most 20
diagnostics; unsupported input or a failed solve exits 2; completion/match exits
0. Text output is a tab-separated curve; JSON preserves typed channels, strict
analysis metadata and optional comparison. Caller reference provenance is
reported, never authenticated as an independent-oracle certificate.

The focused proof uses two self-authored circuits: 201 divider points checked
against closed form and live ngspice, plus 201 Shockley/series-resistance diode
points checked against an independent implicit equation and live ngspice.
That is 402 operating points / 804 selected V/A observations—not 402 imported
corpus circuits, nor universal nonlinear or transient qualification.

### Reproducible diagnostic receipts

Use `--receipt capture.json` to save a separate JSON diagnostic record without
changing measurements or their normal JSON/text/NDJSON output:

```sh
bwc measure sine.cir --scope V1.pos,V1.neg --duration 1ms --rate 100kHz \
  --expect expected-waveform.json --csv trace.csv --receipt capture.json --json
```

The receipt records SHA-256 and byte counts of the exact top-level input and
reference buffers used, an imported parts/wires/supply fingerprint, observed
Board and CLI JS/JSON runtime tree fingerprints, the declared package spec,
actual engine selection (including `BW_BOARD`), Node version, working directory,
argument array, effective integer-nanosecond clock, CSV hash if requested, and
the complete final report including endpoints, local work/failure and reference
comparison diagnostics. A completed comparison failure still writes a receipt
with `exitCode: 1`; a refused/aborted acquisition does not produce a completed
receipt. Watch receipts contain the final summary and sample count, not all
NDJSON samples: redirect stdout if the full timeline is needed.

Save the input, references and optional CSV/NDJSON alongside the receipt. Replay
the recorded argument array under the recorded working directory and compare
content fingerprints before comparing numbers; choose a **new** receipt path.
Existing receipt destinations are refused, and the final write is exclusive.
The receipt and CSV paths must differ. Receipt files intentionally contain local
paths/invocation details, so review them before publishing.

This is opt-in forensic evidence, not a hermetic execution or oracle certificate.
Fingerprints are observed before simulation, not a guarantee that files cannot
change later. The runtime tree covers `package.json`, recursive `src` JS/JSON,
and the CLI entrypoint for CUI; external modules, WASM, native binaries and other
assets are not an execution-closure attestation. Sibling libraries/sheets read
by importers are not archived or independently hashed, though changes to their
resulting parts/wires alter the imported-circuit fingerprint. A declared pin is
not falsely presented as an overridden engine's identity. Source bytes and full
waveforms are not embedded, and supplied reference provenance remains untrusted.

### Verify a saved receipt before comparing a replay

```sh
bwc verify-receipt capture.json --input sine.cir \
  --expect expected-waveform.json --csv trace.csv --json
```

Supply `--expect-meters` too if that reference was recorded. Verification is
read-only: it does not simulate, execute saved arguments, use saved working
directories or follow embedded runtime roots. Files must be supplied explicitly;
the current installed engine (or current `BW_BOARD`) and current CLI are
fingerprinted. It compares input/reference/CSV hashes **and byte counts**,
imported parts/wires/supply, engine selection/declared spec/observed tree, CLI
tree and Node version. Equal bytes may be relocated or renamed. Missing or
unexpected artifacts, changed importer output and changed runtimes are named
in `checks`; changing the CLI code itself legitimately changes its tree hash.

Exit `0` means these identity checks match, `1` means at least one differs,
and `2` means malformed/unsupported receipt, unavailable supplied file or
invalid command. Receipts larger than 4 MiB refuse. Optional reference/CSV
files recorded in the receipt must be supplied for a match; their embedded
filenames are never automatically opened. Unrelated acquisition flags refuse.

An identity match does **not** mean the recorded measurements passed. The
reported `recordedMeasurementExitCode` remains separate, and is itself an
untrusted receipt field. This does not verify recorded measurement values,
clock/invocation integrity, a complete dependency closure, signed provenance,
physical fidelity or independent oracle agreement. Run the numerical reference
checks again on replay output; retain actual CSV/NDJSON for waveform review.

```sh
bwc measure inductor.cir --meter current:L1.a --duration 7ms --rate 100kHz \
  --watch --expect-meters meter-reference.json
```

A meter reference has this explicit schema (a batch has exactly one sample
per channel; a watch has one per emitted sample, excluding its summary):

```json
{
  "schemaVersion": 1,
  "acquisition": "batch",
  "provenance": {"kind": "analytical", "model": "constant 1 mA, signed OUT"},
  "timeToleranceSeconds": 1e-12,
  "meters": [{
    "mode": "current", "probes": ["L1.a"], "siUnit": "A",
    "quantity": "observed-dc-mean", "absoluteTolerance": 1e-9,
    "relativeTolerance": 0,
    "samples": [{"timeSeconds": 0.007, "siValue": -0.001}]
  }]
}
```

This example describes a constant-current fixture, not the sine fixture above.
Channel order, mode, ordered probe selectors, units, quantity, sample count and
simulation timestamps must match.
Batch channel order follows the report: powered meters first, then resistance
readings, preserving order within each group. Streaming preserves meter order.
The allowed value error is the channel's
explicit absolute tolerance plus its relative tolerance times the absolute
**reference** value. No interpolation, resampling, dropped points or unsigned
current substitution occurs. Voltage/current are observed DC means over the
watch interval (at most the trailing 100 ms), not instantaneous scope samples
or true RMS. Resistance uses unit `Ω`, quantity `power-off-resistance` and the
actual timestamp after the power-off tick; it is batch-only.

References are parsed before simulation; malformed/nonfinite values, incompatible
acquisition, missing quantities/absolute tolerances and unsupported units refuse
with exit 2. At most eight channels, 200,000 total reference points and 16 MiB
are accepted. Comparison retains counters and at most 20 mismatch diagnostics,
not a second actual history. A completed mismatch exits 1 and includes
`meterComparison` in JSON or the watch summary, with per-channel worst error,
timestamp/value context and complete failure counts. Match exits 0. Supplied
provenance is reported, never trusted as an independent-oracle certificate.
For ngspice ground truth, integrate signed current/voltage over the same meter
window before writing the reference; raw transient endpoints are not meter means.

Scope summaries
report sample count, minimum, maximum, mean, RMS and last voltage. CSV records
the engine's true uniformly spaced samples oldest-first. Its rows use elapsed
time from the oldest retained sample, while the header's `startTimeNs` records
that sample's absolute simulation time. JSON includes `startTimeSeconds`, the
sample interval, resolved net IDs, probe preset and the same summary.

Scope RMS is the square root of the mean squared **sample values**, not a
bandwidth-qualified physical-meter reading. Its accumulation is scaled so
finite representable results do not become Infinity/null or zero merely because
raw squares overflow or underflow. Mean retains the existing finite sum;
only an overflowed sum uses a bounded normalized fallback. Zero traces remain
zero, and nonfinite samples still refuse. These are floating-point robustness
guarantees, not exact cancellation arithmetic, an expanded physical-voltage
domain, anti-alias filtering or additional solver fidelity. Numeric boundary
tests use deliberately extreme ideal sources, not real hardware voltages.

The engine rounds sample periods and simulated duration to integer nanoseconds.
`rateHz` and `requestedSamples` retain the user's nominal request;
`effectiveRateHz`, `simulatedDurationSeconds`, and `plannedSamples` disclose the
actual clock and its complete-point count. Scope rows also expose the effective
rate and exact interval. Capture capacity and the 200,000-point safety limit
use that clock-derived count, so a non-divisor requested rate cannot silently
wrap away its first sample or evade the limit. Durations rounding to zero refuse.

Every successful JSON meter reading includes numeric `siValue`/`siUnit` fields
for computation as well as the formatted display value. Current display values
autorange across A, mA, µA, nA and pA; a real nonzero current is never rounded
into a displayed zero merely because it is smaller than one microamp.

`--watch` emits one NDJSON `sample` record after each requested simulation-time
advance and finishes with one `summary` record. Each sample carries absolute and
elapsed simulation time, every scope voltage, and simultaneous numeric meter
readings. It does not sleep to imitate wall time: a 1 ms circuit simulation can
finish much faster or slower than 1 ms, while its timestamps remain the engine's
clock. Resistance mode is rejected because measuring resistance powers the
circuit off and therefore is not a powered time series.

Watching reads only the newest scope-buffer pair per channel per tick, rather
than rebuilding the entire trace at every observation. This keeps instrument
readout work linear in the number of streamed samples; circuit integration and
output transport have their own costs. The final summary still validates every
retained point, so earlier nonfinite samples cannot be hidden by this fast path.

Measurement defaults to the pinned engine's live `interactive-v2` integration
profile. Explicit `--profile interactive-v1` selects the retained legacy policy,
not the current default: v2 has a 1 fs step floor and floor-history restart;
v1 keeps its 10 ns floor. Both retain the fixed attempt cap. Omitting the option
does not force the legacy profile. Unknown profiles
refuse instead of being silently ignored. Source-declared analyses remain a
separate action: `bwc analyze --profile precision-v1`.

Opt-in precision **batch** capture:

```sh
node bin/bwc.mjs measure test/fixtures/cli-measure-probe.cir \
  --scope R2.a,V1.neg --probe 10x --duration 200us --rate 2MHz \
  --profile precision-v1 --initial zero-state --json --csv capture.csv
```

`zero-state` means initially uncharged capacitors and zero inductor current, not
a source-declared DC bias or LTspice startup ramp. The CLI flags select capture
timing/initialization; this is not execution of the deck's analysis cards.
Explicit part initial-condition fields refuse rather than being silently used.
For passive/source captures the native time-zero operating point is checked for admission **with probe
loading**, but its bias is never adopted. A nonzero DC RC-step regression proves
the output charges from zero instead of starting at its steady-state voltage.

The passive/source domain is a consistent time-zero R/C/L/V/I/E/G graph, at
most 32 user parts and 32 resolved nets, 1–4 scopes and at most 8 voltage/current
meters. Only fixed-size native waveforms are admitted; PWL/PCM, current-limited
supplies, other non-passive/timed models and graphs lacking a solvable admitted bias
refuse by name. Redundant ideal-voltage constraint loops refuse, including an
initially-zero source that would later contradict its short. An explicit DC
zero self-short remains valid. This conservative boundary does not mean a
refused circuit is physically invalid or unsupported by other engine actions.

An independent source with finite positive `rInternal` is not an ideal voltage
constraint: its resistance permits a voltage difference and determines its
current. Precision admission resolves both terminals but does not add that
source to the ideal-cycle graph. Unknown/nonfinite resistance and ideal/VCVS
cycles retain the existing refusal policy; current-limited precision sources
remain outside the admitted domain. Native source consistency is checked during
netlist construction, so a contradictory ideal self-short can refuse before
the precision topology check.

For a 5 V source with 10 Ω internal resistance and its external terminals
shorted, the measured current is 0.5 A whether those terminals are at ground
or on a driven 1 V node. That circulating current does not load an unrelated
supply on the node. Installed-engine regressions cover both polarities in
batch, watch and precision mode; the native OP oracle uses equivalent explicit
source/resistor ngspice decks. A zero-resistance redundant ideal source has
indeterminate individual branch current; its valid voltage identity is not a
physical current-measurement guarantee.

Requesting the current of that redundant ideal source now refuses capture:
the shared meter model displays an unavailable reading (`---`, no numeric
value), and CLI batch/watch/precision exits with an error rather than returning
`0 A`. Its valid voltage identity and unrelated load currents remain readable.
Finite resistance makes the branch current determinate, including a genuine
zero-current result. A powered-off source also retains its known zero reading.
This is a scoped source-current availability contract, not a claim that every
missing device-current entry has been classified.

For several `vcc` symbols attached to the same ideal supply rail, the voltage
constraint measures total rail delivery, not a unique current for each symbol.
Their individual current requests refuse; reordering the symbols cannot turn
an arbitrary solver-row owner into a physical current measurement. The DC
operating-point panel and `bwc op` name these currents as indeterminate instead
of printing the retained internal aggregate as an individual-symbol value.
They also name an omitted redundant ideal-zero source current. Valid node
voltages, load currents and genuine determinate zeros remain available.
The engine's `railCurrent(netId)` API exposes total signed delivery separately;
it includes existing numerical regularization, not a physical noise model or
an inferred equal sharing between independent supplies.

Precision capture advances the passive/source graph **once**: no `--watch`,
timed-device deadlines, driven PWM or resistance power-off tick can turn the
per-integrator limit into a repeated allowance. The fixed limit is 20,000
transient attempts, at most 60,001 transient solves (including the final
backstop solve), and one transient advance. Preflight checks the adaptive grid/
maximum-step floor; actual work and local failures are checked before JSON/CSV
qualification. Hitting the cap is a named refusal, never a partial passing trace.
Part/net/channel bounds also constrain setup and the separate admission solve;
the counters do not claim to measure CPU time or every setup operation.
Static captures with no transient work retain explicit unassessed (`null`)
local-step status. The policy/initialization are disclosed in `precisionCapture`.

A separate bounded domain admits **one** ADP7118 explicitly configured with
`startupModel: "current-limited-envelope"`, `vOut`, `rOut` and `currentLimit`.
Its companions are limited to R/C, ground and static DC voltage sources;
capture is at most **1.2 ms**, with explicit zero-state initialization. The same part/net/channel
limits, explicit-initial-condition refusals and ideal-cycle admission still
apply. The native cold model validates bonded VIN/VOUT leads, direct SENSE,
open SS, fixed-output parameters, static enable and sufficient headroom. Its
time-zero convergence is required, but no unsupported regulator DC operating
point or initial storage bias is substituted. Earlier `datasheet-envelope`
mode, a second regulator, inductors, controlled/current/waveform sources and
other timed devices remain outside this precision domain.

This domain calls the engine's one-shot `advanceToBounded`, which charges work
**before execution**, across all timed-device subdivisions: at most 20,000
adaptive attempts, 60,001 actual MNA solves and 200 integrator entries. The
CLI requires a completed `transient.boundedAdvance` receipt matching the
requested endpoint and exact limits, with valid in-budget actual counters.
A missing API, failed work budget, incomplete receipt or local-step failure
refuses before batch JSON/CSV publication; partial histories are not results.
These limits are not a wall-time, Newton-iteration or global-error guarantee.
Installed CLI overload (10 Ω/2.2 µF) and inrush (500 Ω/22 µF) fixtures compare
120 timed observations each against an independent piecewise RC/clamp solution
at 0.5 µV waveform and 1 µV window-mean tolerances. Signed current means also
check load/storage delivery and KCL. Those bounded authored-model checks are
not an ADI transistor-macromodel or arbitrary-circuit accuracy certificate.

JSON reports and watch summaries include `requestedTransientProfile` and the
engine's `transient` status: configured profile, integration mode, local step
qualification, failure detail and work counters. Text reports also name the
profile and local check. The status is captured before resistance mode powers
the circuit off. A local step check is not a global waveform-error bound or
independent-oracle agreement; unknown (`null`) or unmet status stays explicit.

Finite ADP precision streaming uses
one native `advanceToBoundedStream` call, not repeated fresh budget allowances.
Select `--watch --profile precision-v1 --initial zero-state`
for this same ADP domain, at most 200 observation callbacks including a final
short chunk. Each NDJSON sample has `qualified:false`; only a completed matching
native endpoint/work/step/count receipt can produce a `qualified:true` summary.
Capture or qualification failure after provisional samples produces a terminal `failure` record with
`qualified:false`, actual partial time and native status, never a successful
summary or capture artifact. Qualification is local bounded-model capture, not
independent-oracle agreement. The final short chunk reports the latest actual
scope observation rather than inventing a sample at an unaligned endpoint.
The 200-callback admission bound is not a certificate that native work will fit:
misaligned observation chunks can add integrator entries, and the unchanged
aggregate ceiling may refuse later in the run. For example the 1.2 ms inrush
fixture qualifies at 100 kHz and 45 kHz, but its 90 kHz partition reaches the
200-entry ceiling and emits a terminal failure. No allowance is reset or raised.
GUI precision streaming is not supplied by this API.

Follow-up roadmap: qualify additional bounded domains before enabling their precision
streaming and other timed/non-passive models, then qualify explicit DC-bias and startup
initialization separately. Do not turn arbitrary durations into repeated budget
allowances. Op-amp/device captures still use interactive measurement or their
separately bounded source-analysis action, not this narrower precision batch.

The pinned engine includes the fractional solve-time sampling repair: a solve
rounded up to a nanosecond grid point cannot publish that scope point early,
and interpolation retains the actual solve instants. Public Circuit regression
captures cover both passive probe presets on an imported pulse divider, checking
all 800 observations against live ngspice and an independent first-order R/C
response at 1 microvolt + 1 ppm. The same two fixtures are now compared through
the shipping CLI action and exported CSV at all 800 aligned points, with a
changed reference point making each comparison fail. These are two circuits/
probe configurations, not 800 distinct imported circuits or a universal oracle
certificate. Neither default CLI nor live GUI switches away from interactive.

Upstream follow-up: legacy MNA convergence can omit a grounded nonzero ideal
voltage source when another node exists. Strict `operatingPoint` already rejects
it; this action does not trust the weaker flag alone. Repair the general solver
constraint/closed-source handling under its own ownership, with nonzero/zero,
waveform, merged-ground and finite-internal-resistance controls. No general
legacy-solver repair is claimed by this CLI admission gate.

Voltage/current meters observe a DC mean over at most the last 100 ms. The CLI
primes each powered meter before advancing the capture, so both batch and watch
readout include the waveform from capture start rather than starting history at
the first output sample. JSON exposes `poweredMeterAcquisition` with that start
time, the maximum window and `independentIntegralCertificate: false`. Text output
states the same distinction. Scope samples remain instantaneous; a source's
last scope voltage generally differs from its meter mean.

The engine integrates accepted solve points at their actual substep times,
retaining the left/right limits of discrete changes. Interactive profiles retain
piecewise-linear quadrature. In `precision-v1`, each successfully accepted
adaptive pair can supply a quadratic integral through its already observed
start, midpoint and endpoint. This adds no solves or acquisition points;
rejected/failed steps cannot supply the descriptor. Existing analytic-source
integrals take precedence, and missing start authority still refuses.
The first direct API read still starts a watch and returns an instantaneous value;
the CLI's priming read is not emitted as a sample. Histories do not predate that
read. Idle watches expire after 2 s, so powered single-advance batches longer than
2 s refuse with `--watch` as the alternative. This does not raise the precision
work budget, and scope-only/resistance captures retain their existing policies.

Independent consumer fixtures check sine and pulse areas and signed resistor
currents through the installed package, Circuit, Instruments and CLI against
closed forms and live ngspice. Those are two self-authored source/resistor circuits;
the analytic inductor fixture below is a third, not a corpus
qualification. Numerical quadrature error depends on waveform curvature and
accepted step spacing: even an exact sine endpoint does not make its trapezoid
area exact. The short interactive sine watch test uses the explicitly derived
curvature/step error bound; the fixed precision oracle fixtures use 50 µV/50 nA.
An engine local step check is not a global integral certificate, physical meter
bandwidth model or true-RMS claim. The source-constrained analytic-inductor path
now supplies exact delayed/damped/phase-shifted sine integrals for its narrow
three-part topology: one ideal SINE current source, one ideal inductor and
ground. It retains its endpoint solver and first instantaneous meter reading;
later voltage and signed current means clip the actual analytic interval.
Editing the source/inductor parameters during an active watch still refuses
by name, because ideal-inductor jumps/impulses are not qualified.

For example, with `I1 0 signal SINE(0 1m 250)` and `L1 signal 0 1m`:

```sh
bwc measure inductor.cir --meter voltage:L1.a,L1.b --meter current:L1.a \
  --duration 7ms --rate 1kHz --json
```

This meter-only command uses the default interactive profile and the exact
analytic route; its current is signed OUT of `L1.a`. `--watch` reports the
running mean at each requested tick. The engine now coalesces unchanged
analytic history without changing the physical interval:
the imported Circuit/Instruments test retains two points across 700 ticks
and bounds actual indexed history reads per tick. The actual CLI watch test
checks all 700 voltage/current means at 100 kHz, not only a final endpoint.
Power boundaries and clipped 100 ms windows remain independently checked.
This is bounded history work, not a wall-time speedup or broader circuit claim.
The existing precision CLI admission
still requires 1–4 scope channels; it does not admit meter-only batches.
Adding a scope excludes the analytic shortcut and uses the adaptive solver;
this adoption does not newly qualify that different topology/acquisition path.
The imported inductor fixture is also checked against a separate live ngspice
voltage/current area and independent closed forms; it is not a corpus claim.

Remaining work: nonlinear and
high-frequency/aliasing cases, power-off residual-charge current measurements,
and explicit meter bandwidth/RMS behavior. No general legacy-MNA fix or GUI/Lite
package/deployment adoption is claimed here.

`--expect` reads a bounded, explicit waveform document and compares every sample
timestamp and voltage. Point-count, trace identity, missing samples and timestamp
drift fail independently of voltage tolerance. Defaults are 1 µV absolute,
1 ppm relative and 1 ps time tolerance; override them explicitly with
`--abs-volts`, `--rel` and `--time-tolerance`. A failed comparison exits 1 and
still prints the complete report.

A capture containing a nonfinite point is refused rather than dropping that
point and shifting later timestamps. Waveform comparison requires finite times
and voltages on both sides and at least one compared sample: neither an infinite
relative-tolerance calculation nor an empty trace can qualify as a pass.

The format is:

```json
{
  "schemaVersion": 1,
  "provenance": { "kind": "ngspice", "version": "42" },
  "traces": [{
    "tip": "V1.pos",
    "reference": "V1.neg",
    "samples": [
      { "timeSeconds": 0.00001, "volts": 0.9993335328713915 }
    ]
  }]
}
```

Provenance is reported but not trusted merely because a caller wrote
`"kind":"ngspice"`; the CLI therefore keeps `independentOracle:false`. The
independent CI/corpus runner is responsible for constructing and verifying real
ngspice references before handing the same sample document to this command.

The command is intentionally bounded to 10 seconds, 2 MHz and 200,000 samples
per channel. It refuses unmapped components, semantic import losses and
retained analysis blockers. Resistance readings turn circuit power off before
calling the existing multimeter API. Voltage/current readings and scope traces
are captured first while powered.
Scope ring metadata and values are frozen before that power-off tick, including
when the tick crosses the next sampling boundary; it cannot append a false 0 V
tail to the powered waveform.

The `ideal` scope preset does not load the circuit. `10x` is 10 MΩ in parallel
with 15 pF and `1x` is 1 MΩ in parallel with 100 pF; both require an explicit
reference net. The CLI voltage meter is the existing ideal observer. To model
meter input impedance, place a physical meter part in the circuit.

These are native engine measurements, not independent oracle comparisons. A
private corpus item can be measured by passing its locally materialized file;
the CLI neither searches nor copies private corpus payload.

## Browser capture validity

Holding the oscilloscope freezes a valid display, not its validity. If the live
engine refuses a capture, the panel names the reason, clears the invalid image
and prevents its export. Repairing a circuit does not certify the old interval:
remove and re-add the channel to acquire a fresh capture. Multimeter failures
display `---`, not zero; nonfinite values are not successful readings.

## ADP7118 internal startup capture

The pinned Board engine supports the explicit ADP7118
`startupModel: 'datasheet-envelope'` option. The CLI regressions exercise the
installed package; availability in a deployed application is a separate release.
The unchanged default ADP7118 model remains its existing DC contract.

Use native circuit JSON containing a fixed-output part, for example:

```js
{id: 'U', kind: 'adp7118', params: {vOut: 5, startupModel: 'datasheet-envelope'}}
```

Connect both VIN leads to an 8 V source, EN to 3.3 V, both VOUT leads and
SENSE directly together, and the ground pin to the common return. Leave SS
completely unconnected: even an explicitly authored singleton SS net is outside
this model's open-SS admission. A 500 ohm load and actual 2.2 microfarad output
capacitor provide the bounded startup fixture. For a JSON file describing that
setup, the existing CLI action is:

```sh
node bin/bwc.mjs measure startup.json --scope U.vout_1,G.gnd \
  --meter voltage:U.vout_1,G.gnd --duration 1200us --rate 100kHz \
  --json --csv startup.csv --receipt startup-receipt.json
```

Here `G.gnd` names the fixture's ground part. Native JSON preserves the explicit
startup parameter; this command does not establish startup-model support in a
SPICE or ASC exporter/importer. The regression removes any `BW_BOARD` override
and binds the loaded installed package to its full declared pin and runtime
fingerprint, rather than testing an unadopted sibling checkout.

[ADI's ADP7118 data sheet](https://www.analog.com/media/en/technical-documentation/data-sheets/adp7118.pdf)
supplies typical 80 microsecond and 380 microsecond EN-to-10%/90% anchors.
Brickwright chooses a delayed exponential through these points; ADI does not
specify that complete interpolation waveform. The circuit's actual output
resistance and capacitance then determine its response. The installed-package
regressions require all 120 engine-clock CSV observations to match an independent
closed-form RC solution, along with a successful unchanged local integration
accuracy check. The voltage meter reports the capture-window mean: about
4.157 V for this 1.2 ms fixture, not its roughly 4.996 V endpoint. This is an
analytic check of the authored behavioral circuit, not vendor-SPICE agreement
or a physical-device accuracy certificate.
VIN draw and quiescent-current bookkeeping remain behavioral approximations;
these voltage/mean checks do not certify a fast charging-power trace at VIN.

The upstream stamp is observational: a bias query must not mutate startup
progress or the next real trajectory. Accepted transient-step context is
delivered only to the opting-in device model; this does not change ordinary
device callback semantics or relax solver tolerances and work budgets.

Reactive overload and excessive charging inrush remain named refusals: the
tests exercise 10 ohms with 2.2 microfarads and 500 ohms with 22 microfarads.
The batch command must exit unsuccessfully without successful numeric JSON or
a CSV capture. These refusals apply to this earlier `datasheet-envelope` mode,
which remains outside precision admission. The separately selected
`current-limited-envelope` uses a within-solve limiter and has the bounded
precision batch qualification described above; it is not a post-step clamp.
For the same fully bonded JSON circuit, configure the regulator explicitly:

```js
{id: 'U', kind: 'adp7118', params: {
  vOut: 5, rOut: 0.05, currentLimit: 0.36,
  startupModel: 'current-limited-envelope'
}}
```

Then add `--profile precision-v1 --initial zero-state` to the 1200us batch
command. The installed CLI test covers linear startup (500 ohms/2.2 microfarads),
overload and 22 microfarad inrush against independent continuous RC waveforms
and full-window voltage/current integrals. The linear case protects the
precision mean quadrature repair; other startup modes are not silently upgraded.
The package pins Board `370be6994dcc6ffcef852f8f1d67861e3e98dd70`,
whose executable bytes match the upstream qualified source `f7212733`.
Upstream six-case numerical qualification is recorded in
[the engine report](https://github.com/CrispStrobe/bw-board/blob/370be6994dcc6ffcef852f8f1d67861e3e98dd70/spec-updates/adp7118-native-instruments.md).
Consumer qualification must run the installed CLI and existing browser gates;
upstream agreement alone does not certify a deployed app or physical device.
Consumer source `933633d16011c4d09292f6432c19895ceb4f33fe` passes all four
jobs in [CI 38545121692](https://github.com/CrispStrobe/bw-circuit-ui/actions/runs/38545121692),
including the installed provenance guard, 132 precision tests and 67 browser
scenarios. An independent raw-log audit accepts all 360 CLI voltage readings
and 12 signed means from the three startup cases: maximum point error
0.363054 µV, voltage-mean error 30.863166 nV and current-mean error 75.689602 nA.
All captures complete within the unchanged whole-run limits. This is bounded
agreement with the authored startup law, not vendor/physical calibration.
It does not establish Lite package adoption or a production deployment.

This slice supports only fixed 1.2–5 V outputs with direct SENSE and open SS.
External soft-start capacitance, adjustable feedback, prebiased startup,
overshoot, load-step stability, noise/PSRR, temperature and thermal shutdown
are not qualified by these measurements. LT1763 startup is unchanged. Real
oscilloscope bandwidth, acquisition electronics and probe effects are separate
from this ideal-probe model capture.

## What the time-domain checks establish

The CLI tests compare signed zero-state RC/RL scope responses at both the
storage node and source node against live ngspice, with independent exponential
controls, explicit timestamps and unchanged default comparison tolerances.
Existing checks also cover SINE/PULSE, signed meter means and explicit 1x/10x
probe loading. A separate interactive check compares the generic static opamp's
declared gain, rail clipping and output resistance to an independently written
ngspice equation; this is not a physical-device macromodel comparison. Changed
reference samples must fail the actual CLI command.

LM741 and LT1001 also have shipping-CLI capture checks: followers on ±15 V
rails into 10 kΩ receive signed 10 mV and 10 V PULSE steps. Two scope channels
(input and output) capture 160 points each at 2 MHz; watch and CSV must agree
on every timestamp and value. Authored source timing, zero-input baseline,
polarity, settled feedback output, dominant-pole envelope and large-signal slew
bounds are checked independently of a saved capture. These behavioural cards
update every 300 ns and hold output between updates. A 500 ns sample interval
can therefore contain two updates: adjacent-point slopes are bounded with that
explicit cadence, not claimed to be a continuous real-world slew measurement.
Same-model CSV replay through `--expect` is labelled capture repeatability;
one corrupted reference point must fail. It is not an independent oracle.

These checks do not compare the named devices against vendor transistor
macromodels or certify noise, temperature, trim-network dynamics, overload
recovery or capacitive-load stability. A real oscilloscope includes analogue
bandwidth and probe response; this capture exposes the stated engine model,
not those additional instrument effects.

These are bounded model checks, not certification of every imported circuit.
`precision-v1` measurement admits the passive/source domain, the separately
bounded ADP7118 current-limited startup domain above, and the explicit LM741
linear-pole domain below. Other op-amp models, clipping/slew-limited operation,
regulator startup modes and changing loads need their own model-specific dynamic
qualification. An interactive waveform is not evidence of physical accuracy.

### Explicit LM741 linear-pole precision capture

For a self-authored follower with fixed ideal +15 V and -15 V rails, a 10 kΩ
load and a small input step, select the model explicitly on the LM741:

```json
{"transientModel":"linear-pole","inputOffsetV":0,
 "supplyPositiveV":15,"supplyNegativeV":-15}
```

```sh
bwc measure follower.json --profile precision-v1 --initial zero-state \
  --scope U.out,G.gnd --scope VIN.pos,G.gnd \
  --meter voltage:U.out,G.gnd --meter current:RL.a \
  --duration 20us --rate 2MHz --csv follower.csv --json
```

Exactly one such amplifier is admitted, with resistor/capacitor/ground/voltage
source companions. The native model requires an explicit zero offset, declared
10–36 V rail span, matching fixed ideal supplies, connected inputs/output/rails,
and open offset/NC pins. Native solved common-mode, swing, slew and 1 mA linear
load-envelope checks remain authoritative; violations refuse rather than clip
or silently switch models. No default op-amp behavior changes.

#### Opt-in nominal 25 C bias/supply domain

Adding `"biasSupplyDomain":"ti-snosc25d-typical-25c"` and an explicit
`"inputOffsetCurrentSign":1` (or `-1`) to the linear-pole parameters selects
the pinned Board law built from TI SNOSC25D **typical** LM741 values at 25 C
and ±15 V: input bias 80 nA, input offset 20 nA, supply current 1.7 mA.
Typical values are not guaranteed limits; the 2.8 mA warning budget is not a
current law. Bias returns through V-, quiescent current flows V+ to V-, and
output current is drawn from V+ (sourcing) or returned to V- (sinking), so
`current:U.vpos`, `current:U.vneg`, `current:U.inp` and the rail sources are
represented. Other domain names, rails other than exactly ±15 V, other bench
temperatures and use without `linear-pole` refuse. The domain adds a sixth
hidden solver part (26 authored parts maximum) and labels the receipt
admission `nominal-typical-25c-bias-supply`. Without these keys the supply
pins stay unrepresented and all outputs are unchanged.

Capture is capped at 20 µs; the existing 2 MHz CLI limit remains. Five hidden
solver parts and two hidden nets count against the existing 32-part/32-net
limits: at most 27 authored parts and 30 resolved nets. Batch and finite
`--watch` require one native whole-window receipt with at most 20,000 attempts,
60,001 solves and 200 advances. Watch observations are provisional until the
terminal qualified summary; work limits do not renew at each observation.

The registered qualification checks six signed 10 mV, 1 ns ramps at 0/33/67 ns
offsets from 10 µs. It compares 40 observations on the legal 500 ns clock and
signed meter means over 0–20 µs with independent loaded linear KCL/ramp
integrals. Fixed gates are 100 µV for output samples and 2 µV for means, with
corresponding 10 kΩ current bounds and load-terminal KCL. Phase and pole
substitutions must fail the mean oracle. These are nominal linear-model tests,
not the native fixture's separate 10 MHz observation/100 ns meter-start proof,
vendor-macromodel agreement or a claim of real-device accuracy.

Qualification: exact CUI `1db1bb9ee565338672c7acfefec4cf94b27196e1` passed
[all four CI jobs](https://github.com/CrispStrobe/bw-circuit-ui/actions/runs/38677905766).
Independent original-log audit accepts six cases, 960 batch/watch voltage values
and 738 meter values, with maximum output/voltage-mean errors of 3.637 nV and
0.282 nV. Whole-window receipts and provisional watch semantics pass; the
precision surface passes 138/138 with no skips. This upstream result does not
establish later Lite adoption, deployment or physical-device fidelity. Follow
the [ordered consumer/regression campaign](CIRCUIT-INSTRUMENT-NEXT.md).

### Opt-in ideal ADC view

```sh
bwc measure divider.cir --scope V1.pos,V1.neg --duration 4us --rate 1MHz \
  --adc-bits 8 --adc-low -1 --adc-high 1 --csv modeled.csv \
  --receipt modeled.receipt.json --json
bwc verify-receipt modeled.receipt.json --input divider.cir --csv modeled.csv \
  --adc-bits 8 --adc-low -1 --adc-high 1 --json
```

The three ADC options are all-or-none and available only to `measure` and
`verify-receipt`. A measurement must select at least one `--scope`; meter-only
ADC requests refuse before capture or artifact creation. They select one
deterministic **ideal uniform reconstruction**
of the actual voltage point samples. Bits must be an integer from 1 to 16;
the finite input range must increase and admit distinct representable levels
and decisions. Invalid or unrepresentable configurations refuse before capture
and artifact creation. Full scale is input-referred and independent of V/div.

There are `2^bits` endpoint-inclusive levels, hence `2^bits - 1` intervals.
Decisions compare the exact input to the exact rational midpoint thresholds;
an exact half tie chooses the higher code. Reconstructed volts are correctly
rounded binary64 ideal levels. This is not truncation, ties-to-even code
selection, or a physical ADC noise/ENOB/bandwidth model. The descriptor publishes
its ideal reconstruction-plus-rounding bound, not a solver or hardware error
certificate. Out-of-range inputs retain their raw values and explicit `below`
or `above` clipping; endpoint equality is not clipped. Missing source values
remain gaps, never code zero. Existing acquisition failures remain failures.
The shared helper and modeled CSV can represent gaps, including in GUI
snapshots. Completed CLI captures and receipts require every retained source
point to be finite: their existing raw summaries refuse even one retained gap.
Gap metadata cannot turn that refusal into a successful CLI measurement.
The reconstruction bound applies to an in-range input or its explicitly
clamped value, not to arbitrary unclamped out-of-range voltage.

Raw watch `volts`, scope summaries, waveform comparisons and meter means keep
their existing meanings. Opt-in watch rows append `adc` with the descriptor,
`inputVolts`, `code`, modeled `volts` and clipping direction. Reports append
separate modeled summaries and clipping counts. `--expect` still compares raw
voltage, not the quantized picture; it does not gain a relaxed ADC tolerance.
The shared transform changes no raw ring, probe load, simulation clock, profile
or work cap. It does not quantize meters, audio or spectrum taps.

With ADC enabled, CSV sections contain actual source clocks and the model
metadata, followed by:

```text
elapsed_seconds,input_volts,adc_code,volts,clipping
```

Here `volts` is the explicitly modeled reconstruction; `input_volts` remains
the acquired value. Blank codes mark gaps, while `0` is a valid finite code.
GUI exports may additionally label `held` and `observerEpoch`; that epoch is a
local UI observer identity, not an engine-issued hardware epoch. Without ADC
options, existing report fields and CSV bytes remain unchanged. A changed
runtime source fingerprint is expected after any code update.

Saved receipts bind the immutable descriptor to each channel's actual
point-capture clock, count, ring position and ordinary runtime/input/CSV
identities. Verification needs the externally supplied ADC options shown
above; the receipt cannot choose its own expected model. A different bit depth
or range mismatches, and malformed or inconsistent source metadata refuses.
The verifier also checks the supplied CSV's declared descriptor/source headers.
This remains identity-only verification, not proof that recorded samples are
numerically correct, independently measured, signed or physically accurate.

### Opt-in AC input coupling view

```sh
bwc measure amp.cir --scope OUT --scope IN --duration 2s --rate 10kHz \
  --ac-couple OUT --ac-corner-hz 10 --ac-initial uncharged --csv coupled.csv --json
```

`--ac-couple <tip>[,<reference>]` (repeatable) selects channels that must
exactly match a `--scope`; other channels stay raw DC. The view is an ideal
first-order RC high-pass `y' = x' - y/tau` — a **model choice, not a measured
instrument**. There is no default corner: give exactly one of
`--ac-corner-hz <fc>` or `--ac-rc <tau seconds>` (`fc = 1/(2*pi*tau)`).
Bench scopes typically place AC coupling around 1–10 Hz; `10` above is only an
illustrative explicit choice. `--ac-initial` states the coupling capacitor at
the first retained sample: `uncharged` (default; `y0 = x0`, a step applied at
capture start, decaying with `tau`) or `settled` (`y0 = 0`, the input had been
at `x0` indefinitely).

Discretisation treats the input as piecewise linear between samples; for such
input `y1 = a*y0 + (x1-x0)*(tau/h)*(1-a)`, `a = exp(-h/tau)` is exact (constant
and ramp inputs reproduce the closed form to rounding). It is not bilinear, so
there is no frequency warping. The view refuses gaps, envelope captures,
non-positive or non-finite corners/time constants, unknown `--ac-*` options,
and (for now) `--watch`, `--receipt` and the ADC view, all before capture.

Raw `summary`, waveform comparisons (`--expect`) and meters keep their raw
meanings; coupled channels add `coupling: {descriptor, summary}`. Coupled CSV
sections append `coupling=<descriptor>` to the header and use
`elapsed_seconds,input_volts,volts`, where `volts` is the modeled output.
Without `--ac-*` options, report fields and CSV bytes are unchanged. The model
excludes probe/input capacitance, bandwidth limits and noise.
