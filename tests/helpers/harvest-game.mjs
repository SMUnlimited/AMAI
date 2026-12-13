// Execute production JASS control flow with mocked Warcraft natives.
// Checks worker eligibility and reservation lifecycles, not in-game pathing.
import assert from 'node:assert/strict';
import { loadAI } from './game.mjs';
import { groupNatives } from './warcraft-natives.mjs';

export function humanGame() {
  const peasants = Array.from({ length: 5 }, () => ({ callToArms: true, order: 852018 }));
  const state = {
    own_town: [], own_town_num: 0, town_builder: [], town_build_type: [], town_build_wait: [], ai_time: 0,
    race_militia_available: true, race_militia_ability: 'Amil',
    militia_allowed: false, militia_check_enabled: true, militia_reserved_peons: new Set(),
    expansion_peon: null, militia_builder: null, early_remote_builders: new Set(),
    towerrush: false, race_tower_peon: 1, builder: [], harvestgrp: new Set(),
    militia_hall: { life: 1000 }, UNIT_STATE_LIFE: 'life', MILITIA_CHECK: 33,
    use_militia_only_on_bigger_threats: false, town_threat: [0], most_threatened_town: 0,
    race_militia_unitstring: 'militia', race_militiaworker_unitstring: 'peasant',
    race_militia_max_distance: 1500, ai_player: 0, home_location: {},
    current_expansion: {}, water_expansion: new Set(), old_id: [], racial_peon: 0,
    race_militia_id: 1, militia_expansion_chat: '', C_Done: 0,
    GetUnitAbilityLevel: u => u.callToArms ? 1 : 0,
    GetUnitCurrentOrder: u => u.order,
    IsStandardUnit: () => true, IsUnitBuying: () => false,
    OrderId: order => ({ harvest: 852018, repair: 852024, restoration: 852202, renew: 852161 })[order],
    ...groupNatives(),
    GroupEnumUnitsOfType(g, type) { if (type === 'peasant') peasants.forEach(u => g.add(u)); },
    SelectByPlayer: g => g, SelectByAlive: g => g,
    GetUnitState: (u, property) => u?.[property] ?? 0,
    GetMilitiaHall: () => null, GetUnitX: () => 0, GetUnitY: () => 0,
    GetUnitLoc: () => ({}), DistanceBetweenPoints_dk: () => 0,
    DistanceBetweenUnits: u => u.distance ?? 0,
    GetLocationNonCreepStrength: () => 0,
    UnitAddAbility: u => { u.callToArms = true; },
    UnitRemoveAbility: u => { u.callToArms = false; },
    DisplayToAllJobDebug() {}, TQAddJob() {}, IssueImmediateOrder() {},
    GetExpFoe: () => ({}),
    GroupEnumUnitsOfPlayer: g => peasants.forEach(u => g.add(u)),
    SelectNumberOfId: g => g,
    GetNearestSubGroupOfGroup: (g, location, count) => new Set([...g].slice(0, count)),
    GroupAddGroup: (target, units) => units.forEach(u => target.add(u)),
    AreUnitsOfType: () => true,
    AddAbilityToGroup() {}, GroupImmediateOrder() {}, GroupPointOrder() {},
    DisplayToAlliesChat() {}, RemoveInjuries() {}, FromGroupAndGhoulsAM() {},
    AttackMoveKill() {}, Chat() {}, SleepInCombatAM() {}, Trace() {}, Sleep() {},
    SleepUntilTargetDeadAM() {},
  };
  loadAI(state, ['IsPeonReadyToHarvest', 'MilitiaCheckJob', 'Militia_Expansion'], {
    files: ['Jobs/HARVEST_CHECK.eai', 'Jobs/MILITIA_CHECK.eai'],
  });
  return {
    peasants, state,
    canAssignGold: peasant => state.IsPeonReadyToHarvest(peasant),
    checkDefense: () => state.MilitiaCheckJob(),
    runMission(count, duringMission = () => {}) {
      let reachedMission = false;
      state.SleepUntilTargetDeadAM = () => {
        reachedMission = true;
        duringMission();
      };
      state.Militia_Expansion(count);
      assert.ok(reachedMission, 'The scenario must reach the mission before checking its behavior');
    },
  };
}
