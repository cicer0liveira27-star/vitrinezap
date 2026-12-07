import React, { useEffect, useRef, useState } from "react";
import { Maximize, LogOut, Volume2 } from "lucide-react";
import { tenantNow, ShopLogo } from "../contexts/TenantContext";

const API = `${process.env.REACT_APP_BACKEND_URL || ""}/api`;
const KEY = "bdl_tv";
const pad = (n) => String(n || "").padStart(2, "0");

// Chamada sonora discreta: três notas suaves (estilo aeroporto), sem estridência
function chime(ctx) {
  const notes = [659.25, 830.61, 987.77];
  const t0 = ctx.currentTime + 0.05;
  notes.forEach((f, i) => {
    const t = t0 + i * 0.32;
    [1, 2].forEach((mult, k) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f * mult;
      const peak = k === 0 ? 0.16 : 0.03;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.connect(g); g.connect(ctx.destination);
      o.start(t); o.stop(t + 1.7);
    });
  });
  return 0.32 * notes.length * 1000 + 700;
}

// Vozes carregam depois (Chrome): guarda a melhor voz em português quando ficar disponível
let VOZ = null;
function escolherVoz() {
  try {
    const vs = (window.speechSynthesis?.getVoices() || []).filter(v => (v.lang || "").toLowerCase().replace("_", "-").startsWith("pt"));
    VOZ = vs.find(v => /pt-br/i.test(v.lang) && /google/i.test(v.name))
      || vs.find(v => /pt-br/i.test(v.lang) && /luciana|francisca|maria|thalita|female/i.test(v.name))
      || vs.find(v => /pt-br/i.test(v.lang)) || vs[0] || null;
  } catch { VOZ = null; }
  return VOZ;
}
if (typeof window !== "undefined" && window.speechSynthesis) {
  escolherVoz();
  window.speechSynthesis.onvoiceschanged = escolherVoz;
}

function speak(text) {
  return new Promise((resolve) => {
    try {
      const synth = window.speechSynthesis;
      if (!synth) { resolve(); return; }
      synth.cancel();          // destrava a fila de fala (Chrome às vezes fica "preso")
      synth.resume();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "pt-BR"; u.rate = 0.92; u.pitch = 1; u.volume = 1;
      const voz = VOZ || escolherVoz();
      if (voz) u.voice = voz;
      let fim = false;
      const acabar = () => { if (!fim) { fim = true; resolve(); } };
      u.onend = acabar; u.onerror = acabar;
      setTimeout(() => synth.speak(u), 80);
      setTimeout(acabar, Math.max(6000, text.length * 120));
    } catch { resolve(); }
  });
}

// Voz do servidor (mp3 em português) tocada pelo próprio alto-falante liberado no toque; se falhar, usa a voz do navegador
async function falarServidor(ctx, token, texto) {
  const r = await fetch(`${API}/tv/voz`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ texto }) });
  if (!r.ok) throw new Error("voz");
  const buf = await r.arrayBuffer();
  const audio = await new Promise((ok, err) => ctx.decodeAudioData(buf, ok, err));
  try { await ctx.resume(); } catch {}
  const src = ctx.createBufferSource();
  src.buffer = audio; src.connect(ctx.destination); src.start();
  await new Promise(res => setTimeout(res, audio.duration * 1000 + 250));
}

function Login({ onLogin }) {
  const [units, setUnits] = useState([]);
  const [unit, setUnit] = useState("");
  const [pwd, setPwd] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch(`${API}/units`).then(r => r.json()).then(setUnits).catch(() => {}); }, []);
  const submit = async (e) => {
    e.preventDefault(); setErr("");
    if (!unit) { setErr("Escolha a unidade desta TV"); return; }
    setBusy(true);
    try {
      const r = await fetch(`${API}/tv/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ unit_id: unit, password: pwd }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || "Não foi possível entrar");
      try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {}
      onLogin(d);
    } catch (e2) { setErr(e2.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[200] bg-[#0A0A0B] text-white flex items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-md border border-brand/30 bg-[#141518] p-8 space-y-5">
        <div>
          <div className="text-xs uppercase tracking-[0.3em] text-brand">Acesso TV</div>
          <div className="font-display text-3xl mt-1">Chamador da fila</div>
          <div className="text-sm text-neutral-400 mt-1">Escolha a unidade desta TV.</div>
        </div>
        <div className="grid gap-2">
          {units.map(u => (
            <button type="button" key={u.id} onClick={() => setUnit(u.id)}
              className={`py-3 border text-sm uppercase tracking-widest ${unit === u.id ? "border-brand text-brand bg-brand/10" : "border-white/10 text-neutral-300"}`}>{u.name}</button>
          ))}
        </div>
        <input type="password" value={pwd} onChange={e => setPwd(e.target.value)} placeholder="Senha do acesso TV"
          className="input-dark w-full px-4 py-3 rounded" autoComplete="current-password" />
        {err && <div className="text-sm text-red-300">{err}</div>}
        <button disabled={busy} className="btn-gold w-full py-3 rounded-full text-xs uppercase tracking-widest disabled:opacity-50">{busy ? "Entrando…" : "Entrar"}</button>
      </form>
    </div>
  );
}

export default function TvPanel() {
  const [auth, setAuth] = useState(() => { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } });
  const [data, setData] = useState(null);
  const [som, setSom] = useState(false);
  const [destaque, setDestaque] = useState(null);
  const [hora, setHora] = useState(new Date());
  const [vozOk, setVozOk] = useState(true);
  const ctxRef = useRef(null);
  const vistos = useRef(null);
  const fila = useRef([]);
  const falando = useRef(false);

  const sair = () => { try { localStorage.removeItem(KEY); } catch {} setAuth(null); setData(null); vistos.current = null; };

  const falar = async (texto) => {
    if (ctxRef.current && auth?.token) {
      try { await falarServidor(ctxRef.current, auth.token, texto); setVozOk(true); return; }
      catch { /* sem a voz do servidor: tenta a do navegador */ }
    }
    if (VOZ || escolherVoz()) { await speak(texto); return; }
    setVozOk(false);
  };

  const anunciar = async () => {
    if (falando.current) return;
    falando.current = true;
    while (fila.current.length) {
      const x = fila.current.shift();
      setDestaque(x.id);
      const cli = x.nome_falado || x.primeiro_nome;
      const barb = x.barbeiro_falado || x.barbeiro;
      const msg = `Senha ${x.senha}. ${cli}, por favor, dirija-se à cadeira do barbeiro ${barb}.`;
      if (ctxRef.current) {
        try { await ctxRef.current.resume(); } catch {}
        await new Promise(r => setTimeout(r, chime(ctxRef.current)));
        await falar(msg);
        await new Promise(r => setTimeout(r, 1200));
        await falar(`${cli}, cadeira do barbeiro ${barb}.`);
      }
      await new Promise(r => setTimeout(r, 6000));
    }
    setDestaque(null);
    falando.current = false;
  };

  useEffect(() => {
    if (!auth) return;
    let ativo = true;
    const load = async () => {
      try {
        const r = await fetch(`${API}/tv/fila`, { headers: { Authorization: `Bearer ${auth.token}` } });
        if (r.status === 401) { sair(); return; }
        const d = await r.json();
        if (!ativo) return;
        setData(d);
        // chave de cada chamada: muda quando o cliente é chamado ou quando a equipe aperta "Chamar de novo"
        const chave = (x) => `${x.called_at || ""}|${x.recalled_at || ""}`;
        const mapa = new Map(d.em_atendimento.map(x => [x.id, chave(x)]));
        if (vistos.current === null) { vistos.current = mapa; return; }   // ao abrir, não anuncia quem já estava sendo atendido
        const novos = d.em_atendimento.filter(x => vistos.current.get(x.id) !== chave(x)).reverse();
        vistos.current = mapa;
        if (novos.length) { fila.current.push(...novos); anunciar(); }
      } catch { /* sem internet: tenta de novo */ }
    };
    load();
    const t = setInterval(load, 3000);
    return () => { ativo = false; clearInterval(t); };
    // eslint-disable-next-line
  }, [auth]);

  useEffect(() => { const t = setInterval(() => setHora(new Date()), 1000); return () => clearInterval(t); }, []);
  // instalar esta tela na TV/tablet abre direto o chamador (manifesto e nome próprios)
  useEffect(() => {
    const link = document.querySelector('link[rel="manifest"]');
    const titulo = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    const antes = { href: link?.getAttribute("href"), titulo: titulo?.getAttribute("content"), doc: document.title };
    if (link) link.setAttribute("href", "/manifest-tv.json?v=1");
    if (titulo) titulo.setAttribute("content", "Chamador");
    document.title = `Chamador · ${tenantNow().name}`;
    return () => {
      if (link && antes.href) link.setAttribute("href", antes.href);
      if (titulo && antes.titulo) titulo.setAttribute("content", antes.titulo);
      document.title = antes.doc;
    };
  }, []);
  useEffect(() => {
    let lock = null;
    const pedir = async () => { try { lock = await navigator.wakeLock?.request("screen"); } catch {} };
    pedir();
    const vis = () => document.visibilityState === "visible" && pedir();
    document.addEventListener("visibilitychange", vis);
    return () => { document.removeEventListener("visibilitychange", vis); try { lock && lock.release(); } catch {} };
  }, []);

  const ativarSom = () => {
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      ctxRef.current = ctxRef.current || new C();
      ctxRef.current.resume();
      chime(ctxRef.current);
      // o navegador só libera a voz depois de falar algo dentro do toque
      if (window.speechSynthesis) {
        escolherVoz();
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(" ");
        u.lang = "pt-BR"; if (VOZ) u.voice = VOZ;
        window.speechSynthesis.speak(u);
      }
    } catch {}
    setSom(true);
    setTimeout(() => falar("Chamador ativado"), 1600);
  };
  const telaCheia = () => { try { document.documentElement.requestFullscreen(); } catch {} };

  const chamarDeNovo = (x) => {
    if (!som) { ativarSom(); }
    fila.current.push(x);
    anunciar();
  };

  if (!auth) return <Login onLogin={setAuth} />;

  const chamado = data?.em_atendimento?.[0];
  const aguardando = data?.aguardando || [];
  const historico = data?.historico || [];
  // tamanhos que acompanham a tela (TV pequena, TV grande, monitor ou tablet em pé)
  const fs = (min, vw, max) => ({ fontSize: `clamp(${min}rem, ${vw}vmin, ${max}rem)` });
  const Origem = ({ x }) => (
    <span className={`uppercase tracking-widest px-2 py-0.5 border ${x.origem === "Agendamento" ? "border-sky-400/50 text-sky-300" : "border-white/15 text-neutral-400"}`}
      style={fs(0.55, 1.3, 0.9)}>{x.origem}{x.horario ? ` · ${x.horario}` : ""}</span>
  );

  return (
    <div className="fixed inset-0 z-[200] bg-[#0A0A0B] text-white flex flex-col overflow-hidden" style={{ touchAction: "manipulation" }}>
      <header className="flex items-center justify-between gap-4 border-b border-white/5" style={{ padding: "clamp(0.6rem, 2vmin, 1.5rem) clamp(0.8rem, 3vmin, 2.5rem)" }}>
        <div className="min-w-0">
          <div style={{ height: "clamp(1.6rem, 6vmin, 4.5rem)" }} className="flex items-center gap-3"><ShopLogo className={tenantNow().logo ? "h-full w-auto" : "h-full aspect-square"} />{!tenantNow().logo && <span className="font-display">{tenantNow().name}</span>}</div>
          <div className="font-display truncate" style={fs(1.1, 4, 2.6)}>{data?.unit_name || auth.unit_name}</div>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right">
            <div className="font-display leading-none tabular-nums" style={fs(1.4, 5.5, 4)}>{hora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</div>
            <div className="uppercase tracking-widest text-neutral-500" style={{ ...fs(0.55, 1.4, 0.85), marginTop: "0.5em" }}>{data ? `${data.atendidos} atendidos hoje` : ""}</div>
            {som && !vozOk && <div className="uppercase tracking-widest text-red-400" style={fs(0.5, 1.2, 0.75)}>Sem voz em português neste aparelho</div>}
          </div>
          <button onClick={telaCheia} title="Tela cheia" className="text-neutral-600 hover:text-white"><Maximize size={20} /></button>
          <button onClick={sair} title="Sair" className="text-neutral-700 hover:text-white"><LogOut size={18} /></button>
        </div>
      </header>

      <main className="flex-1 min-h-0 grid gap-[2.5vmin] grid-cols-1 landscape:grid-cols-12" style={{ padding: "clamp(0.6rem, 2.5vmin, 2.5rem)" }}>
        {/* Chamando agora */}
        <section className="min-h-0 flex flex-col landscape:col-span-7">
          <div className="uppercase tracking-[0.3em] text-brand mb-[1.5vmin]" style={fs(0.6, 1.6, 1)}>Chamando agora</div>
          {chamado ? (
            <div className={`flex-1 min-h-0 border bg-[#141518] flex flex-col justify-center transition-all duration-700 ${destaque === chamado.id ? "border-brand shadow-[0_0_60px_rgb(var(--brand-rgb)/0.25)]" : "border-white/10"}`}
              style={{ padding: "clamp(0.8rem, 4vmin, 3rem)" }}>
              <div className="flex items-center gap-3 flex-wrap">
                <div className="font-display leading-none text-brand tabular-nums" style={fs(3, 16, 11)}>{pad(chamado.senha)}</div>
                <Origem x={chamado} />
              </div>
              <div className="font-display leading-tight break-words" style={{ ...fs(1.8, 8, 6.5), marginTop: "0.25em" }}>{chamado.nome}</div>
              <div className="text-neutral-300" style={{ ...fs(1, 3.4, 2.4), marginTop: "0.6em" }}>Dirija-se à cadeira de <span className="text-white font-semibold">{chamado.barbeiro}</span></div>
              {chamado.horario && <div className="text-sky-300" style={{ ...fs(0.9, 2.8, 2), marginTop: "0.4em" }}>Horário agendado: <span className="font-semibold tabular-nums">{chamado.horario}</span></div>}
              <div><button onClick={() => chamarDeNovo(chamado)} className="mt-[2vmin] inline-flex items-center gap-2 border border-brand/50 text-brand hover:bg-brand/10 rounded-full uppercase tracking-widest"
                style={{ ...fs(0.6, 1.4, 0.9), padding: "0.7em 1.4em" }}><Volume2 size={16} /> Chamar novamente</button></div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 border border-dashed border-white/10 flex items-center justify-center text-neutral-500 text-center" style={fs(1, 3, 2)}>Aguardando a próxima chamada</div>
          )}
        </section>

        {/* Próximos + histórico */}
        <section className="min-h-0 flex flex-col gap-[2.5vmin] landscape:col-span-5">
          <div className="min-h-0 flex flex-col" style={{ flex: "1 1 45%" }}>
            <div className="uppercase tracking-[0.3em] text-brand mb-[1.2vmin]" style={fs(0.6, 1.6, 1)}>Próximos · {aguardando.length} na fila</div>
            <div className="min-h-0 overflow-hidden space-y-[1vmin]">
              {aguardando.length === 0 && <div className="text-neutral-500 border border-dashed border-white/10 p-[2vmin] text-center" style={fs(0.8, 2.2, 1.5)}>Fila vazia</div>}
              {aguardando.slice(0, 6).map((x, i) => (
                <div key={x.id} className={`flex items-center gap-[2vmin] border ${i === 0 ? "border-emerald-500/40 bg-emerald-500/5" : "border-white/5 bg-[#141518]"}`} style={{ padding: "1.2vmin 2vmin" }}>
                  <div className="font-display text-brand tabular-nums shrink-0" style={{ ...fs(1.2, 4.2, 3), minWidth: "2.2em" }}>{pad(x.senha)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="truncate" style={fs(0.9, 2.8, 2)}>{x.nome}</div>
                    <div className="text-neutral-500 truncate" style={fs(0.6, 1.6, 1)}>{x.barbeiro || "Próximo barbeiro livre"}</div>
                  </div>
                  <Origem x={x} />
                </div>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex flex-col" style={{ flex: "1 1 55%" }}>
            <div className="uppercase tracking-[0.3em] text-brand mb-[1.2vmin]" style={fs(0.6, 1.6, 1)}>Histórico de chamadas</div>
            <div className="min-h-0 overflow-y-auto border border-white/5 divide-y divide-white/5">
              {historico.length === 0 && <div className="text-neutral-500 p-[2vmin] text-center" style={fs(0.8, 2, 1.3)}>Ninguém chamado ainda hoje</div>}
              {historico.map(x => (
                <div key={x.id} className="flex items-center gap-[1.6vmin] bg-[#111214]" style={{ padding: "1vmin 1.6vmin" }}>
                  <div className="font-display text-brand tabular-nums shrink-0" style={{ ...fs(1, 3, 2.2), minWidth: "2.2em" }}>{pad(x.senha)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="truncate" style={fs(0.8, 2.2, 1.5)}>{x.nome}</div>
                    <div className="text-neutral-500 truncate" style={fs(0.55, 1.4, 0.9)}>
                      {x.barbeiro} · {x.status === "in_service" ? "em atendimento" : "atendido"}
                      {x.called_at ? ` · ${new Date(x.recalled_at || x.called_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}
                    </div>
                  </div>
                  <Origem x={x} />
                  <button onClick={() => chamarDeNovo(x)} title="Chamar novamente" className="shrink-0 text-brand hover:text-white border border-brand/40 rounded-full p-[0.9vmin]">
                    <Volume2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {!som && (
        <button onClick={ativarSom} className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-4 text-white px-6 text-center">
          <Volume2 size={56} className="text-brand" />
          <div className="font-display" style={fs(1.4, 5, 3)}>Toque para ativar o som do chamador</div>
          <div className="text-neutral-400">É preciso só uma vez, ao abrir a tela.</div>
        </button>
      )}
    </div>
  );
}
