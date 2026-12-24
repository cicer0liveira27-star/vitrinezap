// API das lojas da Vitrinezap (Render + MongoDB Atlas).
// Rotas: GET/PUT /api/loja, POST /api/entrar, /api/primeiro-acesso, /api/senha, /api/foto, /api/checkout,
// GET /api/foto/:id e GET /health. Dados no banco MONGO_URL/DB_NAME; fotos no GridFS (coleção "fotos").
import http from 'node:http';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { MongoClient, GridFSBucket, ObjectId } from 'mongodb';

const PORTA = Number(process.env.PORT) || 10000;
const SEGREDO = process.env.SESSAO_SEGREDO || '';
const APELIDO = /^[a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?$/;
if (!process.env.MONGO_URL) console.error('Falta a variável MONGO_URL.');
if (SEGREDO.length < 16) console.error('Falta a variável SESSAO_SEGREDO.');

const cliente = new MongoClient(process.env.MONGO_URL || 'mongodb://127.0.0.1:27017', { serverSelectionTimeoutMS: 8000 });
let db, lojas, contas, fotos;
async function conecta() {
  if (db) return;
  await cliente.connect();
  db = cliente.db(process.env.DB_NAME || 'vitrinezap_lojas');
  lojas = db.collection('lojas');
  contas = db.collection('contas');
  fotos = new GridFSBucket(db, { bucketName: 'fotos' });
}

// ---------- utilidades ----------
const txt = (v, max = 300) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, max));
const longo = (v, max = 900) => (v == null ? '' : String(v).trim().slice(0, max));
const lista = (v, max = 12, tam = 80) => (Array.isArray(v) ? v : []).map((x) => txt(x, tam)).filter(Boolean).slice(0, max);
const foto = (v) => { const s = txt(v, 600); return /^https:\/\//.test(s) || /^fotos\/[\w.-]+$/.test(s) ? s : ''; };
const preco = (v) => { const n = Math.round(Number(String(v).replace(',', '.')) * 100) / 100; return n > 0 && n < 100000 ? n : 0; };
const valor = (v) => { const n = Math.round(Number(String(v).replace(',', '.')) * 100) / 100; return n >= 0 && n < 1000 ? n : 0; };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

async function semente(a) {
  if (!APELIDO.test(a || '')) return null;
  try { return JSON.parse(await readFile(new URL('./lojas/' + a + '.json', import.meta.url), 'utf8')); } catch { return null; }
}
async function dados(a) {
  if (!APELIDO.test(a || '')) return null;
  const r = await lojas.findOne({ _id: a });
  if (r) return r.dados;
  const s = await semente(a);
  if (!s) return null;
  const { conviteHash, ...d } = s;
  return d;
}
function publico(d) { if (!d) return d; const { conviteHash, ...r } = d; return r; }

function hashSenha(senha, sal = crypto.randomBytes(16).toString('hex')) {
  return { sal, h: crypto.scryptSync(String(senha), sal, 64).toString('hex') };
}
function confere(senha, c) {
  const { h } = hashSenha(senha, c.sal);
  return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(c.h, 'hex'));
}
function criaToken(a) {
  const base = a + '.' + (Date.now() + 30 * 24 * 3600 * 1000);
  return base + '.' + crypto.createHmac('sha256', SEGREDO).update(base).digest('base64url');
}
function lojaDoToken(req) {
  const p = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').split('.');
  if (p.length !== 3 || SEGREDO.length < 16) return null;
  const [a, exp, sig] = p;
  const certo = crypto.createHmac('sha256', SEGREDO).update(a + '.' + exp).digest('base64url');
  if (sig.length !== certo.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(certo))) return null;
  return Number(exp) > Date.now() && APELIDO.test(a) ? a : null;
}

// limite simples de tentativas de login por IP
const tentativas = new Map();
function limitado(req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const agora = Date.now(), t = (tentativas.get(ip) || []).filter((x) => agora - x < 10 * 60 * 1000);
  t.push(agora); tentativas.set(ip, t);
  return t.length > 20;
}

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
    const x = { nome: txt(p.nome, 70), categoria: txt(p.categoria, 30) || 'Produtos', preco: preco(p.preco),
      tamanhos: lista(p.tamanhos, 12, 10), descricao: txt(p.descricao, 160), foto: foto(p.foto) };
    const ant = preco(p.precoAntigo); if (ant > x.preco) x.precoAntigo = ant;
    if (['Mais vendido', 'Novo', 'Oferta', 'Esgotado'].includes(p.selo)) x.selo = p.selo;
    return x;
  }).filter((p) => p.nome && p.preco);
  const cats = []; d.produtos.forEach((p) => { if (!cats.includes(p.categoria)) cats.push(p.categoria); });
  d.categorias = cats;
  d.atualizado = new Date().toISOString();
  return d;
}

// ---------- rotas ----------
const rotas = {
  'GET /api/loja': async (req, q) => {
    const d = await dados(String(q.get('a') || ''));
    if (!d) return [404, { erro: 'Loja não encontrada.' }];
    return [200, publico(d), { 'Cache-Control': q.get('painel') ? 'no-store' : 'public, max-age=20' }];
  },
  'PUT /api/loja': async (req, q, b) => {
    const a = lojaDoToken(req);
    if (!a) return [401, { erro: 'Entre de novo no painel.' }];
    const antigo = await dados(a);
    if (!antigo) return [404, { erro: 'Loja não encontrada.' }];
    const d = publico(limpa(b, antigo));
    if (!d.produtos.length) return [400, { erro: 'Cadastre pelo menos um produto com nome e preço.' }];
    await lojas.updateOne({ _id: a }, { $set: { dados: d, atualizado: new Date() } }, { upsert: true });
    return [200, { ok: true, dados: d }];
  },
  'POST /api/entrar': async (req, q, b) => {
    await espera(400);
    if (limitado(req)) return [429, { erro: 'Muitas tentativas. Espere 10 minutos.' }];
    const a = String(b.a || '').trim().toLowerCase();
    if (!APELIDO.test(a)) return [400, { erro: 'Confira o endereço da loja.' }];
    const c = await contas.findOne({ _id: a });
    if (!c) return [404, { erro: 'Essa loja ainda não tem acesso criado. Use "Primeiro acesso".' }];
    if (String(b.email || '').trim().toLowerCase() !== c.email || !confere(b.senha || '', c)) return [401, { erro: 'E-mail ou senha não conferem.' }];
    return [200, { token: criaToken(a), a }];
  },
  'POST /api/primeiro-acesso': async (req, q, b) => {
    await espera(600);
    if (limitado(req)) return [429, { erro: 'Muitas tentativas. Espere 10 minutos.' }];
    const a = String(b.a || '').trim().toLowerCase(), em = String(b.email || '').trim().toLowerCase();
    if (!APELIDO.test(a)) return [400, { erro: 'Confira o endereço da loja.' }];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return [400, { erro: 'Digite um e-mail válido.' }];
    if (String(b.senha || '').length < 8) return [400, { erro: 'A senha precisa ter pelo menos 8 caracteres.' }];
    const s = await semente(a);
    if (!s || !s.conviteHash) return [404, { erro: 'Loja não encontrada.' }];
    if (sha256(String(b.convite || '').trim().toUpperCase()) !== s.conviteHash) return [401, { erro: 'Código de convite não confere.' }];
    const atual = await contas.findOne({ _id: a });
    if (atual && atual.convite === s.conviteHash) return [409, { erro: 'Esse convite já foi usado. Entre com seu e-mail e senha.' }];
    await contas.replaceOne({ _id: a }, { _id: a, email: em, ...hashSenha(b.senha), convite: s.conviteHash, criada: new Date() }, { upsert: true });
    return [200, { token: criaToken(a), a }];
  },
  'POST /api/senha': async (req, q, b) => {
    const a = lojaDoToken(req);
    if (!a) return [401, { erro: 'Entre de novo no painel.' }];
    if (String(b.nova || '').length < 8) return [400, { erro: 'A senha nova precisa ter pelo menos 8 caracteres.' }];
    const c = await contas.findOne({ _id: a });
    if (!c || !confere(b.atual || '', c)) return [401, { erro: 'A senha atual não confere.' }];
    await contas.updateOne({ _id: a }, { $set: hashSenha(b.nova) });
    return [200, { ok: true }];
  },
  'POST /api/foto': async (req, q, b) => {
    const a = lojaDoToken(req);
    if (!a) return [401, { erro: 'Entre de novo no painel.' }];
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.imagem || ''));
    if (!m) return [400, { erro: 'Envie uma imagem JPG, PNG ou WEBP.' }];
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 3 * 1024 * 1024) return [413, { erro: 'Imagem grande demais.' }];
    const id = await new Promise((ok, falha) => {
      const up = fotos.openUploadStream('foto', { metadata: { loja: a, tipo: 'image/' + m[1] } });
      up.on('error', falha).on('finish', () => ok(up.id)); up.end(buf);
    });
    const base = (process.env.API_PUBLICA || ('https://' + req.headers.host)).replace(/\/$/, '');
    return [200, { url: base + '/api/foto/' + id }];
  },
  'POST /api/checkout': async (req, q, b) => {
    const d = await dados(String(b.a || ''));
    if (!d || !d.infinitetag) return [400, { erro: 'Essa loja ainda não recebe pagamento online.' }];
    const P = d.produtos || [];
    const items = (Array.isArray(b.itens) ? b.itens : []).slice(0, 30).map((s) => {
      const x = P[Number(s.i)], qt = Math.max(1, Math.min(20, parseInt(s.q, 10) || 1));
      if (!x || !(x.preco > 0)) return null;
      const tam = (x.tamanhos || []).includes(s.tam) ? s.tam : '';
      return { description: (x.nome + (tam ? ' (' + tam + ')' : '')).slice(0, 100), price: Math.round(x.preco * 100), quantity: qt };
    }).filter(Boolean);
    if (!items.length) return [400, { erro: 'Sua sacola está vazia.' }];
    if (b.receber === 'entrega' && (d.fretes || d.freteOutros != null)) {
      const sub = items.reduce((t, x) => t + x.price * x.quantity, 0) / 100;
      const bairro = String(b.bairro || '').trim().slice(0, 40);
      const f = (d.fretes || []).find((x) => x.bairro.toLowerCase() === bairro.toLowerCase());
      let v = f ? f.valor : d.freteOutros;
      if (v == null) return [400, { erro: 'Para esse bairro, a entrega é combinada. Envie o pedido pelo WhatsApp.' }];
      if (d.freteGratisAcima && sub >= d.freteGratisAcima) v = 0;
      if (v > 0) items.push({ description: ('Entrega - ' + (f ? f.bairro : (bairro || 'outro bairro'))).slice(0, 100), price: Math.round(v * 100), quantity: 1 });
    }
    const pedido = { handle: d.infinitetag, items, order_nsu: d.apelido + '-' + Date.now().toString(36),
      redirect_url: /^https:\/\/\S+$/.test(b.volta || '') ? b.volta : 'https://vitrinezaphub.com.br/' };
    const nome = String(b.nome || '').trim().slice(0, 60);
    if (nome) pedido.customer = { name: nome };
    const r = await fetch('https://api.checkout.infinitepay.io/links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pedido) });
    const j = await r.json().catch(() => ({}));
    const url = j.url || j.link || j.checkout_url || (j.data && (j.data.url || j.data.link));
    if (!r.ok || !url) {
      return [502, { erro: j.error === 'external_checkout_not_enabled'
        ? 'A loja ainda não ligou o checkout integrado na InfinitePay.'
        : 'Não deu para abrir o pagamento agora. Envie o pedido pelo WhatsApp.' }];
    }
    return [200, { url, pedido: pedido.order_nsu }];
  },
};

async function enviaFoto(res, id) {
  let _id; try { _id = new ObjectId(id); } catch { res.writeHead(404); return res.end(); }
  const arq = await db.collection('fotos.files').findOne({ _id });
  if (!arq) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': (arq.metadata && arq.metadata.tipo) || 'image/jpeg', 'Content-Length': arq.length,
    'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' });
  fotos.openDownloadStream(_id).on('error', () => res.end()).pipe(res);
}

function lerCorpo(req) {
  return new Promise((ok) => {
    let t = '', n = 0;
    req.on('data', (c) => { n += c.length; if (n > 6 * 1024 * 1024) { req.destroy(); return; } t += c; });
    req.on('end', () => { try { ok(t ? JSON.parse(t) : {}); } catch { ok({}); } });
    req.on('error', () => ok({}));
  });
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,Authorization' };

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const caminho = u.pathname.replace(/\/+$/, '') || '/';
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
    if (caminho === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
    await conecta();
    const f = /^\/api\/foto\/([a-f0-9]{24})$/.exec(caminho);
    if (req.method === 'GET' && f) return enviaFoto(res, f[1]);
    const rota = rotas[req.method + ' ' + caminho];
    if (!rota) { res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', ...CORS }); return res.end('{"erro":"Rota não encontrada."}'); }
    const corpo = req.method === 'GET' ? {} : await lerCorpo(req);
    const [st, j, extra] = await rota(req, u.searchParams, corpo);
    res.writeHead(st, { 'Content-Type': 'application/json; charset=utf-8', ...CORS, ...(extra || {}) });
    res.end(JSON.stringify(j));
  } catch (e) {
    console.error(e);
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', ...CORS });
    res.end('{"erro":"Erro no servidor. Tente de novo em instantes."}');
  }
}).listen(PORTA, () => console.log('API das lojas na porta ' + PORTA));
