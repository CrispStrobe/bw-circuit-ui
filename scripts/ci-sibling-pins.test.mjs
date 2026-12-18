import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import {workflowSources, assertCheckoutPins, assertNoRawClones, assertInvokedScriptsPinned} from './ci-workflow-inputs.mjs';

import { readSiblingPins } from './checkout-ci-sibling.mjs';

const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
const corpusCheckout = `          corpus_sha=$(node -p "require('./docs/schematic-baselines/CORPUS.json').corpusSha")
          git clone --filter=blob:none --no-checkout https://github.com/CrispStrobe/sb3-creator.git ../sb3-creator
          git -C ../sb3-creator fetch --depth 1 origin "$corpus_sha"
          git -C ../sb3-creator checkout --detach FETCH_HEAD`;

function assertWorkflowMatchesPins(source, pins) {
  for (const name of Object.keys(pins)) {
    const invocation = `node scripts/checkout-ci-sibling.mjs ${name} ../${name}`;
    assert.ok(
      source.includes(invocation),
      `workflow must checkout recorded CI sibling ${name}`,
    );
  }

  const invoked = [...source.matchAll(/node scripts\/checkout-ci-sibling\.mjs ([\w-]+) \.\.\/\1/g)]
    .map((match) => match[1]);
  assert.deepEqual(
    [...new Set(invoked)].sort(),
    Object.keys(pins).sort(),
    'workflow CI sibling names must equal the recorded pin names',
  );
  assert.ok(source.includes(corpusCheckout), 'workflow must checkout CI sibling sb3-creator at the reviewed corpus SHA');
  assert.doesNotMatch(
    source.replace(corpusCheckout, ''),
    /git clone[^\n]*github\.com\/CrispStrobe\//,
    'workflow must not clone an unpinned sibling tip',
  );
}

test('CI sibling pins are exact and the workflow uses every recorded pin', () => {
  const pins = readSiblingPins();
  assert.deepEqual(Object.keys(pins).sort(), ['bw-parts']);
  assertWorkflowMatchesPins(workflow, pins);
});

test('CI sibling pin gate fails by dependency name when the corpus checkout loses its pin', () => {
  const pins = readSiblingPins();
  const withoutFetch = workflow.replace(
    '          git -C ../sb3-creator fetch --depth 1 origin "$corpus_sha"\n',
    '',
  );
  assert.throws(
    () => assertWorkflowMatchesPins(withoutFetch, pins),
    /workflow must checkout CI sibling sb3-creator at the reviewed corpus SHA/,
  );
});

test('CI sibling pin gate fails by dependency name when workflow and record disagree', () => {
  const pins = readSiblingPins();
  const withoutParts = workflow.replaceAll(
    'node scripts/checkout-ci-sibling.mjs bw-parts ../bw-parts',
    'node scripts/checkout-ci-sibling.mjs sb3-creator ../sb3-creator',
  );
  assert.throws(
    () => assertWorkflowMatchesPins(withoutParts, pins),
    /workflow must checkout recorded CI sibling bw-parts/,
  );
});

// The engine is not a CI sibling any more: it is the `bw-board` package,
// pinned to a git sha in package.json, and every import names it. A sibling
// path (two dots up, then the engine dir) resolves only in a clone-beside-clone layout
// and was the reason CI had to clone the engine four times over.
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const siblingReach = new RegExp(String.raw`['"\`](?:\.\./)+bw` + `-board(?:/|['"\`])`);
function sourceFiles(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) sourceFiles(p, out);
    else if (/\.(m?js|jsx)$/.test(e.name)) out.push(p);
  }
  return out;
}
test('the engine is the pinned bw-board package, imported by name, never by sibling path', () => {
  assert.match(pkg.devDependencies['bw-board'] ?? '', /^github:CrispStrobe\/cw-board#[0-9a-f]{40}$/,
    'devDependencies.bw-board must be an exact 40-hex github sha');
  assert.equal(pkg.peerDependencies['bw-board'], '*',
    'the host supplies ONE engine copy; a git spec here would install a second');
  const root = fileURLToPath(new URL('..', import.meta.url));
  // dev/ holds the Vite harness's sweep worker, which is a SEPARATE module graph
  // (new Worker(new URL(...))) — it reached the engine by sibling path after every
  // src/ import had moved, failed to load in CI, and the sweep fell back to the main
  // thread, which the browser gate reported as "canvas froze during the sweep".
  const files = ['src', 'test', 'bin', 'scripts', 'dev'].flatMap((d) => sourceFiles(join(root, d)));
  assert.ok(files.length > 100, `only ${files.length} source files scanned`);
  const offenders = files.filter((f) => siblingReach.test(readFileSync(f, 'utf8'))).map((f) => f.slice(root.length));
  assert.deepEqual(offenders, []);
  // The scanner fires at the shape it guards against, and sees the by-name form.
  assert.ok(siblingReach.test("import { BoardImpl } from '../../bw" + "-board/src/board.js';"));
  assert.ok(readFileSync(join(root, 'test/_setup.js'), 'utf8').includes("from 'bw-board/board.js'"));
});

const workflows = workflowSources(new URL('..', import.meta.url).pathname);
test('all workflow files reject new unpinned checkout or raw clone sites', () => {
  assertCheckoutPins(workflows);
  const remaining = new Map([...workflows].map(([file, source]) => [file,
    file === '.github/workflows/ci.yml' ? source.replace(corpusCheckout, '') : source]));
  assertNoRawClones(remaining);
  for (const [file, source] of workflows) {
    for (const match of source.matchAll(/node scripts\/checkout-ci-sibling\.mjs ([\w-]+)/g)) {
      assert.ok(readSiblingPins()[match[1]], `${file}: unrecorded CI sibling ${match[1]}`);
    }
  }
});

test('a clone or checkout in a newly added workflow cannot escape the census', () => {
  assert.throws(() => assertNoRawClones(new Map([['.github/workflows/new.yml',
    'steps:\n  - run: git clone https://example.invalid/new.git\n']])), /new.yml: unreviewed raw clone/);
  const source = 'steps:\n  - uses: actions/checkout@full\n    with:\n      repository: Acme/new\n';
  assert.throws(() => assertCheckoutPins(new Map([['.github/workflows/new.yml', source]])), /Acme\/new: expected a full/);
  assert.throws(() => assertCheckoutPins(new Map([['new.yml', source + '      ref: main\n']])), /got main/);
  assert.equal(assertCheckoutPins(new Map([['new.yml', source + '      ref: ' + 'a'.repeat(40) + '\n']])).length, 1);
  // A later step's valid pin must not accidentally bless the preceding one.
  assert.throws(() => assertCheckoutPins(new Map([['new.yml', source +
    '  - uses: actions/checkout@full\n    with:\n      repository: Acme/pinned\n      ref: ' + 'a'.repeat(40) + '\n']])), /Acme\/new: expected a full/);
});

test('workflow-invoked scripts cannot hide an unreviewed clone', () => {
    const root = new URL('..', import.meta.url);
    const workflows = workflowSources(root.pathname);
    assertInvokedScriptsPinned(workflows, file => readFileSync(new URL(file, root), 'utf8'));
    const fixture = new Map([['new.yml', 'run: node scripts/new.mjs']]);
    assert.throws(() => assertInvokedScriptsPinned(fixture,
        () => "run('git', ['clone', 'example.invalid']);"), /scripts\/new.mjs: unreviewed script clone/);
    assert.throws(() => assertInvokedScriptsPinned(fixture, file => file === 'scripts/new.mjs'
        ? "import './nested.mjs';" : "git('clone', 'example.invalid');"), /scripts\/nested.mjs: unreviewed script clone/);
});

test('duplicate-ref fixture: a checkout has exactly one ref field', () => {
    const base = 'steps:\n  - uses: actions/checkout@full\n    with:\n      repository: Acme/duplicate\n      ref: ' + 'a'.repeat(40) + '\n';
    assert.equal(assertCheckoutPins(new Map([['duplicate.yml', base]])).length, 1);
    assert.throws(() => assertCheckoutPins(new Map([['duplicate.yml', base + '      ref: ' + 'b'.repeat(40) + '\n']])), /duplicate checkout ref/);
});

function assertCorpusPin(sha) {
  assert.match(sha ?? '', /^[a-f0-9]{40}$/, 'sb3-creator corpus must use a full reviewed SHA');
}
test('the separate corpus authority is immutable too', () => {
  const stamp = JSON.parse(readFileSync(new URL('../docs/schematic-baselines/CORPUS.json', import.meta.url), 'utf8'));
  assertCorpusPin(stamp.corpusSha);
  for (const bad of [undefined, 'main', stamp.corpusSha.slice(0, 7)]) {
    assert.throws(() => assertCorpusPin(bad), /sb3-creator corpus must use a full reviewed SHA/);
  }
});

function scalarCheckoutFixture(indicator, ref = 'a'.repeat(40), inline = false) {
    return [
        'steps:',
        ...(inline ? ['  - run: ' + indicator] : ['  - name: Record exact inputs', '    run: ' + indicator]),
        "      node --input-type=module <<'NODE'",
        '      const record = {',
        '        repository: process.env.GITHUB_REPOSITORY,',
        '        ref: process.env.GITHUB_REF,',
        '      };',
        '      NODE',
        '  - uses: actions/checkout@full',
        '    with:',
        '      repository: Acme/pinned',
        ...(ref === null ? [] : ['      ref: ' + ref]),
        ''
    ].join('\n');
}

test('checkout census distinguishes literal and folded script data from mapping fields', () => {
    for (const indicator of ['|', '>', '|-', '>+', '|2', '>2-', '|-2', '>+2', '| # script']) {
        for (const inline of [false, true]) {
            const source = scalarCheckoutFixture(indicator, 'a'.repeat(40), inline);
            assert.deepEqual(assertCheckoutPins(new Map([['script.yml', source]])), [{
                file: 'script.yml', line: inline ? 11 : 12,
                repository: 'Acme/pinned', ref: 'a'.repeat(40)
            }], indicator + (inline ? ' inline' : ' named'));
        }
    }
});

test('script scalar boundaries cannot hide unpinned or duplicate checkout refs', () => {
    for (const ref of [null, 'main', 'abc1234', '${{ steps.unreviewed.outputs.sha }}']) {
        const source = scalarCheckoutFixture('|', ref);
        assert.throws(() => assertCheckoutPins(new Map([['script.yml', source]])),
            /Acme\/pinned: expected a full/);
    }
    const source = scalarCheckoutFixture('|');
    assert.throws(() => assertCheckoutPins(new Map([['script.yml',
        source + '      ref: ' + 'b'.repeat(40) + '\n']])), /duplicate checkout ref/);
    // A script can contain checkout-looking text; it cannot lend a uses field
    // to a real repository field on another action.
    const lookalike = "steps:\n  - run: |\n      uses: actions/checkout@full\n" +
        "      repository: Script/data\n      ref: main\n" +
        "  - uses: Acme/other@full\n    with:\n      repository: Acme/real\n";
    assert.throws(() => assertCheckoutPins(new Map([['lookalike.yml', lookalike]])),
        /repository field outside a recognized checkout/);
    const inline = 'steps:\n  - uses: actions/checkout@full\n    with: {repository: Acme/inline, ref: main}\n';
    assert.throws(() => assertCheckoutPins(new Map([['inline.yml', inline]])), /unsupported repository syntax/);
});

test('raw clone checks still inspect executable scalar bodies', () => {
    for (const indicator of ['|', '>']) {
        const source = scalarCheckoutFixture(indicator).replace('      NODE\n',
            '      NODE\n      git clone https://example.invalid/raw.git\n');
        assert.equal(assertCheckoutPins(new Map([['script.yml', source]])).length, 1);
        assert.throws(() => assertNoRawClones(new Map([['script.yml', source]])), /unreviewed raw clone/);
    }
});

test('multiline quoted YAML cannot forge a block header and hide a real checkout', () => {
    // These are valid YAML quoted scalars, independently checked with PyYAML.
    // The quoted content may start at column zero; indentation alone cannot
    // tell it apart from a block scalar header.
    const cases = [
    {
        "id": "double",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - name: \"quoted text\nfake: |\n        ending\"\n        uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "single",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - name: 'quoted text\nfake: |\n        ending'\n        uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "escaped-double",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - name: \"quoted \\\"word\\\" text\nfake: |\n        ending\"\n        uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "doubled-single",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - name: 'it''s quoted text\nfake: |\n        ending'\n        uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "anchor",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - name: &description \"quoted text\nfake: |\n        ending\"\n        uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "tag",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - name: !!str \"quoted text\nfake: |\n        ending\"\n        uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "verbatim-tag",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - name: !<tag:yaml.org,2002:str> \"quoted text\nfake: |\n        ending\"\n        uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "flow-map",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    env: {LABEL: \"quoted text\nfake: |\n      ending\"}\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "flow-map-quoted-key",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    env: {\"LABEL\": \"quoted text\nfake: |\n      ending\"}\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "flow-map-multiline",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    env: {\n      LABEL: \"quoted text\nfake: |\n      ending\"\n    }\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "flow-map-properties",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    env: {LABEL: &description !<tag:yaml.org,2002:str> \"quoted text\nfake: |\n      ending\"}\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "flow-map-property-newline",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    env: {LABEL: &description\n      \"quoted text\nfake: |\n      ending\"}\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "flow-sequence",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    strategy:\n      matrix:\n        label: [\"quoted text\nfake: |\n          ending\"]\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "block-sequence-flow",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    strategy:\n      matrix:\n        label:\n          - [\"quoted text\nfake: |\n            ending\"]\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "compact-sequences",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    strategy:\n      matrix:\n        labels:\n          - - \"quoted text\nfake: |\n              ending\"\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "explicit-flow-key",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    env: {? \"quoted text\n}\nfake: |\n      ending\": value}\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    },
    {
        "id": "explicit-flow-sequence-key",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    strategy:\n      matrix:\n        label: [? \"quoted text\n]\nfake: |\n          ending\": value]\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: main\n"
    }
];
    for (const {id, source} of cases) {
        assert.throws(() => assertCheckoutPins(new Map([[id + '.yml', source]])),
            /unsupported multiline quoted YAML scalar/, id);
    }
});

test('plain shell quotes and closed YAML quotes preserve real checkout discovery', () => {
    const cases = [
    {
        "id": "plain-apostrophe",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    name: don't reinterpret \"quotes\"\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    },
    {
        "id": "single-quoted",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    name: 'it''s a quoted label'\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    },
    {
        "id": "double-quoted",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    name: \"an escaped \\\"quoted\\\" label\"\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    },
    {
        "id": "anchored-quote",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    name: &label \"a quoted label\"\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    },
    {
        "id": "flow-map",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    env: {LABEL: \"an escaped \\\"quoted\\\" label\", OTHER: 'it''s quoted'}\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    },
    {
        "id": "flow-map-multiline",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    env: {\n      LABEL: \"quoted\",\n      OTHER: 'it''s quoted'\n    }\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    },
    {
        "id": "flow-map-plain-quotes",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    env: {LABEL: don't, COMMAND: echo \"hello\"}\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    },
    {
        "id": "flow-map-plain-continuation",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    env: {LABEL: don't\n      stop \"thinking\", OTHER: \"quoted\"}\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    },
    {
        "id": "flow-map-comment",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    env: {LABEL: don't # } a comment does not close the flow\n      , OTHER: \"quoted\"}\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    },
    {
        "id": "flow-array",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    strategy:\n      matrix:\n        label: [\"first\",\n          'it''s quoted', don't]\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    },
    {
        "id": "flow-nested",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    strategy:\n      matrix:\n        label:\n          - [\"first\", {second: \"quoted\"}]\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    },
    {
        "id": "plain-shell",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: printf '\"quoted\"'\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    },
    {
        "id": "explicit-flow-key-closed",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    env: {? \"LABEL\": \"quoted value\"}\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    },
    {
        "id": "compact-sequences-closed",
        "source": "name: scanner regression\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    strategy:\n      matrix:\n        labels:\n          - - \"quoted value\"\n    steps:\n      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n        with:\n          repository: Acme/real\n          ref: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"
    }
];
    for (const {id, source} of cases) {
        const sites = assertCheckoutPins(new Map([[id + '.yml', source]]));
        assert.equal(sites.length, 1, id);
        assert.equal(sites[0].repository, 'Acme/real', id);
        assert.equal(sites[0].ref, 'a'.repeat(40), id);
    }
});

test('a step-output ref is only a pin when the step anchors 40 hex characters', () => {
  const workflow = run => [
    'jobs:', '  job:', '    steps:',
    '      - name: Read the pinned commit',
    '        id: pin',
    `        run: ${run}`,
    '      - uses: actions/checkout@v4',
    '        with:',
    '          repository: CrispStrobe/cw-board',
    '          ref: ${{ steps.pin.outputs.sha }}',
    ''
  ].join('\n');
  // Anchored, exact: the pin comes from the recorded manifest, so it is reviewed.
  assert.equal(assertCheckoutPins(new Map([['pinned.yml', workflow(
    'echo "sha=$(node -p \"/#([a-f0-9]{40})$/.exec(require(\'./package.json\').devDependencies[\'bw-board\'])[1]\")" >> "$GITHUB_OUTPUT"')]])).length, 1);
  // Unanchored: the step could hand back anything, so the checkout floats.
  assert.throws(() => assertCheckoutPins(new Map([['floating.yml', workflow(
    'echo "sha=$(node -p \"require(\'./package.json\').devDependencies[\'bw-board\']\")" >> "$GITHUB_OUTPUT"')]])),
    /expected a full 40-character reviewed SHA/);
});
