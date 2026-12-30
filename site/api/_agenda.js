// Agenda dos sites de agendamento (tipo "agenda"), sem serviço à parte: tudo num arquivo cifrado por negócio no Vercel Blob.
// Duas reservas ao mesmo tempo não se atropelam: a gravação só vale se ninguém mexeu no arquivo depois da leitura (ifMatch).
// A chave da cifra sai do BLOB_READ_WRITE_TOKEN. Se um dia ele for trocado, exporte as agendas antes.
import { get, put } from 'blob-novo';
import crypto from 'node:crypto';

export const DIAS = 60, RESERVA_MIN = 15, REMARCA_H = 24, ANTECEDENCIA = 60, PASSO = 30, GUARDA_DIAS = 180;
export class Erro extends Error { constructor(status, m) { super(m); this.status = status; } }

const chave = () => crypto.createHash('sha256').update('vitrinezap-agenda:' + (process.env.BLOB_READ_WRITE_TOKEN || '')).digest();
// Fora de produção a agenda é outra: teste não mexe na agenda de verdade.
const arquivo = (a) => (process.env.VERCEL_ENV === 'production' ? 'agenda/' : 'agenda-teste/') + a + '/agenda.bin';
function cifra(o) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', chave(), iv), t = Buffer.concat([c.update(JSON.stringify(o), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), t]);
}
function abre(b) {
  const d = crypto.createDecipheriv('aes-256-gcm', chave(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
}

const PADRAO = () => ({ config: null, horarios: [], bloqueios: [] });
export async function le(a, inicial) {
  const r = await get(arquivo(a), { access: 'public', useCache: false }); // erro de rede sobe: nunca confundir com agenda vazia
  if (!r) return { d: { ...PADRAO(), config: inicial }, etag: null };
  return { d: abre(Buffer.from(await new Response(r.stream).arrayBuffer())), etag: r.blob.etag };
}
const CONFLITO = /precondition|already exists|etag|412|409/i;
// Lê, muda e grava. Se outra pessoa gravou no meio, refaz a conta com o dado novo.
export async function altera(a, inicial, muda) {
  const fim = Date.now() + 8000; // a função tem 15 s no total
  for (let i = 0; i < 7 && (!i || Date.now() < fim); i++) {
    const { d, etag } = await le(a, inicial), r = await muda(d);
    limpa(d);
    try {
      await put(arquivo(a), cifra(d), { access: 'public', addRandomSuffix: false, contentType: 'application/octet-stream', cacheControlMaxAge: 60, abortSignal: AbortSignal.timeout(5000), ...(etag ? { ifMatch: etag } : { allowOverwrite: false }) });
      return r;
    } catch (e) {
      if (!CONFLITO.test(e.name + ' ' + e.message)) throw e;
      await new Promise((x) => setTimeout(x, 60 + Math.random() * 240 * (i + 1)));
    }
  }
  throw new Erro(503, 'A agenda está com muito movimento agora. Tente de novo em instantes.');
}
function limpa(d) {
  const corte = soma(hoje(), -GUARDA_DIAS), velho = Date.now() - 3 * 864e5;
  d.horarios = d.horarios.filter((x) => x.data >= corte && !(x.st === 'espera' && !x.pago && Date.parse(x.ate) < velho));
  d.bloqueios = d.bloqueios.filter((x) => x.data >= hoje());
}

// ---------- Datas (horário de Brasília) ----------
export const hoje = () => new Date(Date.now() - 108e5).toISOString().slice(0, 10);
export const soma = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const min = (h) => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(h || ''); return m ? m[1] * 60 + +m[2] : NaN; };
export const hora = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const agoraMin = () => { const d = new Date(Date.now() - 108e5); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
export const quando = (x) => Date.parse(x.data + 'T' + x.hora + ':00-03:00');
export const dataOk = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && !isNaN(Date.parse(v)) && soma(v, 0) === v;

// ---------- Horários livres ----------
export const ocupa = (x) => x.st === 'marcado' || (x.st === 'espera' && Date.parse(x.ate) > Date.now());
// Trechos livres do dia, em minutos: [[540, 720], [780, 1080]]
export function livres(d, dia, menos) {
  if (dia < hoje() || dia > soma(hoje(), DIAS)) return [];
  let l = ((d.config.semana || [])[new Date(dia + 'T12:00:00Z').getUTCDay()] || []).map((x) => [...x]);
  const tira = (a, b) => { l = l.flatMap(([i, f]) => (b <= i || a >= f ? [[i, f]] : [[i, a], [b, f]].filter(([x, y]) => y > x))); };
  d.bloqueios.forEach((b) => { if (b.data === dia) tira(b.ini, b.fim); });
  d.horarios.forEach((x) => { if (x.data === dia && x.id !== menos && ocupa(x)) tira(min(x.hora), min(x.hora) + x.duracao); });
  if (dia === hoje()) tira(0, agoraMin() + ANTECEDENCIA);
  return l;
}
export const horas = (tr, dur) => tr.flatMap(([i, f]) => { const o = []; for (let t = Math.ceil(i / PASSO) * PASSO; t + dur <= f; t += PASSO) o.push(hora(t)); return o; });
export const cabe = (d, dia, h, dur, menos) => horas(livres(d, dia, menos), dur).includes(h);

// ---------- Configuração que a dona edita no painel ----------
const txt = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export function limpaConfig(n, antes) {
  const dia = (x) => (Array.isArray(x) ? x : []).slice(0, 3).map((p) => [Number(p && p[0]), Number(p && p[1])]).filter(([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b <= 1440 && b > a)
    .sort((p, q) => p[0] - q[0]).filter((p, i, l) => !i || p[0] >= l[i - 1][1]);
  const fone = String(n.whatsapp || '').replace(/\D/g, '').replace(/^55(?=\d{11}$)/, ''), ids = new Set();
  const c = {
    aberta: !!n.aberta, semana: Array.from({ length: 7 }, (_, i) => dia((n.semana || [])[i])),
    servicos: (Array.isArray(n.servicos) ? n.servicos : []).slice(0, 60).map((s) => {
      let id = /^[a-z0-9]{1,12}$/.test(s.id || '') && !ids.has(s.id) ? s.id : crypto.randomBytes(4).toString('hex'); ids.add(id);
      return { id, nome: txt(s.nome, 70), preco: Math.round(Number(s.preco) * 100) / 100, duracao: Math.round(Number(s.duracao) / 5) * 5, ativo: s.ativo !== false };
    }).filter((s) => s.nome && s.preco >= 0 && s.preco < 1e5 && s.duracao >= 10 && s.duracao <= 600),
    whatsapp: /^\d{10,11}$/.test(fone) ? fone : antes.whatsapp, endereco: txt(n.endereco, 140),
    email: /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(txt(n.email, 120)) ? txt(n.email, 120).toLowerCase() : '',
    tag: txt(n.tag, 40).replace(/^\$/, '').replace(/[^\w.-]/g, ''), pagaSite: !!n.pagaSite,
  };
  if (c.pagaSite && !c.tag) throw new Erro(400, 'Para receber pelo site, preencha a InfiniteTag.');
  if (c.pagaSite && c.servicos.some((s) => s.ativo && s.preco < 1)) throw new Erro(400, 'Com pagamento pelo site, todo serviço precisa ter preço.');
  if (c.aberta && !c.semana.some((x) => x.length)) throw new Erro(400, 'Para abrir a agenda, marque pelo menos um dia de atendimento.');
  if (c.aberta && !c.servicos.some((s) => s.ativo)) throw new Erro(400, 'Para abrir a agenda, deixe pelo menos um serviço ativo.');
  if (c.aberta && !c.email) throw new Erro(400, 'Para abrir a agenda, preencha o e-mail que recebe os avisos.');
  return c;
}

// O que a cliente dona do link pode ver. Sem telefone, e-mail nem observação.
export function publica(x, c) {
  const passou = quando(x) + x.duracao * 6e4 < Date.now();
  const e = x.semHorario ? 'pago_sem_horario' : x.st === 'marcado' ? (passou ? 'concluido' : 'confirmado') : x.st === 'espera' ? (ocupa(x) ? 'aguardando_pagamento' : 'expirado') : 'cancelado';
  return { estado: e, nome: x.nome.split(' ')[0], servico: x.servico, servico_id: x.sid, extras: [], profissional: c.nome, profissional_id: '', duracao: x.duracao, valor: x.valor, pago: !!x.pago, data: x.data, hora: x.hora, endereco: c.endereco || '',
    reserva_ate: e === 'aguardando_pagamento' ? x.ate : null, pagar_url: e === 'aguardando_pagamento' ? x.url : null, pode_remarcar: e === 'pago_sem_horario' || (e === 'confirmado' && quando(x) - Date.now() >= REMARCA_H * 36e5), vou: !!x.vou, token: x.token };
}
