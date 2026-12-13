// Count work in production JASS; native combat behavior still needs a Warcraft game.
import assert from 'node:assert/strict';
import { expandedSource } from './ejass.mjs';
import { loadAI, indexSource } from './game.mjs';
import { expression } from './jass.mjs';
import { groupNatives, hashtableNatives } from './warcraft-natives.mjs';

// Exclude the commented-out older parser, and preserve integer heap division.
const source = expandedSource('REFORGED').text
  .replace(/^\s*\/\/.*$/gm, '').replace(/\bpos\/2/g, 'Math.trunc(pos/2)');

const common = indexSource('common.eai', source);

export function performanceGame({ capacity = 8192 } = {}) {
  const units = [], assaults = [], groups = new Set();
  const work = { visits: 0, groups: 0 };
  const natives = groupNatives(groups);
  const state = {
    ai_player: 0, player_defeated: false, desperation_assault: false, attacktable: new Map(), CUSTOM_ATTACK: 1,
    isfleeing: false, retreat_controlled: false, town_threatened: false, town_threat_break: false,
    CaptainRetreating: () => false,
    attack_length: 0, attack_units: [], old_id: [],
    UNIT_TYPE_PEON: 'worker', UNIT_TYPE_STRUCTURE: 'structure', UNIT_TYPE_SUMMONED: 'summoned',
    UNIT_TYPE_ANCIENT: 'ancient', UNIT_TYPE_ATTACKS_FLYING: 'air', UNIT_TYPE_ATTACKS_GROUND: 'ground',
    ...natives,
    CreateGroup() { work.groups++; return natives.CreateGroup(); },
    GroupRemoveUnit(g, u) { work.visits++; natives.GroupRemoveUnit(g, u); },
    GroupEnumUnitsOfPlayer: (g, owner) => units.filter(u => u.owner === owner).forEach(u => g.add(u)),
    UnitAlive: u => Boolean(u?.alive), IsUnitHidden: u => u.hidden,
    IsUnitType: (u, kind) => Boolean(u[kind]), GetUnitTypeId: u => u.type,
    AddAssault: (qty, type) => { assaults.push({ qty, type }); return true; },
    ...hashtableNatives(),
    Trace() {},
    tq_length: 0, tq_lock: true, JASS_MAX_ARRAY_SIZE: capacity,
    now: 0, tq_timer: null, debugging: 0, TimerGetElapsed: () => state.now,
    TraceAll() {},
    expansion_job_pending: new Map(),
    GetHandleId: u => u?.id ?? 0,
    GetTQLock() { state.onLock?.(); assert.equal(state.tq_lock, true); state.tq_lock = false; },
    ReleaseTQLock() { assert.equal(state.tq_lock, false); state.tq_lock = true; },
    ModuloInteger: (a, b) => a % b, Sleep() { assert.fail('Unexpected sleep'); },
    chat_eq: 0, chat_race: '', char_table_length: 1, char_bug_table: ['{'], char_table: ['{'],
    COMPARE_TRUE: 0, COMPARE_EQ: 1, COMPARE_UNEQ: 2,
    COMPARE_GREATER: 3, COMPARE_LESS: 4, COMPARE_GREATER_EQ: 5, COMPARE_LESS_EQ: 6,
    StringLength: s => s.length,
    GetChatVar: key => key === 'Gold' ? '100' : '',
    GetChatVarB: key => key === 'Ready', GetChatVarR: () => 100, S2R: Number,
  };
  for (const [, name, value] of source.matchAll(/^\s*constant integer (o\w+)\s+= (.+)$/gm)) {
    state[name] = Number(expression(value.trim()));
  }
  for (const name of ['BUILD_EXPANSION', 'FOCUSFIRE_CONTROL', 'ZEPPELIN_MOVE']) {
    state[name] = Number(source.match(new RegExp('constant integer ' + name + '\\s*=\\s*(\\d+)'))[1]);
  }
  // Strict bounds expose JASS array overflow instead of silently growing a JS array.
  for (const suffix of ['time', 'jid', 'par', 'unit_par', 'group_par', 'unit_par2']) {
    const values = Array(capacity).fill(suffix.includes('par') && suffix !== 'par' ? null : 0);
    state['tq_' + suffix] = new Proxy(values, {
      get(target, index) {
        assert.ok(Number.isInteger(Number(index)) && Number(index) >= 0 && Number(index) < capacity, `Queue read outside capacity: ${index}`);
        return target[index];
      },
      set(target, index, value) {
        assert.ok(Number.isInteger(Number(index)) && Number(index) >= 0 && Number(index) < capacity, `Queue write outside capacity: ${index}`);
        target[index] = value;
        return true;
      },
    });
  }
  const types = new Map([['tq_length', 'integer'], ['tq_jid', 'integer'], ['tq_par', 'integer']]);
  const ai = loadAI(state, [
    'AttackGroupAddUnknown', 'DesperationAssault', 'CheckChatCondition', 'TQRemoveRoot', 'TQAddJobEx', 'TQHandleOnce',
  ], { common, globalTypes: types });

  return {
    state, units, assaults, groups, work,
    addUnit(type, changes = {}) {
      const u = { type, owner: 0, alive: true, hidden: false, ground: true, ...changes };
      units.push(u);
      return u;
    },
    collectArmy: () => state.AttackGroupAddUnknown(),
    reinforce: () => state.DesperationAssault(),
    enqueue: (time, jid = 1, worker = null, mine = null) => state.TQAddJobEx(time, jid, 0, worker, null, mine),
    expansionPending: (worker, mine) => state.LoadBoolean(state.expansion_job_pending, worker.id, mine.id),
    checkChat(text) {
      state.text = text;
      return ai.evaluate('CheckChatCondition(text)', { timeout: 100 });
    },
  };
}
