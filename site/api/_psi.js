// Limpeza dos dados do site de psicóloga (tipo "psi"). Só entra o que a página usa, com limite de tamanho.
const txt = (v, max = 300) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, max));
const longo = (v, max = 900) => (v == null ? '' : String(v).replace(/\r/g, '').trim().slice(0, max));
const lista = (v, max, tam) => (Array.isArray(v) ? v : []).map((x) => txt(x, tam)).filter(Boolean).slice(0, max);
const linhas = (v, max) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === 'object').slice(0, max);
const foto = (v) => { const s = txt(v, 600); return /^https:\/\/[^\s'"()<>\\]+$/.test(s) || /^fotos\/[\w.-]+$/.test(s) ? s : ''; };
const link = (v) => { const s = txt(v, 500); return /^https:\/\/[^\s'"<>\\]+$/.test(s) ? s : ''; };
const dia = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
const id = (v, i) => (/^[a-z0-9-]{1,80}$/.test(v || '') ? v : 'texto-' + (i + 1));
export const SOBRE = ['atendimento', 'textos', 'kit', 'site'];

// Textos da bio trocados em 22/12/2026: quem ainda tem o texto antigo, sem mexer, recebe o novo.
const TROCAS = {
  sobreCurto: ["Psicóloga clínica e organizacional, especialista em Terapia Cognitivo-Comportamental (TCC). Atendo crianças, adolescentes e jovens adultos, online para todo o Brasil e presencialmente na Madalena, em Recife.",
    "Psicóloga clínica e organizacional, especialista em Terapia Cognitivo-Comportamental (TCC). Um olhar atento à história, às relações e às experiências de cada pessoa, entendendo que a psicologia também acontece no cotidiano. Atendimento a crianças, adolescentes e jovens adultos, online para todo o Brasil e presencial na Madalena, em Recife.",
    "Psicóloga clínica e organizacional, especialista em TCC. Um olhar atento à história e às experiências de cada pessoa. Atendimento a crianças, adolescentes e jovens adultos, online e presencial em Recife."],
  sobrePsicoterapia: ["Minha prática é fundamentada na Terapia Cognitivo-Comportamental (TCC), com contribuições das terapias contextuais. É um espaço de escuta e sem julgamento, para entender como pensamentos, emoções e atitudes se ligam no seu dia a dia e construir novas possibilidades, no seu tempo.",
    "A psicoterapia é um espaço para falar sobre o que acontece dentro e fora de você, se conhecer melhor e experimentar novas formas de lidar com a vida. Com base na Terapia Cognitivo-Comportamental (TCC) e nas terapias contextuais, o processo envolve compreender pensamentos, emoções e comportamentos, desenvolver recursos para lidar com situações difíceis, fortalecer relações e fazer escolhas mais alinhadas com seus valores. Não precisa chegar com tudo organizado ou saber exatamente por onde começar. O caminho é construído aos poucos, com acolhimento, consciência e espaço para mudanças, buscando uma vida com mais clareza e sentido.",
    "A psicoterapia é um espaço para se conhecer melhor e experimentar novas formas de lidar com a vida. Com base na TCC e nas terapias contextuais, o processo envolve compreender pensamentos, emoções e comportamentos, desenvolver recursos e fazer escolhas mais alinhadas aos seus valores. Não precisa chegar com tudo organizado, o caminho é construído aos poucos, buscando uma vida com mais clareza e sentido."],
};
export function textosNovos(d) {
  if (d && d.apelido === 'thayanycosta') for (const k in TROCAS) if (TROCAS[k].includes(d[k])) d[k] = TROCAS[k][TROCAS[k].length - 1];
  return d;
}

export function limpaPsi(n, antigo) {
  const d = { ...antigo, tipo: 'psi' };
  d.nome = txt(n.nome, 60) || antigo.nome;
  d.crp = txt(n.crp, 12).replace(/[^\d/]/g, '') || antigo.crp; // o registro não pode ficar vazio
  let w = String(n.whatsapp || '').replace(/\D/g, '').slice(0, 15);
  if (w && w.length <= 11) w = '55' + w;
  d.whatsapp = w.length >= 12 ? w : antigo.whatsapp;
  if ('whatsappLink' in n) { const w2 = link(n.whatsappLink); d.whatsappLink = /^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(w2) ? w2 : ''; } // link curto, para quem ainda não informou o número
  if ('fotoTerapia' in n) d.fotoTerapia = foto(n.fotoTerapia);
  for (const k of ['fotoArco', 'fotoSobre']) if (k in n) d[k] = foto(n[k]); // fotos do site novo da Thayany; vazio usa a original
  d.instagram = txt(n.instagram, 40).replace(/^@/, '').replace(/[^\w.]/g, '') || antigo.instagram;
  d.titulo1 = txt(n.titulo1, 40) || antigo.titulo1;
  d.titulo2 = txt(n.titulo2, 40) || antigo.titulo2;
  d.sub = txt(n.sub, 260);
  for (const k of ['sub2', 'nomeRegistro']) if (k in n) d[k] = txt(n[k], 160); // site da Ana Moreno
  d.foto = foto(n.foto) || (antigo.apelido === 'anaraquel' ? '' : antigo.foto); // no site da Ana Raquel, sem foto aparece o símbolo
  d.sobre = longo(n.sobre, 1200);
  for (const k of ['formacao', 'abordagem', 'publico', 'duracao', 'horarios', 'endereco']) d[k] = txt(n[k], 200);
  d.roda = linhas(n.roda, 10).map((x) => ({ foto: foto(x.foto), legenda: txt(x.legenda, 90) })).filter((x) => x.foto);
  // fotos do carrossel do site da Ana; foco é o ponto da foto que fica no centro, de 0 a 1
  const ponto = (v, p) => { const x = Number(v); return v !== null && v !== '' && x >= 0 && x <= 1 ? Math.round(x * 100) / 100 : p; };
  if (Array.isArray(n.ganchos)) d.ganchos = linhas(n.ganchos, 12).map((x) => { const f = Array.isArray(x.foco) ? x.foco : []; return { foto: foto(x.foto), rotulo: txt(x.rotulo, 24), texto: txt(x.texto, 160), legenda: txt(x.legenda, 90), foco: [ponto(f[0], .5), ponto(f[1], .4)] }; }).filter((x) => x.foto);
  d.historias = linhas(n.historias, 60).map((x, i) => ({ id: id(x.id, i), titulo: txt(x.titulo, 90), resumo: txt(x.resumo, 180), foto: foto(x.foto), data: dia(x.data), publicada: x.publicada !== false, texto: longo(x.texto, 8000) })).filter((x) => x.titulo);
  d.mensagens = lista(n.mensagens, 60, 160);
  d.cupons = linhas(n.cupons, 40).map((x) => ({ marca: txt(x.marca, 50), beneficio: txt(x.beneficio, 80), codigo: txt(x.codigo, 40), link: link(x.link), validade: dia(x.validade), ativo: x.ativo !== false })).filter((x) => x.marca);
  const k = n.kit || {};
  d.kit = { ativo: k.ativo !== false, titulo: txt(k.titulo, 80), texto: txt(k.texto, 300), itens: lista(k.itens, 30, 60), bonus: lista(k.bonus, 8, 80), link: link(k.link) };
  d.sobreCurto = txt(n.sobreCurto, 500);
  d.sobrePsicoterapia = longo(n.sobrePsicoterapia, 1200);
  // Página da bio. Painel aberto antes desta aba existir não manda "bio": fica o que já estava.
  const b = n.bio && typeof n.bio === 'object' ? n.bio : null;
  if (b) {
    const v = (antigo && antigo.bio) || {}, tem = (c) => (c in b ? b[c] : v[c]); // painel aberto antes destes campos não manda: fica o que estava
    d.bio = { ...(tem('mostraFoto') === undefined ? {} : { mostraFoto: tem('mostraFoto') !== false }), foto: foto(b.foto), botao: txt(b.botao, 50), botaoSub: txt(b.botaoSub, 70), botaoLink: link(b.botaoLink), psi: b.psi !== false, servicos: b.servicos !== false, produtos: b.produtos !== false, musica: b.musica !== false,
      botoes: linhas(tem('botoes'), 8).map((x) => ({ texto: txt(x.texto, 50), sub: txt(x.sub, 70), link: link(x.link), ativo: x.ativo !== false })).filter((x) => x.texto),
      mensagem: txt(tem('mensagem'), 200), tituloPsi: txt(tem('tituloPsi'), 40), tituloServicos: txt(tem('tituloServicos'), 30), tituloProdutos: txt(tem('tituloProdutos'), 40),
      ...Object.fromEntries(['nome', 'linha', 'sobre'].filter((c) => tem(c) !== undefined).map((c) => [c, c === 'sobre' ? longo(tem(c), 1200) : txt(tem(c), c === 'nome' ? 60 : 160)])),
      textoLer: txt(tem('textoLer'), 40), ler: tem('ler') !== false, textoSite: txt(tem('textoSite'), 40), site: tem('site') !== false };
  }
  // Parte de agendar do site: mesma regra, painel antigo não manda e fica o que estava.
  const g = n.agendar && typeof n.agendar === 'object' ? n.agendar : null;
  if (g) d.agendar = { titulo: txt(g.titulo, 80), tamanho: ['p', 'm', 'g'].includes(g.tamanho) ? g.tamanho : 'p', nome: txt(g.nome, 30), fala: txt(g.fala, 30), prefiro: txt(g.prefiro, 30), video: txt(g.video, 160), nota: txt(g.nota, 260) };
  // Textos dos e-mails do planner. Vazio usa o texto padrão.
  const em = n.emails && typeof n.emails === 'object' ? n.emails : null;
  if (em) d.emails = Object.fromEntries(['boasvindas', 'codigo', 'denovo'].map((k) => [k, { assunto: txt(em[k] && em[k].assunto, 90), mensagem: longo(em[k] && em[k].mensagem, 900) }]));
  // Textos e áreas do Meu planner da Thayany. Vazio usa o padrão, que fica no servidor do planner.
  const pl = n.planner && typeof n.planner === 'object' ? n.planner : null;
  if (pl) d.planner = { pagina: Object.fromEntries(['titulo', 'sub', 'dorTitulo', 'dorTexto', 'frase', 'ofertaFrase', 'autoraTitulo', 'autoraTexto', 'fimTitulo', 'fimTexto'].map((k) => [k, longo((pl.pagina || {})[k], 700)]).filter((x) => x[1])),
    perguntas: linhas(pl.perguntas, 20).map((x) => ({ p: txt(x.p, 120), r: longo(x.r, 700) })).filter((x) => x.p && x.r), frases: lista(pl.frases, 400, 160),
    telas: linhas(pl.telas, 20).map((x) => ({ id: /^[a-z]{3,20}$/.test(x.id || '') ? x.id : '', nome: txt(x.nome, 40), sub: txt(x.sub, 160), ativo: x.ativo !== false })).filter((x) => x.id) };
  const slug = (v, i) => (/^[a-z0-9-]{1,60}$/.test(v || '') ? v : 'produto-' + (i + 1));
  d.produtos = linhas(n.produtos, 24).map((x, i) => ({ id: slug(x.id, i), nome: txt(x.nome, 70), categoria: txt(x.categoria, 40), resumo: txt(x.resumo, 160), descricao: longo(x.descricao, 2000),
    preco: txt(x.preco, 30), precoAntes: txt(x.precoAntes, 30), link: link(x.link), botao: txt(x.botao, 40), foto: foto(x.foto), itens: lista(x.itens, 40, 80), bonus: lista(x.bonus, 10, 90),
    ativo: x.ativo !== false, bio: x.bio !== false })).filter((x) => x.nome);
  d.servicos = linhas(n.servicos, 8).map((x) => ({ nome: txt(x.nome, 60), etiqueta: txt(x.etiqueta, 40), texto: txt(x.texto, 260), foto: foto(x.foto), ativo: x.ativo !== false })).filter((x) => x.nome);
  const dp = n.depoimentos || {};
  d.depoimentos = { ativo: dp.ativo !== false, titulo: txt(dp.titulo, 70), sub: txt(dp.sub, 120),
    lista: linhas(dp.lista, 40).map((x) => ({ nome: txt(x.nome, 40), foto: foto(x.foto), estrelas: Math.max(1, Math.min(5, Math.round(Number(x.estrelas) || 5))), texto: txt(x.texto, 400), produto: txt(x.produto, 60), ativo: x.ativo !== false })).filter((x) => x.nome && x.texto) };
  d.versao = 2;
  d.perguntas = linhas(n.perguntas, 20).map((x) => ({ p: txt(x.p, 120), r: longo(x.r, 600) })).filter((x) => x.p && x.r);
  const o = n.opinioes || {};
  // Relato sobre atendimento nunca vai para o site: só opiniões do kit e dos textos.
  d.opinioes = { ativo: o.ativo !== false, publicas: linhas(o.publicas, 12).filter((x) => x.sobre === 'kit' || x.sobre === 'textos').map((x) => ({ id: txt(x.id, 60), sobre: x.sobre, nome: txt(x.nome, 30), texto: txt(x.texto, 500) })).filter((x) => x.texto) };
  d.atualizado = new Date().toISOString();
  return textosNovos(d);
}

export function limpaOpiniao(b) {
  const nota = Math.round(Number(b.nota));
  if (!(nota >= 1 && nota <= 5) || !SOBRE.includes(b.sobre)) return null;
  return { em: new Date().toISOString(), nota, sobre: b.sobre, texto: longo(b.texto, 500), nome: txt(b.nome, 30) };
}
