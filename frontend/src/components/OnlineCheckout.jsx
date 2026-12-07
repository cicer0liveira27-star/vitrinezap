import React, { useEffect, useRef, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { QrCode, CreditCard, Copy, CheckCircle2, Lock, FlaskConical } from "lucide-react";
import { BRL } from "./PixBox";

const PAGARME_TOKENS = "https://api.pagar.me/core/v5/tokens";
const inp = "input-dark w-full px-3 py-2 rounded text-sm";
const LABEL = { pix: "PIX", credit_card: "Crédito", debit_card: "Débito" };

function brandOf(num) {
  const n = num.replace(/\D/g, "");
  if (/^4/.test(n)) return "visa";
  if (/^(5[1-5]|2[2-7])/.test(n)) return "mastercard";
  if (/^3[47]/.test(n)) return "amex";
  if (/^(4011|4312|4389|4514|4576|5041|5066|5067|509|6277|6362|6363|650|6516|6550)/.test(n)) return "elo";
  if (/^(38|60)/.test(n)) return "hipercard";
  return "cartão";
}

function parseExp(exp) {
  const [mm, yy = ""] = exp.split("/").map(s => s.trim());
  return { exp_month: Number(mm), exp_year: Number(yy.length === 2 ? "20" + yy : yy) };
}

// Gera o token do cartão direto na Pagar.me (o número do cartão não passa pelo nosso servidor)
async function tokenizeCard(publicKey, c) {
  const { exp_month, exp_year } = parseExp(c.exp);
  const res = await fetch(`${PAGARME_TOKENS}?appId=${encodeURIComponent(publicKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "card", card: {
      number: c.number.replace(/\D/g, ""), holder_name: c.holder.trim(), exp_month, exp_year, cvv: c.cvv.replace(/\D/g, ""),
    } }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) throw new Error(data.message || "Cartão inválido. Confira os dados.");
  return data.id;
}

// mode="pay" (pagar mensalidade) ou mode="save" (só cadastrar cartão)
export default function OnlineCheckout({ config, amount, profile, savedCard, onPaid, mode = "pay" }) {
  const demo = config.mode === "demo";
  const saveOnly = mode === "save";
  const [method, setMethod] = useState(saveOnly ? "credit_card" : config.methods[0]);
  const [useSaved, setUseSaved] = useState(!!savedCard);
  const [saveCard, setSaveCard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pix, setPix] = useState(null);
  const [paid, setPaid] = useState(false);
  const [extra, setExtra] = useState({ cpf: "", phone: "" });
  const [card, setCard] = useState({ number: "", holder: "", exp: "", cvv: "", installments: 1,
    zip_code: "", street: "", number_addr: "", district: "", city: "", state: "" });
  const timer = useRef(null);

  const needCpf = !profile?.cpf;
  const needPhone = !profile?.phone;
  const showCardForm = method !== "pix" && !(method === "credit_card" && useSaved && savedCard && !saveOnly);

  useEffect(() => () => clearInterval(timer.current), []);
  useEffect(() => { setUseSaved(!!savedCard); }, [savedCard]);
  useEffect(() => {
    const a = profile?.address || {};
    setCard(c => ({ ...c, street: a.street || "", number_addr: a.number || "", district: a.district || "",
                    city: a.city || "", state: a.state || "" }));
  }, [profile]);

  const done = (msg) => {
    setPaid(true); clearInterval(timer.current);
    toast.success(msg || "Pagamento aprovado! Seu plano está em dia.");
    onPaid && onPaid();
  };

  const watchPix = (id) => {
    clearInterval(timer.current);
    timer.current = setInterval(async () => {
      try { const { data } = await api.get(`/me/subscription/pay/${id}`); if (data.status === "paid") done(); }
      catch { /* tenta de novo */ }
    }, 5000);
  };

  const cardPayload = async () => {
    const token = demo ? "demo" : await tokenizeCard(config.public_key, card);
    return {
      token, installments: Number(card.installments) || 1, zip_code: card.zip_code, street: card.street,
      number: card.number_addr, district: card.district, city: card.city, state: card.state,
      save: saveOnly || saveCard,
      ...(demo ? { last4: card.number.replace(/\D/g, "").slice(-4), brand: brandOf(card.number), ...parseExp(card.exp) } : {}),
    };
  };

  const submit = async (e) => {
    e && e.preventDefault();
    setBusy(true);
    try {
      const who = { cpf: needCpf ? extra.cpf : undefined, phone: needPhone ? extra.phone : undefined };
      if (saveOnly) {
        await api.post("/me/cards", { card: await cardPayload(), ...who });
        done("Cartão cadastrado!");
        return;
      }
      const body = { method, ...who };
      if (method !== "pix") {
        if (showCardForm) body.card = await cardPayload();
        else body.use_saved_card = true;
      }
      const { data } = await api.post("/me/subscription/pay", body);
      if (data.status === "paid") done();
      else if (method === "pix") { setPix(data); watchPix(data.payment_id); }
      else toast.error(data.message || "Pagamento não aprovado");
    } catch (err) {
      toast.error(err.response ? formatApiError(err.response.data?.detail) : err.message);
    } finally { setBusy(false); }
  };

  const simulate = async () => {
    try { await api.post(`/me/subscription/pay/${pix.payment_id}/simulate`); done(); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(pix.qr_code); toast.success("Código PIX copiado"); } catch {}
  };
  const setC = (k) => (e) => setCard({ ...card, [k]: e.target.value });

  if (paid) {
    return (
      <div className="border border-emerald-500/40 bg-emerald-500/5 p-5 text-sm flex items-center gap-3" data-testid="checkout-paid">
        <CheckCircle2 className="text-emerald-400" /> {saveOnly ? "Cartão cadastrado." : "Pagamento confirmado. Obrigado!"}
      </div>
    );
  }

  return (
    <div className="border border-white/10 bg-[#1D1F23] p-5" data-testid="online-checkout">
      {demo && (
        <div className="mb-4 border border-amber-500/40 bg-amber-500/5 p-3 text-xs text-amber-300 flex gap-2">
          <FlaskConical size={14} className="shrink-0 mt-0.5" />
          <div>
            <strong>Modo teste</strong> (só a equipe vê). Nenhuma cobrança é feita e nada entra no caixa.
            Use qualquer cartão, por exemplo 4111 1111 1111 1111, validade 12/30, CVV 123.
            Cartão com final 0002 simula recusa.
          </div>
        </div>
      )}

      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        {saveOnly ? <div className="label-eyebrow">Cadastrar cartão de crédito</div> : (
          <div className="flex gap-2">
            {config.methods.map(m => (
              <button key={m} type="button" onClick={() => { setMethod(m); setPix(null); clearInterval(timer.current); }}
                className={`px-4 py-2 text-xs border inline-flex items-center gap-2
                  ${method === m ? "border-brand text-brand" : "border-white/10 text-neutral-400"}`}>
                {m === "pix" ? <QrCode size={13} /> : <CreditCard size={13} />} {LABEL[m]}
              </button>
            ))}
          </div>
        )}
        {!saveOnly && <div className="font-display text-2xl text-brand">{BRL(amount)}</div>}
      </div>

      {(needCpf || needPhone) && !pix && (
        <div className="grid sm:grid-cols-2 gap-3 mb-4">
          {needCpf && <input required placeholder="Seu CPF" value={extra.cpf} onChange={e => setExtra({ ...extra, cpf: e.target.value })} className={inp} />}
          {needPhone && <input required placeholder="Seu celular com DDD" value={extra.phone} onChange={e => setExtra({ ...extra, phone: e.target.value })} className={inp} />}
        </div>
      )}

      {method === "pix" && !saveOnly && (
        pix ? (
          <div className="flex flex-col sm:flex-row gap-5 items-center">
            {pix.qr_code_url
              ? <img src={pix.qr_code_url} alt="QR Code PIX" className="w-44 h-44 bg-white p-2 rounded" />
              : <div className="w-44 h-44 border border-dashed border-white/10 flex items-center justify-center text-xs text-neutral-500 text-center p-3"><QrCode size={28} /></div>}
            <div className="flex-1 min-w-0 w-full">
              <div className="text-sm text-neutral-300 mb-2">Escaneie o QR Code ou copie o código. A confirmação aparece aqui sozinha.</div>
              <div className="text-[11px] font-mono break-all bg-[#141518] border border-white/10 p-2 rounded max-h-24 overflow-auto">{pix.qr_code}</div>
              <div className="flex flex-wrap gap-3 mt-3">
                <button onClick={copy} className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
                  <Copy size={13} /> Copiar código PIX
                </button>
                {demo && (
                  <button onClick={simulate} data-testid="simulate-pix"
                    className="px-4 py-2 rounded-full text-xs border border-amber-500/50 text-amber-300">
                    Simular pagamento aprovado
                  </button>
                )}
              </div>
              <div className="text-xs text-amber-400 mt-3 animate-pulse">Aguardando pagamento… (válido por 30 minutos)</div>
            </div>
          </div>
        ) : (
          <button onClick={submit} disabled={busy} data-testid="pay-pix" className="btn-gold px-6 py-3 rounded-full text-sm">
            {busy ? "Gerando…" : "Gerar PIX"}
          </button>
        )
      )}

      {(method !== "pix" || saveOnly) && (
        <form onSubmit={submit} className="space-y-3" data-testid="card-form">
          {method === "credit_card" && savedCard && !saveOnly && (
            <div className="space-y-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" checked={useSaved} onChange={() => setUseSaved(true)} />
                Cartão salvo <span className="">{savedCard.brand}</span> •••• {savedCard.last4}
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" checked={!useSaved} onChange={() => setUseSaved(false)} /> Outro cartão
              </label>
            </div>
          )}

          {showCardForm && (<>
            <div className="grid sm:grid-cols-2 gap-3">
              <input required inputMode="numeric" autoComplete="cc-number" placeholder="Número do cartão" value={card.number} onChange={setC("number")} className={inp + " sm:col-span-2"} />
              <input required autoComplete="cc-name" placeholder="Nome impresso no cartão" value={card.holder} onChange={setC("holder")} className={inp + " sm:col-span-2"} />
              <input required autoComplete="cc-exp" placeholder="Validade (MM/AA)" value={card.exp} onChange={setC("exp")} className={inp} />
              <input required inputMode="numeric" autoComplete="cc-csc" placeholder="CVV" value={card.cvv} onChange={setC("cvv")} className={inp} />
            </div>
            <div className="text-xs text-neutral-500 pt-2">Endereço de cobrança do cartão</div>
            <div className="grid sm:grid-cols-3 gap-3">
              <input required placeholder="CEP" value={card.zip_code} onChange={setC("zip_code")} className={inp} />
              <input required placeholder="Rua" value={card.street} onChange={setC("street")} className={inp + " sm:col-span-2"} />
              <input required placeholder="Número" value={card.number_addr} onChange={setC("number_addr")} className={inp} />
              <input placeholder="Bairro" value={card.district} onChange={setC("district")} className={inp} />
              <div className="grid grid-cols-3 gap-3">
                <input required placeholder="Cidade" value={card.city} onChange={setC("city")} className={inp + " col-span-2"} />
                <input required placeholder="UF" maxLength={2} value={card.state} onChange={setC("state")} className={inp} />
              </div>
            </div>
            {method === "credit_card" && !saveOnly && (
              <label className="flex items-center gap-2 text-sm text-neutral-300">
                <input type="checkbox" checked={saveCard} onChange={e => setSaveCard(e.target.checked)} />
                Salvar este cartão para as próximas mensalidades
              </label>
            )}
          </>)}

          {method === "credit_card" && !saveOnly && config.max_installments > 1 && (
            <select value={card.installments} onChange={setC("installments")} className={inp}>
              {Array.from({ length: config.max_installments }, (_, i) => i + 1).map(n =>
                <option key={n} value={n}>{n}x de {BRL(amount / n)}</option>)}
            </select>
          )}
          <button disabled={busy} data-testid="pay-card" className="btn-gold px-6 py-3 rounded-full text-sm">
            {busy ? "Processando…" : saveOnly ? "Salvar cartão" : `Pagar ${BRL(amount)} no ${LABEL[method].toLowerCase()}`}
          </button>
        </form>
      )}

      <div className="text-[11px] text-neutral-500 mt-4 flex items-center gap-1.5">
        <Lock size={11} /> Pagamento processado pela Pagar.me. O número do cartão não fica salvo no site.
      </div>
    </div>
  );
}
