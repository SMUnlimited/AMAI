import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { indexSource } from './game.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const builds = new Map();

// Cache only production text and declarations. Every scenario gets its own VM.
export function expandedSource(version, race) {
  const file = race ? 'races.eai' : 'common.eai';
  const args = ['ejass.pl', file, version, 'VER:' + version];
  if (race) args.push(race.toUpperCase(), 'RACE:' + race.toUpperCase());
  const key = args.join(' ');
  if (!builds.has(key)) {
    const result = spawnSync('perl', args, {
      cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
      env: { ...process.env, LC_ALL: 'C', LC_CTYPE: 'C', LANG: 'C' },
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    builds.set(key, indexSource(file, result.stdout));
  }
  return builds.get(key);
}
