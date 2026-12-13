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

// Object keys stand in for native handle IDs; each game gets fresh tables.
export function hashtableNatives() {
  return {
    GetHandleId: handle => handle,
    HaveSavedReal: (table, parent, child) => table.get(parent)?.has(child) ?? false,
    LoadReal: (table, parent, child) => table.get(parent)?.get(child) ?? 0,
    SaveReal(table, parent, child, value) {
      if (!table.has(parent)) table.set(parent, new Map());
      table.get(parent).set(child, value);
    },
    FlushChildHashtable: (table, parent) => table.delete(parent),
    FlushParentHashtable: table => table.clear(),
  };
}
