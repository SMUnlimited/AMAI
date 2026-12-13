import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { compile } from './jass.mjs';

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const headers = new Map();
const sources = new Map();
const arraySizes = new Map();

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

// Index expanded sources separately so versions and race tables never share definitions.
export function indexSource(file, text) {
  const functions = new Map();
  const block = text.match(/^(?:globals|#IFDEF GLOBAL)\s*\n([\s\S]*?)^(?:endglobals|#ELSE|#ENDIF)\b/m);
  const globals = [];
  for (const raw of (block?.[1] ?? '').split(/\r?\n/)) {
    const line = raw.split('//')[0].trim();
    const match = line.match(/^(?:constant\s+)?(\w+)\s+(array\s+)?(\w+)(?:\s*=\s*(.+))?$/);
    if (match) {
      const [, type, array, name, value] = match;
      globals.push({ type, array, name, value });
    }
  }
  for (const [source, name] of text.matchAll(/^[ \t]*function (\w+) takes .*?^[ \t]*endfunction\b/gms)) {
    functions.set(name, functions.has(name) ? null : source);
  }
  return { file, text, functions, globals };
}

function definitions(file) {
  if (typeof file !== 'string') return file;
  if (!sources.has(file)) sources.set(file, indexSource(file, read(file)));
  return sources.get(file);
}

function arraySize(version) {
  if (!arraySizes.has(version)) {
    const size = read(version + '/common.j').match(/constant\s+integer\s+JASS_MAX_ARRAY_SIZE\s*=\s*(\d+)/);
    if (!size) throw new Error('Missing array size for ' + version);
    arraySizes.set(version, Number(size[1]));
  }
  return arraySizes.get(version);
}

// Only opt-in names with simple initializers. Never evaluate arbitrary JASS at setup.
function initializeGlobals(state, libraries, version, select) {
  const initialized = new Set();
  for (const { file, globals } of libraries) {
    for (const { type, array, name, value } of globals) {
      if (!select(name, file)) continue;
      if (initialized.has(name)) throw new Error('Ambiguous global ' + name);
      if (Object.hasOwn(state, name)) continue;
      initialized.add(name);
      if (array) {
        const initial = type === 'boolean' ? false : ['integer', 'real'].includes(type) ? 0 : null;
        state[name] = Array(arraySize(version)).fill(initial);
      } else if (/^(?:true|false|null|-?\d+(?:\.\d+)?)$/.test(value)) {
        state[name] = JSON.parse(value);
      } else if (value && Object.hasOwn(state, value) && typeof state[value] !== 'function') {
        state[name] = state[value];
      } else {
        throw new Error('Supply an explicit value for ' + name + ' in ' + file);
      }
    }
  }
}

// Only the optional report retains counts across games. Never retain game handles.
let usage;
export function trackNativeUsage() {
  usage = new Map();
  return usage;
}

export function loadAI(state, entries, {
  common = 'common.eai', files = [], version = 'REFORGED', globalNames, globalTypes, prepare,
} = {}) {
  if (!versions.includes(version)) throw new Error('Unknown Warcraft version ' + version);
  const context = vm.createContext(state);
  const libraries = [common, ...files].map(definitions);
  if (globalNames) initializeGlobals(state, libraries, version, globalNames);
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
      if (!native && libraries.some(lib => lib.functions.has(name))) {
        if (!Object.hasOwn(state, name)) install(name);
      } else if (native || versions.some(v => nativeSignature(name, v))) {
        if (usage && !usage.has(name)) usage.set(name, 0);
        return '__native("' + caller + '","' + name + '",';
      }
      return text;
    });
  }

  function install(name, block) {
    // Keep the binding stable so a scenario can wrap a function before its first call.
    let compiled;
    state[name] = (...args) => {
      if (compiled) return compiled(...args);
      let source = block;
      if (source === undefined) {
        const matches = libraries.filter(lib => lib.functions.has(name));
        if (!matches.length) throw new Error('Missing production function ' + name);
        source = matches[0].functions.get(name);
        if (matches.length > 1 || !source) throw new Error('Ambiguous production function ' + name);
        if (prepare) source = prepare(source, name, matches[0].file);
      }
      const code = compile(source, name, globalTypes, body => link(body, name));
      compiled = vm.runInContext('(' + code + ')', context, { filename: name + '.eai' });
      return compiled(...args);
    };
  }

  for (const entry of entries) install(entry);
  return {
    load: install,
    callCount: name => calls.get(name) ?? 0,
    evaluate: (call, options) => vm.runInContext(link(call, 'scenario'), context, options),
  };
}
