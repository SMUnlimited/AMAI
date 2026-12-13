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
code. The loader indexes raw sources and rejects ambiguous definitions. The
optional `prepare(source, name, file)` hook transforms an individual function
before translation. See `town-game.mjs` for an example. Helpers that need full
EJASS preprocessing or typed arithmetic still use their own compile path.

The optional `version` setting selects ROC, TFT or REFORGED (default) headers.
The loader checks argument counts and native availability when JASS reaches a
call. Supply mocks for the paths you exercise. Missing mocks report the caller
and Blizzard declaration. The headers do not define runtime behavior.

To see native usage, run the tests in one process from the repository root.
You can replace the file list with a single test file.

```powershell
node --test --import=./tests/helpers/report-natives.mjs --test-isolation=none --test-reporter=spec tests/*.test.mjs tests/build-recovery.mjs tests/repair-control.mjs
```

The report counts calls from functions compiled by `loadAI`. It excludes direct
JavaScript calls and helpers still using `compile` directly. A native listed as
unreached may still be needed by another scenario.

## Sharing game setup

Use the `globalNames(name, file)` option to select declarations from the first
`globals` or `#IFDEF GLOBAL` block in each source. For example, the following
loads just the pathing queue and its constants.

```js
loadAI(state, ['ProcessPathingChecks'], {
  globalNames: name => /^(pathing_check_|PATHING_CHECK_)/.test(name),
});
```

Scenario values take precedence. The loader supports numeric, boolean and null
literals, references to earlier values and fresh arrays sized from the target
header. Supply runtime-created handles or computed initializers explicitly.

The shared mocks in `helpers/warcraft-natives.mjs` cover several common cases.

- Use `hashtableNatives()` with a fresh Map per table. Read saved values through
  the matching native so tests stay independent of the storage layout.
- `gameClock(state)` installs an elapsed-time timer and returns an advance
  function. Pass a frame duration as the second argument to simulate early
  wake-ups. A wait that leaves the clock unchanged fails immediately.
- `trackedLocations()` checks reads and releases of allocated locations.
  Pass any persistent locations to `assertNoLeaks` at the end of the scenario.
  The pathing helper also checks for temporary groups.

## In-game checks

Mocks check source control flow, not Warcraft's pathing, combat, targeting,
hidden-unit enumeration, construction, healing effects or accepted native orders.
The in-game checklists remain necessary:

Follow the relevant checklist and build instructions when changing AI behavior.
