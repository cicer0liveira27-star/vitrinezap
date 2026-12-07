import React, { useState } from "react";

// Campos obrigatórios do cadastro do cliente: CPF, telefone, nascimento e endereço completo (com busca de CEP).
export const EMPTY_CLIENT = {
  name: "", cpf: "", sem_cpf: false, phone: "", birth_date: "",
  address: { cep: "", street: "", number: "", complement: "", district: "", city: "", state: "" },
};

const only = (v) => (v || "").replace(/\D/g, "");
export const maskCPF = (v) => only(v).slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
export const maskPhone = (v) => {
  const d = only(v).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`;
};
const maskCEP = (v) => only(v).slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2");

export default function ClientDataFields({ value, onChange, inputClass, labelClass = "text-xs text-neutral-400", withName = true }) {
  const [cepMsg, setCepMsg] = useState("");
  const v = value;
  const set = (k, mask) => (e) => onChange({ ...v, [k]: mask ? mask(e.target.value) : e.target.value });
  const setA = (k) => (e) => onChange({ ...v, address: { ...v.address, [k]: k === "cep" ? maskCEP(e.target.value) : k === "state" ? e.target.value.toUpperCase().slice(0, 2) : e.target.value } });

  const lookupCep = async () => {
    const cep = only(v.address.cep);
    if (cep.length !== 8) return;
    setCepMsg("Buscando endereço…");
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const j = await r.json();
      if (j.erro) { setCepMsg("CEP não encontrado. Preencha o endereço."); return; }
      onChange({ ...v, address: { ...v.address, street: j.logradouro || v.address.street, district: j.bairro || v.address.district,
        city: j.localidade || v.address.city, state: (j.uf || v.address.state || "").toUpperCase() } });
      setCepMsg("");
    } catch { setCepMsg("Não foi possível buscar o CEP. Preencha o endereço."); }
  };

  return (
    <div className="grid sm:grid-cols-2 gap-3">
      {withName && (
        <label className={`${labelClass} sm:col-span-2`}>Nome completo *
          <input required value={v.name} onChange={set("name")} className={inputClass} data-testid="cd-name" />
        </label>
      )}
      <label className={labelClass}>CPF {v.sem_cpf ? "" : "*"}
        <input required={!v.sem_cpf} disabled={!!v.sem_cpf} inputMode="numeric" placeholder={v.sem_cpf ? "Sem CPF (o sistema cria uma identificação)" : "000.000.000-00"}
          value={v.sem_cpf ? "" : v.cpf} onChange={set("cpf", maskCPF)} className={`${inputClass} ${v.sem_cpf ? "opacity-50" : ""}`} data-testid="cd-cpf" />
        <span className="flex items-center gap-2 mt-1 text-[11px] text-neutral-400 cursor-pointer">
          <input type="checkbox" checked={!!v.sem_cpf} onChange={e => onChange({ ...v, sem_cpf: e.target.checked, cpf: e.target.checked ? "" : v.cpf })} data-testid="cd-sem-cpf" />
          Não possui CPF (ex.: menor de idade)
        </span>
      </label>
      <label className={labelClass}>Telefone (WhatsApp) *
        <input required inputMode="tel" placeholder="(81) 90000-0000" value={v.phone} onChange={set("phone", maskPhone)} className={inputClass} data-testid="cd-phone" />
      </label>
      <label className={labelClass}>Data de nascimento *
        <input required type="date" value={v.birth_date} onChange={set("birth_date")} className={inputClass} data-testid="cd-birth" />
      </label>
      <label className={labelClass}>CEP *
        <input required inputMode="numeric" placeholder="00000-000" value={v.address.cep} onChange={setA("cep")} onBlur={lookupCep} className={inputClass} data-testid="cd-cep" />
        {cepMsg && <span className="block mt-1 text-[11px] text-neutral-500">{cepMsg}</span>}
      </label>
      <label className={`${labelClass} sm:col-span-2`}>Rua *
        <input required value={v.address.street} onChange={setA("street")} className={inputClass} data-testid="cd-street" />
      </label>
      <label className={labelClass}>Número *
        <input required value={v.address.number} onChange={setA("number")} className={inputClass} data-testid="cd-number" />
      </label>
      <label className={labelClass}>Complemento
        <input value={v.address.complement} onChange={setA("complement")} placeholder="Apto, bloco… (opcional)" className={inputClass} />
      </label>
      <label className={labelClass}>Bairro *
        <input required value={v.address.district} onChange={setA("district")} className={inputClass} data-testid="cd-district" />
      </label>
      <div className="grid grid-cols-3 gap-3">
        <label className={`${labelClass} col-span-2`}>Cidade *
          <input required value={v.address.city} onChange={setA("city")} className={inputClass} data-testid="cd-city" />
        </label>
        <label className={labelClass}>UF *
          <input required value={v.address.state} onChange={setA("state")} placeholder="PE" className={inputClass} data-testid="cd-state" />
        </label>
      </div>
    </div>
  );
}
