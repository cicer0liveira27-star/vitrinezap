// GET /api/loja?a=apelido -> dados públicos da loja. PUT /api/loja (com login) -> salva.
import { cors, responde, corpo, dadosInternos, publico, salvaDados, lojaDoToken, registra } from './_lib.js';
import { limpaPsi, textosNovos } from './_psi.js';
import { limpaAtleta, vitrineAtleta, comLogo } from './_atleta.js';

const txt = (v, max = 300) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, max));
const longo = (v, max = 900) => (v == null ? '' : String(v).trim().slice(0, max));
const lista = (v, max = 12, tam = 80) => (Array.isArray(v) ? v : []).map((x) => txt(x, tam)).filter(Boolean).slice(0, max);
const foto = (v) => { const s = txt(v, 600); return /^https:\/\//.test(s) || /^fotos\/[\w.-]+$/.test(s) ? s : ''; };
const preco = (v) => { const n = Math.round(Number(String(v).replace(',', '.')) * 100) / 100; return n > 0 && n < 100000 ? n : 0; };

function limpa(novo, antigo) {
  const d = { ...antigo };
  d.nome = txt(novo.nome, 60) || antigo.nome;
  d.titulo = txt(novo.titulo, 90);
  d.sobre = longo(novo.sobre, 400);
  d.whatsapp = String(novo.whatsapp || '').replace(/\D/g, '').slice(0, 15) || antigo.whatsapp;
  if (d.whatsapp.length <= 11) d.whatsapp = '55' + d.whatsapp;
  d.instagram = txt(novo.instagram, 40).replace(/^@/, '');
  d.cidade = txt(novo.cidade, 60);
  d.endereco = txt(novo.endereco, 120);
  d.horarios = txt(novo.horarios, 80);
  d.faixa = txt(novo.faixa, 90);
  d.destaques = lista(novo.destaques, 3, 40);
  if (/^#[0-9a-fA-F]{6}$/.test(novo.cor || '')) d.cor = novo.cor;
  d.logo = foto(novo.logo) || antigo.logo || '';
  d.capa = foto(novo.capa);
  d.entrega = lista(novo.entrega, 6, 80);
  d.entregaAtiva = novo.entregaAtiva !== false;
  d.retirada = !!novo.retirada;
  const valor = (v) => { const n = Math.round(Number(String(v).replace(',', '.')) * 100) / 100; return n >= 0 && n < 1000 ? n : 0; };
  d.fretes = (Array.isArray(novo.fretes) ? novo.fretes : []).slice(0, 40)
    .map((f) => ({ bairro: txt(f.bairro, 40), valor: valor(f.valor) })).filter((f) => f.bairro);
  d.freteOutros = novo.freteOutros === '' || novo.freteOutros == null ? null : valor(novo.freteOutros);
  d.freteGratisAcima = valor(novo.freteGratisAcima) || 0;
  d.unidades = (Array.isArray(novo.unidades) ? novo.unidades : []).slice(0, 10)
    .map((u) => ({ nome: txt(u.nome, 40), endereco: txt(u.endereco, 120) })).filter((u) => u.nome || u.endereco);
  if (!d.entregaAtiva && !d.retirada) d.entregaAtiva = true;
  d.pagamento = lista(novo.pagamento, 6, 40);
  const px = novo.pix || {};
  d.pix = txt(px.chave, 120) ? { chave: txt(px.chave, 120), tipo: txt(px.tipo, 30), nome: txt(px.nome, 60) } : null;
  d.infinitetag = txt(novo.infinitetag, 40).replace(/^\$/, '').replace(/[^\w.-]/g, '');
  d.produtos = (Array.isArray(novo.produtos) ? novo.produtos : []).slice(0, 60).map((p) => {
    const x = {
      nome: txt(p.nome, 70), categoria: txt(p.categoria, 30) || 'Produtos', preco: preco(p.preco),
      tamanhos: lista(p.tamanhos, 12, 10), descricao: txt(p.descricao, 160), foto: foto(p.foto),
    };
    const ant = preco(p.precoAntigo); if (ant > x.preco) x.precoAntigo = ant;
    if (['Mais vendido', 'Novo', 'Oferta', 'Esgotado'].includes(p.selo)) x.selo = p.selo;
    return x;
  }).filter((p) => p.nome && p.preco);
  const cats = [];
  d.produtos.forEach((p) => { if (!cats.includes(p.categoria)) cats.push(p.categoria); });
  d.categorias = cats;
  d.atualizado = new Date().toISOString();
  return d;
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method === 'GET') {
    const d = await dadosInternos(String(req.query.a || ''));
    if (!d) return responde(res, 404, { erro: 'Loja não encontrada.' });
    res.setHeader('Cache-Control', req.query.painel ? 'no-store' : 'public, max-age=0, s-maxage=5');
    return responde(res, 200, publico(lojaDoToken(req) === d.apelido ? comLogo(textosNovos(d)) : vitrineAtleta(textosNovos(d))));
  }
  if (req.method === 'PUT') {
    const a = lojaDoToken(req);
    if (!a) return responde(res, 401, { erro: 'Entre de novo no painel.' });
    const antigo = await dadosInternos(a);
    if (!antigo) return responde(res, 404, { erro: 'Loja não encontrada.' });
    const atleta = antigo.tipo === 'atleta', psi = antigo.tipo === 'psi' || atleta;
    const d = atleta ? limpaAtleta(corpo(req), antigo) : psi ? limpaPsi(corpo(req), antigo) : limpa(corpo(req), antigo);
    if (!psi && !d.produtos.length) return responde(res, 400, { erro: 'Cadastre pelo menos um produto com nome e preço.' });
    await salvaDados(a, d);
    await registra(a, 'salvou');
    return responde(res, 200, { ok: true, dados: publico(d) });
  }
  return responde(res, 405, { erro: 'Método não aceito.' });
}
