// Execute the production FIX_BLOCK request lifecycle. Repair actions are observed
// at their boundaries; Warcraft collision and tree selection need in-game checks.
import { pathingGame } from './pathing-game.mjs';

export function blockGame() {
  const game = pathingGame({
    entries: ['FixBlockJob'], files: ['Jobs/FIX_BLOCK.eai'],
    jobGlobals: /^(BLOCK_CHECK_|blockstate$|ancient_move_attempts$|blocking_|blocked_unit$)/,
  });
  const jobs = [], repairs = [];
  const state = game.state;
  Object.assign(state, {
    town_threatened: false, attack_running: true,
    teleporting: false, water_map: false, front_base_distance: 2000, enemy_force: [1], hero_unit: [],
    race_no_wood_harvest: false, RACE_NIGHTELF: 'elf', FIX_BLOCK: 7,
    TownThreatened: () => state.town_threatened, GetPlayerStructureCount: () => 10,
    GetPlayerRace: () => 'human', GetPlayerStartLocationLoc: () => game.location(8000, 0),
    DistanceBetweenPoints: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
    DistanceBetweenPoints_kd(a, b) {
      const distance = state.DistanceBetweenPoints(a, b);
      state.RemoveLocation(b);
      return distance;
    },
    RootAncient: () => { state.blocking_ancient = null; },
    MoveAncient() {}, TryFixBlockMove() {}, CreateDebugTag() {}, DisplayToAllJobDebug() {},
    TryFixBlockRemoveTree: l => repairs.push({ action: 'tree', x: l.x, y: l.y }),
    TryFixBlockStructure: l => repairs.push({ action: 'structure', x: l.x, y: l.y }),
    TQAddJob: (delay, job, par) => jobs.push({ delay, job, par }), Int2Str: String, Min: Math.min,
  });
  return {
    ...game, jobs, repairs,
    checkBlock() { jobs.length = 0; state.FixBlockJob(); },
    finishProbe() {
      game.poll();
      while (game.result(state.blocking_path_request) === state.PATHING_CHECK_PENDING) {
        game.advance(2);
        game.poll();
        if (state.now > 1000) throw new Error('Block probe did not finish');
      }
    },
  };
}
