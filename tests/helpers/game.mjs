import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { compile } from './jass.mjs';

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const headers = new Map();
const sources = new Map();

function header(file) {
  if (!headers.has(file)) {
    const declarations = new Map();
    for (const raw of read(file).split(/\r?\n/)) {
      const line = raw.split('//')[0].trim().replace(/\s+/g, ' ');
      if (!/^(?:constant )?native /.test(line)) continue;
      const match = line.match(/native (\w+) takes (.+) returns (\w+)$/);
      if (!match) throw new Error('Unsupported declaration in ' + file + ' — ' + line);
      const [, name, args, returns] = match;
      const parameters = args === 'nothing' ? [] : args.split(',').map(arg => {
        const [type, name] = arg.trim().split(' ');
        return { type, name };
      });
      declarations.set(name, { file, line, parameters, returns });
    }
    headers.set(file, declarations);
  }
  return headers.get(file);
}

const versions = ['ROC', 'TFT', 'REFORGED'];
export function nativeSignature(name, version = 'REFORGED') {
  if (!versions.includes(version)) throw new Error('Unknown Warcraft version ' + version);
  return header('Natives.j').get(name) ?? header(version + '/common.j').get(name);
}

// Index raw sources once. Conditional definitions need a preprocessed source.
function definitions(file) {
  if (!sources.has(file)) {
    const functions = new Map();
    for (const [source, name] of read(file).matchAll(/^[ \t]*function (\w+) takes .*?^[ \t]*endfunction\b/gms)) {
      functions.set(name, functions.has(name) ? null : source);
    }
    sources.set(file, functions);
  }
  return sources.get(file);
}

// Only the optional report retains counts across games. Never retain game handles.
let usage;
export function trackNativeUsage() {
  usage = new Map();
  return usage;
}

export function loadAI(state, entries, { files = [], version = 'REFORGED' } = {}) {
  const context = vm.createContext(state);
  const libraries = ['common.eai', ...files].map(definitions);
  const calls = new Map();

  state.__native = (caller, name, ...args) => {
    const signature = nativeSignature(name, version);
    if (!signature) throw new Error(caller + ' calls ' + name + ' unavailable in ' + version);
    const { file, line, parameters } = signature;
    const detail = caller + ' in ' + version + ' — ' + file + ' — ' + line;
    if (args.length !== parameters.length) throw new Error('Received ' + args.length + ' arguments in ' + detail);
    if (typeof state[name] !== 'function') throw new Error('Missing mock for ' + detail);
    calls.set(name, (calls.get(name) ?? 0) + 1);
    if (usage) usage.set(name, (usage.get(name) ?? 0) + 1);
    return state[name](...args);
  };

  function link(body, caller) {
    // Match unqualified calls only, skipping quoted text and methods such as Math.trunc.
    return body.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?<![\w.])(\w+)\s*\(/g, (text, name) => {
      if (!name || name === 'if' || name === 'while' || name === 'return') return text;
      const native = nativeSignature(name, version);
      if (!native && libraries.some(lib => lib.has(name))) {
        if (!Object.hasOwn(state, name)) install(name);
      } else if (native || versions.some(v => nativeSignature(name, v))) {
        if (usage && !usage.has(name)) usage.set(name, 0);
        return '__native("' + caller + '","' + name + '",';
      }
      return text;
    });
  }

  function install(name) {
    state[name] = (...args) => {
      const matches = libraries.filter(lib => lib.has(name));
      if (!matches.length) throw new Error('Missing production function ' + name);
      if (matches.length > 1 || !matches[0].get(name)) throw new Error('Ambiguous production function ' + name);
      const code = compile(matches[0].get(name), name, undefined, body => link(body, name));
      state[name] = vm.runInContext('(' + code + ')', context, { filename: name + '.eai' });
      return state[name](...args);
    };
  }

  for (const entry of entries) install(entry);
  return { load: install, callCount: name => calls.get(name) ?? 0 };
}
