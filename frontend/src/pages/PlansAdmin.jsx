import React, { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import ChargeAllButton from "../components/ChargeAllButton";
import DiasPlano from "../components/DiasPlano";
import { Crown, Save, Search, Upload, Download, Plus, Trash2, Eye, EyeOff, X } from "lucide-react";
import { exportClientsCsv } from "../lib/exportClients";
import ClientSheet, { StatusBadge, dateBR } from "../components/ClientSheet";
import { BRL } from "../components/PixBox";
import ImportClients from "../components/ImportClients";
import EmailStatus from "../components/EmailStatus";

const FILTERS = [
  { k: "", l: "Todos" }, { k: "regular", l: "Regular" }, { k: "atrasado", l: "Atrasado" }, { k: "pendente", l: "Pendente" },
];

function PlanCard({ plan, services, allServices = [], onSaved }) {
  const exclusivo = !!(plan.exclusivo || (plan.exclusivo_cpfs || []).length);
  const fmtCpf = (d) => d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d;
  const [f, setF] = useState({ price: plan.price, benefits: (plan.benefits || []).join("\n"), included: plan.included_services || [],
    dias: plan.dias_semana || [],
    acrescimo: plan.acrescimo_adicional ?? 10,
    linhas: (plan.exclusivo_cpfs || []).map(d => ({ cpf: fmtCpf(d),
      extras: Object.entries((plan.cpf_extras || {})[d] || {}).map(([service, qtd]) => ({ service, qtd })) })) });
  const setLinha = (i, v) => setF({ ...f, linhas: f.linhas.map((l, j) => j === i ? { ...l, ...v } : l) });
  const setExtra = (i, k, v) => setLinha(i, { extras: f.linhas[i].extras.map((x, j) => j === k ? { ...x, ...v } : x) });
  const toggleInc = (name) => setF({ ...f, included: f.included.includes(name) ? f.included.filter(n => n !== name) : [...f.included, name] });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const body = { price: Number(f.price), benefits: f.benefits.split("\n").map(s => s.trim()).filter(Boolean), included_services: f.included,
        dias_semana: f.dias };
      if (exclusivo) {
        const linhas = f.linhas.filter(l => l.cpf.trim());
        body.exclusivo_cpfs = linhas.map(l => l.cpf.trim());
        body.cpf_extras = Object.fromEntries(linhas.map(l => [l.cpf.replace(/\D/g, ""),
          Object.fromEntries(l.extras.filter(x => x.service && Number(x.qtd) > 0).map(x => [x.service, Number(x.qtd)]))]));
        body.acrescimo_adicional = Number(f.acrescimo) || 0;
      }
      await api.put(`/plans/${plan.id}`, body);
      toast.success(`Plano ${plan.name} salvo`); onSaved();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setSaving(false); }
  };
  const ativo = plan.active !== false;
  const toggleAtivo = async () => {
    try { await api.put(`/plans/${plan.id}`, { active: !ativo }); toast.success(ativo ? "Plano escondido do site" : "Plano visível no site"); onSaved(); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };
  const excluir = async () => {
    if (!window.confirm(`Excluir o plano ${plan.name}? Só é possível se ninguém assina este plano.`)) return;
    try { await api.delete(`/plans/${plan.id}`); toast.success("Plano excluído"); onSaved(); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };
  return (
    <div className={`border border-white/5 bg-[#1D1F23] p-5 ${ativo ? "" : "opacity-60"}`} data-testid={`plan-admin-${plan.id}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="font-display text-2xl">{plan.name}</div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={toggleAtivo} title={ativo ? "Esconder do site" : "Mostrar no site"} className="text-neutral-400 hover:text-brand">{ativo ? <Eye size={15} /> : <EyeOff size={15} />}</button>
          <button type="button" onClick={excluir} title="Excluir plano" className="text-neutral-500 hover:text-red-400"><Trash2 size={15} /></button>
          <Crown size={16} className="text-brand" />
        </div>
      </div>
      {!ativo && <div className="text-xs text-neutral-400 mt-1">Escondido do site · assinantes atuais continuam</div>}
      {exclusivo && <div className="text-xs text-brand mt-1">Exclusivo · só os CPFs abaixo veem este plano</div>}
      <label className="text-xs text-neutral-400 block mt-3">Preço mensal (R$)
        <input type="number" step="0.01" min="0" value={f.price} onChange={e => setF({ ...f, price: e.target.value })}
          className="input-dark w-full px-3 py-2 rounded mt-1" />
      </label>
      <label className="text-xs text-neutral-400 block mt-3">Benefícios (um por linha)
        <textarea rows={4} value={f.benefits} onChange={e => setF({ ...f, benefits: e.target.value })}
          className="input-dark w-full px-3 py-2 rounded mt-1 text-sm" />
      </label>
      <div className="text-xs text-neutral-400 mt-3">Serviços inclusos (o assinante em dia não paga)</div>
      <div className="mt-1 space-y-1">
        {services.map(sv => (
          <label key={sv.id} className="flex items-center gap-2 text-sm text-neutral-300">
            <input type="checkbox" checked={f.included.includes(sv.name)} onChange={() => toggleInc(sv.name)} className="accent-brand" />
            {sv.name}
          </label>
        ))}
      </div>
      <DiasPlano value={f.dias} onChange={dias => setF({ ...f, dias })} />
      {exclusivo && (
        <div className="mt-3">
          <label className="text-xs text-neutral-400 block">Acréscimo por serviço adicional, a partir do 2º (R$)
            <input type="number" step="0.01" min="0" value={f.acrescimo} onChange={e => setF({ ...f, acrescimo: e.target.value })}
              className="input-dark w-full px-3 py-2 rounded mt-1" />
          </label>
          <div className="text-xs text-neutral-400 mt-3">CPFs com acesso · até 3 serviços adicionais por CPF (qtd. por mês)</div>
          {f.linhas.map((l, i) => {
            const d = l.cpf.replace(/\D/g, "");
            return (
              <div key={i} className="border border-white/10 p-2 mt-2 space-y-1">
                <div className="flex gap-2 items-center">
                  <input value={l.cpf} onChange={e => setLinha(i, { cpf: e.target.value })} placeholder="000.000.000-00"
                    className="input-dark flex-1 px-2 py-1.5 rounded text-sm font-mono" />
                  <button type="button" onClick={() => setF({ ...f, linhas: f.linhas.filter((_, j) => j !== i) })}
                    className="text-red-400 text-xs px-2">Remover</button>
                </div>
                <div className="text-[11px] text-neutral-500 flex justify-between gap-2">
                  <span>{plan.exclusivo_nomes?.[d] || (d.length === 11 ? "sem cadastro ainda (ou salve para conferir)" : "")}</span>
                  <span className="text-brand whitespace-nowrap">R$ {(Number(f.price || 0) + Number(f.acrescimo || 0) * Math.max(l.extras.filter(x => x.service).length - 1, 0)).toFixed(2).replace(".", ",")}/mês</span>
                </div>
                {l.extras.map((x, k) => (
                  <div key={k} className="flex gap-2 items-center">
                    <select value={x.service} onChange={e => setExtra(i, k, { service: e.target.value })}
                      className="input-dark flex-1 px-2 py-1.5 rounded text-sm">
                      <option value="">Serviço…</option>
                      {allServices.map(sv => <option key={sv.id} value={sv.name}>{sv.name}</option>)}
                    </select>
                    <input type="number" min="1" value={x.qtd} onChange={e => setExtra(i, k, { qtd: e.target.value })}
                      className="input-dark w-16 px-2 py-1.5 rounded text-sm" title="Quantidade por mês" />
                    <button type="button" onClick={() => setLinha(i, { extras: l.extras.filter((_, j) => j !== k) })}
                      className="text-neutral-500 text-xs">✕</button>
                  </div>
                ))}
                {l.extras.length < 3 && (
                  <button type="button" onClick={() => setLinha(i, { extras: [...l.extras, { service: "", qtd: 1 }] })}
                    className="text-[11px] text-brand">+ serviço adicional</button>
                )}
              </div>
            );
          })}
          <button type="button" onClick={() => setF({ ...f, linhas: [...f.linhas, { cpf: "", extras: [] }] })}
            className="text-xs text-brand mt-2">+ adicionar CPF</button>
        </div>
      )}
      <button onClick={save} disabled={saving} className="btn-ghost-gold mt-3 w-full py-2 rounded-full text-sm inline-flex items-center justify-center gap-2">
        <Save size={13} /> Salvar
      </button>
    </div>
  );
}

function NewPlan({ services, onCreated, onClose }) {
  const [f, setF] = useState({ name: "", price: "", benefits: "", included: [], dias: [] });
  const [busy, setBusy] = useState(false);
  const toggle = (n) => setF({ ...f, included: f.included.includes(n) ? f.included.filter(x => x !== n) : [...f.included, n] });
  const criar = async () => {
    if (f.name.trim().length < 2) { toast.error("Dê um nome ao plano"); return; }
    if (f.price === "" || Number(f.price) < 0) { toast.error("Informe o valor mensal"); return; }
    setBusy(true);
    try {
      const { data } = await api.post("/plans", { name: f.name, price: Number(f.price), included_services: f.included, dias_semana: f.dias,
        benefits: f.benefits.split("\n").map(s => s.trim()).filter(Boolean) });
      toast.success(`Plano ${data.name} criado`); onCreated();
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  return (
    <div className="border border-brand/40 bg-[#1D1F23] p-5" data-testid="plan-new">
      <div className="flex items-center justify-between"><div className="font-display text-2xl">Novo plano</div>
        <button type="button" onClick={onClose} className="text-neutral-400 hover:text-white" aria-label="Fechar"><X size={16} /></button></div>
      <label className="text-xs text-neutral-400 block mt-3">Nome
        <input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Ex.: Black, Família, Universitário"
          className="input-dark w-full px-3 py-2 rounded mt-1" data-testid="plan-new-name" /></label>
      <label className="text-xs text-neutral-400 block mt-3">Preço mensal (R$)
        <input type="number" step="0.01" min="0" value={f.price} onChange={e => setF({ ...f, price: e.target.value })}
          className="input-dark w-full px-3 py-2 rounded mt-1" data-testid="plan-new-price" /></label>
      <label className="text-xs text-neutral-400 block mt-3">Benefícios (um por linha)
        <textarea rows={3} value={f.benefits} onChange={e => setF({ ...f, benefits: e.target.value })}
          className="input-dark w-full px-3 py-2 rounded mt-1 text-sm" placeholder={"Corte ilimitado\n10% off em produtos"} /></label>
      <div className="text-xs text-neutral-400 mt-3">Serviços sem custo para o assinante em dia</div>
      <div className="mt-1 space-y-1">{services.map(sv => (
        <label key={sv.id} className="flex items-center gap-2 text-sm text-neutral-300">
          <input type="checkbox" checked={f.included.includes(sv.name)} onChange={() => toggle(sv.name)} className="accent-brand" />{sv.name}
        </label>))}</div>
      <DiasPlano value={f.dias} onChange={dias => setF({ ...f, dias })} />
      <button onClick={criar} disabled={busy} className="btn-gold mt-4 w-full py-2 rounded-full text-sm inline-flex items-center justify-center gap-2" data-testid="plan-new-save">
        <Plus size={13} /> Criar plano
      </button>
    </div>
  );
}

export default function PlansAdmin() {
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [plans, setPlans] = useState([]);
  const [subs, setSubs] = useState([]);
  const [filter, setFilter] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);
  const [importing, setImporting] = useState(false);
  const exportCsv = async () => {
    try { await exportClientsCsv(); } catch { toast.error("Erro ao exportar"); }
  };
  const [mainServices, setMainServices] = useState([]);
  const [allServices, setAllServices] = useState([]);
  useEffect(() => {
    api.get("/services").then(r => { setAllServices(r.data); setMainServices(r.data.filter(x => (x.category || "principal") === "principal")); }).catch(() => {});
  }, []);

  const load = async () => {
    try {
      const [p, s] = await Promise.all([api.get("/plans", { params: { todos: 1 } }), api.get("/subscriptions")]);
      setPlans(p.data); setSubs(s.data);
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };
  useEffect(() => { load(); }, []);

  const shown = useMemo(() => subs.filter(s =>
    (!filter || s.status === filter) &&
    (!q || `${s.user_name} ${s.user_email} ${s.user_phone}`.toLowerCase().includes(q.toLowerCase()))
  ), [subs, filter, q]);

  const count = (k) => subs.filter(s => s.status === k).length;
  const mrr = subs.filter(s => s.status === "regular" || s.status === "atrasado").reduce((a, s) => a + Number(s.price || 0), 0);
  const late = subs.filter(s => s.status === "atrasado").reduce((a, s) => a + Number(s.price || 0), 0);

  return (
    <div data-testid="admin-plans" className="space-y-10">
      <div className="flex flex-wrap gap-3 justify-end">
        <button onClick={() => setCreatingPlan(true)} data-testid="plans-new"
          className="btn-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
          <Plus size={14}/> Novo plano
        </button>
        <ChargeAllButton />
        <button onClick={() => setImporting(!importing)} data-testid="plans-import"
          className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
          <Upload size={14}/> Importar clientes
        </button>
        <button onClick={exportCsv} data-testid="plans-export"
          className="btn-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
          <Download size={14}/> Exportar clientes
        </button>
      </div>
      {importing && <ImportClients onDone={load} onClose={() => setImporting(false)} />}
      <EmailStatus />
      <div className="grid md:grid-cols-3 gap-5">
        {creatingPlan && <NewPlan services={allServices} onClose={() => setCreatingPlan(false)} onCreated={() => { setCreatingPlan(false); load(); }} />}
        {plans.map(p => <PlanCard key={p.id + p.price + (p.included_services || []).join(",") + (p.exclusivo_cpfs || []).join(",") + JSON.stringify(p.cpf_extras || {}) + (p.acrescimo_adicional ?? "") + String(p.active) + (p.dias_semana || []).join("")} plan={p} services={mainServices} allServices={allServices} onSaved={load} />)}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat label="Assinantes ativos" value={count("regular") + count("atrasado")} />
        <Stat label="Regulares" value={count("regular")} tone="text-emerald-400" />
        <Stat label="Atrasados" value={`${count("atrasado")} · ${BRL(late)}`} tone="text-red-400" />
        <Stat label="Receita mensal prevista" value={BRL(mrr)} tone="text-brand" />
      </div>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 justify-between">
          <div className="flex gap-2 flex-wrap">
            {FILTERS.map(f => (
              <button key={f.k} onClick={() => setFilter(f.k)}
                className={`px-4 py-2 text-xs border ${filter === f.k ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>
                {f.l}{f.k && ` (${count(f.k)})`}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar cliente…"
                className="input-dark pl-9 pr-3 py-2 rounded text-sm w-64" />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-white/5">
          <table className="w-full text-sm">
            <thead className="bg-[#1D1F23] text-xs text-neutral-400">
              <tr>
                <th className="text-left px-4 py-3">Cliente</th>
                <th className="text-left px-4 py-3">Plano</th>
                <th className="text-right px-4 py-3">Valor</th>
                <th className="text-left px-4 py-3">Vencimento</th>
                <th className="text-left px-4 py-3">Cobrança</th>
                <th className="text-left px-4 py-3">Situação</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(s => (
                <tr key={s.id} onClick={() => setOpen(s.user_id)} data-testid={`sub-${s.user_id}`}
                  className="border-t border-white/5 hover:bg-white/[0.03] cursor-pointer">
                  <td className="px-4 py-3">
                    <div>{s.user_name}</div>
                    <div className="text-xs text-neutral-500">{s.user_email}</div>
                  </td>
                  <td className="px-4 py-3">{s.plan_name}</td>
                  <td className="px-4 py-3 text-right">{BRL(s.price)}</td>
                  <td className="px-4 py-3">{dateBR(s.due_date)}</td>
                  <td className="px-4 py-3 text-neutral-400">{s.billing_type}</td>
                  <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={6} className="text-center py-10 text-neutral-500">Nenhum assinante.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="text-xs text-neutral-500">
          Clique num cliente para ver o cadastro completo, o plano, o cartão e registrar pagamentos.
          Lembretes automáticos por e-mail saem 3 dias antes e no dia do vencimento. O cliente só fica Atrasado depois que o dia do vencimento passa sem pagamento; a partir daí não agenda nem entra na fila.
        </div>
      </div>

      {open && <ClientSheet uid={open} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  );
}

function Stat({ label, value, tone = "" }) {
  return (
    <div className="border border-white/5 bg-[#1D1F23] p-4">
      <div className="label-eyebrow text-neutral-500">{label}</div>
      <div className={`font-display text-2xl mt-1 ${tone}`}>{value}</div>
    </div>
  );
}
