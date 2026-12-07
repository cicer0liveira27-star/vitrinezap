// Recepcionista e barbeiro só enxergam a própria unidade
export const isRecep = (user) => user?.role === "recepcionista";
export const isBarber = (user) => user?.role === "barbeiro";
export const lockedUnit = (user) => ((isRecep(user) || isBarber(user)) ? (user.unit_id || null) : null);
export const scopeUnits = (units, user) => {
  const lock = lockedUnit(user);
  return lock ? units.filter((u) => u.id === lock) : units;
};
