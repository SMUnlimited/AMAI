// Run travel and retreat source together; native mocks record captain destinations.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { hashtableNatives } from './warcraft-natives.mjs';
import { armyGame } from './army-game.mjs';
import { compile } from './jass.mjs';

export function transitGame(options) {
  const game = armyGame(options), { state, units, target } = game;
  const orders = [], work = { scans: 0, formations: 0 };
  const unitOrders = [], guardChanges = [], returnJobs = [], assaults = [];
  const checkReturns = () => {
    const pending = returnJobs.splice(0);
    for (const unit of pending) state.RetreatHomeJob(unit);
  };
  const enumerate = state.GroupEnumUnitsInRange;
  Object.assign(state, {
    ...hashtableNatives(), retreat_moves: new Map(), ai_time: 0,
    LoadBoolean: (table, parent, child) => table.get(parent)?.get(child) ?? false,
    SaveBoolean: hashtableNatives().SaveReal,
    attack_running: true, retreat_controlled: true,
    go_home: false, profile: 0, p_aggression: [-15],
    GetRandomInt: () => 50,
    canflee: false, player_defeated: false, ancient_expanding: false,
    teleporting: false, captain_home: state.home_location,
    unit_rescueing: new Set(), unit_harassing: new Set(), unit_zepplin_move: new Set(),
    unit_buying_item: new Set(), unit_buying_merc: new Set(), unit_buying_tavern: new Set(),
    RETREAT_HOME: 2,
    AddAssault: (count, id) => { assaults.push({ count, id }); return true; },
    CreateDebugTag() {},
    GetUnitTypeId: u => u?.removed ? 0 : 1,
    RemoveGuardPosition(unit) { unit.guardRemoved = true; guardChanges.push({ unit, action: 'remove' }); },
    RecycleGuardPosition(unit) { unit.guardRemoved = false; guardChanges.push({ unit, action: 'restore' }); },
    TQAddUnitJob(delay, job, param, unit) { returnJobs.push(unit); return true; },
    IsUnitLoaded: u => Boolean(u.loaded), GetUnitCurrentOrder: u => u.order ?? 'attack',
    BlzGroupAddGroupFast: (from, to) => { for (const u of from) to.add(u); },
    GroupEnumUnitsOfPlayer(g, player) {
      g.clear();
      units.filter(u => u.owner === player).forEach(u => g.add(u));
    },
    IssuePointOrder(unit, order, x, y) {
      unit.order = order;
      unitOrders.push({ unit, order, x, y });
      return true;
    },
    ancient_attack_running: false, br_rush_attacked: false,
    battle_radius: 1500, creep_battle_radius: 750, RETREAT_CONTROL: 1,
    PLAYER_NEUTRAL_AGGRESSIVE: 12, UNIT_TYPE_HERO: 'hero', UNIT_TYPE_MELEE_ATTACKER: 'melee', UNIT_TYPE_RANGED_ATTACKER: 'ranged',
    UNIT_TYPE_ANCIENT: 'ancient', unit_retreating: new Set(), unit_healing: new Set(),
    last_major_hero_loc: state.Location(4000, 4000),
    enemy_loc: state.Location(0, 0), last_enemy_loc: state.Location(0, 0),
    last_ally_loc: state.Location(0, 0),
    ver_flee_multiple1: 1, ver_flee_multiple2: 2, ver_flee_multiple3: 3,
    ver_low_aggression: -15, ver_high_aggression: 45,
    attacking_aggression: 0, added_aggression: 0, added_target_aggression: 0, added_racial_aggression: 0,
    MoveLocation: (l, x, y) => Object.assign(l, { x, y }),
    IsPlayerEnemy: (a, b) => a !== b,
    IsUnitVisible: u => u.visible !== false,
    IsUnitInvisibleAM: u => Boolean(u.invisible), IsUnitHidden: u => Boolean(u.hidden),
    UnitIsSleeping: u => Boolean(u.sleeping), IsUnitTower: u => Boolean(u.tower),
    TownThreatened: () => false,
    CaptainRetreating: () => false, GetMajorHeroReplacement_k: () => state.major_hero,
    CaptainGoHome: () => orders.push({ order: 'home' }),
    CaptainAttack: (x, y) => orders.push({ order: 'intercept', x, y }),
    AttackMoveKill: u => orders.push({ order: 'destination', target: u }),
    AttackMoveXY: (x, y) => orders.push({ order: 'destination', x, y }),
    GroupEnumUnitsInRange(g, x, y, radius) {
      work.scans++;
      g.clear();
      enumerate(g, x, y, radius);
    },
    SelectByHidden(g) { for (const u of g) if (u.hidden) g.delete(u); return g; },
    SelectByAlive(g) { for (const u of g) if (!u.alive) g.delete(u); return g; },
    FormGroupAM() { work.formations++; }, SetGroupsFlee() {}, TQAddJob() {}, DisplayToAllJobDebug() {},
    FromGroupAndGhoulsAM() {}, DoAttackJobs() {}, SleepInCombatAM() {}, QueueGetNextCommand() {},
    B2S: String, Real2Str: String,
  });
  const common = readFileSync(new URL('../../common.eai', import.meta.url), 'utf8')
    .replace(/#INCLUDETABLE[^\n]+StandardUnits.txt[^\n]*\n[\s\S]*?#ENDINCLUDE/g, '');
  const context = vm.createContext(state);
  for (const name of ['CopyGroup', 'DistanceBetweenPoints_dk', 'IsStandardUnit', 'IsUnitBuying', 'IsRetreatingAM', 'RequestAssaultAM', 'LinearInterpolation', 'ApplyFleeStrengthModifier', 'AttackTransitIntrusion',
    'CommonSleepUntilTargetDeadAM', 'SleepUntilAtGoalAM', 'SleepUntilTownDefended', 'QueueAttackMoveXY',
    'HealArmy', 'universal_attack_sequence']) {
    vm.runInContext(compile(common, name), context);
  }
  for (const name of ['MoveRetreatUnitHome', 'AssistCaptainRetreat', 'RetreatControlJob']) {
    vm.runInContext(compile(readFileSync(new URL('../../Jobs/RETREAT_CONTROL.eai', import.meta.url), 'utf8'), name), context);
  }
  vm.runInContext(compile(readFileSync(new URL('../../Jobs/RETREAT_HOME.eai', import.meta.url), 'utf8'), 'RetreatHomeJob'), context);
  vm.runInContext(compile(readFileSync(new URL('../../Jobs/RESET_GUARD_POSITION.eai', import.meta.url), 'utf8'), 'ResetGuardPositionJob'), context);
  vm.runInContext(compile(readFileSync(new URL('../../Jobs/RESET_GUARD_POSITION_ONLY.eai', import.meta.url), 'utf8'), 'ResetGuardPositionOnlyJob'), context);
  vm.runInContext(compile(readFileSync(new URL('../../Jobs/MICRO_HERO.eai', import.meta.url), 'utf8'), 'GoHomeIfMainHero'), context);
  function runAttackCycle(onAttack) {
    Object.assign(state, {
      hero_unit: [null, units[0]], current_expansion: null, take_exp: false,
      ver_heroes: false, air_strength: 0,
      difficulty: 2, EASY: 0, attack_reform_length: 10,
      SetTargetHeroes() {}, GetOwnStrength: () => 20,
      GetMajorHero: () => units[0], SingleMeleeAttackAM: onAttack,
    });
    state.universal_attack_sequence();
  }
  return {
    ...game, orders, unitOrders, guardChanges, returnJobs, checkReturns, assaults, work,
    addEnemy: (changes = {}) => {
      const enemy = { x: 4500, y: 4000, owner: 1, alive: true, strength: 5, melee: true, ...changes };
      units.push(enemy);
      return enemy;
    },
    checkBattle() { checkReturns(); state.RetreatControlJob(); },
    defendTown(onWait) {
      Object.assign(state, {
        own_strength: 20, attack_reform_length: 10,
        TownThreatened: () => false,
        StaggerSleep: onWait,
      });
      state.SleepUntilTownDefended(20);
    },
    attack: () => state.CommonSleepUntilTargetDeadAM(target, false, false, false),
    intercept: () => state.AttackTransitIntrusion(),
    healArmy(onWait) {
      Object.assign(state, {
        urgent_healing_count: 4, medium_healing_count: 0,
        ver_heroes: true,
        RMin: Math.min,
        GetArmyHealthState: () => 0.5,
        GetMassHealingItem: () => 0, GetMerchantMassHealingItem: () => 0,
        GetGlobalHealingItem: () => 0, GetHealingItem: () => 0,
        Sleep: onWait,
      });
      state.HealArmy();
    },
    runAttackCycle,
  };
}
