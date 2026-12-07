import React from "react";

const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];   // 0 = segunda ... 6 = domingo

/** Dias da semana em que o plano pode ser usado. Lista vazia = todos os dias. */
export default function DiasPlano({ value = [], onChange }) {
  const todos = !value.length || value.length === 7;
  const toggle = (i) => {
    const atual = todos ? [0, 1, 2, 3, 4, 5, 6] : value;
    const v = atual.includes(i) ? atual.filter(x => x !== i) : [...atual, i].sort((a, b) => a - b);
    if (!v.length) return;   // pelo menos um dia
    onChange(v.length === 7 ? [] : v);
  };
  return (
    <div className="mt-3" data-testid="dias-plano">
      <div className="text-xs text-neutral-400">Dias em que o plano pode ser usado</div>
      <div className="flex flex-wrap gap-1.5 mt-1">
        {DIAS.map((d, i) => {
          const on = todos || value.includes(i);
          return (
            <button type="button" key={d} onClick={() => toggle(i)} aria-pressed={on} data-testid={`dia-plano-${i}`}
              className={`px-2.5 py-1 rounded text-xs border transition-colors ${on ? "border-brand text-brand bg-brand/10" : "border-white/10 text-neutral-500 hover:text-neutral-300"}`}>
              {d}
            </button>
          );
        })}
      </div>
      <div className="text-[11px] text-neutral-500 mt-1">
        {todos ? "Vale todos os dias." : "Nos outros dias, o cliente do plano paga o serviço normalmente."}
      </div>
    </div>
  );
}
