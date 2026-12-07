import { BACKEND_URL } from "./api";

// Baixa a planilha de clientes no modelo clientes_completo.csv (mesmo modelo aceito pela importação)
export async function exportClientsCsv() {
  const token = localStorage.getItem("bdl_token");
  const res = await fetch(`${BACKEND_URL}/api/export/clients.csv`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: "include",
  });
  if (!res.ok) throw new Error("export");
  const name = (res.headers.get("Content-Disposition") || "").match(/filename="(.+)"/)?.[1] || "clientes_completo.csv";
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
