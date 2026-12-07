// Datas no padrão da barbearia: dd/mm/aa
export function dBR(iso) {
  if (!iso || iso.length < 10) return iso || "-";
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
}

export const METHOD_LABEL = { pix: "PIX", dinheiro: "Dinheiro", credito: "Crédito", debito: "Débito", cartao: "Cartão", plano: "Plano", stripe: "Stripe" };

// Hoje (data local do aparelho) no formato AAAA-MM-DD
export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
