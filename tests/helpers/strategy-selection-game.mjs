import { readFileSync } from 'node:fs';
import { expandedSource } from './ejass.mjs';
import { loadAI } from './game.mjs';
import { zeros } from './jass.mjs';

const root = new URL('../../', import.meta.url);

export function strategySelectionGame(version, race) {
  const strategies = expandedSource(version, race);
  const rows = readFileSync(new URL(`${version}/${race}/Strategy.txt`, root), 'utf8')
    .trim().split(/\r?\n/).slice(1).map(row => row.split('\t'));
  const state = {
    ai_time: 0, rp_strat: zeros(), rp_strat_length: rows.length,
    c_ally_total: 0, c_enemy: zeros(), c_ally: zeros(),
    game_is_1on1: false, game_is_ffa: false,
    // Isolate table weights from personality and teammate choices.
    AddFavoriteUnitRP() {},
    R_RANDOM: 0, R_ELF: 1, R_HUMAN: 2, R_ORC: 3, R_UNDEAD: 4,
    GetRandomInt: () => state.roll,
  };
  for (const [, name, id] of strategies.text.matchAll(/constant integer (STRAT_\w+) = (\d+)/g)) {
    state[name] = Number(id);
  }
  loadAI(state, ['chooseStrategyRP', 'choose_strategy', 'StrategyChanger'], {
    version, files: [strategies], globalTypes: [['rp_strat', 'integer']],
  });
  return {
    state, rows,
    calculateWeights: () => state.chooseStrategyRP(),
    weight: name => state.rp_strat[state['STRAT_' + name]],
    rateAgainst(threat) {
      Object.assign(state, {
        ai_time: 42, strategy: 0, chosen_strategy: 0, debug_strategy: -1,
        strat_change_allowed: true, ver_strat_change_enemy_strength_min: 25,
        rp_strat_normal: 250, FoodUsed: () => 55, GetMaximumEnemyStrength: () => 100,
        zeros, R2I: Math.trunc,
        // Read the enemy-based ratings before applying army and building bonuses.
        finish_strategy_change() {},
      });
      const strengths = readFileSync(new URL(`${version}/Strengths.txt`, root), 'utf8').trim();
      for (const line of strengths.split(/\r?\n/)) {
        const [name] = line.split('\t');
        state['enemy_' + name] = threat[name] ?? 0;
      }
      state.StrategyChanger();
    },
    pick(roll) {
      state.roll = roll;
      return state.choose_strategy();
    },
  };
}
