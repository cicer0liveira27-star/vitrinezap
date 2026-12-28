// E-mails que saem pela conta Resend da PRÓPRIA cliente, e não pela da Vitrinezap.
// Para ligar: na Vercel, crie a variável RESEND_API_KEY_<APELIDO> com a chave de envio da conta dela e publique de novo.
// EMAIL_<APELIDO> é a caixa que ela lê: recebe os avisos e as respostas. Fica na Vercel porque o repositório é público.
// Sem a chave dela nada sai: nunca usa a chave da Vitrinezap no lugar.
const h = (s) => String(s ?? '').replace(/[&<>"]/g, (x) => '&#' + x.charCodeAt(0) + ';');
const limpo = (s, max = 120) => String(s ?? '').replace(/[\r\n<>]+/g, ' ').trim().slice(0, max);
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const LINK = /^https:\/\/[^\s"'<>]+$/;

// contato: conversa com a pessoa, e a resposta cai na caixa dela. naoresponda: avisos automáticos.
const LOJAS = {
  thayanycosta: { nome: 'Thayany Costa', cargo: 'psicóloga, CRP 02/32215', site: 'https://psithayanycosta.com.br/', contato: 'contato@psithayanycosta.com.br', naoresponda: 'naoresponda@psithayanycosta.com.br' },
};

export function correioDaLoja(a) {
  const l = Object.hasOwn(LOJAS, a) ? LOJAS[a] : null;
  if (!l) return null;
  const s = a.replace(/-/g, '_').toUpperCase(), chave = process.env['RESEND_API_KEY_' + s] || '', caixa = process.env['EMAIL_' + s] || '';
  return { ...l, chave, caixa: EMAIL.test(caixa) ? caixa : '' };
}

// l: [{ de: 'contato' | 'naoresponda', para, assunto, html, text }], de 1 a 100. O id evita repetir o mesmo envio em 24 horas.
export async function mandaDaLoja(a, l, id) {
  const c = correioDaLoja(a);
  if (!c) throw new Error('loja sem correio');
  if (!c.chave) throw Object.assign(new Error('sem chave'), { aviso: 'A conta do Resend ainda não foi conectada.' });
  if (!l.length || l.length > 100 || l.some((m) => !EMAIL.test(m.para || ''))) throw Object.assign(new Error('destino'), { aviso: 'Confira o e-mail de quem vai receber.' });
  const r = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST', signal: AbortSignal.timeout(9000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.chave, 'Idempotency-Key': id },
    body: JSON.stringify(l.map((m) => {
      const conversa = m.de === 'contato';
      return { from: c.nome + ' <' + (conversa ? c.contato : c.naoresponda) + '>', to: [m.para], subject: limpo(m.assunto, 180), html: m.html, text: m.text, ...(conversa && c.caixa ? { reply_to: c.caixa } : {}) };
    })),
  });
  if (!r.ok) throw Object.assign(new Error('resend loja ' + r.status), { aviso: r.status === 401 || r.status === 403 ? 'O Resend recusou o envio. Confira a chave e se o domínio está verificado.' : 'O e-mail não saiu agora. Tente de novo em instantes.' });
}

// ---------- Desenho, nas cores e letras do site dela ----------
const L = "font-family:Lora,Georgia,'Times New Roman',serif", P = "font-family:Poppins,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const tab = (x, a = '') => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${a}>${x}</table>`;
const par = (t) => `<tr><td style="padding:0 0 14px;${P};font-size:16px;line-height:1.6;color:#5E4539">${h(t)}</td></tr>`;
const botao = (t, u) => `<tr><td align="center" style="padding:10px 0 24px"><a href="${h(u)}" style="display:inline-block;background-color:#2B1D18;color:#FBFAF7;${P};font-size:17px;line-height:1.25;font-weight:500;text-decoration:none;padding:16px 34px;border-radius:30px">${h(t)}</a></td></tr>`;
const ficha = (l) => `<tr><td style="padding:4px 0 20px">${tab(l.filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:9px 18px;${P};font-size:14px;line-height:1.4;color:#6F4B3F">${h(k)}</td><td align="right" style="padding:9px 18px;${P};font-size:15px;line-height:1.4;font-weight:500;color:#38241C;word-break:break-word;overflow-wrap:anywhere">${h(v)}</td></tr>`).join(''), ' bgcolor="#F1E8DD" style="background-color:#F1E8DD;border-radius:18px"')}</td></tr>`;
function folha(c, { assunto, previa, titulo, corpo, responde }) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${h(assunto)}</title></head>
<body style="margin:0;padding:0;background-color:#F1E8DD">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${h(previa)}${' &#8199;&#847;'.repeat(12)}</div>
${tab(`<tr><td align="center" style="padding:32px 14px">${tab(`<tr><td align="center" style="padding:0 0 24px"><a href="${c.site}" style="text-decoration:none;${L};font-style:italic;font-size:36px;line-height:1.15;color:#6F4B3F">${h(c.nome)}</a><div style="${P};font-size:14px;line-height:1.5;color:#6F4B3F;padding-top:2px">${h(c.cargo)}</div></td></tr>
<tr><td bgcolor="#FBFAF7" style="background-color:#FBFAF7;border-radius:28px;padding:34px 26px 14px">${tab(`<tr><td style="padding:0 0 14px;${P};font-size:27px;line-height:1.18;font-weight:500;letter-spacing:-.8px;color:#38241C">${h(titulo)}</td></tr>${corpo}`)}</td></tr>
<tr><td align="center" style="padding:22px 16px 0;${P};font-size:13px;line-height:1.7;color:#5E4539">${responde ? 'Ficou com dúvida? É só responder este e-mail.' : 'Este é um aviso automático. Para falar comigo, escreva para <a href="mailto:' + c.contato + '" style="color:#5E4539">' + c.contato + '</a>.'}<br><a href="${c.site}" style="color:#5E4539">${c.site.replace(/^https:\/\/|\/$/g, '')}</a></td></tr>`, ' style="max-width:560px"')}</td></tr>`, ' bgcolor="#F1E8DD" style="background-color:#F1E8DD"')}</body></html>`;
}
const rodape = (c, responde) => '\n\n' + (responde ? 'Ficou com dúvida? É só responder este e-mail.' : 'Aviso automático. Para falar comigo, escreva para ' + c.contato + '.') + '\n' + c.nome + ', ' + c.cargo + '\n' + c.site;
const primeiro = (n) => limpo(n, 60).split(/\s+/)[0] || '';

// Para quem comprou. Sai do contato@, para a pessoa poder responder.
export function cartaMaterial(a, { para, nome, produto, link, pedido }) {
  if (!LINK.test(link || '')) throw new Error('material sem link');
  const c = correioDaLoja(a), n = primeiro(nome), pr = limpo(produto, 70), assunto = 'Seu material chegou: ' + pr, titulo = (n ? n + ', seu' : 'Seu') + ' material chegou';
  const t = 'Seu pagamento foi confirmado. O material é seu e já pode ser baixado.', g = 'Guarde este e-mail: ele é o seu acesso.';
  return { de: 'contato', para, assunto, text: titulo + '\n\n' + t + '\n\n' + pr + '\nBaixar: ' + link + (pedido ? '\nPedido: ' + pedido : '') + '\n\n' + g + rodape(c, true),
    html: folha(c, { assunto, previa: 'O pagamento foi confirmado e o acesso está aqui dentro.', titulo, responde: true, corpo: par(t) + ficha([['Material', pr], ['Pedido', limpo(pedido, 40)]]) + botao('Baixar meu material', link) + par(g) }) };
}
// Para a dona da loja, na caixa que ela lê.
export function cartaVenda(a, { produto, valor, nome, email, pedido }) {
  const c = correioDaLoja(a), pr = limpo(produto, 70), v = limpo(valor, 30), assunto = 'Você vendeu: ' + pr + (v ? ', ' + v : ''), titulo = 'Você fez uma venda', t = 'O pagamento foi confirmado e o material já foi enviado para a pessoa.';
  const l = [['Material', pr], ['Valor', v], ['Nome', limpo(nome, 60)], ['E-mail', limpo(email, 120)], ['Pedido', limpo(pedido, 40)]];
  return { de: 'naoresponda', para: c.caixa, assunto, text: titulo + '\n\n' + t + '\n\n' + l.filter((x) => x[1]).map((x) => x.join(': ')).join('\n') + rodape(c, false), html: folha(c, { assunto, previa: pr + (v ? ', ' + v : ''), titulo, corpo: par(t) + ficha(l) }) };
}
// Os dois endereços, na caixa dela, para conferir a ligação.
export function cartasTeste(a) {
  const c = correioDaLoja(a);
  return ['contato', 'naoresponda'].map((de) => {
    const conversa = de === 'contato', assunto = '[TESTE] ' + c[de] + ' está funcionando', titulo = 'Este endereço está funcionando';
    const t = conversa ? 'Quem compra um material recebe por aqui. Se a pessoa responder, a mensagem chega nesta mesma caixa.' : 'Os avisos automáticos, como o de venda, saem por aqui.';
    return { de, para: c.caixa, assunto, text: titulo + '\n\n' + c[de] + '\n' + t + rodape(c, conversa), html: folha(c, { assunto, previa: t, titulo, responde: conversa, corpo: `<tr><td align="center" bgcolor="#F1E8DD" style="background-color:#F1E8DD;border-radius:18px;padding:14px 10px;${P};font-size:15px;line-height:1.4;font-weight:500;color:#38241C;word-break:break-word;overflow-wrap:anywhere">${h(c[de])}</td></tr><tr><td style="font-size:0;line-height:0;height:18px">&nbsp;</td></tr>` + par(t) }) };
  });
}
