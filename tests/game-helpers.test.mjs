import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadAI } from './helpers/game.mjs';
import { gameClock, hashtableNatives, trackedLocations } from './helpers/warcraft-natives.mjs';

describe('Game setup from production global declarations', () => {
  it('keeps pathing arrays private to each game and respects scenario overrides', () => {
    const first = { pathing_check_next: 4 };
    const second = {};
    const options = { globalNames: name => name.startsWith('pathing_check_') };

    loadAI(first, [], options);
    first.pathing_check_has_location[1] = true;
    first.pathing_check_state[1] = 3;
    loadAI(second, [], options);

    assert.equal(first.pathing_check_next, 4);
    assert.equal(second.pathing_check_next, 1);
    assert.equal(second.pathing_check_has_location[1], false);
    assert.equal(second.pathing_check_state[1], 0);
    assert.equal(second.pathing_check_probe, null);
    assert.equal(Object.hasOwn(second, 'water_pathing_request'), false);
  });

  it('resolves a job default from a previously declared constant', () => {
    const state = { BLOCK_CHECK_HOME: 7 };

    loadAI(state, [], {
      files: ['Jobs/FIX_BLOCK.eai'], globalNames: name => ['BLOCK_CHECK_HOME', 'blockstate'].includes(name),
    });

    assert.equal(state.blockstate, 7);
  });

  it('requires an explicit fixture for a location created by an initializer', () => {
    const options = { files: ['Jobs/FIX_BLOCK.eai'], globalNames: name => name === 'ancient_root_location' };

    assert.throws(() => loadAI({}, [], options), /explicit value for ancient_root_location/);
  });
});

describe('Shared Warcraft mocks', () => {
  it('removing a saved unit preserves numeric values at the same keys', () => {
    const game = hashtableNatives();
    const table = new Map();
    game.SaveInteger(table, 1, 2, 3);
    game.SaveReal(table, 1, 2, 0);
    game.SaveUnitHandle(table, 1, 2, {});

    game.RemoveSavedHandle(table, 1, 2);

    assert.equal(game.LoadUnitHandle(table, 1, 2), null);
    assert.equal(game.LoadInteger(table, 1, 2), 3);
    assert.equal(game.HaveSavedReal(table, 1, 2), true);
  });

  it('flushing one parent leaves the other unit’s state intact', () => {
    const game = hashtableNatives();
    const table = new Map();
    const first = {}, second = {};
    game.SaveBoolean(table, first, 0, true);
    game.SaveBoolean(table, second, 0, true);

    game.FlushChildHashtable(table, first);

    assert.equal(game.LoadBoolean(table, first, 0), false);
    assert.equal(game.LoadBoolean(table, second, 0), true);
  });

  it('reports a lost home location even when a leaked temporary location replaces it', () => {
    const game = trackedLocations();
    const home = game.natives.Location(0, 0);

    game.natives.RemoveLocation(home);
    game.natives.Location(1, 1);

    assert.throws(() => game.assertNoLeaks(home), /released location/);
    assert.throws(() => game.assertNoLeaks(), /Unreleased temporary location/);
    assert.throws(() => game.natives.GetLocationX(home), /released location/);
    assert.throws(() => game.natives.RemoveLocation(home), /released location/);
  });

  it('rounds a sleep down to whole frames and rejects waits that cannot advance time', () => {
    const state = { now: 600 };
    const advance = gameClock(state);

    advance(0.05, 1 / 32);

    assert.equal(state.TimerGetElapsed(), 600 + 1 / 32);
    assert.throws(() => advance(0.01, 1 / 32), /did not advance/);
  });
});
