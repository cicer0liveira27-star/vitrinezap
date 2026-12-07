import React from "react";
import { Plus, X } from "lucide-react";

const label = (s) => `${s.name}${s.included ? " · SEM CUSTO (plano)" : ""}`;

function Options({ services }) {
  const groups = [["principal", "Principais"], ["extra", "Extras"]];
  return groups.map(([cat, l]) => {
    const list = services.filter(s => (s.category || "principal") === cat);
    return list.length ? <optgroup key={cat} label={l}>{list.map(s => <option key={s.id} value={s.id}>{label(s)}</option>)}</optgroup> : null;
  });
}

/**
 * Serviço principal + serviços adicionais.
 * "Adicionar serviço" abre o primeiro adicional; depois aparece o "+" para quantos quiser.
 * value: { service_id, extra_ids: [] }
 */
export default function ServiceMulti({ services, value, onChange, selectClass = "input-dark w-full px-3 py-3 rounded text-sm", testid = "svc" }) {
  const extras = value.extra_ids || [];
  const setExtra = (i, id) => onChange({ ...value, extra_ids: extras.map((x, k) => (k === i ? id : x)) });
  const addRow = () => onChange({ ...value, extra_ids: [...extras, ""] });
  const delRow = (i) => onChange({ ...value, extra_ids: extras.filter((_, k) => k !== i) });
  const chosen = [value.service_id, ...extras].filter(Boolean).map(id => services.find(s => s.id === id)).filter(Boolean);

  return (
    <div className="space-y-2" data-testid={`${testid}-multi`}>
      <select value={value.service_id} onChange={e => onChange({ ...value, service_id: e.target.value })}
        data-testid={`${testid}-main`} className={selectClass}>
        <option value="">Serviço…</option>
        <Options services={services} />
      </select>
      {extras.map((id, i) => (
        <div key={i} className="flex gap-2 items-center">
          <select value={id} onChange={e => setExtra(i, e.target.value)} data-testid={`${testid}-extra-${i}`} className={selectClass}>
            <option value="">Serviço adicional…</option>
            <Options services={services} />
          </select>
          <button type="button" onClick={() => delRow(i)} title="Remover" className="text-neutral-500 hover:text-red-400 px-1"><X size={16} /></button>
        </div>
      ))}
      {extras.length === 0 ? (
        <button type="button" onClick={addRow} disabled={!value.service_id} data-testid={`${testid}-add`}
          className="btn-ghost-gold px-4 py-2 rounded-full text-xs inline-flex items-center gap-2 disabled:opacity-40">
          <Plus size={13} /> Adicionar serviço
        </button>
      ) : (
        <button type="button" onClick={addRow} data-testid={`${testid}-plus`} title="Mais um serviço"
          className="w-9 h-9 rounded-full border border-brand/60 text-brand hover:bg-brand/10 inline-flex items-center justify-center">
          <Plus size={16} />
        </button>
      )}
      {chosen.length > 1 && (
        <div className="text-[11px] text-neutral-400">
          {chosen.length} serviços: {chosen.map(s => s.name).join(" + ")}
          {chosen.some(s => s.included) && <span className="text-emerald-400"> · {chosen.filter(s => s.included).map(s => s.name).join(", ")} sem custo</span>}
        </div>
      )}
    </div>
  );
}

export const cleanExtras = (v) => (v.extra_ids || []).filter(Boolean);
