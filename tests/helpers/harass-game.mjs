import { loadAI } from './game.mjs';
import { groupNatives, hashtableNatives } from './warcraft-natives.mjs';

export function harassGame() {
  const units = [], jobs = [], groups = new Set();
  const state = {
    ai_player: 0, ai_time: 100,
    harass_groups: new Map(), additional_info: new Map(),
    old_id: Array.from({ length: 100 }, (_, i) => i),
    unit_harassing: new Set(), unit_retreating: new Set(), unit_healing: new Set(), unit_rescueing: new Set(),
    unit_zepplin_move: new Set(), unit_buying_item: new Set(),
    unit_buying_merc: new Set(), unit_buying_tavern: new Set(),
    hero_unit: [], town_threatened: false, home_location: { x: 0, y: 0 },
    flee_health_percentage: 0.3, flee_minimum_health: 10,
    harass_radius_flee_ranged: 1200, sleep_multiplier: 1,
    ...groupNatives(groups),
    BlzGroupGetSize: g => g.size,
    GroupEnumUnitsOfPlayer: g => units.forEach(u => g.add(u)),
    GroupEnumUnitsInRange() {},
    GetUnitTypeId: u => u.type, GetUnitStrength: u => u.food,
    UnitAlive: u => Boolean(u?.alive), IsUnitHidden: u => Boolean(u.hidden),
    GetPlayerHandicap: () => 1, GetFoodUsed: id => units.find(u => u.type === id)?.food ?? 0,
    TownCountDone: id => units.filter(u => u.type === id && u.alive).length,
    ...hashtableNatives(), InitHashtable: () => new Map(), Int2Str: String,
    TQAddUnitJob: (delay, job, key, target) => jobs.push({ delay, job, key, target }),
    GetUnitState: () => 100, IsUnitType: () => false,
    GetUnitLoc: u => ({ x: u.x, y: u.y }),
    DistanceBetweenPoints_dk: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
    CreateDebugTag() {}, TraceAll() {}, DisplayToAll() {}, DisplayToAllJobDebug() {},
    GroupRecycleHarrassPositionInstant(g) {
      g.forEach(u => state.unit_harassing.delete(u));
      state.DestroyGroup(g);
    },
  };
  for (const name of ['HARASS', 'UNIT_STATE_LIFE', 'UNIT_STATE_MAX_LIFE', 'UNIT_TYPE_HERO', 'UNIT_TYPE_FLYING']) {
    state[name] = name;
  }
  const fields = new Set([
    'START_STRENGTH_TEMP', 'START_STRENGTH', 'AVOID_TOWERS', 'STRENGTH_LIMIT', 'STATE_ATTACKING',
    'STATE_RETREAT', 'FLEE_PERCENT', 'FLEE_NUMBER', 'INVISIBLE_COUNT', 'LOCX', 'LOCY', 'HARASS_TARGET',
    'WINDWALK_COUNT', 'HARASS_UNITGROUP', 'HARASS_TARGET_LOCATION', 'harass_time', 'harass_size', 'max_harass_groups',
  ]);
  loadAI(state, ['InitHarass', 'AddHarass', 'StartHarass', 'GetHarassGroupStrength', 'HarassJob'], {
    files: ['Jobs/HARASS.eai'], globalNames: name => fields.has(name),
  });

  return {
    state, jobs, groups,
    addUnit(type, { food = 2, ...options } = {}) {
      const unit = { type, food, alive: true, x: 0, y: 0, ...options };
      units.push(unit);
      return unit;
    },
    request: (qty, type) => state.AddHarass(2, qty, type),
    start: () => state.StartHarass(2, 0, false, 10, 0.5, 0, 0, 0),
    checkHarass: () => state.HarassJob(2, null),
    strength: () => state.GetHarassGroupStrength(2),
    startingStrength: () => state.LoadReal(state.additional_info, 2, state.START_STRENGTH),
    isAttacking: () => state.LoadBoolean(state.additional_info, 2, state.STATE_ATTACKING),
    retreatState: () => state.LoadInteger(state.additional_info, 2, state.STATE_RETREAT),
    requestRetreat: () => state.SaveInteger(state.additional_info, 2, state.STATE_RETREAT, 1),
    stopAttacking: () => state.SaveBoolean(state.additional_info, 2, state.STATE_ATTACKING, false),
  };
}
