// Run production ghoul return jobs and allocation with Warcraft orders mocked.
// Actual tree selection, pathing and acceptance of autoharvest need in-game checks.
import { loadAI } from './game.mjs';
import { groupNatives, hashtableNatives, unitNatives } from './warcraft-natives.mjs';

export function ghoulGame() {
  const units = [], orders = [], jobs = [], groups = new Set();
  const state = {
    ai_player: 0, racial_ghoul: 1, old_id: [0, 'ugho'], home_location: { x: 0, y: 0 },
    returning_ghouls: new Map(), harvesting_ghouls: 1, GHOUL_RETURN_HOME: 20, acceptsHarvest: true,
    ...groupNatives(groups),
    ...unitNatives(units),
    OrderId: order => order,
    IsStandardUnit: u => !u.healing, IsUnitBuying: u => u.buying,
    DistanceBetweenPoints_dk: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
    GetTimeToReachLoc: () => 1,
    GetNearestSubGroupOfGroup(g, loc, count) {
      const selected = state.CreateGroup();
      [...g].sort((a, b) => Math.hypot(a.x - loc.x, a.y - loc.y) - Math.hypot(b.x - loc.x, b.y - loc.y))
        .slice(0, count).forEach(u => selected.add(u));
      state.DestroyGroup(g);
      return selected;
    },
    ...hashtableNatives(),
    IssueImmediateOrder(u, order) {
      orders.push({ unit: u, order });
      if (state.acceptsHarvest) u.order = 'harvest';
      return state.acceptsHarvest;
    },
    TQAddUnitJob: (delay, job, parameter, unit) => jobs.push({ delay, job, parameter, unit }),
  };
  loadAI(state, [
    'AddUnitsToHashtable', 'ReturnLivingUnitsOfHashtable', 'UnitHashtableSize',
    'ReturnGhoulsToHarvest', 'GhoulReturnHomeJob',
  ], { files: ['races.eai', 'Jobs/GHOUL_RETURN_HOME.eai'] });
  return {
    state, units, orders, jobs, groups,
    addGhoul(changes = {}) {
      const u = { type: 'ugho', owner: 0, alive: true, healing: false, buying: false, order: 0, x: 0, y: 0, ...changes };
      units.push(u);
      return u;
    },
    sendHome(u) {
      const g = state.CreateGroup();
      state.GroupAddUnit(g, u);
      state.AddUnitsToHashtable(state.returning_ghouls, 0, 0, g);
      state.DestroyGroup(g);
    },
    isReturning(u) {
      const g = state.ReturnLivingUnitsOfHashtable(state.returning_ghouls, 0, 0, state.CreateGroup());
      const returning = g.has(u);
      state.DestroyGroup(g);
      return returning;
    },
    checkHome: u => state.GhoulReturnHomeJob(u),
    assignLumber: () => state.ReturnGhoulsToHarvest(),
  };
}
