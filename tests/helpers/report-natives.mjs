// Preload for a single-process test run so every migrated game contributes.
import { trackNativeUsage } from './game.mjs';

const usage = trackNativeUsage();
process.on('exit', () => {
  const names = [...usage.keys()].sort();
  const called = names.filter(name => usage.get(name));
  console.log('\nWarcraft native usage in loadAI games');
  console.log(called.length + ' called of ' + names.length + ' referenced in compiled functions');
  for (const name of called) console.log(String(usage.get(name)).padStart(7), name);
  const unused = names.filter(name => !usage.get(name));
  if (unused.length) console.log('Referenced but never called — ' + unused.join(', '));
});
