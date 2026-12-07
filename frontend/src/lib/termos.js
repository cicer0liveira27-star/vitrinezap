// Vitrinezap: o mesmo sistema do GestorBarber para outros ramos (salão, nail, cílios, psicologia, clínica, estética).
// O servidor diz o ramo em GET /api/tenant (plataforma, nicho_local, nicho_genero...). No modo Vitrinezap:
//  - termos() troca o vocabulário de barbearia nos textos que viram mensagem (WhatsApp, cópias);
//  - ativarVocabulario() troca o que aparece na tela, sem mexer nos dados.
// Fora do modo Vitrinezap nada disso roda e o GestorBarber fica igual.

let cfg = null;   // { local, locais, genero }

const MASC = {
  a: "o", "à": "ao", da: "do", na: "no", pela: "pelo", uma: "um", esta: "este", essa: "esse",
  desta: "deste", dessa: "desse", nesta: "neste", nessa: "nesse", sua: "seu", nossa: "nosso",
  as: "os", "às": "aos", das: "dos", nas: "nos", pelas: "pelos", suas: "seus", nossas: "nossos",
};
const RX_TEM = /barb|gestor ?barber/i;
const RX_LOCAL = /(^|[^A-Za-zÀ-ÿ])(?:(a|à|da|na|pela|uma|esta|essa|desta|dessa|nesta|nessa|as|às|das|nas|pelas)\s+)?(?:(sua|nossa|suas|nossas)\s+)?(barbearias?)(?![A-Za-zÀ-ÿ])/gi;
const RX_PROF = /(^|[^A-Za-zÀ-ÿ])(barbeir[oa]s?)(?![A-Za-zÀ-ÿ])(\(a\))?/gi;
const RX_MARCA = /Gestor ?Barber/g;
const FRASES = [
  [/cortes ilimitados, descontos em serviços de barba e química, além de atendimento prioritário/g,
    "os serviços do plano, descontos e atendimento prioritário"],
  [/Não fique sem o seu visual em dia!/g, "Não fique sem os seus benefícios!"],
];

const caso = (orig, novo) => (orig && orig[0] === orig[0].toUpperCase() && orig[0] !== orig[0].toLowerCase()
  ? novo[0].toUpperCase() + novo.slice(1) : novo);

export const modoVitrinezap = () => !!cfg;

export function configurarTermos(tenant) {
  if (tenant && tenant.plataforma === "vitrinezap") {
    const local = tenant.nicho_local || "salão";
    const locais = { "salão": "salões" }[local] || `${local}s`;
    cfg = { local, locais, genero: tenant.nicho_genero === "f" ? "f" : "m" };
  } else {
    cfg = null;
  }
}

export function termos(texto) {
  if (!cfg || typeof texto !== "string" || !texto || !RX_TEM.test(texto)) return texto;
  const masc = cfg.genero === "m";
  let t = texto;
  for (const [rx, novo] of FRASES) t = t.replace(rx, novo);
  t = t.replace(RX_MARCA, "Vitrinezap");
  t = t.replace(RX_LOCAL, (_m, antes, art, pos, nome) => {
    const plural = /s$/i.test(nome);
    const partes = [];
    if (art) partes.push(masc ? caso(art, MASC[art.toLowerCase()] || art.toLowerCase()) : art);
    if (pos) partes.push(masc ? caso(pos, MASC[pos.toLowerCase()] || pos.toLowerCase()) : pos);
    partes.push(caso(nome, plural ? cfg.locais : cfg.local));
    return antes + partes.join(" ");
  });
  t = t.replace(RX_PROF, (_m, antes, nome) => antes + caso(nome, /s$/i.test(nome) ? "profissionais" : "profissional"));
  return t;
}

// ---------------- Tela: troca o texto visível (nós de texto e alguns atributos) ----------------
const ATTRS = ["placeholder", "title", "aria-label", "alt"];
let observador = null;

function pular(el) {
  // Campos digitados e trechos marcados com data-sem-termos ficam como estão
  return !el || el.closest?.("input, textarea, [contenteditable='true'], [data-sem-termos], script, style") != null;
}

function trocarNo(no) {
  if (no.nodeType === 3) {
    const v = no.nodeValue;
    if (v && RX_TEM.test(v) && !pular(no.parentElement)) {
      const novo = termos(v);
      if (novo !== v) no.nodeValue = novo;
    }
    return;
  }
  if (no.nodeType !== 1 || pular(no)) return;
  for (const a of ATTRS) {
    const v = no.getAttribute(a);
    if (v && RX_TEM.test(v)) { const novo = termos(v); if (novo !== v) no.setAttribute(a, novo); }
  }
  const w = document.createTreeWalker(no, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n = w.nextNode();
  while (n) {
    if (n.nodeType === 3) trocarNo(n);
    else if (!pular(n)) {
      for (const a of ATTRS) {
        const v = n.getAttribute(a);
        if (v && RX_TEM.test(v)) { const novo = termos(v); if (novo !== v) n.setAttribute(a, novo); }
      }
    }
    n = w.nextNode();
  }
}

export function ativarVocabulario() {
  if (!cfg || observador || typeof MutationObserver === "undefined") return;
  trocarNo(document.body);
  if (RX_TEM.test(document.title)) document.title = termos(document.title);
  observador = new MutationObserver((lista) => {
    for (const m of lista) {
      if (m.type === "characterData") trocarNo(m.target);
      else if (m.type === "attributes") trocarNo(m.target);
      else m.addedNodes.forEach(trocarNo);
    }
  });
  observador.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
