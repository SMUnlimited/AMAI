# AI regression tests

Run the full suite from the repository root with Node.js 24 and Perl available:

```powershell
node --test --test-reporter=spec tests/*.test.mjs tests/build-recovery.mjs tests/repair-control.mjs
```

Tests use Node's built-in test runner and execute production `.eai` functions.
Each gameplay helper creates a fresh game. Keep setup, actions and assertions
visible in the test, and put simulation plumbing in `tests/helpers/`.

- `jass.mjs` contains the shared translator for the JASS subset used by the tests.
  It rejects unsupported statements. Adaptive and repair scenarios pass a type
  map to preserve integer assignment and return rounding; other scenarios retain
  their existing JavaScript arithmetic. This is not a complete JASS interpreter.
- `warcraft-natives.mjs` supplies shared Set-backed group operations, with optional
  tracking for group cleanup checks. Helpers that use explicit alive flags can
  share unit lookups with `unitNatives(units)`.
- The game helpers expose actions such as `buyItem`, `checkDefense` and
  `checkHarvest`. Add scenarios by using those actions against a fresh game,
  rather than copying the translator or rewriting the production AI logic.

## Loading production functions

Use `loadAI` in a game helper with fresh state for each scenario. List only the
functions called directly from JavaScript. The loader finds dependencies in
`common.eai` and any additional files, then compiles them on first use.

```js
import assert from 'node:assert/strict';
import { loadAI } from './game.mjs';

const state = { CreateGroup: () => new Set() };
const ai = loadAI(state, ['CopyGroup']);
const copy = state.CopyGroup(null);
assert.equal(copy.size, 0);
assert.equal(ai.callCount('CreateGroup'), 1);
```

See `harvest-game.mjs` for loading job files. An explicit function on the state
overrides a dependency. Use `ai.load(name)` to replace an override with production
code. Keep helpers that need preprocessing or typed arithmetic on their existing
compile path. The loader indexes raw sources and rejects ambiguous definitions.

The optional `version` setting selects ROC, TFT or REFORGED (default) headers.
The loader checks argument counts and native availability when JASS reaches a
call. Supply mocks for the paths you exercise. Missing mocks report the caller
and Blizzard declaration. The headers do not define runtime behavior.

To see native usage, run the tests in one process from the repository root.
You can replace the file list with a single test file.

```powershell
node --import=./tests/helpers/report-natives.mjs --test --test-isolation=none --test-reporter=spec tests/*.test.mjs tests/build-recovery.mjs tests/repair-control.mjs
```

The report counts calls from functions compiled by `loadAI`. It excludes direct
JavaScript calls and helpers still using `compile` directly. A native listed as
unreached may still be needed by another scenario.

## In-game checks

Mocks check source control flow, not Warcraft's pathing, combat, targeting,
hidden-unit enumeration, construction, healing effects or accepted native orders.
The in-game checklists remain necessary:

Follow the relevant checklist and build instructions when changing AI behavior.
