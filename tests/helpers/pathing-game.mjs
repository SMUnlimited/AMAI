// Execute production requests, probe polling and mine promotion. Warcraft movement
// is a native boundary; these scenarios supply movement and a game clock.
import assert from 'node:assert/strict';
import { loadAI } from './game.mjs';
import { zeros } from './jass.mjs';
import { gameClock, groupNatives, trackedLocations } from './warcraft-natives.mjs';

export function installPathing(state, { entries = [], files = [], jobGlobals, prepare } = {}) {
  Object.assign(state, {
    zeros,
    PATHING_TYPE_WALKABILITY: 'walk', PATHING_TYPE_FLOATABILITY: 'float',
    PATHING_TYPE_AMPHIBIOUSPATHING: 'amphibious', PATHING_TYPE_FLYABILITY: 'fly',
  });
  const pathing = /^(?:PATHING_CHECK_|pathing_check_|water_pathing_|player_defeated$)/;
  return loadAI(state, ['ProcessPathingChecks', ...entries], {
    files, prepare, globalNames: name => pathing.test(name) || jobGlobals?.test(name),
  });
}

export function pathingGame({ entries = [], files, jobGlobals } = {}) {
  const probes = [], groups = new Set(), neutralChecks = [], sleeps = [];
  const { locations, natives, assertNoLeaks } = trackedLocations();
  const location = natives.Location;
  const state = {
    now: 0, tq_timer: null, ai_player: 0, groundid: 1234, buy_distance: 200,
    water_pathing_next_time: 60,
    expansion_list: [], expansion_list_length: 0, expansion_dist: [], expansion_creeps: new Map(),
    water_expansion_list: [], water_expansion_list_length: 0, water_expansion_dist: [], water_expansion_creeps: new Map(),
    bad_expansion_flag: zeros(), bad_water_expansion_flag: zeros(), expansion_ancient: [],
    water_expansion: new Set(), far_expansion: new Set(), home_location: location(0, 0),
    water_map: true, first_expansion_chosen: true, current_expansion: null,
    current_expansion_creeps: 0, current_expansion_iswater: false, specialexpand: false,
    racial_expansion: 1, neutral_zeppelin: 2, exp_number: 0, shared_expansion_target: null,
    exp_unit: [], exp_dist: [], exp_ancient: [], exp_creeps: [], exp_iswater: [],
    active_expansion: true, pathing_done: true, rebuild_exp_number: 0, prefer_rebuild_now: false,
    c_enemy_total: 0, c_ally_total: 0,
    debugging: 0, sleep_multiplier: 1, NEUTRAL_COUNT: 4,
    NEUTRAL_HEALING_FOUNTAIN: 0, NEUTRAL_MANA_FOUNTAIN: 1, NEUTRAL_POWER_FOUNTAIN: 2, NEUTRAL_HEAL_WARD: 3,
    nearest_neutral: [{}, null, null, null],
    ModuloInteger: (a, b) => a % b, SquareRoot: Math.sqrt,
    ...natives, GetRandomReal: min => min,
    GetUnitX: u => u?.x ?? 0, GetUnitY: u => u?.y ?? 0,
    GetUnitTypeId: u => u?.removed ? 0 : u?.id ?? 0,
    GetUnitLoc: u => location(u.x, u.y),
    UnitAlive: u => Boolean(u?.alive && !u.removed), GetResourceAmount: u => u.gold,
    CreatePathingUnitFull(_, owner, id, x, y) {
      const probe = { owner, id, x, y, alive: true, routeOpen: state.routeOpen ?? false };
      probes.push(probe);
      return probe;
    },
    IssuePointOrder(u, order, x, y) { u.order = order; u.target = { x, y }; },
    IssueImmediateOrderById(u, order) {
      u.issuedOrder = order;
      u.order = state.treeFound ? 'harvest' : 'stop';
      if (state.harvestPoint) Object.assign(u, state.harvestPoint);
    },
    SetUnitMoveSpeed: (u, speed) => { u.speed = speed; },
    UnitApplyTimedLife: (u, _, seconds) => { u.expires = state.now + seconds; },
    GetUnitCurrentOrder: u => u.order, OrderId: order => order,
    RemoveUnit(u) { assert.ok(u && !u.removed, 'Removed a probe twice'); u.removed = true; },
    ...groupNatives(groups), BlzGroupGetSize: g => g.size,
    GetExpFoeGroup(g, mine) { for (const creep of mine.creeps) g.add(creep); return g; },
    AddUnitsToHashtable: (table, index, _, group) => table.set(index, [...group]),
    CheckExpansionTaken: mine => Boolean(mine.claimed), CanYieldAlliedMine: () => false,
    GetMineClaimant: () => null, IsExpansionRebuildCoolingDown: () => false,
    GetUnitGoldCost2: () => 100, TownCountDone: () => 0,
    add_exp_rp() {}, ChooseExp: () => 0, GetRandomInt: () => 100, Trace() {},
    SetAIArray() {}, ComputeFrontPoints() {}, PingFrontPoints() {},
    CheckAllNeutralsQuick() {}, MakeExpansionList() {}, CheckAllNeutrals() {},
    NeutralGuardedJob: i => neutralChecks.push({ kind: 'guards', i }),
    NeutralEnemyCheckJob: i => neutralChecks.push({ kind: 'enemies', i }),
  };
  const tickClock = gameClock(state);
  const ai = installPathing(state, {
    files, jobGlobals,
    entries: [
      'RequestPathingCheck', 'RequestPathingProbe', 'RequestPathingPoint', 'GetPathingCheckResult',
      'GetPathingCheckLocation', 'GetPathingProbeOrder', 'GetPathingCheckDistance', 'ReleasePathingCheck',
      'AddWaterExpansion', 'CheckWaterExpansionPaths', 'ChooseExpansion', 'IsWaterExpansion', 'PathingThread',
      'GetLocationInDistanceFromLoc', 'GetLocationInDistanceFromBaseToLoc', ...entries,
    ],
  });

  function advance(delay, resolution) {
    const seconds = tickClock(delay, resolution);
    for (const u of probes.filter(u => state.UnitAlive(u))) {
      if (state.now >= u.expires) { u.alive = false; continue; }
      if (u.routeOpen && u.target) {
        const dx = u.target.x - u.x, dy = u.target.y - u.y, distance = Math.hypot(dx, dy);
        const fraction = distance === 0 ? 0 : Math.min(1, u.speed * seconds / distance);
        u.x += dx * fraction;
        u.y += dy * fraction;
      }
    }
    state.onAdvance?.();
  }
  const game = {
    state, ai, probes, locations, groups, neutralChecks, sleeps, location, advance,
    assertNoLeaks() {
      assertNoLeaks(state.home_location);
      assert.equal(groups.size, 0, 'Unreleased temporary groups');
    },
    request(from = state.home_location, target = location(2000, 0), path = state.PATHING_TYPE_WALKABILITY) {
      return state.RequestPathingCheck(from, target, path);
    },
    result: ticket => state.GetPathingCheckResult(ticket),
    release: ticket => state.ReleasePathingCheck(ticket),
    poll: () => state.ProcessPathingChecks(),
    checkMines: () => state.CheckWaterExpansionPaths(),
    tick(seconds = 2) { advance(seconds); game.checkMines(); game.poll(); },
    runFor(seconds) { const end = state.now + seconds; while (state.now < end) game.tick(Math.min(2, end - state.now)); },
    runThread(seconds, { sleepResolution = 0 } = {}) {
      const end = state.now + seconds, stopped = {};
      state.Sleep = state.StaggerSleep = seconds => {
        sleeps.push({ time: state.now, seconds, active: state.pathing_check_active });
        advance(seconds, sleepResolution);
        if (state.now > end) throw stopped;
      };
      try { state.PathingThread(); } catch (error) { if (error !== stopped) throw error; }
    },
    addWaterMine({ x = 2000, y = 0, gold = 10000, alive = true, creeps = [] } = {}) {
      const mine = { id: 1, x, y, gold, alive, creeps };
      state.AddWaterExpansion(mine, Math.hypot(x, y));
      return mine;
    },
    chooseMine() { state.ChooseExpansion(); return state.current_expansion; },
  };
  state.Sleep = seconds => { advance(seconds); state.ProcessPathingChecks(); };
  return game;
}

export function towerGame() {
  const game = pathingGame({
    entries: ['TowerRushCheck'], files: ['Jobs/TOWER_RUSH_CHECK.eai'],
    jobGlobals: /^(tower_pathing_|tower_target_loc$|towerrush$|console_tr_command$|race_tower_alliancetarget$|enemy_point_[xy]$|tower_rush_power$)/,
  });
  const jobs = [], distanceChecks = [];
  const state = game.state;
  Object.assign(state, {
    toweringplayerloc: game.location(8000, 0), rushedplayer: 1,
    towerrushsubloc: null, builder: [],
    front_base_distance: 2000, racial_rushcreep: 7,
    game_is_ffa: false, race_towerrush_probability: 100,
    RACE_NIGHTELF: 'elf', enemyRace: 'human',
    TOWER_RUSH_CHECK: 1, TOWER_RUSH: 2, chat_towerrush: '', chat_no_orc: '', mapSize: 2,
    GetNearestEnemyDistance() { distanceChecks.push(state.now); return 8000; },
    GetPlayerRace: () => state.enemyRace, GetPlayerStructureCount: () => 4,
    GetRandomInt: () => 1, TQAddJob: (delay, job, par) => jobs.push({ delay, job, par }),
    DisplayToAllJobDebug() {}, UpdateRepairControl() {}, DisplayToAllies() {}, DisplayToObserversImportant() {},
  });
  return {
    ...game, jobs, distanceChecks,
    checkRush() { jobs.length = 0; state.TowerRushCheck(); },
    finishPositioning() {
      while (state.tower_pathing_pending) {
        game.advance(0.2);
        game.poll();
        jobs.length = 0;
        state.TowerRushCheck();
        assert.ok(state.now < 1000, 'Tower positioning did not finish');
      }
    },
  };
}
