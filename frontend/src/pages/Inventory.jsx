import React, { useEffect, useRef, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { useAuth } from "../contexts/AuthContext";
import ImportProducts from "../components/ImportProducts";
import { Plus, Trash2, Minus, AlertTriangle, ShoppingBag, X, Pencil, Package, MapPin, Calculator, ShoppingCart, Wrench, Search, ScanBarcode, ImagePlus, ClipboardPaste, Camera } from "lucide-react";
import { lockedUnit } from "../lib/units";

const CATS = [
  { id: "uso", label: "Uso interno" },
  { id: "revenda", label: "Revenda" },
  { id: "geral", label: "Geral" },
];
const BRL = (v) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
// Pistola de código de barras: busca no estoque e, se não tiver, na internet (nome, marca, descrição e foto)
async function lookupBarcode(code, unitId) {
  const { data } = await api.get(`/inventory/barcode/${encodeURIComponent(code)}`, { params: unitId ? { unit_id: unitId } : {} });
  return data;
}
function prefillFromWeb(o) {
  if (!o) return {};
  const brand = (o.brand || "").trim();
  const name = brand && !o.name.toLowerCase().includes(brand.toLowerCase()) ? `${o.name} - ${brand}` : o.name;
  return { name, description: o.description || (brand ? `Marca: ${brand}` : ""), photo: o.photo || "" };
}

// Foto do produto: reduz no aparelho (máx. 640px, JPEG) para ficar leve; fundo branco para PNG transparente
function lerImagem(file, max = 640) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type || "")) { reject(new Error("Isso não é uma imagem")); return; }
    const rd = new FileReader();
    rd.onerror = () => reject(new Error("Não foi possível ler a imagem"));
    rd.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Formato de imagem não suportado"));
      img.onload = () => {
        const sc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * sc)); c.height = Math.max(1, Math.round(img.height * sc));
        const g = c.getContext("2d");
        g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.82));
      };
      img.src = rd.result;
    };
    rd.readAsDataURL(file);
  });
}
const imagemDoClipboard = (dt) => {
  for (const it of Array.from(dt?.items || [])) if (it.kind === "file" && /^image\//.test(it.type)) return it.getAsFile();
  return Array.from(dt?.files || []).find(f => /^image\//.test(f.type)) || null;
};

function FotoProduto({ value, onChange }) {
  const [over, setOver] = useState(false);
  const [link, setLink] = useState(value && value.startsWith("https://") ? value : "");
  const usar = async (file) => {
    try { onChange(await lerImagem(file)); toast.success("Foto adicionada"); }
    catch (e) { toast.error(e.message); }
  };
  // print copiado (Ctrl+V / colar) em qualquer lugar do cadastro
  useEffect(() => {
    const onPaste = (e) => {
      const file = imagemDoClipboard(e.clipboardData);
      if (file) { e.preventDefault(); usar(file); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line
  }, []);
  const colar = async () => {
    try {
      if (!navigator.clipboard?.read) throw new Error();
      for (const item of await navigator.clipboard.read()) {
        const tipo = item.types.find(t => t.startsWith("image/"));
        if (tipo) { const blob = await item.getType(tipo); await usar(new File([blob], "print", { type: tipo })); return; }
      }
      toast.message("Nenhuma imagem copiada. Tire o print (ou copie a imagem do site) e clique de novo.");
    } catch {
      toast.message("Copie a imagem e aperte Ctrl+V (no celular: segure e Colar) aqui no cadastro.");
    }
  };
  return (
    <div className="text-xs text-neutral-400">
      <div className="mb-1">Foto do produto</div>
      <div className="flex gap-3 items-start">
        <div onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); const f = imagemDoClipboard(e.dataTransfer); if (f) usar(f); }}
          className={`w-28 h-28 shrink-0 rounded border flex items-center justify-center overflow-hidden bg-black/30 ${over ? "border-brand" : "border-white/10"}`}
          data-testid="inv-photo-preview">
          {value ? <img src={value} alt="" className="w-full h-full object-contain bg-white" onError={e => { e.currentTarget.style.opacity = 0.2; }} />
            : <span className="text-[10px] text-neutral-500 text-center px-2">Sem foto<br/>(solte a imagem aqui)</span>}
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap gap-2">
            <label className="cursor-pointer inline-flex items-center gap-1 px-3 py-1.5 rounded border border-brand/40 text-brand">
              <ImagePlus size={13} /> Galeria
              <input type="file" accept="image/*" className="hidden" data-testid="inv-photo-file"
                onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) usar(f); }} />
            </label>
            <label className="cursor-pointer inline-flex items-center gap-1 px-3 py-1.5 rounded border border-white/15 text-neutral-300 sm:hidden">
              <Camera size={13} /> Câmera
              <input type="file" accept="image/*" capture="environment" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) usar(f); }} />
            </label>
            <button type="button" onClick={colar} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-white/15 text-neutral-300" data-testid="inv-photo-paste">
              <ClipboardPaste size={13} /> Colar print
            </button>
            {value && <button type="button" onClick={() => { onChange(""); setLink(""); }} className="px-3 py-1.5 text-neutral-500 hover:text-red-400">Remover</button>}
          </div>
          <input value={link} onChange={e => { setLink(e.target.value); onChange(e.target.value.trim()); }} placeholder="ou cole o link da imagem (https://…)"
            className="input-dark w-full px-3 py-2 rounded text-sm" data-testid="inv-photo" />
          <div className="text-[11px] text-neutral-500">Dica: tire um print do produto no site (ou copie a imagem) e aperte Ctrl+V aqui. A foto é reduzida sozinha.</div>
        </div>
      </div>
    </div>
  );
}

const PAY = [["pix", "Pix maquininha"], ["credito", "Crédito maquininha"], ["debito", "Débito maquininha"], ["dinheiro", "Dinheiro"]];

// Estoque por unidade. Barbeiro: só a unidade dele e só dá baixa (sem valores).
// Recepção: só a unidade dela; cadastra, edita, dá entrada/baixa e vende. Master: todas.
export default function Inventory() {
  const { user } = useAuth();
  const role = user?.role;
  const isMaster = role === "master" || role === "admin";
  const isBarber = role === "barbeiro";
  const canEdit = isMaster || role === "recepcionista";
  const [units, setUnits] = useState([]);
  const [unit, setUnit] = useState(lockedUnit(user) || "");
  const [items, setItems] = useState([]);
  const [barbers, setBarbers] = useState([]);
  const [editing, setEditing] = useState(null); // {} = novo, item = editar
  const [selling, setSelling] = useState(null);
  const [aba, setAba] = useState("venda"); // venda | uso
  const [busca, setBusca] = useState("");
  const [editQty, setEditQty] = useState(null);   // { id, value }
  const norm = (t) => (t || "").toString().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const visiveis = items.filter(it => (it.category === "uso") === (aba === "uso"))
    .filter(it => !busca.trim() || norm(`${it.name} ${it.description || ""} ${it.barcode || ""}`).includes(norm(busca.trim())));
  const [scan, setScan] = useState("");
  const [zoom, setZoom] = useState(null);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    api.get("/units").then(r => {
      setUnits(r.data);
      if (isMaster && !unit && r.data[0]) setUnit(r.data[0].id);
    }).catch(() => {});
    if (canEdit) api.get("/barbers").then(r => setBarbers(r.data)).catch(() => {});
    // eslint-disable-next-line
  }, []);

  const load = async () => {
    try {
      const { data } = await api.get("/inventory", { params: isMaster && unit ? { unit_id: unit } : {} });
      setItems(data);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  useEffect(() => { if (!isMaster || unit) load(); /* eslint-disable-next-line */ }, [unit]);

  const myUnit = unit || user?.unit_id;
  const unitName = units.find(u => u.id === myUnit)?.name;

  const adjust = async (it, delta) => {
    const reason = delta < 0 ? (isBarber ? "uso/venda no atendimento" : "baixa") : "entrada";
    try { await api.patch(`/inventory/${it.id}`, { delta, reason, unit_id: isMaster ? unit : undefined }); load(); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };
  const salvarQtd = async (it) => {
    const n = parseInt(editQty?.value, 10);
    if (Number.isNaN(n) || n < 0) { toast.error("Digite uma quantidade de 0 para cima"); return; }
    if (n === it.quantity) { setEditQty(null); return; }
    try {
      await api.post(`/inventory/${it.id}/set`, { quantity: n, unit_id: isMaster ? unit : undefined });
      toast.success(`${it.name}: estoque ajustado para ${n}`);
      setEditQty(null); load();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };
  const onScan = async (raw) => {
    const code = String(raw || "").replace(/\D/g, "");
    if (code.length < 6) { toast.error("Código de barras inválido"); return; }
    setScanning(true); setScan("");
    try {
      const r = await lookupBarcode(code, isMaster ? unit : undefined);
      if (r.local) {
        const it = r.local;
        setAba(it.category === "uso" ? "uso" : "venda"); setBusca(code);
        if (isBarber) {
          if (it.quantity > 0 && window.confirm(`${it.name} (estoque ${it.quantity}). Dar baixa de 1 unidade?`)) await adjust(it, -1);
        } else if (window.confirm(`${it.name} já está cadastrado (estoque ${it.quantity}${unitName ? ` em ${unitName}` : ""}). Dar entrada de 1 unidade?`)) {
          await adjust(it, +1); toast.success(`${it.name}: +1 no estoque`);
        }
        return;
      }
      if (!canEdit) { toast.error("Produto não cadastrado no estoque"); return; }
      setEditing({ category: aba === "uso" ? "uso" : "revenda", barcode: code, ...prefillFromWeb(r.online) });
      if (r.online) toast.success(`Dados encontrados (${r.online.source}). Confira e complete preço e quantidade.`);
      else toast.message("Não achei este código na internet. Preencha os dados do produto.");
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setScanning(false); }
  };
  // a pistola "digita" muito rápido e termina com Enter: funciona mesmo sem clicar no campo
  const buf = useRef({ t: 0, s: "" });
  const scanRef = useRef(onScan); scanRef.current = onScan;
  const modalOpen = !!(editing || selling);
  useEffect(() => {
    if (modalOpen) return undefined;
    const onKey = (e) => {
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.ctrlKey || e.metaKey || e.altKey) return;
      const now = Date.now(); const b = buf.current;
      if (now - b.t > 60) b.s = "";
      b.t = now;
      if (e.key === "Enter") { if (b.s.length >= 6) { e.preventDefault(); scanRef.current(b.s); } b.s = ""; return; }
      if (/^\d$/.test(e.key)) b.s += e.key;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen]);
  const del = async (it) => {
    if (!window.confirm(`Excluir ${it.name} do estoque de TODAS as unidades?`)) return;
    try { await api.delete(`/inventory/${it.id}`); load(); } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  return (
    <div data-testid="admin-inventory" className="space-y-6">
      <div className="inline-flex p-1.5 rounded-2xl bg-[#17181B] border border-white/[0.06] gap-1" data-testid="inv-tabs">
        {[["venda", "Produtos Venda", ShoppingCart], ["uso", "Produtos Uso", Wrench]].map(([k, l, I]) => (
          <button key={k} onClick={() => setAba(k)} data-testid={`inv-tab-${k}`}
            className={`px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors ${aba === k ? "bg-brand text-black shadow" : "text-neutral-400 hover:text-white"}`}>
            <I size={16} /> {l}
            <span className={`text-[11px] px-2 py-0.5 rounded-full ${aba === k ? "bg-black/15" : "bg-white/10"}`}>{items.filter(it => (it.category === "uso") === (k === "uso")).length}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-neutral-300">
          <MapPin size={14} className="text-brand" />
          {isMaster ? (
            <select value={unit} onChange={e => setUnit(e.target.value)} className="input-dark px-3 py-2 rounded text-sm" data-testid="inv-unit">
              {units.map(u => <option key={u.id} value={u.id}>Estoque · {u.name}</option>)}
            </select>
          ) : <span>Estoque da unidade <strong>{unitName || "-"}</strong></span>}
        </div>
        {canEdit && (
          <div className="flex gap-2 flex-wrap">
            <ImportProducts unit={unit} unitName={isMaster ? (units.find(u => u.id === unit)?.name) : unitName} isMaster={isMaster} onDone={load} />
            <button onClick={() => setEditing({ category: aba === "uso" ? "uso" : "revenda" })} data-testid="inv-new" className="btn-gold px-5 py-2 rounded-full text-sm inline-flex items-center gap-2">
              <Plus size={14} /> Novo produto
            </button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
      <form onSubmit={e => { e.preventDefault(); onScan(scan); }} className="relative w-full max-w-xs" data-testid="inv-scan-form">
        <ScanBarcode size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand" />
        <input value={scan} onChange={e => setScan(e.target.value)} inputMode="numeric" disabled={scanning}
          placeholder={scanning ? "Buscando…" : "Bipe o código de barras"} data-testid="inv-scan"
          className="input-dark w-full pl-9 pr-3 py-2.5 rounded text-sm border border-brand/30" />
      </form>
      <div className="relative max-w-md flex-1 min-w-[220px]">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Pesquisar produto…" data-testid="inv-search"
          className="input-dark w-full pl-9 pr-3 py-2.5 rounded text-sm" />
      </div>
      </div>
      <div className="text-xs text-neutral-500">Pistola: bipe o produto em qualquer momento nesta tela. Já cadastrado: {isBarber ? "dá baixa de 1" : "dá entrada de 1"}. Novo: o cadastro abre preenchido com os dados da internet.</div>
      {canEdit && <div className="text-xs text-neutral-500">Toque no número do estoque para digitar a quantidade exata (pode zerar).</div>}
      {isBarber && <div className="text-xs text-neutral-500">Use o botão − para dar baixa no que você usou ou vendeu. Entradas são feitas pela recepção.</div>}

      <div className="grid md:grid-cols-2 gap-3">
        {visiveis.map(it => {
          const low = it.quantity <= it.min_qty;
          return (
            <div key={it.id} data-testid={`inv-${it.id}`} className={`border p-4 flex items-center gap-4 ${low ? "border-red-500/40 bg-red-500/5" : "border-white/5 bg-[#1D1F23]"}`}>
              {it.photo ? <button type="button" onClick={() => setZoom(it)} title="Ver foto" className="shrink-0">
                  <img src={it.photo} alt="" className="w-16 h-16 object-cover rounded bg-black/30 hover:ring-1 hover:ring-brand" onError={e => { e.currentTarget.style.display = "none"; }} /></button>
                : <div className="w-16 h-16 rounded border border-white/10 flex items-center justify-center text-neutral-600"><Package size={22} /></div>}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display text-lg">{it.name}</span>
                  <span className="text-[9px] text-neutral-500">{CATS.find(c => c.id === it.category)?.label || it.category}</span>
                  {low && <span className="text-[9px] text-red-400 flex items-center gap-1"><AlertTriangle size={10} /> Baixo</span>}
                </div>
                {it.description && <div className="text-xs text-neutral-400 mt-1 leading-relaxed">{it.description}</div>}
                {it.barcode && <div className="text-[11px] text-neutral-500 mt-0.5 inline-flex items-center gap-1"><ScanBarcode size={11} /> {it.barcode}</div>}
                <div className="text-xs text-neutral-500 mt-1">
                  Mínimo {it.min_qty}
                  {!isBarber && (it.category === "uso" ? <> · Custo {BRL(it.unit_cost)}</> : <> · Venda {BRL(it.sale_price)} · Custo {BRL(it.unit_cost)} · Comissão {Number(it.commission_pct ?? 10).toFixed(0)}%</>)}
                  {!isBarber && Number(it.sale_price) > 0 && (() => { const r = calcProfit(it.unit_cost, it.sale_price, it.commission_pct ?? 10, 0);
                    return <span className={r.lucro >= 0 ? "text-emerald-400" : "text-red-400"}> · Lucro {BRL(r.lucro)} ({pctBR(r.margem)} da venda)</span>; })()}
                  {isMaster && <> · Total nas unidades: {it.total}</>}
                </div>
                {canEdit && (
                  <div className="flex gap-3 mt-2 text-xs">
                    <button onClick={() => setEditing(it)} className="text-neutral-400 hover:text-brand inline-flex items-center gap-1"><Pencil size={12} /> Editar</button>
                    {it.sale_price > 0 && <button onClick={() => setSelling(it)} disabled={it.quantity <= 0} className="text-neutral-400 hover:text-brand inline-flex items-center gap-1 disabled:opacity-30"><ShoppingBag size={12} /> Vender</button>}
                    {isMaster && <button onClick={() => del(it)} className="text-neutral-500 hover:text-red-400 inline-flex items-center gap-1"><Trash2 size={12} /> Excluir</button>}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button data-testid={`inv-dec-${it.id}`} onClick={() => adjust(it, -1)} disabled={it.quantity <= 0}
                  className="w-9 h-9 border border-white/10 hover:border-brand/60 flex items-center justify-center text-neutral-400 hover:text-brand disabled:opacity-30"><Minus size={14} /></button>
                {canEdit && editQty?.id === it.id ? (
                  <input type="number" min="0" autoFocus value={editQty.value} data-testid={`inv-qty-input-${it.id}`}
                    onChange={e => setEditQty({ id: it.id, value: e.target.value })}
                    onKeyDown={e => { if (e.key === "Enter") salvarQtd(it); if (e.key === "Escape") setEditQty(null); }}
                    onBlur={() => salvarQtd(it)}
                    className="input-dark w-16 px-2 py-1.5 rounded text-center font-display text-2xl" />
                ) : (
                  <button type="button" disabled={!canEdit} onClick={() => setEditQty({ id: it.id, value: String(it.quantity) })}
                    title={canEdit ? "Digitar a quantidade" : undefined}
                    className={`font-display text-3xl w-12 text-center ${canEdit ? "hover:underline cursor-text" : "cursor-default"} ${low ? "text-red-400" : "text-brand"}`} data-testid={`inv-qty-${it.id}`}>{it.quantity}</button>
                )}
                {!isBarber && (
                  <button data-testid={`inv-inc-${it.id}`} onClick={() => adjust(it, +1)}
                    className="w-9 h-9 border border-white/10 hover:border-brand/60 flex items-center justify-center text-neutral-400 hover:text-brand"><Plus size={14} /></button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {visiveis.length === 0 && <div className="border border-white/5 bg-[#1D1F23] p-10 text-center text-neutral-500">{busca.trim() ? "Nenhum produto encontrado." : "Nenhum produto cadastrado."}</div>}

      {zoom && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4" onClick={() => setZoom(null)} data-testid="inv-photo-zoom">
          <div className="max-w-xl w-full" onClick={e => e.stopPropagation()}>
            <img src={zoom.photo} alt={zoom.name} className="w-full max-h-[75vh] object-contain bg-white rounded" />
            <div className="flex items-center justify-between mt-3">
              <div className="font-display text-xl">{zoom.name}</div>
              <button onClick={() => setZoom(null)} className="text-neutral-400 hover:text-white"><X size={20} /></button>
            </div>
          </div>
        </div>
      )}
      {editing && <ProductModal item={editing} unit={myUnit} unitName={unitName} isMaster={isMaster}
        onClose={() => setEditing(null)} onDone={() => { setEditing(null); load(); }} />}
      {selling && <SellModal item={selling} unit={isMaster ? unit : undefined} barbers={barbers.filter(b => !myUnit || b.unit_id === myUnit)}
        onClose={() => setSelling(null)} onDone={() => { setSelling(null); load(); }} />}
    </div>
  );
}

function ProductModal({ item, unit, unitName, isMaster, onClose, onDone }) {
  const isNew = !item.id;
  const [f, setF] = useState({
    name: item.name || "", description: item.description || "", category: item.category || "revenda", min_qty: item.min_qty ?? 5,
    unit_cost: item.unit_cost ?? 0, sale_price: item.sale_price ?? 0, commission_pct: item.commission_pct ?? 10,
    photo: item.photo || "", quantity: 0, barcode: item.barcode || "",
  });
  const [looking, setLooking] = useState(false);
  const buscarCodigo = async () => {
    const code = f.barcode.replace(/\D/g, "");
    if (code.length < 6) { toast.error("Bipe ou digite o código de barras"); return; }
    setLooking(true);
    try {
      const r = await lookupBarcode(code, unit);
      if (r.local && r.local.id !== item.id) { toast.error(`Este código já está no produto ${r.local.name}`); return; }
      const web = prefillFromWeb(r.online);
      if (!r.online) { toast.message("Não achei este código na internet. Preencha à mão."); setF(x => ({ ...x, barcode: code })); return; }
      setF(x => ({ ...x, barcode: code, name: x.name || web.name, description: x.description || web.description, photo: x.photo || web.photo }));
      toast.success(`Dados encontrados (${r.online.source})`);
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setLooking(false); }
  };
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    const body = { name: f.name, description: f.description.trim(), category: f.category, min_qty: Number(f.min_qty), unit_cost: Number(f.unit_cost),
      sale_price: Number(f.sale_price), commission_pct: Number(f.commission_pct), photo: f.photo.trim(), barcode: f.barcode.replace(/\D/g, "") };
    try {
      if (isNew) await api.post("/inventory", { ...body, quantity: Number(f.quantity), unit_id: isMaster ? unit : undefined, photo: body.photo || null });
      else await api.put(`/inventory/${item.id}`, body);
      toast.success(isNew ? "Produto cadastrado" : "Produto atualizado"); onDone();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  const inp = "input-dark w-full px-3 py-2 rounded mt-1";
  return (
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} className="w-full max-w-lg border border-white/10 bg-[#141518] p-6 space-y-4 my-8" data-testid="product-form">
        <div className="flex items-center justify-between">
          <div className="font-display text-2xl">{isNew ? "Novo produto" : `Editar ${item.name}`}</div>
          <button type="button" onClick={onClose} className="text-neutral-400"><X /></button>
        </div>
        <label className="text-xs text-neutral-400 block">Código de barras (bipe com a pistola)
          <div className="flex gap-2">
            <input value={f.barcode} onChange={set("barcode")} inputMode="numeric" placeholder="Bipe aqui ou digite" className={inp}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); buscarCodigo(); } }} data-testid="inv-barcode" />
            <button type="button" onClick={buscarCodigo} disabled={looking} className="mt-1 px-3 rounded border border-brand/40 text-brand text-xs whitespace-nowrap inline-flex items-center gap-1 disabled:opacity-50">
              <ScanBarcode size={13} /> {looking ? "Buscando…" : "Buscar dados"}</button>
          </div>
        </label>
        <label className="text-xs text-neutral-400 block">Nome
          <input required value={f.name} onChange={set("name")} className={inp} data-testid="inv-name" />
        </label>
        <label className="text-xs text-neutral-400 block">Descrição
          <textarea value={f.description} onChange={set("description")} rows={2} placeholder="Para que serve, tamanho, fragrância…" className={inp} data-testid="inv-desc" />
        </label>
        <FotoProduto value={f.photo} onChange={v => setF(x => ({ ...x, photo: v }))} />
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-neutral-400">Categoria
            <select value={f.category} onChange={set("category")} className={inp}>
              {CATS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          <label className="text-xs text-neutral-400">Estoque mínimo
            <input type="number" min="0" value={f.min_qty} onChange={set("min_qty")} className={inp} />
          </label>
          <label className="text-xs text-neutral-400">Custo (R$)
            <input type="number" step="0.01" min="0" value={f.unit_cost} onChange={set("unit_cost")} className={inp} />
          </label>
          <label className="text-xs text-neutral-400">Venda (R$)
            <input type="number" step="0.01" min="0" value={f.sale_price} onChange={set("sale_price")} className={inp} />
          </label>
          <label className="text-xs text-neutral-400">Comissão do barbeiro (%)
            <input type="number" step="0.1" min="0" max="100" value={f.commission_pct} onChange={set("commission_pct")} className={inp} />
          </label>
          {isNew && (
            <label className="text-xs text-neutral-400">Quantidade inicial {unitName ? `(${unitName})` : ""}
              <input type="number" min="0" value={f.quantity} onChange={set("quantity")} className={inp} />
            </label>
          )}
        </div>
        {f.category !== "uso" && <ProfitCalc cost={f.unit_cost} price={f.sale_price} commission={f.commission_pct}
          onUsePrice={(v) => setF({ ...f, sale_price: v })} />}
        {!isNew && <div className="text-xs text-neutral-500">A quantidade de cada unidade muda pelos botões + e − na lista.</div>}
        <button disabled={busy} className="btn-gold w-full py-3 rounded-full text-sm">{isNew ? "Cadastrar" : "Salvar"}</button>
      </form>
    </div>
  );
}

function SellModal({ item, unit, barbers, onClose, onDone }) {
  const [f, setF] = useState({ quantity: 1, barber_id: "", method: "pix", subscriber_discount: false });
  const [busy, setBusy] = useState(false);
  const total = Number(item.sale_price || 0) * Number(f.quantity || 0) * (f.subscriber_discount ? 0.95 : 1);
  const pct = Number(item.commission_pct ?? 10);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await api.post(`/inventory/${item.id}/sell`, { ...f, quantity: Number(f.quantity), barber_id: f.barber_id || null, unit_id: unit });
      toast.success("Venda registrada e lançada no caixa"); onDone();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} className="w-full max-w-md border border-white/10 bg-[#141518] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="font-display text-2xl">Vender {item.name}</div>
          <button type="button" onClick={onClose} className="text-neutral-400"><X /></button>
        </div>
        <label className="text-xs text-neutral-400 block">Quantidade (nesta unidade: {item.quantity})
          <input type="number" min="1" max={item.quantity} value={f.quantity} onChange={e => setF({ ...f, quantity: e.target.value })} className="input-dark w-full px-3 py-2 rounded mt-1" />
        </label>
        <label className="text-xs text-neutral-400 block">Quem vendeu (recebe {pct.toFixed(0)}% de comissão)
          <select value={f.barber_id} onChange={e => setF({ ...f, barber_id: e.target.value })} className="input-dark w-full px-3 py-2 rounded mt-1">
            <option value="">Eu mesmo (recepção)</option>
            {barbers.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-neutral-400 block">Forma de pagamento
          <select value={f.method} onChange={e => setF({ ...f, method: e.target.value })} className="input-dark w-full px-3 py-2 rounded mt-1">
            {PAY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-neutral-300">
          <input type="checkbox" checked={f.subscriber_discount} onChange={e => setF({ ...f, subscriber_discount: e.target.checked })} />
          Cliente de plano (5% de desconto)
        </label>
        <div className="text-sm text-neutral-400 border-t border-white/5 pt-3">
          Total <span className="text-brand font-display text-xl">{BRL(total)}</span>
          {f.barber_id && <> · comissão {BRL(total * pct / 100)}</>}
        </div>
        <button disabled={busy} className="btn-gold w-full py-3 rounded-full text-sm">Registrar venda</button>
      </form>
    </div>
  );
}

// ---------------- Calculadora de porcentagem e lucro ----------------
const num = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const pctBR = (v) => (Number.isFinite(v) ? `${v.toFixed(1).replace(".", ",")}%` : "-");

// Lucro de 1 unidade: venda − custo − comissão do barbeiro − taxa da maquininha
export function calcProfit(cost, price, commissionPct, feePct, discountPct = 0) {
  const c = num(cost), p = num(price) * (1 - num(discountPct) / 100);
  const comissao = p * num(commissionPct) / 100;
  const taxa = p * num(feePct) / 100;
  const bruto = p - c;
  const lucro = p - c - comissao - taxa;
  return { preco: p, bruto, comissao, taxa, lucro,
           markup: c > 0 ? (bruto / c) * 100 : NaN,      // quanto % acima do custo
           margem: p > 0 ? (lucro / p) * 100 : NaN,      // quanto % da venda sobra no bolso
           retorno: c > 0 ? (lucro / c) * 100 : NaN };   // lucro líquido sobre o custo
}

function readFee() { try { return localStorage.getItem("inv_fee_pct") || "0"; } catch { return "0"; } }

function ProfitCalc({ cost, price, commission, onUsePrice }) {
  const [fee, setFee] = useState(readFee);
  const [target, setTarget] = useState("100");
  const [mode, setMode] = useState("custo"); // custo = lucro sobre o custo | venda = margem sobre a venda
  const setFeeSave = (v) => { setFee(v); try { localStorage.setItem("inv_fee_pct", v); } catch { /* ok */ } };
  const r = calcProfit(cost, price, commission, fee);
  const rs = calcProfit(cost, price, commission, fee, 5); // assinante (5% off)
  const c = num(cost), com = num(commission) / 100, tx = num(fee) / 100, t = num(target) / 100;
  const sobra = 1 - com - tx - (mode === "venda" ? t : 0);
  const sugerido = c > 0 && sobra > 0 ? (mode === "custo" ? c * (1 + t) / (1 - com - tx) : c / sobra) : NaN;
  const round = (v) => Math.ceil(v * 2) / 2; // arredonda para cima de 0,50 em 0,50
  const neg = r.lucro < 0;
  const inp = "input-dark w-full px-3 py-2 rounded mt-1";

  return (
    <div data-testid="profit-calc" className="border border-brand/30 bg-brand/5 p-4 space-y-4">
      <div className="flex items-center gap-2 text-brand text-xs"><Calculator size={14} /> Calculadora de lucro</div>

      {num(price) > 0 ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <span className="text-neutral-400">Venda</span><span className="text-right">{BRL(r.preco)}</span>
          <span className="text-neutral-400">− Custo</span><span className="text-right">{BRL(num(cost))}</span>
          <span className="text-neutral-400">− Comissão barbeiro ({pctBR(num(commission))})</span><span className="text-right">{BRL(r.comissao)}</span>
          {num(fee) > 0 && <><span className="text-neutral-400">− Taxa maquininha ({pctBR(num(fee))})</span><span className="text-right">{BRL(r.taxa)}</span></>}
          <span className="font-medium border-t border-white/10 pt-1">Lucro por unidade</span>
          <span data-testid="calc-lucro" className={`text-right font-display text-xl border-t border-white/10 pt-1 ${neg ? "text-red-400" : "text-emerald-400"}`}>{BRL(r.lucro)}</span>
          <div className="col-span-2 grid grid-cols-3 gap-2 mt-2 text-center">
            <div className="border border-white/10 p-2"><div className="text-xs text-neutral-500">Markup</div><div className="font-display text-lg">{pctBR(r.markup)}</div><div className="text-[10px] text-neutral-500">acima do custo</div></div>
            <div className="border border-white/10 p-2"><div className="text-xs text-neutral-500">Margem</div><div className={`font-display text-lg ${neg ? "text-red-400" : ""}`}>{pctBR(r.margem)}</div><div className="text-[10px] text-neutral-500">da venda fica</div></div>
            <div className="border border-white/10 p-2"><div className="text-xs text-neutral-500">Retorno</div><div className={`font-display text-lg ${neg ? "text-red-400" : ""}`}>{pctBR(r.retorno)}</div><div className="text-[10px] text-neutral-500">lucro sobre custo</div></div>
          </div>
          <div className="col-span-2 text-xs text-neutral-500 mt-1">Vendido para assinante (5% off): {BRL(rs.preco)} → lucro <span className={rs.lucro < 0 ? "text-red-400" : "text-emerald-400"}>{BRL(rs.lucro)}</span></div>
          {neg && <div className="col-span-2 text-xs text-red-400">Com esse preço a barbearia perde dinheiro em cada venda.</div>}
        </div>
      ) : <div className="text-xs text-neutral-500">Informe o custo e o preço de venda para ver o lucro.</div>}

      <div className="border-t border-white/10 pt-3 space-y-2">
        <div className="text-xs text-neutral-300">Quanto devo cobrar?</div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-neutral-400">Lucro desejado (%)
            <input type="number" step="1" min="0" value={target} onChange={e => setTarget(e.target.value)} className={inp} data-testid="calc-target" />
          </label>
          <label className="text-xs text-neutral-400">Taxa da maquininha (%)
            <input type="number" step="0.01" min="0" max="30" value={fee} onChange={e => setFeeSave(e.target.value)} className={inp} data-testid="calc-fee" />
          </label>
        </div>
        <div className="flex gap-2">
          {[["custo", "Sobre o custo"], ["venda", "Sobre a venda"]].map(([k, l]) => (
            <button type="button" key={k} onClick={() => setMode(k)}
              className={`flex-1 py-1.5 text-xs border ${mode === k ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>{l}</button>
          ))}
        </div>
        <div className="text-[11px] text-neutral-500">
          {mode === "custo" ? "Ex.: custo R$ 20 e 100% → sobra R$ 20 de lucro limpo por unidade, já descontando comissão e taxa."
            : "Ex.: 30% → de cada venda, 30% fica de lucro limpo, já descontando custo, comissão e taxa."}
        </div>
        {Number.isFinite(sugerido) ? (
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm">Preço sugerido: <strong className="text-brand font-display text-xl">{BRL(round(sugerido))}</strong>
              <span className="text-[11px] text-neutral-500"> (exato {BRL(sugerido)})</span></div>
            <button type="button" onClick={() => onUsePrice(round(sugerido).toFixed(2))} data-testid="calc-use"
              className="btn-ghost-gold px-3 py-1.5 rounded-full text-xs whitespace-nowrap">Usar este preço</button>
          </div>
        ) : <div className="text-xs text-neutral-500">{c > 0 ? "Comissão + taxa + lucro passam de 100% da venda: reduza algum deles." : "Informe o custo para calcular o preço sugerido."}</div>}
      </div>
    </div>
  );
}
