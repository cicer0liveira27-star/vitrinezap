// Telefone no formato (81) 90000-0000 (ou (81) 3000-0000 para fixo) enquanto digita
export function fmtFone(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length > 11) d = d.slice(2);
  d = d.slice(0, 11);
  if (!d) return "";
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2), n = d.slice(2);
  if (n.length <= 4) return `(${ddd}) ${n}`;
  const corte = d.length === 11 ? 5 : 4;
  return `(${ddd}) ${n.slice(0, corte)}-${n.slice(corte)}`;
}
