// Painel do administrador da Vitrinezap.
// POST {acao:'entrar', senha} -> {token}. Com o token: GET -> lojas, cobrança e atividade;
// POST {acao:'salvar'|'cobrar'|'baixa'|'cancelar'|'desfazer', a, ...}.
import { readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { list, put, del } from '@vercel/blob';
import {
  cors, responde, corpo, espera, APELIDO, dadosInternos, conta, atividade,
  ehAdmin, confereAdmin, criaTokenAdmin, leCobranca, salvaCobranca, situacao,
  criaLinkCobranca, daBaixa, naTagAtual, valorDoCiclo, cheioDoCiclo, motivoDoValor, mensalidadeFixa, criaOferta, criaLinkAssinatura, testaEmail, mandaEmails, mandaCobranca, erroDoEmail, linkSair, promoAnual, arteDaEntrega, linksDaEntrega, semente, sha256, EMAIL_OK, logoDoSite, hojeISO, somaMes, SITE, TAG_VITRINEZAP,
} from './_lib.js';
import { PLANOS, CUPONS, DESCONTO_ANUAL, limpaCupom, achaCupom, limpaDesconto, calcula, cota, explica, numero } from './_planos.js';
import { emailEntrega, emailPromo } from './_emails.js';
import { linkFeedback, leFeedbacks, semInterno, gravaFeedback, apagaFeedback } from './_feedback.js';

const txt = (v, max = 120) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, max));
const dinheiro = (v) => { const n = Math.round(numero(v) * 100) / 100; return n >= 0 && n < 100000 ? n : 0; };
const data = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null);
const cupomValido = (v, per) => {
  if (!limpaCupom(v) || per === 'a') return '';
  if (!achaCupom(v)) throw new Error('Cupom não encontrado. Confira o código.');
  return achaCupom(v);
};

// Campos da promoção digitados no painel. O link aceita só https.
function limpaPromo(n) {
  const linhas = String(n.texto || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 900);
  const p = { titulo: txt(n.titulo, 70), oferta: txt(n.oferta, 40), texto: linhas, cupom: txt(n.cupom, 20).toUpperCase(), ate: data(n.ate) || '', botao: txt(n.botao, 30), link: String(n.link || '').trim().slice(0, 500), itens: [] };
  if (!p.titulo || !p.texto) throw new Error('Escreva o título e o texto.');
  if (!/^https:\/\/[^\s"<>]+$/.test(p.link)) throw new Error('O link do botão precisa começar com https://');
  if (p.cupom && !achaCupom(p.cupom)) throw new Error('Esse cupom não existe no site. Deixe em branco ou use um cadastrado.');
  if (p.ate && p.ate < hojeISO()) throw new Error('A validade já passou.');
  p.itens = (Array.isArray(n.itens) ? n.itens : []).slice(0, 5).filter(Array.isArray).map((l) => [0, 1, 2].map((i) => txt(l[i], 60))).filter((l) => l[0]);
  return p;
}

// E-mail de entrega digitado na ficha. O código só segue se for o convite que está valendo; ele não fica guardado.
async function limpaEntrega(a, n) {
  const [d, s, ct] = await Promise.all([dadosInternos(a), semente(a), conta(a)]);
  const link = (v, nome, falta) => { const u = String(v || '').trim().slice(0, 300); if (!u && !falta) return ''; if (!/^https:\/\/[^\s"<>]+$/.test(u)) throw new Error('O link ' + nome + ' precisa começar com https://'); return u; };
  const p = { nome: txt(n.nome, 40), negocio: (d && d.nome) || a, site: link(n.site, 'do site', true), bio: link(n.bio, 'da bio'), painel: link(n.painel, 'do painel', true), arquivos: link(n.arquivos, 'dos arquivos'), codigo: txt(n.codigo, 30).toUpperCase(), arte: arteDaEntrega(a) };
  if (!p.codigo && !ct) throw new Error('Coloque o código de convite: o cliente ainda não criou o acesso.');
  if (p.codigo) {
    if (!s || !s.conviteHash || sha256(p.codigo) !== s.conviteHash) throw new Error('Esse código não é o convite que está valendo. Confira ou gere outro.');
    if (ct && ct.convite === s.conviteHash) throw new Error('Esse convite já foi usado. Deixe o código em branco: o botão leva para entrar no painel.');
    const u = new URL(p.painel); u.searchParams.set('primeiro', '1'); p.painel = u.href;
  }
  return p;
}

async function apelidos(base) {
  const s = new Set(Object.keys(base.clientes));
  try { (await readdir(new URL('./_lojas/', import.meta.url))).forEach((f) => f.endsWith('.json') && s.add(f.slice(0, -5))); } catch { /* sem sementes */ }
  try {
    const { blobs } = await list({ prefix: 'lojas/', limit: 1000 });
    blobs.forEach((b) => { const m = b.pathname.match(/^lojas\/([a-z0-9-]+)\/dados\.json$/); if (m) s.add(m[1]); });
  } catch { /* segue */ }
  return [...s].filter((a) => APELIDO.test(a)).sort();
}

async function resumo(a, base) {
  const [d, ct, log] = await Promise.all([dadosInternos(a), conta(a).catch(() => null), atividade(a, 80).catch(() => [])]);
  const c = base.clientes[a] || null;
  const ult = (ev) => (log.find((x) => x.ev === ev) || {}).t || null;
  const trinta = Date.now() - 30 * 86400000;
  return {
    a,
    nome: (c && c.nome) || (d && d.nome) || a,
    site: SITE + '/clientes/' + a + '/',
    // A logo trocada no painel (c.logoPainel) vale só aqui: o site e o cadastro da loja não mudam.
    logoPainel: !!(c && c.logoPainel),
    logo: (c && c.logoPainel) || logoDoSite(a, d),
    linkFeedback: linkFeedback(a),
    pessoa: !!(d && d.tipo === 'psi'), // o nome da loja é o nome dela
    produtos: d && d.produtos ? d.produtos.length : 0,
    atualizado: (d && d.atualizado) || null,
    whatsappLoja: (d && d.whatsapp) || '',
    cicloValor: c ? valorDoCiclo(c) : 0,
    cicloCheio: c ? cheioDoCiclo(c) : 0,
    porque: c ? motivoDoValor(c) : '',
    checkout: !!(d && d.infinitetag),
    acesso: ct ? { email: ct.email } : null,
    entrega: { ...linksDaEntrega(a, d), nome: d && d.tipo === 'psi' ? d.nome.split(' ').slice(0, -1).join(' ') || d.nome : ((c && c.contato) || '').split(' ')[0] },
    ultimoLogin: ult('entrar'),
    ultimaEdicao: ult('salvou'),
    logins30: log.filter((x) => x.ev === 'entrar' && Date.parse(x.t) > trinta).length,
    pedidos30: log.filter((x) => x.ev === 'pedido-online' && Date.parse(x.t) > trinta).length,
    atividade: log.slice(0, 40),
    cobranca: c,
    ...situacao(c),
  };
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'no-store');
  const b = req.method === 'POST' ? corpo(req) : {};

  if (b.acao === 'entrar') {
    await espera(700);
    if (!process.env.ADMIN_SENHA) return responde(res, 503, { erro: 'Falta criar a variável ADMIN_SENHA na Vercel.' });
    if (!confereAdmin(b.senha || '')) return responde(res, 401, { erro: 'Senha não confere.' });
    return responde(res, 200, { token: criaTokenAdmin() });
  }
  if (!ehAdmin(req)) return responde(res, 401, { erro: 'Entre de novo.' });

  const base = await leCobranca();

  if (req.method === 'GET') {
    const [lojas, fb] = await Promise.all([apelidos(base).then((l) => Promise.all(l.map((a) => resumo(a, base)))), leFeedbacks().catch(() => ({}))]);
    const feedbacks = Object.fromEntries(Object.entries(fb).map(([k, f]) => [k, semInterno(f)]));
    return responde(res, 200, { hoje: hojeISO(), site: SITE, tag: TAG_VITRINEZAP, planos: PLANOS, cupons: CUPONS, anual: DESCONTO_ANUAL, feedbacks, google: base.config.google || '', promo: promoAnual(), lojas });
  }
  if (req.method !== 'POST') return responde(res, 405, { erro: 'Método não aceito.' });

  // Pagamento teste de R$ 1,00: passa pela InfinitePay de verdade e volta para /pago/.
  if (b.acao === 'teste') {
    try { return responde(res, 200, await criaLinkAssinatura({ teste: true, cents: 100 })); }
    catch (e) {
      console.error('teste', e.message);
      return responde(res, 502, { erro: /external_checkout_not_enabled/.test(e.message) ? 'Ligue o checkout integrado na InfinitePay da conta $' + TAG_VITRINEZAP + '.' : 'A InfinitePay não abriu o teste agora. Tente de novo.' });
    }
  }

  // Todos os modelos de e-mail, com dados de mentira, para os endereços digitados no painel.
  if (b.acao === 'teste-email') {
    const para = [...new Set(String(b.para || '').toLowerCase().split(/[\s,;]+/).filter(Boolean))];
    if (para.length > 3 || para.some((x) => !EMAIL_OK.test(x))) return responde(res, 400, { erro: 'Confira os e-mails. São até 3, separados por vírgula.' });
    try { return responde(res, 200, { ok: true, para: await testaEmail(para) }); }
    catch (e) { console.error('teste-email', e.message); return responde(res, 502, { erro: erroDoEmail(e) }); }
  }

  // Promoção para os clientes. modo: 'ver' (só mostra), 'teste' (manda para o Cícero) ou 'enviar' (todos com e-mail que não saíram da lista).
  if (b.acao === 'promo') {
    try {
      const p = limpaPromo(b.dados || {}), lista = Object.entries(base.clientes).filter(([, c]) => EMAIL_OK.test(c.email || '') && !c.semPromo).filter(([, c], i, l) => l.findIndex(([, x]) => x.email === c.email) === i);
      if (b.modo === 'teste') {
        const m = emailPromo({ ...p, nome: 'Cícero', sair: SITE + '/' });
        await mandaEmails([{ ...m, assunto: '[TESTE] ' + m.assunto, para: process.env.AVISO_EMAIL }], 'promo-teste-' + Date.now());
        return responde(res, 200, { ok: true, para: process.env.AVISO_EMAIL });
      }
      if (b.modo !== 'enviar') return responde(res, 200, { ok: true, ...emailPromo({ ...p, nome: 'Cliente', sair: '#' }), quantos: lista.length });
      if (!lista.length) throw new Error('Nenhum cliente com e-mail cadastrado para receber.');
      if (b.quantos !== lista.length) throw new Error('A lista mudou. Confira de novo antes de enviar.');
      const id = createHash('sha256').update(JSON.stringify([p, lista.map(([a]) => a)])).digest('hex').slice(0, 24);
      for (let i = 0; i < lista.length; i += 100) await mandaEmails(lista.slice(i, i + 100).map(([a, c]) => ({ para: c.email, sair: linkSair(a), ...emailPromo({ ...p, nome: c.contato, sair: linkSair(a) }) })), 'promo-' + id + '-' + i);
      return responde(res, 200, { ok: true, enviados: lista.length });
    } catch (e) {
      const doResend = e.aviso || /^resend |abort|timeout|fetch/i.test(e.message);
      if (doResend) console.error('promo', e.message);
      return responde(res, doResend ? 502 : 400, { erro: doResend ? erroDoEmail(e) : e.message });
    }
  }

  // Link de avaliação do Google da Vitrinezap: aparece para quem termina o feedback, seja qual for a nota.
  if (b.acao === 'google') {
    const v = String(b.link || '').trim().slice(0, 300);
    if (v && !/^https:\/\/(g\.page|maps\.app\.goo\.gl|goo\.gl|share\.google|(www\.|search\.|maps\.)?google\.com(\.br)?)\/\S+$/.test(v)) return responde(res, 400, { erro: 'Cole o link de avaliação do Google, que começa com https://g.page ou parecido.' });
    base.config.google = v;
    await salvaCobranca(base);
    return responde(res, 200, { ok: true, google: v });
  }

  // Link de venda para um cliente novo, com plano, cupom e desconto já aplicados.
  if (b.acao === 'link') {
    try {
      const n = b.dados || {}, per = n.per === 'a' ? 'a' : 'm', desconto = limpaDesconto(n.desconto), cupom = cupomValido(n.cupom, per);
      const q = cota(String(n.plano || ''), per, cupom, desconto);
      if (!q) throw new Error('Escolha um plano.');
      if (q.cents < 100 || q.depois < 100) throw new Error('Com esse desconto o valor fica abaixo de R$ 1,00.');
      const url = criaOferta({ plano: q.plano, per, cupom, desconto, negocio: txt(n.negocio, 60), nome: txt(n.nome, 60) });
      return responde(res, 200, { ok: true, url, plano: q.plano, per, cheio: q.cheio / 100, agora: q.cents / 100, depois: q.depois / 100, porque: explica(q) });
    } catch (e) { return responde(res, 400, { erro: e.message }); }
  }

  const a = String(b.a || '');
  if (!APELIDO.test(a)) return responde(res, 400, { erro: 'Loja inválida.' });
  // Feedback: mostrar ou ocultar na página de vendas, ou apagar.
  if (b.acao === 'feedback') {
    const f = (await leFeedbacks(a))[a];
    if (!f) return responde(res, 404, { erro: 'Esse feedback não existe mais.' });
    if (b.apagar === true) { await apagaFeedback(f._urls); return responde(res, 200, { ok: true, feedback: null }); }
    const novo = { ...semInterno(f), oculto: b.oculto === true };
    await gravaFeedback(a, novo, f._urls);
    return responde(res, 200, { ok: true, feedback: novo });
  }

  const c = base.clientes[a] || (base.clientes[a] = { criado: new Date().toISOString(), pagamentos: [], cobrancas: [] });

  try {
    if (b.acao === 'salvar') {
      const n = b.dados || {};
      c.nome = txt(n.nome, 60);
      c.contato = txt(n.contato, 60);
      c.whatsapp = String(n.whatsapp || '').replace(/\D/g, '').slice(0, 15);
      if (c.whatsapp && c.whatsapp.length <= 11) c.whatsapp = '55' + c.whatsapp;
      const per = n.ciclo === 'anual' ? 'a' : 'm', novo = { base: dinheiro(n.base), per, cupom: cupomValido(n.cupom, per), desconto: limpaDesconto(n.desconto) };
      if (novo.base > 0 && !n.cortesia) {
        const k = calcula(novo);
        if (k.agora < 100 || k.depois < 100) throw new Error('Com esse desconto o valor fica abaixo de R$ 1,00.');
      }
      c.email = txt(n.email, 120).toLowerCase();
      c.plano = txt(n.plano, 30);
      Object.assign(c, { base: novo.base, cupom: novo.cupom, desconto: novo.desconto, ciclo: per === 'a' ? 'anual' : 'mensal' });
      c.mensal = novo.base > 0 ? mensalidadeFixa(c) : 0;
      c.inicio = data(n.inicio) || c.inicio || hojeISO();
      c.vence = data(n.vence) || c.vence || somaMes(c.inicio, 1);
      c.dia = Number(c.vence.slice(8, 10));
      c.cortesia = !!n.cortesia;
      c.obs = txt(n.obs, 300);
    } else if (b.acao === 'cobrar') {
      if (!(valorDoCiclo(c) > 0) && b.tipo !== 'avulsa') throw new Error('Salve o valor da mensalidade antes de cobrar.');
      const tipo = b.tipo === 'avulsa' ? 'avulsa' : 'mensal';
      if (tipo === 'mensal') {
        const aberta = (c.cobrancas || []).find((x) => x.status === 'aberta' && x.tipo === 'mensal' && x.ref === (c.vence || null) && naTagAtual(x) && x.valor === valorDoCiclo(c));
        if (aberta) { await salvaCobranca(base); return responde(res, 200, { ok: true, cobranca: aberta, loja: await resumo(a, base) }); }
      }
      const cob = await criaLinkCobranca(a, c, { tipo, valor: tipo === 'avulsa' ? dinheiro(b.valor) : valorDoCiclo(c), descricao: tipo === 'avulsa' ? txt(b.descricao, 60) || 'Vitrinezap' : null });
      await salvaCobranca(base);
      return responde(res, 200, { ok: true, cobranca: cob, loja: await resumo(a, base) });
    } else if (b.acao === 'cobrar-email') {
      const cob = (c.cobrancas || []).find((x) => x.nsu === b.nsu && x.status === 'aberta');
      if (!cob) throw new Error('Essa cobrança não está mais em aberto.');
      if (!EMAIL_OK.test(c.email || '')) throw new Error('Cadastre o e-mail do cliente na aba Plano.');
      try { await mandaCobranca(a, c, cob); } catch (e) { console.error('cobrar-email', e.message); throw new Error(erroDoEmail(e)); }
      cob.email = new Date().toISOString();
    } else if (b.acao === 'entrega') {
      const p = await limpaEntrega(a, b.dados || {}), m = emailEntrega(p), para = txt(b.para, 120).toLowerCase(), teste = b.modo === 'teste';
      if (b.modo !== 'enviar' && !teste) return responde(res, 200, { ok: true, ...m });
      if (!teste && !EMAIL_OK.test(para)) throw new Error('Confira o e-mail do cliente.');
      const vai = teste ? process.env.AVISO_EMAIL : para;
      try { await mandaEmails([{ ...m, assunto: (teste ? '[TESTE] ' : '') + m.assunto, para: vai }], 'entrega-' + sha256(JSON.stringify([a, vai, p, Math.floor(Date.now() / 60000)])).slice(0, 32)); }
      catch (e) { console.error('entrega', e.message); return responde(res, 502, { erro: erroDoEmail(e) }); }
      if (teste) return responde(res, 200, { ok: true, para: vai });
      c.entrega = { em: new Date().toISOString(), para };
    } else if (b.acao === 'baixa') {
      const nsu = b.nsu && (c.cobrancas || []).some((x) => x.nsu === b.nsu && x.status === 'aberta') ? b.nsu : null;
      daBaixa(a, c, { nsu, valor: dinheiro(b.valor) || valorDoCiclo(c), via: txt(b.via, 20) || 'manual' });
    } else if (b.acao === 'logo') {
      const antiga = c.logoPainel;
      if (b.imagem) {
        const m = String(b.imagem).match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/), img = m && Buffer.from(m[1], 'base64');
        if (!img || img.length > 400000 || img[0] !== 0xff || img[1] !== 0xd8) throw new Error('Não deu para usar essa imagem. Tente outra.');
        c.logoPainel = (await put('admin/logos/' + a + '.jpg', img, { access: 'public', addRandomSuffix: true, contentType: 'image/jpeg' })).url;
      } else delete c.logoPainel;
      await salvaCobranca(base);
      if (antiga) await del(antiga).catch(() => {});
      return responde(res, 200, { ok: true, loja: await resumo(a, base) });
    } else if (b.acao === 'pediu-feedback') {
      c.pediuFeedback = new Date().toISOString();
    } else if (b.acao === 'cancelar') {
      const cob = (c.cobrancas || []).find((x) => x.nsu === b.nsu);
      if (cob && cob.status === 'aberta') cob.status = 'cancelada';
    } else if (b.acao === 'desfazer') {
      const p = (c.pagamentos || [])[0];
      if (!p) throw new Error('Não há pagamento para desfazer.');
      c.pagamentos.shift();
      if (p.tipo === 'mensal' && p.ref) c.vence = p.ref;
      if (p.desconto && p.ref) c.desconto = p.desconto;
      const cob = (c.cobrancas || []).find((x) => x.nsu && x.nsu === p.nsu);
      if (cob) { cob.status = 'aberta'; delete cob.paga; }
    } else {
      return responde(res, 400, { erro: 'Ação desconhecida.' });
    }
  } catch (e) {
    return responde(res, 400, { erro: e.message || 'Não deu certo.' });
  }
  await salvaCobranca(base);
  return responde(res, 200, { ok: true, loja: await resumo(a, base) });
}
