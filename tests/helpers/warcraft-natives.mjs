// Units in these scenarios have explicit alive flags and numeric coordinates.
export function unitNatives(units) {
  return {
    UnitAlive: u => Boolean(u?.alive && !u.removed),
    GetUnitTypeId: u => u.removed ? 0 : u.type,
    GetOwningPlayer: u => u.owner,
    GetUnitCurrentOrder: u => u.order,
    GetUnitX: u => u.x,
    GetUnitY: u => u.y,
    GetUnitLoc: u => ({ x: u.x, y: u.y }),
    GroupEnumUnitsOfPlayer(group, player) {
      for (const u of units) if (u.owner === player && !u.removed) group.add(u);
    },
  };
}

// Shared Set-backed group operations.
export function groupNatives(activeGroups) {
  return {
    CreateGroup() {
      const group = new Set();
      activeGroups?.add(group);
      return group;
    },
    DestroyGroup: group => { activeGroups?.delete(group); },
    GroupClear: group => group.clear(),
    GroupAddUnit: (group, unit) => group.add(unit),
    GroupRemoveUnit: (group, unit) => group.delete(unit),
    FirstOfGroup: group => group.values().next().value ?? null,
    IsUnitInGroup: (unit, group) => group.has(unit),
    BlzGroupAddGroupFast(source, target) {
      const before = target.size;
      for (const unit of source) target.add(unit);
      return target.size - before;
    },
  };
}

// Each parent/child pair can hold different types independently, including zero.
export function hashtableNatives() {
  function save(table, parent, child, type, value) {
    if (!table.has(parent)) table.set(parent, new Map());
    const row = table.get(parent);
    if (!row.has(child)) row.set(child, {});
    row.get(child)[type] = value;
  }
  const cell = (table, parent, child) => table.get(parent)?.get(child);
  return {
    GetHandleId: handle => handle,
    HaveSavedReal: (...keys) => cell(...keys)?.real !== undefined,
    LoadReal: (...keys) => cell(...keys)?.real ?? 0,
    LoadInteger: (...keys) => cell(...keys)?.integer ?? 0,
    LoadBoolean: (...keys) => cell(...keys)?.boolean ?? false,
    LoadUnitHandle: (...keys) => cell(...keys)?.unit ?? null,
    SaveReal: (t, p, c, v) => save(t, p, c, 'real', v),
    SaveInteger: (t, p, c, v) => save(t, p, c, 'integer', v),
    SaveBoolean: (t, p, c, v) => save(t, p, c, 'boolean', v),
    SaveUnitHandle(t, p, c, unit) { save(t, p, c, 'unit', unit); return true; },
    RemoveSavedBoolean(t, p, c) { delete cell(t, p, c)?.boolean; },
    RemoveSavedHandle(t, p, c) { delete cell(t, p, c)?.unit; },
    FlushChildHashtable: (table, parent) => table.delete(parent),
    FlushParentHashtable: table => table.clear(),
  };
}

// Track locations allocated by the game separately from persistent fixture data.
export function trackedLocations() {
  const locations = new Set();
  function validLocation(l) {
    if (!locations.has(l)) throw new Error('Missing or released location');
    return l;
  }
  const natives = {
    Location(x, y) {
      const point = { x, y };
      locations.add(point);
      return point;
    },
    GetLocationX: l => validLocation(l).x,
    GetLocationY: l => validLocation(l).y,
    RemoveLocation(l) {
      if (l !== null) locations.delete(validLocation(l));
    },
  };
  function assertNoLeaks(...retained) {
    for (const l of retained) validLocation(l);
    if (locations.size !== new Set(retained).size) throw new Error('Unreleased temporary location');
  }
  return { locations, natives, validLocation, assertNoLeaks };
}

// A single elapsed-time timer. Movement, AI ticks and wake-up actions belong to the scenario.
export function gameClock(state) {
  state.now ??= 0;
  state.TimerGetElapsed = () => state.now;
  return function advance(seconds, resolution = 0) {
    const elapsed = resolution ? Math.floor(seconds / resolution) * resolution : seconds;
    if (!Number.isFinite(elapsed) || !(state.now + elapsed > state.now)) {
      throw new Error('Wait did not advance game time');
    }
    state.now += elapsed;
    return elapsed;
  };
}
