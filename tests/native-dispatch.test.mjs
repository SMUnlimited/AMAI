import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadAI, nativeSignature } from './helpers/game.mjs';
import { groupNatives } from './helpers/warcraft-natives.mjs';

describe('Blizzard declarations', () => {
  it('reads AI, constant and zero-argument native signatures from the headers', () => {
    assert.equal(nativeSignature('UnitAlive', 'ROC').file, 'Natives.j');
    assert.deepEqual(nativeSignature('GetUnitX', 'TFT').parameters, [{ type: 'unit', name: 'whichUnit' }]);
    assert.deepEqual(nativeSignature('CreateGroup').parameters, []);
    assert.equal(nativeSignature('BlzGroupAddGroupFast').returns, 'integer');
    assert.equal(nativeSignature('BlzGroupAddGroupFast', 'TFT'), undefined);
    assert.equal(nativeSignature('GetGold'), undefined);
  });
});

describe('Production group copying', () => {
  it('keeps a call counter installed before the first lazy compilation', () => {
    const state = groupNatives();
    loadAI(state, ['CopyGroup']);
    const copy = state.CopyGroup;
    let calls = 0;
    state.CopyGroup = group => { calls++; return copy(group); };

    state.CopyGroup(null);
    state.CopyGroup(null);

    assert.equal(calls, 2);
  });

  it('can copy a null group with only the creation native available', () => {
    const state = { CreateGroup: () => new Set() };
    const ai = loadAI(state, ['CopyGroup']);

    const copy = state.CopyGroup(null);

    assert.equal(copy.size, 0);
    assert.equal(ai.callCount('CreateGroup'), 1);
    assert.equal(ai.callCount('FirstOfGroup'), 0);
    assert.equal(Object.hasOwn(state, 'FirstOfGroup'), false);
  });

  it('identifies the caller and declaration when a non-empty group needs a missing mock', () => {
    const state = { CreateGroup: () => new Set(), FirstOfGroup: group => group.values().next().value };
    loadAI(state, ['CopyGroup']);

    assert.throws(() => state.CopyGroup(new Set([{}])),
      /Missing mock.*CopyGroup.*REFORGED\/common\.j.*BlzGroupAddGroupFast takes group whichGroup, group addGroup returns integer/);
  });

  it('rejects a Reforged-only native on ROC even if the helper supplies it', () => {
    const state = groupNatives();
    loadAI(state, ['CopyGroup'], { version: 'ROC' });

    assert.throws(() => state.CopyGroup(new Set([{}])), /CopyGroup calls BlzGroupAddGroupFast unavailable in ROC/);
  });

  it('checks the JASS argument count before invoking a mock', () => {
    const state = groupNatives();
    const ai = loadAI(state, ['CopyGroup']);

    assert.throws(() => state.__native('CopyGroup', 'CreateGroup', 1), /Received 1 arguments.*CreateGroup takes nothing/);
    assert.equal(ai.callCount('CreateGroup'), 0);
  });

  it('uses current overrides and counts only calls from JASS in this game', () => {
    const state = groupNatives();
    const ai = loadAI(state, ['CopyGroup']);
    const original = new Set([{}]);
    state.CopyGroup(original);
    state.FirstOfGroup = () => null;

    const copy = state.CopyGroup(original);
    state.CreateGroup();

    assert.equal(copy.size, 0);
    assert.equal(ai.callCount('CreateGroup'), 2);
    assert.equal(ai.callCount('BlzGroupAddGroupFast'), 1);
  });
});
