import React, { useEffect, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { ShoppingBag, Plus, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { maskCPF, maskPhone } from "./ClientDataFields";
import { combina } from "../lib/busca";

const METHODS = [
  { k: "pix", l: "Pix maquininha" }, { k: "credito", l: "Crédito maquininha" },
  { k: "debito", l: "Débito maquininha" }, { k: "dinheiro", l: "Dinheiro" },
];
const BRL = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (v) => Number(String(v || "").replace(",", ".")) || 0;
const PLAN_DISC = 0.05;

/** Venda de produto no balcão (sem atendimento): cliente pelo CPF (plano em dia = 5% nos produtos),
 *  produtos, quem vendeu (comissão) e forma de pagamento (uma ou duas formas). */
export default function ProductSalePanel({ unitId }) {
  const [open, setOpen] = useState(false);
  const [products, setProducts] = useState([]);
  const [sellers, setSellers] = useState([]);
  const [cpf, setCpf] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [info, setInfo] = useState(null);
  const [seller, setSeller] = useState("");
  const [rows, setRows] = useState([{ item_id: "", qty: 1 }]);
  const [split, setSplit] = useState(false);
  const [method, setMethod] = useState("pix");
  const [vals, setVals] = useState({});
  const [busy, setBusy] = useState(false);
  const [buscaProd, setBuscaProd] = useState("");

  const loadLists = () => {
    if (!unitId) return;
    api.get("/inventory", { params: { unit_id: unitId } })
      .then(r => setProducts((r.data || []).filter(p => Number(p.sale_price) > 0))).catch(() => {});
    api.get("/sales/sellers", { params: { unit_id: unitId } }).then(r => setSellers(r.data || [])).catch(() => {});
  };
  useEffect(() => { if (open) loadLists(); /* eslint-disable-next-line */ }, [open, unitId]);

  useEffect(() => {
    const d = cpf.replace(/\D/g, "");
    if (d.length !== 11) { setInfo(null); return; }
    api.get("/clients/lookup", { params: { cpf: d } }).then(r => {
      setInfo(r.data);
      if (r.data?.found) { setName(r.data.name || ""); setPhone(r.data.phone || ""); }
    }).catch(() => setInfo(null));
  }, [cpf]);

  const planOk = !!(info?.found && info?.plan?.status === "regular");
  const disc = planOk ? PLAN_DISC : 0;
  const prod = (id) => products.find(p => p.id === id);
  const subtotal = rows.reduce((t, r) => t + (prod(r.item_id) ? Number(prod(r.item_id).sale_price) * (Number(r.qty) || 0) : 0), 0);
  const total = Math.round(rows.reduce((t, r) => t + (prod(r.item_id) ? Math.round(Number(prod(r.item_id).sale_price) * (Number(r.qty) || 0) * (1 - disc) * 100) / 100 : 0), 0) * 100) / 100;
  const soma = Math.round(METHODS.reduce((t, m) => t + num(vals[m.k]), 0) * 100) / 100;
  const falta = Math.round((total - soma) * 100) / 100;
  const setRow = (i, patch) => setRows(rs => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  const reset = () => {
    setCpf(""); setName(""); setPhone(""); setInfo(null); setSeller(""); setRows([{ item_id: "", qty: 1 }]);
    setSplit(false); setMethod("pix"); setVals({});
  };

  const submit = async (e) => {
    e.preventDefault();
    const items = rows.filter(r => r.item_id && Number(r.qty) > 0).map(r => ({ item_id: r.item_id, quantity: Number(r.qty) }));
    if (!items.length) { toast.error("Escolha pelo menos um produto"); return; }
    if (!seller) { toast.error("Escolha quem está vendendo"); return; }
    const body = { unit_id: unitId, items, seller, cpf: cpf.replace(/\D/g, "") || null, client_name: name || null, phone: phone || null };
    let pagto;
    if (split) {
      const payments = METHODS.filter(m => num(vals[m.k]) > 0).map(m => ({ method: m.k, amount: num(vals[m.k]) }));
      if (payments.length < 2) { toast.error("Informe o valor em pelo menos duas formas de pagamento"); return; }
      if (Math.abs(falta) > 0.009) { toast.error(`A soma precisa dar ${BRL(total)}`); return; }
      body.payments = payments;
      pagto = payments.map(p => `${BRL(p.amount)} em ${METHODS.find(m => m.k === p.method).l}`).join(" + ");
    } else {
      body.method = method;
      pagto = `${BRL(total)} em ${METHODS.find(m => m.k === method).l}`;
    }
    const vend = sellers.find(s => s.key === seller);
    if (!window.confirm(`Confirmar a venda de ${pagto}${planOk ? " (com 5% do plano)" : ""}, vendida por ${vend?.name}?`)) return;
    setBusy(true);
    try {
      const { data } = await api.post("/sales/avulsa", body);
      toast.success(`Venda registrada: ${BRL(data.total)} no caixa`);
      reset(); loadLists();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setBusy(false); }
  };

  const tab = (on) => `flex-1 py-2 rounded-full text-xs border ${on ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`;

  return (
    <div className="border border-brand/30 bg-[#1D1F23] p-5 mb-6" data-testid="product-sale">
      <button type="button" onClick={() => setOpen(o => !o)} className="w-full label-eyebrow flex items-center justify-between text-brand">
        <span className="flex items-center gap-2"><ShoppingBag size={14} /> Venda de produto (balcão)</span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {open && (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <div className="grid md:grid-cols-4 gap-3">
            <div>
              <input value={cpf} onChange={e => setCpf(maskCPF(e.target.value))} placeholder="CPF (opcional)" inputMode="numeric"
                data-testid="sale-cpf" className="input-dark w-full px-3 py-3 rounded" />
              {info?.found === false && <div className="text-[11px] text-neutral-500 mt-1">CPF sem cadastro: venda sem desconto de plano.</div>}
            </div>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Nome do cliente (opcional)" className="input-dark w-full px-3 py-3 rounded" />
            <input value={phone} onChange={e => setPhone(maskPhone(e.target.value))} placeholder="Telefone (opcional)" className="input-dark w-full px-3 py-3 rounded" />
            <select value={seller} onChange={e => setSeller(e.target.value)} data-testid="sale-seller" className="input-dark w-full px-3 py-3 rounded">
              <option value="">Quem está vendendo…</option>
              {sellers.map(s => <option key={s.key} value={s.key}>{s.name} ({s.kind})</option>)}
            </select>
          </div>
          {planOk && <div className="text-xs text-emerald-400">Cliente do plano {info.plan.plan_name} em dia: 5% de desconto nos produtos.</div>}
          {info?.found && info?.plan && !planOk && <div className="text-xs text-amber-300">Cliente com o plano em atraso: sem desconto nos produtos.</div>}
          <div className="space-y-2">
            <input value={buscaProd} onChange={e => setBuscaProd(e.target.value)} placeholder="Pesquisar produto…" data-testid="sale-search"
              className="input-dark w-full px-3 py-2.5 rounded text-sm" />
            {rows.map((r, i) => {
              const p = prod(r.item_id);
              return (
                <div key={i} className="flex gap-2 items-center">
                  <select value={r.item_id} onChange={e => setRow(i, { item_id: e.target.value })} data-testid={`sale-item-${i}`}
                    className="input-dark flex-1 px-3 py-3 rounded">
                    <option value="">Produto…</option>
                    {products.filter(pp => pp.id === r.item_id || combina(pp.name, buscaProd)).map(pp => (
                      <option key={pp.id} value={pp.id} disabled={!(pp.quantity > 0)}>
                        {pp.name} · {BRL(pp.sale_price)} · estoque {pp.quantity}
                      </option>
                    ))}
                  </select>
                  <input type="number" min="1" max={p ? p.quantity : undefined} value={r.qty} onChange={e => setRow(i, { qty: e.target.value })}
                    className="input-dark w-20 px-3 py-3 rounded text-center" />
                  {rows.length > 1 && (
                    <button type="button" onClick={() => setRows(rs => rs.filter((_, k) => k !== i))} className="text-red-300 hover:text-red-200 p-2"><Trash2 size={16} /></button>
                  )}
                </div>
              );
            })}
            <button type="button" onClick={() => setRows(rs => [...rs, { item_id: "", qty: 1 }])}
              className="px-4 py-2 rounded-full text-xs border border-white/10 text-neutral-300 inline-flex items-center gap-2">
              <Plus size={14} /> Adicionar produto
            </button>
          </div>
          <div className="border-t border-white/5 pt-3 space-y-1 text-sm">
            {disc > 0 && <div className="flex justify-between text-xs text-neutral-400"><span>Subtotal</span><span>{BRL(subtotal)}</span></div>}
            {disc > 0 && <div className="flex justify-between text-xs text-emerald-400"><span>Desconto do plano (5%)</span><span>- {BRL(subtotal - total)}</span></div>}
            <div className="flex justify-between font-display text-lg"><span>Total</span><span className="text-brand">{BRL(total)}</span></div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setSplit(false)} className={tab(!split)}>Uma forma</button>
            <button type="button" onClick={() => setSplit(true)} className={tab(split)}>Duas formas</button>
          </div>
          {!split && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {METHODS.map(m => (
                <button type="button" key={m.k} onClick={() => setMethod(m.k)}
                  className={`py-2.5 rounded border text-sm ${method === m.k ? "border-brand text-brand bg-brand/10" : "border-white/10 text-neutral-300"}`}>{m.l}</button>
              ))}
            </div>
          )}
          {split && (
            <div className="grid md:grid-cols-2 gap-2">
              {METHODS.map(m => (
                <label key={m.k} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-neutral-300">{m.l}</span>
                  <input value={vals[m.k] || ""} onChange={e => setVals(v => ({ ...v, [m.k]: e.target.value }))} inputMode="decimal"
                    placeholder="0,00" className="input-dark w-28 px-3 py-2 rounded text-right" />
                </label>
              ))}
              <div className={`md:col-span-2 flex justify-between text-sm ${Math.abs(falta) <= 0.009 ? "text-emerald-400" : "text-amber-300"}`}>
                <span>{Math.abs(falta) <= 0.009 ? "Valores conferem" : falta > 0 ? "Falta" : "Sobra"}</span>
                <strong>{BRL(Math.abs(falta) <= 0.009 ? soma : Math.abs(falta))}</strong>
              </div>
            </div>
          )}
          <button disabled={busy || total <= 0} data-testid="sale-submit"
            className="btn-gold w-full py-3 rounded-full text-sm disabled:opacity-50">
            {busy ? "Registrando…" : `Registrar venda ${total > 0 ? BRL(total) : ""}`}
          </button>
          <div className="text-[11px] text-neutral-500">
            A venda sai do estoque desta unidade, entra no Caixa do Dia e a comissão vai para quem vendeu. Com CPF de cliente de plano em dia, o desconto de 5% entra sozinho.
          </div>
        </form>
      )}
    </div>
  );
}
