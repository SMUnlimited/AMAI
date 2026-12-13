// Run from the repository root: node --test tests/strategy-selection.test.mjs
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { strategySelectionGame } from './helpers/strategy-selection-game.mjs';

describe('Reforged Undead matchup ratings', () => {
  it('Given six Orc Wind Riders, when strategies are rated, then both Gargoyle builds outrank Banshees and Fiends', () => {
    const game = strategySelectionGame('REFORGED', 'Undead');
    game.state.game_is_1on1 = true;
    game.state.c_enemy[game.state.R_ORC] = 1;

    game.rateAgainst({ air: 24, piercing: 24, lightarmor: 24 });

    for (const name of ['GargGhouls', 'GargWyrm']) {
      assert.ok(game.weight(name) > game.weight('Banshee'), name);
      assert.ok(game.weight(name) > game.weight('Fiends'), name);
    }
  });

  it('Given a Human army of Riflemen, when strategies are rated, then mass Destroyers rank below the generalist build', () => {
    const game = strategySelectionGame('REFORGED', 'Undead');
    game.state.game_is_1on1 = true;
    game.state.c_enemy[game.state.R_HUMAN] = 1;

    game.rateAgainst({ piercing: 24, mediumarmor: 24 });

    assert.ok(game.weight('MassDestroyer') < game.weight('NormalUndead'));
  });
});

for (const version of ['REFORGED', 'TFT', 'ROC']) {
  describe(version + ' strategy selection', () => {
    for (const race of ['Undead', 'Human', 'Orc', 'Elf']) {
      it(`Given ${race} starts a game, when weights are calculated, then each strategy receives its configured base weight`, () => {
        const game = strategySelectionGame(version, race);

        game.calculateWeights();

        for (const row of game.rows) {
          assert.equal(game.weight(row[0]), Number(row[12]), row[0]);
        }
      });
    }

    it('Given Undead in a 3v3v3v3 with Human allies and all enemy races, when picking a strategy, then team bonuses use the correct base and every weighted strategy is reachable', () => {
      const game = strategySelectionGame(version, 'Undead');
      game.state.c_ally_total = 2;
      game.state.c_ally[game.state.R_HUMAN] = 2;
      for (const race of ['ELF', 'HUMAN', 'ORC', 'UNDEAD']) {
        game.state.c_enemy[game.state['R_' + race]] = race === 'ELF' ? 3 : 2;
      }

      game.calculateWeights();

      for (const row of game.rows) {
        const expected = Number(row[12]) + Number(row[13]) +
          row.slice(17, 21).reduce((sum, value) => sum + Number(value), 0) + Number(row[22]);
        assert.equal(game.weight(row[0]), Math.max(0, expected), row[0]);
      }
      let cumulative = 0;
      for (let id = 0; id < game.rows.length; id++) {
        const weight = game.state.rp_strat[id];
        if (weight > 0) {
          assert.equal(game.pick(cumulative + 1), id);
          assert.equal(game.pick(cumulative + weight), id);
        }
        cumulative += weight;
      }
    });
  });
}
