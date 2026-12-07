import React from "react";
import { Crown, X, CheckCircle2, AlertTriangle } from "lucide-react";
import { dBR } from "../lib/dates";

// Selo curto do plano (listas da fila/agenda)
export function PlanBadge({ plan }) {
  if (!plan) return null;
  const late = plan.status === "atrasado";
  return (
    <span className={`text-[9px] px-2 py-0.5 border inline-flex items-center gap-1 ${late ? "border-red-500/50 text-red-400" : "border-brand/60 text-brand"}`}>
      <Crown size={10} /> {plan.plan_name}{late ? " · atrasado" : plan.vale_hoje === false ? " · não vale hoje" : ""}
    </span>
  );
}

// Faixa dentro de outros modais (ex.: iniciar atendimento)
export function PlanBanner({ plan }) {
  if (!plan) return null;
  const late = plan.status === "atrasado";
  return (
    <div data-testid="plan-banner" className={`border p-4 ${late ? "border-red-500/50 bg-red-500/5" : "border-brand/50 bg-brand/10"}`}>
      <div className="flex items-center gap-2 font-medium"><Crown size={16} className="text-brand" /> Cliente optante de plano · {plan.plan_name}</div>
      {late ? (
        <div className="text-xs text-red-300 mt-1 flex items-center gap-1"><AlertTriangle size={12} /> Plano atrasado{plan.due_date ? ` (venceu ${dBR(plan.due_date)})` : ""}: os serviços são cobrados até regularizar.</div>
      ) : plan.vale_hoje === false ? (
        <div className="text-xs text-amber-200 mt-1 flex items-center gap-1"><AlertTriangle size={12} /> O plano vale só {plan.dias_texto}: hoje os serviços são cobrados normalmente.</div>
      ) : plan.included_services?.length > 0 && (
        <div className="text-xs text-neutral-300 mt-1">Sem custo: <span className="text-emerald-400">{plan.included_services.join(", ")}</span></div>
      )}
      {!late && (plan.extras || []).length > 0 && (
        <div className="text-xs text-neutral-300 mt-1">Adicionais no mês: {plan.extras.map(x => (
          <span key={x.service} className={x.usados >= x.limite ? "text-red-300" : "text-emerald-400"}>{x.service} {Math.min(x.usados, x.limite)}/{x.limite} </span>
        ))}</div>
      )}
    </div>
  );
}

/** Pop-up "Cliente optante de plano - descrição do plano". onContinue opcional (ex.: iniciar atendimento). */
export default function PlanPopup({ name, plan, onClose, onContinue, continueLabel = "Continuar" }) {
  if (!plan) return null;
  const late = plan.status === "atrasado";
  return (
    <div className="fixed inset-0 z-[85] bg-black/75 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} data-testid="plan-popup" className="w-full max-w-md border border-brand/50 bg-[#141518] p-6 space-y-4 my-16">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-brand text-xs"><Crown size={15} /> Cliente optante de plano</div>
            <div className="font-display text-3xl mt-1">Plano {plan.plan_name}</div>
            {name && <div className="text-sm text-neutral-400">{name}</div>}
          </div>
          <button onClick={onClose} className="text-neutral-400 hover:text-white"><X /></button>
        </div>
        {late ? (
          <div className="border border-red-500/40 bg-red-500/5 p-3 text-sm text-red-300 flex gap-2">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
            <span>Plano <strong>atrasado</strong>{plan.due_date ? ` desde ${dBR(plan.due_date)}` : ""}. Enquanto não regularizar, os serviços são cobrados normalmente.</span>
          </div>
        ) : (
          <div className="text-xs text-emerald-400">Plano em dia{plan.due_date ? ` · próximo vencimento ${dBR(plan.due_date)}` : ""}</div>
        )}
        {plan.benefits?.length > 0 && (
          <div>
            <div className="label-eyebrow mb-1">O que o plano inclui</div>
            <ul className="text-sm text-neutral-300 space-y-0.5">{plan.benefits.map(b => <li key={b}>• {b}</li>)}</ul>
          </div>
        )}
        {!late && plan.included_services?.length > 0 && (
          <div>
            <div className="label-eyebrow mb-1">Serviços sem custo</div>
            <ul className="text-sm space-y-0.5">{plan.included_services.map(s => <li key={s} className="flex items-center gap-2 text-emerald-400"><CheckCircle2 size={13} /> {s}</li>)}</ul>
            {(plan.extras || []).map(x => (
              <div key={x.service} className={`text-sm flex items-center gap-2 mt-0.5 ${x.usados >= x.limite ? "text-red-300" : "text-emerald-400"}`}>
                <CheckCircle2 size={13} /> {x.service}: {Math.max(x.limite - x.usados, 0)} de {x.limite} restantes no mês
              </div>
            ))}
            <div className="text-[11px] text-neutral-500 mt-2">Outros serviços ou produtos fora do plano são cobrados normalmente.</div>
          </div>
        )}
        <button onClick={onContinue || onClose} data-testid="plan-popup-ok" className="btn-gold w-full py-3 rounded-full text-sm">
          {onContinue ? continueLabel : "Entendi"}
        </button>
      </div>
    </div>
  );
}
