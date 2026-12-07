import React, { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Target, Plus, Pencil, Trash2, Users, User, MapPin, X } from "lucide-react";

// Metas personalizadas: o master cria (o que medir, de quem, em qual período e quanto);
// cada barbeiro e recepcionista acompanha as suas em "Minhas metas". Só números, nada de R$.
const hojeISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const dBR = (d) => { if (!d) return "-"; const [y, m, day] = d.split("-"); return `${day}/${m}`; };
const periodoTxt = (m) => m.ini === m.fim ? dBR(m.ini) : `${dBR(m.ini)} a ${dBR(m.fim)}`;
const BRL = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
// Comissão vem em R$; o resto é quantidade
const fmtV = (formato, v) => (formato === "brl" ? BRL(v) : Number(v || 0).toLocaleString("pt-BR"));
const ALVOS = [
  { k: "pessoa", l: "Uma pessoa", icon: User },
  { k: "barbeiros", l: "Todos os barbeiros", icon: Users },
  { k: "recepcionistas", l: "Todos os recepcionistas", icon: Users },
  { k: "unidade", l: "Equipe da unidade (coletiva)", icon: MapPin },
];
const VAZIA = { nome: "", indicador: "atendimentos", servico: "", periodo: "mes", alvo: "barbeiros", pessoa: "", unit_ids: [], quantidade: "" };

function Barra({ valor, meta }) {
  const pct = meta > 0 ? Math.min(100, Math.round((valor / meta) * 100)) : 0;
  const ok = meta > 0 && valor >= meta;
  return (
    <div className="h-2 rounded-full bg-white/5 overflow-hidden mt-1.5">
      <div className={`h-full rounded-full transition-all ${ok ? "bg-emerald-400" : "bg-brand"}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function Progresso({ valor, meta, sub, formato }) {
  const ok = meta > 0 && valor >= meta;
  return (
    <div>
      <div className="flex items-baseline gap-1">
        <span className={`font-display text-3xl tabular-nums ${ok ? "text-emerald-400" : "text-white"}`}>{fmtV(formato, valor)}</span>
        <span className="text-sm text-neutral-500 tabular-nums">/ {fmtV(formato, meta)}</span>
        {ok ? <span className="text-[11px] text-emerald-400 ml-2">Meta batida!</span>
          : <span className="text-[11px] text-neutral-500 ml-2">faltam {fmtV(formato, Math.max(meta - valor, 0))}</span>}
      </div>
      <Barra valor={valor} meta={meta} />
      {sub && <div className="text-[11px] text-neutral-500 mt-1">{sub}</div>}
    </div>
  );
}

// Barbeiro e recepcionista: só as metas dele (e o total da unidade nas coletivas)
export function MinhasMetas() {
  const [ref, setRef] = useState(hojeISO());
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    setErr("");
    api.get("/metas/minha", { params: { ref } }).then(r => setD(r.data))
      .catch(e => { setD(null); setErr(formatApiError(e.response?.data?.detail)); });
  }, [ref]);
  return (
    <div className="max-w-2xl space-y-4" data-testid="minhas-metas">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-brand"><Target size={16} /><span className="label-eyebrow">Minhas metas</span></div>
        <label className="text-xs text-neutral-400 flex items-center gap-2">Ver o dia
          <input type="date" value={ref} max={hojeISO()} onChange={e => e.target.value && setRef(e.target.value)} className="input-dark px-3 py-1.5 rounded text-sm" />
        </label>
      </div>
      {err && <div className="text-sm text-red-300 border border-red-500/30 p-4">{err}</div>}
      {d && d.metas.length === 0 && <div className="border border-white/5 bg-[#1D1F23] p-8 text-center text-neutral-500 text-sm">Nenhuma meta para você ainda. As metas são criadas pelo master.</div>}
      <div className="grid sm:grid-cols-2 gap-3">
        {d?.metas.map(m => (
          <div key={m.id} className="border border-white/5 bg-[#1D1F23] p-4" data-testid={`minha-meta-${m.id}`}>
            <div className="text-sm font-medium">{m.titulo}</div>
            <div className="text-[11px] text-neutral-500 mb-3">{d.periodos[m.periodo]} · {periodoTxt(m)}{m.coletiva ? ` · meta coletiva${m.unit_name ? ` de ${m.unit_name}` : ""}` : ""}</div>
            <Progresso formato={m.formato} valor={m.valor} meta={m.quantidade} sub={m.coletiva ? `Você contribuiu com ${fmtV(m.formato, m.meu)} · ${m.participantes} pessoa(s) na meta` : m.ajuda} />
          </div>
        ))}
      </div>
      <div className="text-xs text-neutral-500">Atendimento conta quando a comanda é finalizada. Ficha conta quando o serviço é incluso no plano do cliente. Comissão de serviços é o seu % sobre os serviços pagos; de produtos, o % de cada produto vendido.</div>
    </div>
  );
}

// Master: cria as metas e acompanha a equipe
export default function Metas() {
  const [ref, setRef] = useState(hojeISO());
  const [d, setD] = useState(null);
  const [form, setForm] = useState(null);   // null = fechado; {id?} = criando/editando
  const [saving, setSaving] = useState(false);
  const [escolher, setEscolher] = useState(false);   // false = geral (todas as unidades)
  const load = () => api.get("/metas", { params: { ref } }).then(r => setD(r.data))
    .catch(e => toast.error(formatApiError(e.response?.data?.detail)));
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [ref]);

  const ind = d?.indicadores?.[form?.indicador] || null;
  const pessoasOk = useMemo(() => (d?.pessoas || []).filter(p => !ind || ind.para.includes(p.papel)), [d, ind]);
  const alvosOk = ALVOS.filter(a => !ind || (a.k === "barbeiros" ? ind.para.includes("barbeiro") : a.k === "recepcionistas" ? ind.para.includes("recepcionista") : true));

  const salvar = async () => {
    setSaving(true);
    try {
      if (form.alvo !== "pessoa" && escolher && !(form.unit_ids || []).length) { toast.error("Marque pelo menos uma unidade, ou escolha Geral"); setSaving(false); return; }
      const body = { ...form, quantidade: Number(String(form.quantidade).replace(",", ".")) || 0, servico: form.servico || null, pessoa: form.pessoa || null,
        unit_id: null, unit_ids: form.alvo === "pessoa" || !escolher ? [] : form.unit_ids };
      delete body.id;
      if (form.id) await api.put(`/metas/item/${form.id}`, body); else await api.post("/metas/item", body);
      toast.success(form.id ? "Meta atualizada" : "Meta criada. A equipe já vê em Minhas metas.");
      setForm(null); load();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setSaving(false); }
  };
  const excluir = async (m) => {
    if (!window.confirm(`Excluir a meta "${m.titulo}"?`)) return;
    try { await api.delete(`/metas/item/${m.id}`); toast.success("Meta excluída"); load(); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const editar = (m) => {
    const uids = m.unit_ids?.length ? m.unit_ids : (m.unit_id ? [m.unit_id] : []);
    setEscolher(uids.length > 0);
    setForm({ id: m.id, nome: m.nome || "", indicador: m.indicador, servico: m.servico || "", periodo: m.periodo,
      alvo: m.alvo, pessoa: m.pessoa || "", unit_ids: uids, quantidade: String(m.quantidade) });
  };
  const nova = () => { setEscolher(false); setForm({ ...VAZIA }); };
  const marcar = (id) => setForm(f => ({ ...f, unit_ids: f.unit_ids.includes(id) ? f.unit_ids.filter(x => x !== id) : [...f.unit_ids, id] }));
  const mudarVisao = async (visao) => {
    try { await api.put("/metas/visao", { visao }); setD(x => ({ ...x, visao })); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  if (!d) return <div className="text-neutral-500 text-sm">Carregando…</div>;
  const quemTxt = (m) => m.alvo === "pessoa" ? (d.pessoas.find(p => p.key === m.pessoa)?.name || "Pessoa removida")
    : m.alvo === "unidade" ? `Equipe ${m.unit_name ? `de ${m.unit_name}` : "geral (todas as unidades)"} (coletiva)`
    : `${m.alvo === "barbeiros" ? "Todos os barbeiros" : "Todos os recepcionistas"} · ${m.unit_name || "geral (todas as unidades)"}`;
  const porUnidade = d.visao === "unidade";
  const grupos = (pessoas) => {   // visão por unidade: separa as pessoas pela unidade de cada uma
    if (!porUnidade) return [["", pessoas]];
    const g = {};
    pessoas.forEach(p => { (g[p.unit_name || "Sem unidade"] = g[p.unit_name || "Sem unidade"] || []).push(p); });
    return Object.entries(g).sort(([a], [b]) => a.localeCompare(b));
  };

  return (
    <div className="space-y-6" data-testid="metas-page">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2 text-brand"><Target size={16} /><span className="label-eyebrow">Metas da equipe</span></div>
          <div className="text-sm text-neutral-400 mt-1">Crie metas para barbeiros e recepcionistas. Cada um acompanha as suas em "Minhas metas".</div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <label className="text-xs text-neutral-400 flex items-center gap-2">Ver o dia
            <input type="date" value={ref} onChange={e => e.target.value && setRef(e.target.value)} className="input-dark px-3 py-2 rounded text-sm" />
          </label>
          <div className="flex items-center gap-1" data-testid="metas-visao">
            <span className="text-xs text-neutral-500 mr-1">Mostrar:</span>
            {[["geral", "Geral"], ["unidade", "Por unidade"]].map(([k, l]) => (
              <button key={k} onClick={() => mudarVisao(k)}
                className={`px-3 py-1.5 text-xs border ${d.visao === k ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>{l}</button>
            ))}
          </div>
          <button onClick={nova} data-testid="meta-nova"
            className="btn-gold px-5 py-2 rounded-full text-sm inline-flex items-center gap-2"><Plus size={14} /> Nova meta</button>
        </div>
      </div>

      <div className="text-xs text-neutral-500 border border-white/5 bg-[#1D1F23] p-3 leading-relaxed">
        <strong className="text-neutral-300">Regras:</strong> fichas = serviços inclusos no plano do cliente (cada serviço vale as fichas da regra do repasse;
        valor da ficha = fundo da quinzena ÷ fichas da equipe). Comissão de serviços = % do barbeiro sobre os serviços pagos.
        Comissão de produtos = % de cada produto vendido. Metas de comissão são em R$; as outras, em quantidade.
      </div>

      {form && (
        <div className="border border-brand/40 bg-[#1D1F23] p-5 space-y-4" data-testid="meta-form">
          <div className="flex items-center justify-between">
            <div className="label-eyebrow text-brand">{form.id ? "Editar meta" : "Nova meta"}</div>
            <button onClick={() => setForm(null)} className="text-neutral-400 hover:text-white"><X size={16} /></button>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <label className="text-xs text-neutral-400 block">O que medir
              <select value={form.indicador} onChange={e => setForm({ ...form, indicador: e.target.value, pessoa: "" })}
                className="input-dark w-full px-3 py-2 rounded mt-1 text-sm">
                {Object.entries(d.indicadores).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}
              </select>
              {ind && <span className="text-[11px] text-neutral-600">{ind.ajuda} · vale para {ind.para.map(p => p === "barbeiro" ? "barbeiros" : "recepcionistas").join(" e ")}</span>}
            </label>
            {form.indicador === "servico" && (
              <label className="text-xs text-neutral-400 block">Serviço
                <select value={form.servico} onChange={e => setForm({ ...form, servico: e.target.value })} className="input-dark w-full px-3 py-2 rounded mt-1 text-sm">
                  <option value="">Escolha…</option>
                  {d.servicos.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            )}
            <label className="text-xs text-neutral-400 block">Período
              <select value={form.periodo} onChange={e => setForm({ ...form, periodo: e.target.value })} className="input-dark w-full px-3 py-2 rounded mt-1 text-sm">
                {Object.entries(d.periodos).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="text-xs text-neutral-400 block">{ind?.formato === "brl" ? "Valor da meta (R$)" : "Quantidade (meta)"}
              <input type="number" min={ind?.formato === "brl" ? "0.01" : "1"} step={ind?.formato === "brl" ? "0.01" : "1"}
                inputMode={ind?.formato === "brl" ? "decimal" : "numeric"} value={form.quantidade} onChange={e => setForm({ ...form, quantidade: e.target.value })}
                className="input-dark w-full px-3 py-2 rounded mt-1 text-sm" data-testid="meta-quantidade" />
            </label>
          </div>
          <div>
            <div className="text-xs text-neutral-400 mb-1">Para quem</div>
            <div className="flex flex-wrap gap-2">
              {alvosOk.map(a => (
                <button key={a.k} onClick={() => setForm({ ...form, alvo: a.k })}
                  className={`px-3 py-2 border text-xs inline-flex items-center gap-1.5 ${form.alvo === a.k ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>
                  <a.icon size={13} /> {a.l}
                </button>
              ))}
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {form.alvo === "pessoa" ? (
              <label className="text-xs text-neutral-400 block">Pessoa
                <select value={form.pessoa} onChange={e => setForm({ ...form, pessoa: e.target.value })} className="input-dark w-full px-3 py-2 rounded mt-1 text-sm">
                  <option value="">Escolha…</option>
                  {pessoasOk.map(p => <option key={p.key} value={p.key}>{p.name} · {p.papel === "barbeiro" ? "barbeiro" : "recepção"}{p.unit_name ? ` · ${p.unit_name}` : ""}</option>)}
                </select>
              </label>
            ) : (
              <div className="text-xs text-neutral-400" data-testid="meta-unidades">
                <div>Esta meta vale para qual unidade?</div>
                <div className="flex flex-wrap gap-2 mt-1">
                  <button type="button" onClick={() => setEscolher(false)}
                    className={`px-3 py-1.5 border text-xs ${!escolher ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>Geral (todas as unidades)</button>
                  <button type="button" onClick={() => setEscolher(true)}
                    className={`px-3 py-1.5 border text-xs ${escolher ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>Escolher unidades</button>
                </div>
                {escolher && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {d.unidades.map(u => (
                      <label key={u.id} className={`flex items-center gap-2 px-3 py-1.5 border text-xs cursor-pointer ${form.unit_ids.includes(u.id) ? "border-emerald-400/60 text-emerald-300" : "border-white/10 text-neutral-400"}`}>
                        <input type="checkbox" className="accent-emerald-400" checked={form.unit_ids.includes(u.id)} onChange={() => marcar(u.id)} /> {u.name}
                      </label>
                    ))}
                  </div>
                )}
                <span className="text-[11px] text-neutral-600 block mt-1">
                  {escolher ? "Marque uma ou quantas quiser. " : ""}{form.alvo === "unidade" ? "A equipe soma junta para bater a meta." : "Cada pessoa tem a própria meta com esse valor."}
                </span>
              </div>
            )}
            <label className="text-xs text-neutral-400 block">Nome da meta (opcional)
              <input value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Desafio da pigmentação"
                className="input-dark w-full px-3 py-2 rounded mt-1 text-sm" />
            </label>
          </div>
          <div className="flex gap-3">
            <button onClick={salvar} disabled={saving} data-testid="meta-salvar"
              className="btn-gold px-6 py-2 rounded-full text-sm disabled:opacity-50">{saving ? "Salvando…" : "Salvar meta"}</button>
            <button onClick={() => setForm(null)} className="btn-ghost-gold px-6 py-2 rounded-full text-sm">Cancelar</button>
          </div>
          <div className="text-[11px] text-neutral-500">Uma meta de pessoa substitui a meta do cargo (mesmo indicador e período) só para ela.</div>
        </div>
      )}

      {d.metas.length === 0 && !form && (
        <div className="border border-white/5 bg-[#1D1F23] p-10 text-center text-neutral-500 text-sm">Nenhuma meta criada ainda. Clique em "Nova meta" para começar.</div>
      )}

      <div className="grid lg:grid-cols-2 gap-4">
        {d.metas.map(m => (
          <div key={m.id} className="border border-white/5 bg-[#1D1F23] p-5" data-testid={`meta-${m.id}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-display text-xl truncate">{m.titulo}</div>
                <div className="text-[11px] text-neutral-500 mt-0.5">
                  {quemTxt(m)} · {d.periodos[m.periodo]} ({periodoTxt(m)}) · meta {fmtV(m.formato, m.quantidade)}
                </div>
              </div>
              <div className="flex gap-2 shrink-0">
                <button onClick={() => editar(m)} title="Editar" className="text-neutral-400 hover:text-brand"><Pencil size={15} /></button>
                <button onClick={() => excluir(m)} title="Excluir" className="text-neutral-400 hover:text-red-400"><Trash2 size={15} /></button>
              </div>
            </div>
            {m.coletiva ? (
              <div className="mt-4">
                <Progresso formato={m.formato} valor={m.valor} meta={m.quantidade} sub="soma da equipe" />
                {porUnidade && m.por_unidade?.length > 0 && (
                  <div className="mt-3 space-y-1 border-t border-white/5 pt-2">
                    {m.por_unidade.map(g => (
                      <div key={g.unit_id || g.unit_name} className="flex justify-between text-xs"><span className="text-neutral-300">{g.unit_name}</span>
                        <span className="tabular-nums text-neutral-200">{fmtV(m.formato, g.valor)}</span></div>
                    ))}
                  </div>
                )}
                <div className="mt-3 space-y-1">
                  {m.pessoas.map(p => (
                    <div key={p.key} className="flex justify-between text-xs text-neutral-400"><span>{p.name}{porUnidade && p.unit_name ? <span className="text-neutral-600"> · {p.unit_name}</span> : ""}</span>
                      <span className="tabular-nums text-neutral-200">{fmtV(m.formato, p.valor)}</span></div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {m.pessoas.length === 0 && <div className="text-xs text-neutral-500">Ninguém nesta meta (confira o cargo e a unidade).</div>}
                {grupos(m.pessoas).map(([un, lista]) => (
                  <div key={un || "geral"} className="space-y-3">
                    {un && <div className="text-xs text-neutral-500 pt-1">{un} · {lista.filter(p => p.valor >= m.quantidade).length}/{lista.length} bateram</div>}
                    {lista.map(p => (
                      <div key={p.key}>
                        <div className="flex justify-between text-xs text-neutral-400">
                          <span>{p.name}{!porUnidade && p.unit_name ? <span className="text-neutral-600"> · {p.unit_name}</span> : ""}</span>
                          <span className={`tabular-nums ${p.valor >= m.quantidade ? "text-emerald-400" : "text-neutral-200"}`}>{fmtV(m.formato, p.valor)} / {fmtV(m.formato, m.quantidade)}</span>
                        </div>
                        <Barra valor={p.valor} meta={m.quantidade} />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// Compatibilidade: a ficha fixa antiga foi substituída pelas metas personalizadas.
export function FichaMeta() { return null; }
