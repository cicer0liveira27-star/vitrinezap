import React, { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { combina } from "../lib/busca";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import { Play, Plus, Package, Scissors, X, Check, Clock, Users, Trash2, RefreshCw, Edit3, Megaphone, ChevronsUp } from "lucide-react";
import { BRL } from "../components/PixBox";
import SurveyModal from "../components/SurveyModal";
import { PlanBadge, PlanBanner } from "../components/PlanPopup";
import { Avatar } from "./Dashboard";
import ChangeBarber from "../components/ChangeBarber";

// Tela do barbeiro (tablet): inicia o atendimento conferindo o serviço, acrescenta serviços/produtos
// e finaliza. A comanda vai para a recepção receber.
export default function BarberDesk() {
  const { user } = useAuth();
  const isMaster = user?.role === "master" || user?.role === "admin";
  const [barbers, setBarbers] = useState([]);
  const [barberId, setBarberId] = useState("");
  const [desk, setDesk] = useState(null);
  const [catalog, setCatalog] = useState({ services: [], products: [] });
  const [starting, setStarting] = useState(null);   // { source, ref }
  const [finishing, setFinishing] = useState(null); // comanda
  const [survey, setSurvey] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (isMaster) api.get("/barbers").then(r => { setBarbers(r.data); if (r.data[0]) setBarberId(r.data[0].id); }).catch(() => {});
  }, [isMaster]);
  // Produtos: só o estoque da unidade do barbeiro
  useEffect(() => {
    if (isMaster && !barberId) return;
    api.get("/comandas-catalog", { params: isMaster ? { barber_id: barberId } : {} }).then(r => setCatalog(r.data)).catch(() => {});
  }, [isMaster, barberId]);

  const load = async () => {
    if (isMaster && !barberId) return;
    try {
      const { data } = await api.get("/barber/desk", { params: isMaster ? { barber_id: barberId } : {} });
      setDesk(data); setErr("");
    } catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  };
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); /* eslint-disable-next-line */ }, [barberId]);

  const call = async (q) => {
    try { await api.post(`/queue/${q.id}/call`, isMaster ? { barber_id: barberId } : {}); toast.success(`${q.user_name.split(" ")[0]} chamado`); load(); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const advance = async (q) => {
    try { await api.post(`/queue/${q.id}/advance`); toast.success(`${q.user_name.split(" ")[0]} adiantado para o 1º lugar`); load(); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  const replace = (c) => setDesk(d => d ? { ...d, open: d.open.map(x => x.id === c.id ? c : x) } : d);

  return (
    <div data-testid="barber-desk" className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="label-eyebrow text-brand">Meus atendimentos</div>
          {desk && <div className="flex items-center gap-4 mt-2"><Avatar name={desk.barber.name} photo={desk.barber.photo} size={56} ring />
            <div className="font-display text-3xl">{desk.barber.name} <span className="text-base text-neutral-400">· {desk.unit_name}</span></div></div>}
        </div>
        <div className="flex items-center gap-3">
          {isMaster && (
            <select value={barberId} onChange={e => setBarberId(e.target.value)} className="input-dark px-3 py-2 rounded text-sm">
              {barbers.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          <button onClick={load} className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2"><RefreshCw size={13} /> Atualizar</button>
        </div>
      </div>
      {err && <div className="border border-amber-500/40 bg-amber-500/5 p-5 text-sm text-amber-300">{err}</div>}

      {desk && (<>
        {desk.open.length > 0 && (
          <section>
            <div className="label-eyebrow mb-3 flex items-center gap-2"><Play size={13} /> Em atendimento</div>
            <div className="grid lg:grid-cols-2 gap-4">
              {desk.open.map(c => <OpenComanda key={c.id} c={c} onChange={replace} onFinish={() => setFinishing(c)} onReload={load} />)}
            </div>
          </section>
        )}

        <section>
          <div className="label-eyebrow mb-3 flex items-center gap-2"><Clock size={13} /> Agenda de hoje <span className="normal-case tracking-normal text-neutral-500">(aguardando chegada; quem a recepção confirmar vai para a fila abaixo)</span></div>
          {desk.appointments.length === 0 ? <Empty text="Nenhum agendamento pendente hoje." /> : (
            <div className="grid md:grid-cols-2 gap-3">
              {desk.appointments.map(a => (
                <Card key={a.id} title={`${a.time} · ${a.user_name}`} sub={a.service_name} plan={a.plan}
                  action={<StartBtn onClick={() => setStarting({ source: "appointment", ref: a })} />} />
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="label-eyebrow mb-3 flex items-center gap-2"><Users size={13} /> Fila da unidade</div>
          {desk.queue.length === 0 ? <Empty text="Ninguém na fila." /> : (
            <div className="grid md:grid-cols-2 gap-3">
              {desk.queue.map((q, i) => (
                <Card key={q.id} title={`${String(i + 1).padStart(2, "0")} · ${q.user_name}`} plan={q.plan}
                  sub={`${q.appointment_id ? `Agendado ${q.appt_time || ""} · presença confirmada · ` : ""}${q.service_name}${q.status === "in_service" ? " · chamado" : " · aguardando atendimento"}${q.advanced ? " · adiantado" : ""}`}
                  action={
                    <div className="flex flex-col items-end gap-2">
                      <StartBtn onClick={() => setStarting({ source: "queue", ref: q })} />
                      {q.status === "waiting" && (
                        <div className="flex gap-2">
                          <button onClick={() => call(q)} className="text-xs text-brand border border-brand/40 rounded-full px-3 py-1.5 inline-flex items-center gap-1"><Megaphone size={11} /> Chamar</button>
                          {i > 0 && !!q.appointment_id && <button onClick={() => advance(q)} className="text-xs text-sky-300 border border-sky-400/40 rounded-full px-3 py-1.5 inline-flex items-center gap-1"><ChevronsUp size={11} /> Adiantar</button>}
                        </div>
                      )}
                    </div>
                  } />
              ))}
            </div>
          )}
        </section>

        {desk.awaiting.length > 0 && (
          <section>
            <div className="label-eyebrow mb-3">Aguardando pagamento na recepção</div>
            <div className="grid md:grid-cols-2 gap-3">
              {desk.awaiting.map(c => <Card key={c.id} title={`Comanda #${c.number} · ${c.user_name}`} sub={c.items.map(i => i.name).join(" + ")}
                action={<span className="text-xs text-amber-300">Na recepção</span>} />)}
            </div>
          </section>
        )}
      </>)}

      {starting && <StartModal s={starting} services={catalog.services} barberId={isMaster ? barberId : undefined}
        onClose={() => setStarting(null)} onStarted={() => { setStarting(null); load(); }} />}
      {finishing && <FinishModal c={finishing} catalog={catalog}
        onClose={() => { setFinishing(null); load(); }} onDone={() => { setSurvey(finishing.id); setFinishing(null); load(); }} />}
      {survey && <SurveyModal source="comanda" refId={survey} onClose={() => setSurvey(null)} />}
    </div>
  );
}

function Empty({ text }) {
  return <div className="text-sm text-neutral-500 border border-dashed border-white/10 p-6 text-center">{text}</div>;
}

function Card({ title, sub, action, plan }) {
  return (
    <div className={`border p-5 flex items-center justify-between gap-4 ${plan ? "border-brand/30 bg-brand/5" : "border-white/5 bg-[#1D1F23]"}`}>
      <div><div className="font-medium text-lg">{title}</div><div className="text-sm text-neutral-400 mt-0.5">{sub}</div>{plan && <div className="mt-1"><PlanBadge plan={plan} /></div>}</div>
      {action}
    </div>
  );
}

function StartBtn({ onClick }) {
  return (
    <button onClick={onClick} className="btn-gold px-5 py-3 rounded-full text-sm inline-flex items-center gap-2 whitespace-nowrap">
      <Play size={13} /> Iniciar
    </button>
  );
}

// Leque de serviços do cliente: os do plano vêm marcados como "sem custo"
function useClientServices(userId, fallback) {
  const [data, setData] = useState({ plan: null, services: null });
  useEffect(() => {
    if (!userId) return;
    api.get(`/clients/${userId}/services`).then(r => setData(r.data)).catch(() => {});
  }, [userId]);
  return { plan: data.plan, services: data.services || fallback };
}

function FreeTag({ s }) {
  return s.included ? <div className="text-xs text-emerald-400 mt-0.5">Sem custo · plano</div> : null;
}

// Barbeiro não vê valores: o servidor nem envia preços. Aqui só descrições.
function Items({ c, onRemove }) {
  return (
    <div className="space-y-1.5 text-sm">
      {c.items.map(i => (
        <div key={i.id} className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            {i.kind === "product" ? <Package size={13} className="text-neutral-500" /> : <Scissors size={13} className="text-neutral-500" />}
            {i.qty > 1 ? `${i.qty}x ` : ""}{i.name}
            {i.added && <span className="text-xs text-brand">Acrescido</span>}
          </span>
          <span className="flex items-center gap-3">
            {i.included ? <span className="text-emerald-400 text-xs">Sem custo (plano)</span> : (i.price != null ? BRL(i.price * (i.qty || 1)) : null)}
            {onRemove && i.added && <button onClick={() => onRemove(i)} className="text-neutral-500 hover:text-red-400"><Trash2 size={14} /></button>}
          </span>
        </div>
      ))}
      {c.total != null && (
        <div className="flex justify-between border-t border-white/5 pt-2 font-display text-lg">
          <span>Total</span><span className="text-brand">{BRL(c.total)}</span>
        </div>
      )}
    </div>
  );
}

function OpenComanda({ c, onChange, onFinish, onReload }) {
  const remove = async (i) => {
    try { const { data } = await api.delete(`/comandas/${c.id}/items/${i.id}`); onChange(data); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const cancel = async () => {
    if (!window.confirm("Cancelar este atendimento? O cliente volta para a agenda/fila.")) return;
    try { await api.post(`/comandas/${c.id}/cancel`); onReload(); } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  return (
    <div className="border border-brand/40 bg-brand/5 p-5 space-y-4" data-testid={`open-${c.id}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs text-neutral-400">Comanda #{c.number}</div>
          <div className="font-display text-2xl">{c.user_name}</div>
          {c.service_changed && <div className="text-xs text-amber-300">Serviço alterado (agendado: {c.scheduled})</div>}
          <ChangeBarber kind="comanda" id={c.id} unitId={c.unit_id} current={c.barber_id} onDone={onReload} className="mt-1" />
        </div>
        <button onClick={cancel} className="text-xs text-neutral-500 hover:text-red-400">Cancelar</button>
      </div>
      <Items c={c} onRemove={remove} />
      <button onClick={onFinish} data-testid={`finish-${c.id}`} className="btn-gold w-full py-4 rounded-full text-sm inline-flex items-center justify-center gap-2">
        <Check size={14} /> Finalizar atendimento
      </button>
    </div>
  );
}

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-[70] bg-black/75 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="w-full max-w-xl border border-white/10 bg-[#141518] p-6 space-y-5 my-8">
        <div className="flex items-start justify-between gap-4">
          <div className="font-display text-2xl">{title}</div>
          <button onClick={onClose} className="text-neutral-400 hover:text-white"><X /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ServicePicker({ services, selected, onToggle }) {
  return (
    <div className="grid sm:grid-cols-2 gap-2 max-h-[50vh] overflow-y-auto">
      {services.map(s => {
        const on = selected.includes(s.id);
        return (
          <button key={s.id} type="button" onClick={() => onToggle(s.id)}
            className={`text-left p-3 border rounded ${on ? "border-brand bg-brand/10" : "border-white/10"}`}>
            <div className="text-sm">{s.name}</div>
            <div className="text-xs text-neutral-500">{s.category === "extra" ? "Extra" : "Principal"}</div>
            <FreeTag s={s} />
          </button>
        );
      })}
    </div>
  );
}

function StartModal({ s, services: allServices, barberId, onClose, onStarted }) {
  const { plan, services } = useClientServices(s.ref.user_id, allServices);
  const [editing, setEditing] = useState(false);
  const initial = (s.ref.items || []).map(i => i.id).filter(Boolean);
  const [sel, setSel] = useState(initial.length ? initial : [s.ref.service_id].filter(Boolean));
  const [busy, setBusy] = useState(false);
  const toggle = (id) => setSel(x => x.includes(id) ? x.filter(y => y !== id) : [...x, id]);
  const start = async (same) => {
    setBusy(true);
    try {
      await api.post("/comandas/start", { source: s.source, ref_id: s.ref.id, same_service: same, service_ids: same ? [] : sel, barber_id: barberId });
      toast.success("Atendimento iniciado"); onStarted();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  return (
    <Modal title={`Iniciar · ${s.ref.user_name}`} onClose={onClose}>
      <PlanBanner plan={plan || s.ref.plan} />
      {!editing ? (<>
        <div className="text-lg">O serviço que irá iniciar condiz com o que foi {s.source === "queue" ? "pedido na fila" : "agendado"}?</div>
        <div className="border border-white/10 p-4 font-display text-xl text-brand">{s.ref.service_name}</div>
        <div className="grid grid-cols-2 gap-3">
          <button disabled={busy} onClick={() => start(true)} data-testid="start-yes" className="btn-gold py-4 rounded-full text-sm inline-flex items-center justify-center gap-2"><Check size={14} /> Sim, continuar</button>
          <button disabled={busy} onClick={() => setEditing(true)} data-testid="start-no" className="btn-ghost-gold py-4 rounded-full text-sm inline-flex items-center justify-center gap-2"><Edit3 size={14} /> Não, editar</button>
        </div>
      </>) : (<>
        <div className="text-sm text-neutral-400">Escolha o que será feito agora:</div>
        <ServicePicker services={services} selected={sel} onToggle={toggle} />
        <button disabled={busy || !sel.length} onClick={() => start(false)} className="btn-gold w-full py-4 rounded-full text-sm disabled:opacity-40">
          Iniciar com {sel.length} serviço(s)
        </button>
      </>)}
    </Modal>
  );
}

export function FinishModal({ c: initial, catalog, onClose, onDone }) {
  const [c, setC] = useState(initial);
  const { plan, services: clientServices } = useClientServices(initial.user_id, catalog.services);
  const [step, setStep] = useState("ask"); // ask | add | service | product
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState(1);
  const add = async (kind, ref_id) => {
    setBusy(true);
    try { const { data } = await api.post(`/comandas/${c.id}/items`, { kind, ref_id, qty: kind === "product" ? qty : 1 }); setC(data); setStep("add"); setQty(1); toast.success("Acrescentado"); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  const remove = async (i) => {
    try { const { data } = await api.delete(`/comandas/${c.id}/items/${i.id}`); setC(data); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const finish = async () => {
    setBusy(true);
    try {
      const { data } = await api.post(`/comandas/${c.id}/finish`);
      toast.success(data.status === "paid" ? "Atendimento finalizado (nada a pagar)" : "Atendimento finalizado. Comanda pronta para receber.");
      onDone(data);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  const [buscaProd, setBuscaProd] = useState("");
  const products = useMemo(() => (catalog.products || []).filter(p => combina(p.name, buscaProd)), [catalog, buscaProd]);
  return (
    <Modal title={`Finalizar · ${c.user_name}`} onClose={onClose}>
      <PlanBanner plan={plan} />
      <Items c={c} onRemove={remove} />
      {step === "ask" && (<>
        <div className="text-lg pt-2">O cliente adicionou mais algum serviço ou produto?</div>
        <div className="grid grid-cols-2 gap-3">
          <button disabled={busy} onClick={() => setStep("add")} data-testid="finish-yes" className="btn-ghost-gold py-4 rounded-full text-sm">Sim</button>
          <button disabled={busy} onClick={finish} data-testid="finish-no" className="btn-gold py-4 rounded-full text-sm">Não, finalizar</button>
        </div>
      </>)}
      {step === "add" && (<>
        <div className="grid grid-cols-2 gap-3 pt-2">
          <button onClick={() => setStep("service")} data-testid="add-service" className="btn-ghost-gold py-4 rounded-full text-sm inline-flex items-center justify-center gap-2"><Plus size={14} /> Acrescer serviço</button>
          <button onClick={() => setStep("product")} data-testid="add-product" className="btn-ghost-gold py-4 rounded-full text-sm inline-flex items-center justify-center gap-2"><Package size={14} /> Acrescentar produto</button>
        </div>
        <button disabled={busy} onClick={finish} className="btn-gold w-full py-4 rounded-full text-sm">Finalizar atendimento</button>
      </>)}
      {step === "service" && (<>
        <div className="text-sm text-neutral-400">Toque no serviço para acrescentar:</div>
        <div className="grid sm:grid-cols-2 gap-2 max-h-[45vh] overflow-y-auto">
          {clientServices.map(s => (
            <button key={s.id} disabled={busy} onClick={() => add("service", s.id)} className={`text-left p-3 border rounded hover:border-brand ${s.included ? "border-emerald-500/40" : "border-white/10"}`}>
              <div className="text-sm">{s.name}</div>
              <FreeTag s={s} />
            </button>
          ))}
        </div>
        <button onClick={() => setStep("add")} className="text-xs text-neutral-400">Voltar</button>
      </>)}
      {step === "product" && (<>
        <div className="flex items-center gap-3 text-sm text-neutral-400">Quantidade
          <input type="number" min={1} value={qty} onChange={e => setQty(Math.max(1, Number(e.target.value) || 1))} className="input-dark w-20 px-3 py-2 rounded" />
        </div>
        <input value={buscaProd} onChange={e => setBuscaProd(e.target.value)} placeholder="Pesquisar produto…" data-testid="finish-search-product"
          className="input-dark w-full px-3 py-2.5 rounded text-sm" />
        {products.length === 0 ? <Empty text={buscaProd.trim() ? "Nenhum produto encontrado." : "Nenhum produto à venda no estoque."} /> : (
          <div className="grid sm:grid-cols-2 gap-2 max-h-[45vh] overflow-y-auto">
            {products.map(p => (
              <button key={p.id} disabled={busy} onClick={() => add("product", p.id)} className="text-left p-3 border border-white/10 rounded hover:border-brand">
                <div className="text-sm">{p.name}</div><div className="text-xs text-neutral-500">{p.quantity} em estoque</div>
              </button>
            ))}
          </div>
        )}
        <button onClick={() => setStep("add")} className="text-xs text-neutral-400">Voltar</button>
      </>)}
    </Modal>
  );
}
