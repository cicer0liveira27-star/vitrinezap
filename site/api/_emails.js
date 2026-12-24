// E-mails da Vitrinezap no estilo newsletter: pagamento aprovado, cobrança, entrega do site e promoção.
// Só monta {assunto, html}; quem envia é o _lib.js. Desenhado em tabelas, com estilo na própria tag, porque Gmail e Outlook ignoram o resto.
// Ilustrações em site/assets/email/ (geradas em marca/email-arte.py).
import { SITE, WHATS } from './_lib.js';

export const h = (s) => String(s ?? '').replace(/[&<>"]/g, (x) => '&#' + x.charCodeAt(0) + ';');
const F = "font-family:Sora,'Segoe UI',Roboto,Helvetica,Arial,sans-serif", G = "font-family:Geist,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const T = '#0B2B26', S = '#4A625D', V = '#C9301F', N = '#E6ECE9', E = '#F3F6F4';
export const brl = (cents) => 'R$ ' + (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
const dm = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7), dma = (iso) => dm(iso) + '/' + iso.slice(0, 4);
const primeiro = (n) => { const p = String(n || '').trim().split(/\s+/)[0].slice(0, 24); return p ? p[0].toUpperCase() + p.slice(1) : ''; };
const zap = (t) => 'https://wa.me/' + WHATS + '?text=' + encodeURIComponent(t);
const seguro = (u) => (/^https:\/\/[^\s"<>]+$/.test(u || '') ? u : SITE + '/');

const tab = (x, st = '') => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${st ? ` style="${st}"` : ''}>${x}</table>`;
const linha = (x, st) => `<tr><td style="${st}">${x}</td></tr>`;
const botao = (t, url) => `<tr><td align="center" style="padding:26px 24px 4px"><a href="${h(url)}" style="display:inline-block;background:${V};background-image:linear-gradient(180deg,#E8412F,#C9301F);color:#ffffff;${F};font-size:18px;line-height:1.25;font-weight:700;text-decoration:none;padding:17px 36px;border-radius:32px">${h(t)}</a></td></tr>`;
const titulo = (t, d) => linha(`<div style="font-size:22px;line-height:1.25;font-weight:700;color:${T};letter-spacing:-.5px">${h(t)}</div>${d ? `<div style="${G};font-size:15px;line-height:1.5;color:${S};padding-top:4px">${h(d)}</div>` : ''}`, `padding:34px 30px 4px;${F}`);
const passos = (l) => linha(tab(l.map(([t, d], i) => `<tr><td width="48" valign="top" style="padding:0 0 18px"><div style="width:34px;height:34px;border-radius:17px;background:${T};color:#ffffff;font:700 15px/34px Arial,sans-serif;text-align:center">${i + 1}</div></td><td valign="top" style="padding:0 0 18px"><div style="${F};font-size:16px;line-height:1.35;font-weight:700;color:${T}">${h(t)}</div><div style="${G};font-size:15px;line-height:1.5;color:${S};padding-top:2px">${h(d)}</div></td></tr>`).join('')), 'padding:14px 30px 0');
const blocos = (l) => linha(tab(l.map(([t, d, r]) => `<tr><td style="padding:0 0 10px">${tab(`<tr><td style="padding:15px 18px"><div style="${F};font-size:16px;line-height:1.3;font-weight:700;color:${T}">${h(t)}</div><div style="${G};font-size:14px;line-height:1.5;color:${S};padding-top:2px">${h(d)}</div></td>${r ? `<td align="right" valign="middle" style="padding:15px 18px 15px 0;${F};font-size:17px;font-weight:700;color:${V};white-space:nowrap">${h(r)}</td>` : ''}</tr>`, `background:${E};border-radius:18px`)}</td></tr>`).join('')), 'padding:14px 24px 0');
const recibo = (l) => linha(tab(linha(l.map((x, i) => (i ? h(x) : `<b style="color:${T}">${h(x)}</b>`)).join('<br>'), `padding-top:18px;${G};font-size:13px;line-height:1.7;color:${S}`), `border-top:1px dashed #BFCDC7`), 'padding:26px 30px 0');

// Cartão de destaque verde-escuro: [rótulo, valor] em duas colunas, com um número grande em cima.
function cartao({ rotulo, selo, nome, grande, risco, campos }) {
  const c = campos.filter(([, v]) => v), f = [];
  for (let i = 0; i < c.length; i += 2) f.push(`<tr>${[c[i], c[i + 1]].map((x) => `<td width="50%" valign="top" style="padding:0 10px 16px 0">${x ? `<div style="${G};font-size:13px;color:#A9C2BA">${h(x[0])}</div><div style="${F};font-size:16px;line-height:1.35;font-weight:600;color:#ffffff;padding-top:2px">${h(x[1])}</div>` : ''}</td>`).join('')}</tr>`);
  return linha(tab(
    linha(tab(`<tr><td style="${G};font-size:14px;color:#A9C2BA">${h(rotulo)}</td><td align="right"><span style="display:inline-block;background:#ffffff;color:${T};${F};font-size:12px;font-weight:700;border-radius:14px;padding:5px 12px;white-space:nowrap">${h(selo)}</span></td></tr>`), 'padding:22px 24px 0') +
    linha(h(nome), `padding:12px 24px 0;${F};font-size:18px;line-height:1.3;font-weight:600;color:#ffffff`) +
    linha((risco ? `<span style="font-size:17px;font-weight:600;color:#A9C2BA;text-decoration:line-through;letter-spacing:0">${h(risco)}</span><br>` : '') + h(grande), `padding:4px 24px 18px;${F};font-size:38px;line-height:1.15;font-weight:700;color:#ffffff;letter-spacing:-1.2px`) +
    linha(tab(linha('&nbsp;', 'font-size:0;line-height:0;height:16px;border-top:1px solid #2C534B')) + tab(f.join('')), 'padding:0 24px 6px'),
    `background:#123B34;background-image:linear-gradient(135deg,#1B4F46,#0B2B26 60%,#061A17);border-radius:24px`), 'padding:26px 20px 0');
}

function moldura({ assunto, previa, selo, chamada, sub, arte, alt, altura, corpo, sair }) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${h(assunto)}</title></head>
<body style="margin:0;padding:0;background:${N}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${h(previa)}${' &#8199;&#847;'.repeat(12)}</div>
${tab(`<tr><td align="center" style="padding:24px 12px">
${tab(`<tr><td align="center" style="padding:4px 0 20px"><a href="${SITE}/" style="text-decoration:none"><img src="${SITE}/assets/email/logo.png" width="170" height="44" alt="vitrinezap" style="display:block;border:0;${F};font-size:24px;font-weight:700;color:${T}"></a></td></tr>
<tr><td style="background:#ffffff;border-radius:30px">${tab(`<tr><td align="center" style="background:${T};background-image:radial-gradient(circle at 50% 0%,#1F5A4F 0%,#0B2B26 58%,#061A17 100%);border-radius:30px 30px 0 0;padding:32px 20px 0">
<div style="display:inline-block;${F};font-size:13px;font-weight:700;color:${T};background:#ffffff;border-radius:20px;padding:7px 15px">${h(selo)}</div>
<div style="${F};font-size:32px;line-height:1.14;font-weight:700;color:#ffffff;padding:18px 0 10px;letter-spacing:-1.1px">${h(chamada)}</div>
<div style="${G};font-size:16px;line-height:1.5;color:#D5E2DD;padding:0 6px 20px">${h(sub)}</div>
<img src="${SITE}/assets/email/${arte}.png" width="350" height="${altura}" alt="${h(alt)}" style="display:block;width:350px;max-width:100%;height:auto;border:0"></td></tr>
${corpo}
<tr><td style="padding:0 0 30px;font-size:0;line-height:0">&nbsp;</td></tr>`)}</td></tr>
<tr><td align="center" style="padding:24px 20px 4px;${G};font-size:15px;line-height:1.6;color:${T}">Ficou com dúvida? Responda este e-mail ou <a href="${h(zap('Oi! Recebi um e-mail da Vitrinezap e tenho uma dúvida.'))}" style="color:${V};font-weight:600">chame no WhatsApp</a>.</td></tr>
<tr><td align="center" style="padding:8px 20px 12px;${G};font-size:13px;line-height:1.7;color:${S}">Vitrinezap, Recife, PE · <a href="https://instagram.com/vitrinezap.hub" style="color:${S}">@vitrinezap.hub</a>${sair ? `<br>Você recebe promoções por ser cliente da Vitrinezap. <a href="${h(sair)}" style="color:${S}">Não quero mais receber</a>` : ''}</td></tr>`, 'max-width:600px')}
</td></tr>`, `background:${N}`)}</body></html>`;
}

// Pagamento aprovado. novo = primeira assinatura; sem ele, é a mensalidade de quem já é cliente.
export function emailAprovado({ nome, negocio, plano, per, cents, vence, prazo, novo, pedido, recibo: url, link, descricao, dia }) {
  const n = primeiro(nome), ciclo = per === 'a' ? 'anual' : 'mensal', avulsa = !novo && descricao;
  const chamada = avulsa ? (n ? n + ', recebemos o seu pagamento' : 'Recebemos o seu pagamento') : (n ? n + ', curta a sua assinatura' : 'Curta a sua assinatura');
  const assunto = 'Pagamento aprovado! ' + (avulsa ? descricao : 'Curta a sua assinatura' + (n ? ', ' + n : ''));
  const corpo = cartao({ rotulo: avulsa ? 'Seu pagamento' : 'Sua assinatura', selo: avulsa ? 'Pago' : 'Ativa', nome: negocio, grande: brl(cents), campos: avulsa ? [['Referente a', descricao], ['Pago em', dma(dia)]] : [['Plano', plano ? plano + ', ' + ciclo : ''], ['Próximo vencimento', vence ? dma(vence) : '']] }) +
    (novo
      ? botao('Mandar minhas fotos', zap('Oi! Acabei de assinar o plano ' + plano + ' para ' + negocio + '. Quero mandar as fotos e começar o site.')) +
        titulo('O que acontece agora') +
        passos([['A gente chama você no WhatsApp', 'Se quiser adiantar, é só tocar no botão acima.'], ['Você manda o que já tem', 'Logo, fotos, preços e horários. Pode ser do jeito que está no celular.'], ['Montamos a sua vitrine', (prazo || 'Prazo combinado com você') + '.'], ['Você confere e divulga', 'Coloque o link na bio do Instagram e no WhatsApp.']])
      : (link ? botao('Ver a minha vitrine', link) : '') + (avulsa ? '' : titulo('Três ideias para vender mais este mês') +
        blocos([['Troque a primeira foto', 'É ela que decide se a pessoa continua olhando.'], ['Poste o link no status', 'Quem já é cliente volta quando vê novidade.'], ['Confira preços e horários', 'Informação antiga é a que mais faz perder venda.']]))) +
    recibo(['Recibo', 'Vitrinezap, ' + (avulsa ? descricao : (plano ? 'plano ' + plano + ' ' : 'plano ') + ciclo), brl(cents) + ' · InfinitePay · ' + dma(dia), ...(pedido ? ['Pedido ' + pedido] : [])]) +
    (url ? linha(`<a href="${h(seguro(url))}" style="color:${V};font-weight:600">Ver o comprovante da InfinitePay</a>`, `padding:6px 30px 0;${G};font-size:14px`) : '');
  return { assunto, html: moldura({ assunto, previa: brl(cents) + ' recebidos. ' + (novo ? 'Veja os próximos passos para a sua vitrine entrar no ar.' : 'Tudo certo com ' + negocio + '.'), selo: '✓ Pagamento aprovado', chamada, sub: novo ? 'Seu pagamento caiu e a vitrine de ' + negocio + ' já entrou na nossa fila de criação.' : avulsa ? 'Tudo certo por aqui. Obrigado!' : 'Mais ' + (per === 'a' ? 'um ano' : 'um mês') + ' de ' + negocio + ' no ar, sem você se preocupar com nada.', arte: 'pago', alt: 'Loja aberta no celular com o aviso de pagamento aprovado', altura: 250, corpo }) };
}

// Cobrança com o link da InfinitePay. url = checkout; vence só na mensalidade.
export function emailCobranca({ nome, negocio, plano, per, cents, cheio, motivo, vence, hoje, url, descricao }) {
  const n = primeiro(nome), dias = vence ? Math.round((Date.parse(vence) - Date.parse(hoje)) / 864e5) : null, ref = per === 'a' ? 'anuidade' : 'mensalidade';
  const quando = dias == null ? 'Link de pagamento' : dias < 0 ? 'Venceu em ' + dm(vence) : dias === 0 ? 'Vence hoje' : dias === 1 ? 'Vence amanhã' : 'Vence em ' + dm(vence);
  const chamada = (n ? n + ', ' : '') + (vence ? (n ? 'sua ' : 'Sua ') + ref + (dias < 0 ? ' está em aberto' : ' chegou') : (n ? 'seu' : 'Seu') + ' link de pagamento chegou');
  const assunto = vence ? 'Sua ' + ref + ' da Vitrinezap: ' + brl(cents) + ', ' + quando.toLowerCase() : 'Vitrinezap: link para pagar ' + brl(cents);
  const corpo = cartao({ rotulo: vence ? 'Fatura da assinatura' : 'Cobrança', selo: quando, nome: negocio, grande: brl(cents), risco: cheio > cents ? brl(cheio) : '', campos: vence ? [['Plano', plano ? plano + ', ' + (per === 'a' ? 'anual' : 'mensal') : ''], ['Vencimento', dma(vence)], ['Desconto', cheio > cents ? motivo : '']] : [['Referente a', descricao]] }) +
    botao('Pagar ' + brl(cents), seguro(url)) +
    linha('Pix ou cartão, na página da InfinitePay.', `padding:10px 24px 0;text-align:center;${G};font-size:14px;color:${S}`) +
    (vence ? titulo('O que a sua assinatura cuida por você') + blocos([['Seu site no ar', 'A hospedagem já está incluída.'], ['Ajustes pelo WhatsApp', 'Você pede a mudança e a gente faz.'], ['Suporte', 'Fale direto com a gente quando precisar.']]) : '') +
    linha(`<b style="color:${T}">O botão não abriu?</b> Copie este endereço no navegador:<br><a href="${h(seguro(url))}" style="color:${V};word-break:break-all">${h(seguro(url))}</a><br><br>Já pagou? Pode ignorar este e-mail.`, `padding:22px 30px 0;${G};font-size:14px;line-height:1.6;color:${S}`);
  return { assunto, html: moldura({ assunto, previa: 'Pague ' + brl(cents) + ' no Pix ou no cartão.', selo: quando, chamada, sub: vence ? (dias < 0 ? 'Dá para resolver agora mesmo, no Pix ou no cartão.' : 'Pague no Pix ou no cartão e ' + negocio + ' segue no ar.') : 'É rapidinho: no Pix ou no cartão.', arte: 'cobranca', alt: 'Fatura, cartão e calendário', altura: 240, corpo }) };
}

// Entrega: site no ar e acesso ao painel. codigo = convite do primeiro acesso; sem ele, o botão só entra no painel.
// arte: 'entrega' (desenho geral) ou 'clientes/<apelido>' (telas do cliente, geradas em marca/email-entrega.py).
export function emailEntrega({ nome, negocio, site, bio, painel, codigo, arquivos, arte = 'entrega' }) {
  const n = String(nome || '').trim(), assunto = bio ? 'Seu site, sua bio e seu painel estão prontos' : 'Seu site e seu painel estão prontos';
  const nota = (t) => linha(h(t), `padding:12px 30px 0;text-align:center;${G};font-size:14px;line-height:1.6;color:${S}`);
  const claro = (t, u, topo = 12) => `<tr><td align="center" style="padding:${topo}px 24px 0"><a href="${h(seguro(u))}" style="display:inline-block;background-color:#ffffff;border:2px solid ${T};color:${T};${F};font-size:17px;line-height:1.25;font-weight:700;text-decoration:none;padding:14px 34px;border-radius:32px">${h(t)}</a></td></tr>`;
  const quadro = codigo ? linha(tab(linha(`<div style="${G};font-size:14px;color:${S};padding-bottom:8px">Seu código de convite</div><span style="display:inline-block;background:#ffffff;border:2px dashed ${V};border-radius:14px;padding:12px 16px;font-family:Menlo,Consolas,'Courier New',monospace;font-size:19px;font-weight:700;color:${T};white-space:nowrap">${h(codigo)}</span><div style="${G};font-size:14px;color:${S};padding-top:10px">Funciona uma vez só e é pessoal.</div>`, 'padding:22px 14px;text-align:center'), 'background:#FDECE9;border-radius:24px'), 'padding:18px 20px 0') : '';
  const corpo = botao('Abrir meu site', seguro(site)) + (bio ? claro('Abrir minha bio', bio) + nota('O link da bio é o que vai no Instagram.') : '') +
    titulo('Agora o painel é seu', 'Mude fotos, textos e botões quando quiser.') + quadro +
    botao(codigo ? 'Criar meu acesso' : 'Entrar no painel', seguro(painel)) +
    (codigo ? linha('', 'padding:14px 0 0') + passos([['Toque em Criar meu acesso', 'A página do painel abre direto.'], ['Digite o código', 'É o que está no quadro acima.'], ['Coloque seu e-mail e crie uma senha', 'Com pelo menos 8 caracteres.']]) : nota('Use o e-mail e a senha que você já criou.')) +
    (arquivos ? titulo('Arquivos da sua marca', 'Logo e materiais para baixar.') + claro('Baixar os arquivos', arquivos, 18) : '');
  return { assunto, html: moldura({ assunto, previa: 'Abra o seu site' + (bio ? ' e a sua bio' : '') + (codigo ? ' e crie seu acesso ao painel.' : ' e entre no painel.'), selo: '✓ Tudo no ar', chamada: (n ? n + ', seu' : 'Seu') + ' site está pronto', sub: 'Olhe com calma os textos e as fotos. Se quiser mudar algo, é só responder.', arte, alt: 'Site de ' + negocio + ' aberto no celular', altura: 250, corpo }) };
}

// Promoção. itens: [[título, detalhe, valor]]; cupom e validade são opcionais.
export function emailPromo({ nome, titulo: t, texto, oferta, itens = [], cupom, ate, botao: b, link, sair }) {
  const n = primeiro(nome), assunto = t;
  const destaque = tab(
    linha(h(oferta), `padding:26px 22px ${cupom ? 4 : 24}px;text-align:center;${F};font-size:34px;line-height:1.15;font-weight:700;color:${V};letter-spacing:-1.2px`) +
    (cupom ? linha(`<div style="${G};font-size:14px;color:${S};padding-bottom:8px">Use o cupom</div><span style="display:inline-block;background:#ffffff;border:2px dashed ${V};border-radius:14px;padding:11px 22px;font-family:Menlo,Consolas,'Courier New',monospace;font-size:21px;font-weight:700;letter-spacing:1px;color:${T}">${h(cupom)}</span>`, 'padding:4px 22px 24px;text-align:center') : ''), 'background:#FDECE9;border-radius:24px');
  const corpo = (oferta ? linha(destaque, 'padding:26px 20px 0') : '') +
    linha((n ? `<b style="color:${T}">Oi, ${h(n)}!</b><br>` : '') + h(texto).replace(/\n/g, '<br>'), `padding:24px 30px 0;${G};font-size:16px;line-height:1.6;color:${S}`) +
    (itens.length ? blocos(itens) : '') +
    botao(b || 'Quero aproveitar', seguro(link)) +
    (ate ? linha('Vale até ' + dma(ate) + '.', `padding:10px 24px 0;text-align:center;${G};font-size:14px;color:${S}`) : '');
  return { assunto, html: moldura({ assunto, previa: texto.replace(/\s+/g, ' ').slice(0, 110), selo: 'Só para clientes', chamada: t, sub: ate ? 'Oferta válida até ' + dm(ate) + '.' : 'Uma condição especial para quem já está com a gente.', arte: 'promo', alt: 'Etiqueta de desconto pendurada no toldo da loja', altura: 240, corpo, sair }) };
}
