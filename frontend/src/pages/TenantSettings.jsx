import React, { useEffect, useRef, useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Star, ChevronDown, Type, Palette, Image as ImageIcon, MapPin, Plus, Trash2, Save, SlidersHorizontal, QrCode, Crown, Check, X } from "lucide-react";
import { useTenant, applyBrandColor, applySecondaryColor, ShopLogo } from "../contexts/TenantContext";
import SmtpSettings from "../components/SmtpSettings";
import WhatsAppAuto from "../components/WhatsAppAuto";
import { fmtFone } from "../lib/fone";
import { FONTES_TITULO, FONTES_TEXTO, applyFonts, preloadFont } from "../lib/fonts";

const inp = "input-dark w-full px-3 py-2 rounded text-sm";
// Campo de cor por código (#RRGGBB): digita qualquer cor e vê a amostra na hora
// Paletas de um clique. A do GestorBarber: Grafite Noturno (fundo), Prata Névoa (secundária), Laranja Incandescente (destaque).
const PALETAS = [
  { id: "gestorbarber", nome: "GestorBarber · Grafite, Prata e Laranja", accent: "#FF5A1F", accent2: "#CFD2D7", amostra: ["#1C1D21", "#CFD2D7", "#FF5A1F"] },
  { id: "prata", nome: "Prata clássico", accent: "#C7CAD0", accent2: "#C3C7CE", amostra: ["#1C1D21", "#C3C7CE", "#C7CAD0"] },
];

function CampoCor({ titulo, ajuda, valor, onChange, testid }) {
  const [txt, setTxt] = useState(valor || "");
  useEffect(() => { setTxt(valor || ""); }, [valor]);
  const muda = (v) => {
    const t = v.trim().toUpperCase().replace(/^#?/, "#").slice(0, 7);
    setTxt(t);
    if (/^#[0-9A-F]{6}$/.test(t)) onChange(t);
  };
  const ok = /^#[0-9A-F]{6}$/i.test(txt);
  return (
    <label className="block">
      <span className="text-xs text-neutral-400">{titulo}</span>
      {ajuda && <span className="block text-[11px] text-neutral-500">{ajuda}</span>}
      <span className="mt-1.5 flex items-center gap-3">
        <span className="w-10 h-10 rounded-full border border-white/20 shrink-0" style={{ background: ok ? txt : valor }} aria-hidden="true" />
        <input value={txt} onChange={e => muda(e.target.value)} placeholder="#C7CAD0" spellCheck={false} maxLength={7}
          className={`${inp} font-mono max-w-[160px] ${ok ? "" : "border-red-400/60"}`} data-testid={testid} />
        {!ok && <span className="text-[11px] text-red-300">Use o formato #RRGGBB</span>}
      </span>
    </label>
  );
}

// Campo de fonte: mostra a escolhida; ao clicar abre a lista, cada opção escrita na própria fonte
function CampoFonte({ titulo, fontes, valor, onChange, amostra, testid }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e) => { if (ref.current && !ref.current.contains(e.target)) setAberto(false); };
    const esc = (e) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  const atual = fontes[valor] || Object.values(fontes)[0];
  return (
    <div className="relative" ref={ref}>
      <span className="text-xs text-neutral-400">{titulo}</span>
      <button type="button" onClick={() => setAberto(a => !a)} aria-haspopup="listbox" aria-expanded={aberto} data-testid={testid}
        className={`${inp} mt-1.5 flex items-center justify-between gap-3 text-left`}>
        <span className="min-w-0">
          <span className="block text-lg leading-tight truncate" style={{ fontFamily: atual.css }}>{amostra}</span>
          <span className="block text-[10px] text-neutral-500">{atual.label}{atual.estilo ? ` · ${atual.estilo}` : ""}</span>
        </span>
        <ChevronDown size={16} className={`shrink-0 text-neutral-400 transition-transform ${aberto ? "rotate-180" : ""}`} />
      </button>
      {aberto && (
        <ul role="listbox" className="absolute z-30 left-0 right-0 mt-1 max-h-72 overflow-y-auto rounded border border-white/10 bg-[#1D1F23] shadow-2xl py-1">
          {Object.entries(fontes).map(([k, ft]) => (
            <li key={k} role="option" aria-selected={valor === k}>
              <button type="button" onClick={() => { onChange(k); setAberto(false); }}
                className={`w-full text-left px-3 py-2 flex items-center justify-between gap-3 hover:bg-white/5 ${valor === k ? "bg-brand/[0.08]" : ""}`}>
                <span className="min-w-0">
                  <span className="block text-lg leading-tight truncate" style={{ fontFamily: ft.css }}>{amostra}</span>
                  <span className="block text-[10px] text-neutral-500">{ft.label}{ft.estilo ? ` · ${ft.estilo}` : ""}</span>
                </span>
                {valor === k && <Check size={14} className="text-brand shrink-0" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const REGRAS = [
  ["tolerancia_min", "Tolerância de atraso (min)", "Passou disso sem chegar, o agendamento é cancelado e o cliente vai para a fila."],
  ["plano_dias_semana", "Dias de uso do plano por semana", "Assinante em dia usa o plano em até tantos dias por semana (seg a dom)."],
  ["desconto_plano_produtos", "Desconto do assinante em produtos (%)", "Aplicado na comanda e na venda no balcão."],
  ["comissao_produtos", "Comissão sobre produtos (%)", "De quem vendeu: barbeiro ou recepção."],
  ["comissao_padrao", "Comissão padrão do barbeiro (%)", "Valor inicial ao cadastrar um barbeiro. Dá para mudar em cada um."],
  ["lembrete_dias", "Lembrete antes do vencimento (dias)", "E-mail de cobrança enviado antes e no dia do vencimento do plano."],
];
const RECURSOS = {
  agenda: "Agenda online", fila: "Fila com senha", tv: "Painel na TV", comandas: "Comandas", caixa: "Caixa e fechamento",
  clientes: "Clientes", importar_clientes: "Importar clientes", servicos: "Serviços", equipe: "Equipe e perfis", pesquisa: "Pesquisa de satisfação",
  planos_assinatura: "Planos de assinatura", comissoes: "Comissões", repasse: "Repasse por fichas", estoque: "Estoque e PDV", descontos: "Descontos com senha",
  multiunidade: "Várias unidades", pagamento_online: "Pagamento online", auditoria: "Auditoria", backup: "Backup e restauração",
};

// Redimensiona a imagem no navegador antes de enviar (logo e capa ficam leves)
function readImage(file, max, type) {
  return new Promise((resolve, reject) => {
    const rd = new FileReader();
    rd.onerror = reject;
    rd.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const sc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL(type, 0.85));
      };
      img.src = rd.result;
    };
    rd.readAsDataURL(file);
  });
}

function Box({ icon: Icon, title, children, aside }) {
  return (
    <div className="border border-white/5 bg-[#1D1F23] p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-brand"><Icon size={15} /><span className="label-eyebrow">{title}</span></div>
        {aside}
      </div>
      {children}
    </div>
  );
}

export default function TenantSettings({ plataforma = false }) {
  // plataforma = admin.gestorbarber.app.br: marca do site do GestorBarber (sem regras, PIX e plano de barbearia)
  const { tenant, apply } = useTenant();
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get("/tenant").then(r => setF({ ...r.data, pix: r.data.pix || { key: "", merchant: "", city: "" } }))
      .catch(err => toast.error(formatApiError(err.response?.data?.detail)));
  }, []);
  // prévia da cor ao vivo; ao sair sem salvar volta a cor salva
  useEffect(() => { if (f?.accent) applyBrandColor(f.accent); }, [f?.accent]);
  useEffect(() => { if (f?.accent2) applySecondaryColor(f.accent2); }, [f?.accent2]);
  useEffect(() => { if (f) applyFonts(f.font_display, f.font_body); }, [f?.font_display, f?.font_body]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { Object.keys(FONTES_TITULO).forEach(k => preloadFont("titulo", k)); Object.keys(FONTES_TEXTO).forEach(k => preloadFont("texto", k)); }, []);
  const saved = useRef(tenant);
  saved.current = tenant;
  useEffect(() => () => {
    const t = saved.current;
    applyBrandColor(t.accent); applySecondaryColor(t.accent2); applyFonts(t.font_display, t.font_body);
  }, []);

  if (!f) return <div className="text-neutral-500 text-sm">Carregando…</div>;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setRule = (k, v) => setF({ ...f, rules: { ...f.rules, [k]: v } });
  const setUnit = (i, k, v) => setF({ ...f, units: f.units.map((u, j) => (j === i ? { ...u, [k]: v } : u)) });
  const maxUnits = f.limits?.unidades || 0;

  const upload = async (e, key, max, type) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { setF({ ...f, [key]: await readImage(file, max, type) }); }
    catch { toast.error("Não foi possível ler a imagem"); }
    e.target.value = "";
  };

  const save = async () => {
    setBusy(true);
    try {
      const body = {
        name: f.name, slogan: f.slogan, about: f.about, logo: f.logo, hero_image: f.hero_image, about_image: f.about_image || "", accent: f.accent,
        accent2: f.accent2 || "#CFD2D7", font_display: f.font_display || "playfair", font_body: f.font_body || "outfit",
        whatsapp: f.whatsapp, instagram: f.instagram, city: f.city, hours: f.hours,
        units: f.units.map(u => ({ id: u.id, name: u.name, address: u.address, phone: u.phone })),
        rules: Object.fromEntries(REGRAS.map(([k]) => [k, Number(f.rules[k])])), pix: f.pix,
      };
      const { data } = await api.put("/tenant", body);
      apply(data);
      setF({ ...data, pix: data.pix || f.pix });
      toast.success("Marca e regras salvas");
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setBusy(false); }
  };

  return (
    <div data-testid="admin-tenant" className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm text-neutral-400 max-w-2xl">Nome, logo, cor, unidades e regras de funcionamento. Vale para o site, o painel, a TV e as mensagens.</p>
        <button onClick={save} disabled={busy} data-testid="tenant-save"
          className="btn-gold px-6 py-3 rounded-full text-sm inline-flex items-center gap-2"><Save size={14} /> {busy ? "Salvando…" : "Salvar"}</button>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <Box icon={Palette} title="Marca">
          <label className="text-xs text-neutral-400 block">Nome da barbearia<input value={f.name || ""} onChange={set("name")} className={`${inp} mt-1`} data-testid="tenant-name" /></label>
          <label className="text-xs text-neutral-400 block">Frase de apresentação<input value={f.slogan || ""} onChange={set("slogan")} className={`${inp} mt-1`} /></label>
          <label className="text-xs text-neutral-400 block">Sobre a barbearia<textarea rows={3} value={f.about || ""} onChange={set("about")} className={`${inp} mt-1`} placeholder="Aparece na página inicial, na seção A Casa." /></label>
          <div className="grid sm:grid-cols-2 gap-4">
            <CampoCor titulo="Cor primária" ajuda="Botões principais, destaques e links." valor={f.accent}
              onChange={c => setF(x => ({ ...x, accent: c }))} testid="tenant-accent" />
            <CampoCor titulo="Cor secundária" ajuda="Rótulos, detalhes e botões de contorno." valor={f.accent2 || "#CFD2D7"}
              onChange={c => setF(x => ({ ...x, accent2: c }))} testid="tenant-accent2" />
          </div>
          <div>
            <span className="text-xs text-neutral-400">Paletas prontas</span>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {PALETAS.map(p => (
                <button key={p.nome} type="button" onClick={() => setF(x => ({ ...x, accent: p.accent, accent2: p.accent2 }))}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-full border border-white/15 hover:border-white/40 text-xs text-neutral-200"
                  data-testid={`paleta-${p.id}`}>
                  <span className="flex -space-x-1" aria-hidden="true">
                    {p.amostra.map(c => <span key={c} className="w-4 h-4 rounded-full border border-black/40" style={{ background: c }} />)}
                  </span>
                  {p.nome}
                </button>
              ))}
            </div>
          </div>
          <div className="border border-white/10 bg-[#141518] p-4 flex flex-wrap items-center gap-3">
            <span className="label-eyebrow w-full">Prévia</span>
            <span className="font-display text-2xl w-full">{f.name || "Sua barbearia"}</span>
            <span className="btn-gold px-4 py-2 rounded-full text-xs">Agendar</span>
            <span className="btn-ghost-gold px-4 py-2 rounded-full text-xs">Ver serviços</span>
          </div>
        </Box>

        <Box icon={Type} title="Letras">
          <CampoFonte titulo="Fonte dos títulos" fontes={FONTES_TITULO} valor={f.font_display || "playfair"} amostra={f.name || "Barbearia"}
            onChange={k => setF(x => ({ ...x, font_display: k }))} testid="tenant-font-display" />
          <CampoFonte titulo="Fonte do texto" fontes={FONTES_TEXTO} valor={f.font_body || "outfit"} amostra="Corte e barba às 15h"
            onChange={k => setF(x => ({ ...x, font_body: k }))} testid="tenant-font-body" />
        </Box>

        <Box icon={ImageIcon} title="Logo e capa">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 border border-white/10 flex items-center justify-center bg-[#141518] shrink-0">
              {f.logo ? <img src={f.logo} alt="Logo" className="max-w-full max-h-full object-contain" /> : <ShopLogo className="w-14 h-14" textClass="text-xl" />}
            </div>
            <div className="space-y-2">
              <label className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2 cursor-pointer">
                Enviar logo<input type="file" accept="image/*" className="hidden" onChange={e => upload(e, "logo", 400, "image/png")} data-testid="tenant-logo" />
              </label>
              {f.logo && <button type="button" onClick={() => setF({ ...f, logo: "" })} className="block text-xs text-neutral-500 hover:text-red-400">Remover logo</button>}
              <div className="text-[11px] text-neutral-500">PNG com fundo transparente fica melhor.</div>
            </div>
          </div>
          <div>
            <div className="text-xs text-neutral-400 mb-2">Foto de capa da página inicial</div>
            <div className="relative h-32 border border-white/10 bg-[#141518] overflow-hidden">
              {f.hero_image ? <img src={f.hero_image} alt="Capa" className="w-full h-full object-cover opacity-70" />
                : <div className="h-full flex items-center justify-center text-xs text-neutral-500">Foto padrão</div>}
            </div>
            <div className="flex gap-3 mt-2">
              <label className="text-xs text-brand underline cursor-pointer">Enviar foto<input type="file" accept="image/*" className="hidden" onChange={e => upload(e, "hero_image", 1600, "image/jpeg")} /></label>
              {f.hero_image && <button type="button" onClick={() => setF({ ...f, hero_image: "" })} className="text-xs text-neutral-500 hover:text-red-400">Usar a padrão</button>}
            </div>
          </div>
          <div>
            <div className="text-xs text-neutral-400 mb-2">Foto da barbearia (seção A Casa)</div>
            <div className="relative h-32 border border-white/10 bg-[#141518] overflow-hidden">
              {f.about_image ? <img src={f.about_image} alt="Foto da barbearia" className="w-full h-full object-cover opacity-80" />
                : <div className="h-full flex items-center justify-center text-xs text-neutral-500">Foto padrão</div>}
            </div>
            <div className="flex gap-3 mt-2">
              <label className="text-xs text-brand underline cursor-pointer">Enviar foto<input type="file" accept="image/*" className="hidden" onChange={e => upload(e, "about_image", 1400, "image/jpeg")} /></label>
              {f.about_image && <button type="button" onClick={() => setF({ ...f, about_image: "" })} className="text-xs text-neutral-500 hover:text-red-400">Usar a padrão</button>}
            </div>
            <div className="text-[11px] text-neutral-500 mt-1">Uma foto real do salão: cadeiras, espelhos, fachada. Aparece ao lado do texto "Sobre a barbearia".</div>
          </div>
        </Box>

        <Box icon={MapPin} title="Contato e unidades"
          aside={<span className="text-[11px] text-neutral-500">{maxUnits ? `Seu plano: até ${maxUnits} unidade${maxUnits > 1 ? "s" : ""}` : "Unidades ilimitadas"}</span>}>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="text-xs text-neutral-400 block sm:col-span-2">WhatsApp principal (dúvidas e informações)
              <span className="block text-[11px] text-neutral-500">É o número do botão verde da página inicial. Se as unidades tiverem números diferentes, o cliente escolhe com qual falar.</span>
              <input value={fmtFone(f.whatsapp)} onChange={e => setF({ ...f, whatsapp: fmtFone(e.target.value) })} inputMode="tel" maxLength={15} className={`${inp} mt-1`} placeholder="(81) 90000-0000" data-testid="tenant-whatsapp" /></label>
            <label className="text-xs text-neutral-400 block">Instagram<input value={f.instagram || ""} onChange={set("instagram")} className={`${inp} mt-1`} placeholder="@suabarbearia" /></label>
            <label className="text-xs text-neutral-400 block">Cidade<input value={f.city || ""} onChange={set("city")} className={`${inp} mt-1`} placeholder="Recife" /></label>
            <label className="text-xs text-neutral-400 block">Horário<input value={f.hours || ""} onChange={set("hours")} className={`${inp} mt-1`} placeholder="Seg a Sáb · 08h às 20h" /></label>
          </div>
          <div className="space-y-2">
            {f.units.map((u, i) => (
              <div key={u.id || i} className="border border-white/10 p-3 space-y-2">
                <div className="flex gap-2 items-center">
                  <input value={u.name} onChange={e => setUnit(i, "name", e.target.value)} placeholder="Nome da unidade" className={inp} />
                  {f.units.length > 1 && <button type="button" onClick={() => setF({ ...f, units: f.units.filter((_, j) => j !== i) })}
                    className="text-neutral-500 hover:text-red-400 shrink-0" aria-label="Remover unidade"><Trash2 size={15} /></button>}
                </div>
                <div className="grid sm:grid-cols-[2fr_1fr] gap-2">
                  <input value={u.address || ""} onChange={e => setUnit(i, "address", e.target.value)} placeholder="Endereço" className={inp} />
                  <input value={fmtFone(u.phone)} onChange={e => setUnit(i, "phone", fmtFone(e.target.value))} inputMode="tel" maxLength={15} placeholder="WhatsApp da unidade" className={inp} />
                </div>
                {(u.phone || "").replace(/\D/g, "").length >= 10 && (
                  fmtFone(u.phone) === fmtFone(f.whatsapp)
                    ? <span className="inline-flex items-center gap-1 text-[11px] text-brand"><Star size={12} fill="currentColor" /> WhatsApp principal (dúvidas e informações)</span>
                    : <button type="button" onClick={() => setF({ ...f, whatsapp: fmtFone(u.phone) })} className="inline-flex items-center gap-1 text-[11px] text-neutral-400 hover:text-brand">
                        <Star size={12} /> Tornar principal para dúvidas e informações
                      </button>
                )}
              </div>
            ))}
            {(!maxUnits || f.units.length < maxUnits) ? (
              <button type="button" onClick={() => setF({ ...f, units: [...f.units, { name: "", address: "", phone: "" }] })}
                className="text-xs text-brand inline-flex items-center gap-1"><Plus size={12} /> Adicionar unidade</button>
            ) : <div className="text-[11px] text-neutral-500">Várias unidades fazem parte do plano Premium do GestorBarber.</div>}
          </div>
        </Box>

        {!plataforma && <>
        <Box icon={SlidersHorizontal} title="Regras da barbearia">
          <div className="grid sm:grid-cols-2 gap-4">
            {REGRAS.map(([k, label, help]) => (
              <label key={k} className="text-xs text-neutral-400 block">{label}
                <input type="number" min="0" value={f.rules?.[k] ?? ""} onChange={e => setRule(k, e.target.value)} className={`${inp} mt-1`} data-testid={`rule-${k}`} />
                <span className="block text-[11px] text-neutral-500 mt-1 leading-snug">{help}</span>
              </label>
            ))}
          </div>
        </Box>

        <Box icon={QrCode} title="PIX da barbearia">
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="text-xs text-neutral-400 block sm:col-span-3">Chave PIX<input value={f.pix?.key || ""} onChange={e => setF({ ...f, pix: { ...f.pix, key: e.target.value } })} className={`${inp} mt-1`} placeholder="CNPJ, e-mail, telefone ou chave aleatória" /></label>
            <label className="text-xs text-neutral-400 block sm:col-span-2">Nome do recebedor<input value={f.pix?.merchant || ""} onChange={e => setF({ ...f, pix: { ...f.pix, merchant: e.target.value } })} className={`${inp} mt-1`} /></label>
            <label className="text-xs text-neutral-400 block">Cidade<input value={f.pix?.city || ""} onChange={e => setF({ ...f, pix: { ...f.pix, city: e.target.value } })} className={`${inp} mt-1`} /></label>
          </div>
          <div className="text-[11px] text-neutral-500">Usada no QR Code de pagamento dos planos e dos atendimentos.</div>
        </Box>

        <Box icon={Crown} title="Seu plano GestorBarber" aside={<span className="text-brand font-display text-xl">{f.plan_name}</span>}>
          <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1.5">
            {Object.entries(RECURSOS).map(([k, l]) => {
              const ok = (f.features || []).includes(k);
              return <div key={k} className={`flex items-center gap-2 text-sm ${ok ? "text-neutral-200" : "text-neutral-600"}`}>{ok ? <Check size={13} className="text-brand" /> : <X size={13} />}{l}</div>;
            })}
          </div>
          <div className="text-[11px] text-neutral-500">
            {f.limits?.barbeiros ? `Até ${f.limits.barbeiros} barbeiros. ` : "Barbeiros ilimitados. "}Para mudar de plano, fale com o suporte GestorBarber.
          </div>
        </Box>

        <WhatsAppAuto />
        </>}

        {!tenant.trial && <SmtpSettings />}
      </div>
    </div>
  );
}
