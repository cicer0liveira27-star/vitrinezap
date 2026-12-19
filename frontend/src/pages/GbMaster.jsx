import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CreditCard, RefreshCw, MessageCircle, Check, X, Lock, Unlock, CalendarPlus, Activity, AlertTriangle, ChevronDown, ChevronUp, Mail, Trash2 } from "lucide-react";
import { KpiCards } from "../components/PainelCards";
import { api, formatApiError } from "../lib/api";
import { waLink } from "../contexts/TenantContext";

// Painel do Master GestorBarber: quem está testando, o que faz, pedidos e liberação de recursos.
const PLANS = [["essential", "Essential"], ["professional", "Professional"], ["premium", "Premium"]];
const when = (iso) => {
  if (!iso) return "-";
  const d = new Date(iso), diff = (Date.now() - d) / 60000;
  if (diff < 1) return "agora";
  if (diff < 60) return `há ${Math.round(diff)} min`;
  if (diff < 1440) return `há ${Math.round(diff / 60)} h`;
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};
const STATUS = { assinante: "text-sky-300 border-sky-400/40", ativo: "text-emerald-300 border-emerald-400/40", encerrado: "text-amber-300 border-amber-400/40", bloqueado: "text-red-300 border-red-400/40" };

function Requests({ items, onDone }) {
  const [reply, setReply] = useState({});
  const answer = async (r, status) => {
    try {
      await api.put(`/gb/master/requests/${r.id}`, { status, reply: reply[r.id] || "", liberar: true });
      toast.success(status === "atendido" ? (r.feature ? "Atendido e recurso liberado" : "Marcado como atendido") : "Pedido recusado");
      onDone();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const pend = items.filter(r => r.status === "pendente");
  return (
    <section className="mb-12">
      <h2 className="font-display text-2xl mb-4">Pedidos dos clientes {pend.length ? <span className="text-brand">({pend.length})</span> : null}</h2>
      {!items.length && <p className="text-sm text-neutral-500">Nenhum pedido ainda.</p>}
      <div className="space-y-3">
        {items.slice(0, 30).map(r => (
          <div key={r.id} className={`border p-4 rounded ${r.status === "pendente" ? "border-brand/40 bg-brand/[0.05]" : "border-white/5 bg-[#1D1F23] opacity-70"}`}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <b>{r.shop_name || r.name}</b><span className="text-neutral-400">{r.email}</span>
              <span className="text-neutral-500 text-xs">{when(r.at)}</span>
              <span className="ml-auto text-xs text-neutral-400">{r.status}</span>
            </div>
            <div className="mt-2 text-sm">{r.feature_label && <span className="text-brand">Liberar: {r.feature_label}. </span>}{r.message}</div>
            {r.reply && <div className="mt-1 text-xs text-neutral-400">Resposta: {r.reply}</div>}
            {r.status === "pendente" && (
              <div className="mt-3 flex flex-wrap gap-2">
                <input value={reply[r.id] || ""} onChange={e => setReply({ ...reply, [r.id]: e.target.value })} placeholder="Resposta (vai por e-mail)"
                  className="input-dark flex-1 min-w-[200px] px-3 py-2 rounded text-sm" />
                <button onClick={() => answer(r, "atendido")} className="btn-gold px-4 py-2 rounded-full text-xs flex items-center gap-1"><Check size={12} /> {r.feature ? "Liberar" : "Atendido"}</button>
                <button onClick={() => answer(r, "recusado")} className="btn-ghost-gold px-4 py-2 rounded-full text-xs flex items-center gap-1"><X size={12} /> Recusar</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function CreateShop({ t, onDone }) {
  const [open, setOpen] = useState(false);
  const [slug, setSlug] = useState("");
  const [busy, setBusy] = useState(false);
  const criar = async () => {
    setBusy(true);
    try {
      const { data } = await api.post(`/gb/master/trials/${t.id}/shop`, { slug: slug.trim() || null });
      toast.success(`Barbearia criada em ${data.url.replace("https://", "")}`); setOpen(false); onDone();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  if (!open) return <button onClick={() => setOpen(true)} className="btn-ghost-gold px-3 py-1.5 rounded-full text-xs">Criar barbearia</button>;
  return (
    <span className="flex items-center gap-2 flex-wrap">
      <input value={slug} onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} placeholder="endereço (opcional)"
        className="input-dark px-3 py-1.5 rounded text-sm w-44" aria-label="Endereço da barbearia" />
      <span className="text-xs text-neutral-500">.gestorbarber.app.br</span>
      <button onClick={criar} disabled={busy} className="btn-gold px-3 py-1.5 rounded-full text-xs disabled:opacity-60">{busy ? "Criando..." : "Criar"}</button>
      <button onClick={() => setOpen(false)} className="text-xs text-neutral-400">cancelar</button>
    </span>
  );
}

function Shops({ items, onChange }) {
  const upd = async (slug, body, ok) => {
    try { await api.put(`/gb/master/shops/${slug}`, body); toast.success(ok); onChange(); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  return (
    <section className="mb-12" data-testid="gb-shops">
      <h2 className="font-display text-2xl mb-4">Barbearias no ar {items.length ? <span className="text-brand">({items.length})</span> : null}</h2>
      {!items.length && <p className="text-sm text-neutral-500">Nenhuma ainda. A barbearia é criada sozinha no primeiro pagamento, ou pelo botão Criar barbearia de cada teste.</p>}
      <div className="space-y-3">
        {items.map(b => {
          const vence = b.paid_until ? new Date(b.paid_until) : null;
          const vencida = vence && vence < new Date();
          return (
            <div key={b.slug} className="border border-white/5 bg-[#1D1F23] p-4 rounded flex flex-wrap items-center gap-x-5 gap-y-2">
              <div className="min-w-0">
                <div className="font-display text-lg">{b.shop_name}</div>
                <a href={b.url} target="_blank" rel="noreferrer" className="text-sm text-brand break-all">{b.url.replace("https://", "")}</a>
                <div className="text-xs text-neutral-500 mt-1">{b.owner_email} · plano {b.plan} · pago até {vence ? vence.toLocaleDateString("pt-BR") : "-"}</div>
              </div>
              <span className={`ml-auto text-xs border rounded-full px-3 py-1 ${b.status === "bloqueado" ? "text-red-300 border-red-400/40" : vencida ? "text-amber-300 border-amber-400/40" : "text-emerald-300 border-emerald-400/40"}`}>
                {b.status === "bloqueado" ? "bloqueada" : vencida ? "vencida" : "no ar"}</span>
              <button onClick={() => upd(b.slug, { extend_days: 30 }, "+30 dias")} className="btn-ghost-gold px-3 py-1.5 rounded-full text-xs flex items-center gap-1"><CalendarPlus size={12} /> +30 dias</button>
              {b.status === "bloqueado"
                ? <button onClick={() => upd(b.slug, { status: "ativo" }, "Barbearia reativada")} className="btn-ghost-gold px-3 py-1.5 rounded-full text-xs flex items-center gap-1"><Unlock size={12} /> Reativar</button>
                : <button onClick={() => upd(b.slug, { status: "bloqueado" }, "Barbearia bloqueada")} className="px-3 py-1.5 rounded-full text-xs border border-red-400/40 text-red-300 flex items-center gap-1"><Lock size={12} /> Bloquear</button>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function TrialCard({ t, labels, planFeats, onChange }) {
  const [open, setOpen] = useState(null);
  const [acts, setActs] = useState(null);
  const upd = async (body, ok) => {
    try { await api.put(`/gb/master/trials/${t.id}`, body); toast.success(ok); onChange(); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const [confirmaEmail, setConfirmaEmail] = useState("");
  const [excluindo, setExcluindo] = useState(false);
  const excluir = async () => {
    setExcluindo(true);
    try {
      const { data } = await api.delete(`/gb/master/trials/${t.id}`, { params: { confirmar: confirmaEmail } });
      toast.success(`Teste de ${data.email} excluído${data.bancos_apagados.length ? " com a barbearia de teste" : ""}`);
      setOpen(null); onChange();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setExcluindo(false); }
  };
  const [enviando, setEnviando] = useState(false);
  const cobrar = async () => {
    if (!window.confirm(`Enviar e-mail de cobrança para ${t.email}?`)) return;
    setEnviando(true);
    try { const { data } = await api.post(`/gb/master/trials/${t.id}/charge-email`); toast.success(`Cobrança enviada para ${data.to}`); onChange(); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setEnviando(false); }
  };
  const showActs = async () => {
    if (open === "acts") return setOpen(null);
    setOpen("acts");
    try { setActs((await api.get("/gb/master/activity", { params: { user_id: t.id, limit: 150 } })).data); } catch { setActs([]); }
  };
  const extras = Object.keys(labels).filter(f => !(planFeats[t.plan] || []).includes(f));
  const toggle = (f) => {
    const cur = new Set(t.extra_features || []);
    cur.has(f) ? cur.delete(f) : cur.add(f);
    upd({ extra_features: [...cur] }, cur.has(f) ? `${labels[f]} liberado` : `${labels[f]} removido`);
  };
  const wa = waLink(t.phone, `Olá ${t.name.split(" ")[0]}! Aqui é do GestorBarber. Vi que você está testando o sistema na ${t.shop_name}. Posso te ajudar?`);
  return (
    <div className="border border-white/5 bg-[#1D1F23] p-5 rounded" data-testid="gb-trial">
      <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
        <div className="min-w-0">
          <div className="font-display text-xl">{t.shop_name} {t.pedidos_pendentes > 0 && <span className="text-xs text-brand align-middle">· {t.pedidos_pendentes} pedido(s)</span>}</div>
          <div className="text-sm text-neutral-300">{t.name}{t.cpf ? ` · CPF ${t.cpf}` : ""} · {t.email} · {t.phone}{t.city ? ` · ${t.city}` : ""}</div>
          <div className="text-xs text-neutral-500 mt-1">Cadastro {when(t.created_at)} · visto {when(t.last_seen)} · {t.atividades} atividades</div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className={`text-xs border rounded-full px-3 py-1 ${STATUS[t.status] || ""}`}>{t.status}{t.status === "ativo" ? ` · ${t.dias_restantes}d` : t.status === "assinante" && t.paid_until ? ` até ${new Date(t.paid_until).toLocaleDateString("pt-BR")}` : ""}</span>
          {t.recorrente && <span className={`text-xs border rounded-full px-3 py-1 ${t.recorrente === "authorized" ? "text-emerald-300 border-emerald-400/40" : "text-neutral-400 border-white/15"}`}>
            Cartão automático · {{ pending: "aguardando", authorized: "ativo", paused: "pausado", cancelled: "cancelado" }[t.recorrente] || t.recorrente}</span>}
          <select value={t.plan} onChange={e => upd({ plan: e.target.value }, "Plano alterado")} className="input-dark px-3 py-1.5 rounded text-sm" aria-label="Plano">
            {PLANS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {wa && <a href={wa} target="_blank" rel="noreferrer" className="btn-gold px-3 py-1.5 rounded-full text-xs flex items-center gap-1"><MessageCircle size={12} /> WhatsApp</a>}
        <button onClick={cobrar} disabled={enviando} data-testid="gb-charge-email" className="btn-ghost-gold px-3 py-1.5 rounded-full text-xs flex items-center gap-1 disabled:opacity-60"><Mail size={12} /> {enviando ? "Enviando..." : "Cobrar por e-mail"}</button>
        <button onClick={() => upd({ extend_days: 7 }, "+7 dias de teste")} className="btn-ghost-gold px-3 py-1.5 rounded-full text-xs flex items-center gap-1"><CalendarPlus size={12} /> +7 dias</button>
        <button onClick={() => setOpen(open === "feat" ? null : "feat")} className="btn-ghost-gold px-3 py-1.5 rounded-full text-xs flex items-center gap-1"><Unlock size={12} /> Liberar recursos {t.extra_features?.length ? `(${t.extra_features.length})` : ""}</button>
        {t.teste_url && !t.shop_url && <a href={t.teste_url} target="_blank" rel="noreferrer" className="btn-ghost-gold px-3 py-1.5 rounded-full text-xs flex items-center gap-1">Teste: {t.teste_url.replace("https://", "")}</a>}
        {t.shop_url
          ? <a href={t.shop_url} target="_blank" rel="noreferrer" className="btn-ghost-gold px-3 py-1.5 rounded-full text-xs flex items-center gap-1">Barbearia: {t.shop_url.replace("https://", "")}</a>
          : <CreateShop t={t} onDone={onChange} />}
        <button onClick={showActs} className="btn-ghost-gold px-3 py-1.5 rounded-full text-xs flex items-center gap-1"><Activity size={12} /> Atividades {open === "acts" ? <ChevronUp size={12} /> : <ChevronDown size={12} />}</button>
        {t.recorrente === "authorized" && <button onClick={async () => {
            try { await api.post(`/gb/master/trials/${t.id}/recorrencia/cancelar`); toast.success("Cobrança automática cancelada"); onChange(); }
            catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
          }} className="px-3 py-1.5 rounded-full text-xs border border-white/20 text-neutral-300 flex items-center gap-1"><X size={12} /> Cancelar cartão automático</button>}
        {t.status === "bloqueado"
          ? <button onClick={() => upd({ status: "ativo" }, "Teste reativado")} className="btn-ghost-gold px-3 py-1.5 rounded-full text-xs flex items-center gap-1"><Unlock size={12} /> Reativar</button>
          : <button onClick={() => upd({ status: "bloqueado" }, "Teste bloqueado")} className="px-3 py-1.5 rounded-full text-xs border border-red-400/40 text-red-300 flex items-center gap-1"><Lock size={12} /> Bloquear</button>}
        {!t.shop_url && <button onClick={() => { setConfirmaEmail(""); setOpen(open === "del" ? null : "del"); }} data-testid="gb-trial-delete"
          className="px-3 py-1.5 rounded-full text-xs border border-red-500/60 bg-red-500/10 text-red-300 flex items-center gap-1"><Trash2 size={12} /> Excluir</button>}
      </div>
      {open === "del" && (
        <div className="mt-4 border border-red-500/40 bg-red-500/[0.06] rounded p-4 space-y-3" data-testid="gb-trial-delete-box">
          <p className="text-sm text-neutral-200">Excluir de vez <b>{t.name}</b>: a conta, {t.teste_url ? <>a barbearia de teste <b>{t.teste_url.replace("https://", "")}</b> com todos os dados, </> : null}os pedidos e as atividades. <b>Não dá para desfazer.</b> Pagamentos já feitos ficam guardados.</p>
          <label className="block text-xs text-neutral-400">Para confirmar, digite o e-mail do cliente: <b className="text-neutral-200">{t.email}</b>
            <input value={confirmaEmail} onChange={e => setConfirmaEmail(e.target.value)} placeholder={t.email} className="input-dark w-full px-3 py-2 rounded mt-1 text-sm" data-testid="gb-trial-delete-email" />
          </label>
          <div className="flex gap-2">
            <button onClick={excluir} disabled={excluindo || confirmaEmail.trim().toLowerCase() !== (t.email || "").toLowerCase()}
              className="px-4 py-2 rounded-full text-xs bg-red-600 text-white disabled:opacity-40" data-testid="gb-trial-delete-confirm">{excluindo ? "Excluindo..." : "Excluir de vez"}</button>
            <button onClick={() => setOpen(null)} className="btn-ghost-gold px-4 py-2 rounded-full text-xs">Cancelar</button>
          </div>
        </div>
      )}
      {open === "feat" && (
        <div className="mt-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-2 border-t border-white/5 pt-4">
          {!extras.length && <p className="text-sm text-neutral-500">Esse plano já tem todos os recursos.</p>}
          {extras.map(f => (
            <label key={f} className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={(t.extra_features || []).includes(f)} onChange={() => toggle(f)} /> {labels[f]}
            </label>
          ))}
        </div>
      )}
      {open === "acts" && (
        <ul className="mt-4 border-t border-white/5 pt-4 space-y-1.5 max-h-80 overflow-y-auto text-sm">
          {acts === null && <li className="text-neutral-500">Carregando...</li>}
          {acts && !acts.length && <li className="text-neutral-500">Nenhuma atividade ainda.</li>}
          {(acts || []).map(a => (
            <li key={a.id} className="flex gap-3"><span className="text-neutral-500 text-xs w-24 shrink-0">{when(a.at)}</span><span className={a.kind === "master" ? "text-brand" : ""}>{a.detail}</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function GbMaster() {
  const [data, setData] = useState(null);
  const [reqs, setReqs] = useState([]);
  const [feed, setFeed] = useState([]);
  const [filtro, setFiltro] = useState("todos");
  const [pays, setPays] = useState([]);
  const [shops, setShops] = useState([]);
  const [testando, setTestando] = useState(false);
  const testePagamento = async () => {
    setTestando(true);
    try { window.location.href = (await api.post("/gb/master/test-payment")).data.url; }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); setTestando(false); }
  };

  const load = useCallback(async () => {
    try {
      const [t, r, a] = await Promise.all([api.get("/gb/master/trials"), api.get("/gb/master/requests"), api.get("/gb/master/activity", { params: { limit: 40 } })]);
      setData(t.data); setReqs(r.data); setFeed(a.data);
      api.get("/gb/master/payments").then(x => setPays(x.data)).catch(() => {});
      api.get("/gb/master/shops").then(x => setShops(x.data)).catch(() => {});
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  }, []);
  useEffect(() => { load(); const i = setInterval(load, 60000); return () => clearInterval(i); }, [load]);

  if (!data) return <div className="text-sm text-neutral-500">Carregando...</div>;
  const { resumo, trials, feature_labels: labels, plans } = data;
  const nomes = Object.fromEntries(trials.map(t => [t.id, t.shop_name]));
  const lista = trials.filter(t => filtro === "todos" || t.status === filtro || t.plan === filtro);

  return (
    <div data-testid="gb-master">
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="label-eyebrow">Master GestorBarber</div>
          <p className="text-sm text-neutral-400 mt-1">Alertas de novos testes e pedidos vão para <b className="text-neutral-200">{data.alert_email}</b>.</p>
        </div>
        <div className="flex flex-wrap gap-2">
        {data.mp_ok && <button onClick={testePagamento} disabled={testando} data-testid="gb-test-payment" className="btn-gold px-4 py-2 rounded-full text-xs flex items-center gap-1.5 disabled:opacity-60"><CreditCard size={12} /> {testando ? "Abrindo..." : "Testar pagamento de R$ 1"}</button>}
        <button onClick={load} className="btn-ghost-gold px-4 py-2 rounded-full text-xs flex items-center gap-1.5"><RefreshCw size={12} /> Atualizar</button>
        </div>
      </div>
      {!data.mp_ok && (
        <div className="mb-6 flex gap-3 items-start border border-amber-400/40 bg-amber-500/10 text-amber-100 p-4 rounded text-sm">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>Mercado Pago ainda não conectado: o botão Contratar fica escondido para os clientes até você colocar o MP_ACCESS_TOKEN no servidor.</span>
        </div>
      )}
      {!data.email_ok && (
        <div className="mb-6 flex gap-3 items-start border border-amber-400/40 bg-amber-500/10 text-amber-100 p-4 rounded text-sm">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>O envio de e-mail ainda não está configurado no servidor, então os alertas não chegam por e-mail. Os testes e pedidos aparecem aqui normalmente.</span>
        </div>
      )}
      <div className="mb-10">
        <KpiCards kpis={[
          { icon: CreditCard, label: "Receita mensal", num: resumo.mrr || 0, fmt: v => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) },
          { icon: Check, label: "Assinantes", num: resumo.assinantes || 0, fmt: String },
          { icon: Activity, label: "Testes ativos", num: resumo.ativos || 0, fmt: String },
          { icon: Mail, label: "Pedidos aguardando", num: resumo.pedidos_pendentes || 0, fmt: String },
          { icon: CalendarPlus, label: "Testes ao todo", num: resumo.total || 0, fmt: String },
        ]} />
      </div>

      <Requests items={reqs} onDone={load} />

      <Shops items={shops} onChange={load} />

      <section className="mb-12">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="font-display text-2xl">Quem está testando</h2>
          <select value={filtro} onChange={e => setFiltro(e.target.value)} className="input-dark px-3 py-2 rounded text-sm" aria-label="Filtrar">
            <option value="todos">Todos</option><option value="ativo">Ativos</option><option value="encerrado">Encerrados</option><option value="bloqueado">Bloqueados</option>
            {PLANS.map(([v, l]) => <option key={v} value={v}>Plano {l}</option>)}
          </select>
        </div>
        {!lista.length && <p className="text-sm text-neutral-500">Ninguém por aqui ainda. Divulgue o link <b>demo.gestorbarber.app.br/teste-gratis</b>. Cada teste ganha a própria barbearia em nome-teste.gestorbarber.app.br.</p>}
        <div className="space-y-4">{lista.map(t => <TrialCard key={t.id} t={t} labels={labels} planFeats={plans} onChange={load} />)}</div>
      </section>

      <section className="mb-12">
        <h2 className="font-display text-2xl mb-4">Pagamentos (Mercado Pago)</h2>
        <ul className="space-y-1.5 text-sm border border-white/5 bg-[#1D1F23] p-5 rounded">
          {!pays.length && <li className="text-neutral-500">Nenhum pagamento ainda.</li>}
          {pays.slice(0, 50).map(p => (
            <li key={p.id} className="flex flex-wrap gap-x-3"><span className="text-neutral-500 text-xs w-24 shrink-0">{when(p.at || p.updated_at)}</span>
              <span className="text-neutral-300">{p.teste ? "Teste do Master" : (nomes[p.user_id] || p.user_id)}</span>
              <span>R$ {Number(p.valor || 0).toFixed(2).replace(".", ",")} · {p.metodo || "-"}{p.plan && p.plan !== "teste" ? ` · ${p.plan} ${p.meses}m` : ""}</span>
              <span className={p.status === "approved" ? "text-emerald-300" : "text-amber-300"}>{p.status === "approved" ? "aprovado" : p.status}</span></li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="font-display text-2xl mb-4">Atividade recente</h2>
        <ul className="space-y-1.5 text-sm border border-white/5 bg-[#1D1F23] p-5 rounded">
          {!feed.length && <li className="text-neutral-500">Nada ainda.</li>}
          {feed.map(a => (
            <li key={a.id} className="flex gap-3"><span className="text-neutral-500 text-xs w-24 shrink-0">{when(a.at)}</span>
              <span className="text-neutral-300 shrink-0">{nomes[a.user_id] || a.email}</span><span className={a.kind === "master" ? "text-brand" : "text-neutral-400"}>{a.detail}</span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
