# AI regression tests

Run the full suite from the repository root with Node.js 24 and Perl available.
The root package has no dependencies and needs no install step.

```powershell
npm test
```

Tests use Node's built-in test runner and execute production `.eai` functions.
Each gameplay helper creates a fresh game. Keep setup, actions and assertions
visible in the test, and put simulation plumbing in `tests/helpers/`.

- `jass.mjs` translates the JASS subset used by the tests and rejects unsupported
  statements. Adaptive, repair and queue performance scenarios pass a type map
  to preserve integer assignment and return rounding.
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
before translation. See `town-game.mjs` for an example.

For generated tables, `expandedSource(version)` in `helpers/ejass.mjs` runs Perl
and caches the indexed common source per version. Pass it as the `common` option.
Use `files: [expandedSource(version, race)]` for race-specific strategy tables.
Each game still has separate state. The `globalTypes` option accepts a Map of
global names to JASS types. Pass an empty Map to apply integer truncation to
locals and return values only.

The optional `version` setting selects ROC, TFT or REFORGED (default) headers.
The loader checks argument counts and native availability when JASS reaches a
call. Supply mocks for the paths you exercise. Missing mocks report the caller
and Blizzard declaration. The headers do not define runtime behavior.

Run the suite with native usage reporting from the repository root.

```powershell
npm run test:natives
```

The report counts native calls from translated code across the suite. It
excludes direct JavaScript calls. To inspect a single test file, use the
same reporter with Node's single-process test mode.

```powershell
node --test --import=./tests/helpers/report-natives.mjs --test-isolation=none tests/harvest-startup.test.mjs
```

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
