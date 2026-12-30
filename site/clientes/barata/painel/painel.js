// Painel dos cupons do Barata. Usa a mesma API das outras lojas: /api/entrar, /api/primeiro-acesso, /api/loja e /api/foto.
(() => {
  'use strict';
  const A = 'barata', $ = (q, e = document) => e.querySelector(q), t = $('#t'), rc = $('#rc'), sv = $('#sv');
  const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const mem = (v) => { try { if (v === undefined) return localStorage.getItem('barata-painel'); v ? localStorage.setItem('barata-painel', v) : localStorage.removeItem('barata-painel'); } catch { /* sem armazenamento: entra de novo na próxima visita */ } };
  const hoje = () => new Date(Date.now() - 108e5).toISOString().slice(0, 10);
  let ficha = mem(), C = [], aberto = -1, mexeu = false;

  async function pede(u, corpo, method) {
    let r; try { r = await fetch(u, { method: method || (corpo ? 'POST' : 'GET'), cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(ficha ? { Authorization: 'Bearer ' + ficha } : {}) }, body: corpo && JSON.stringify(corpo) }); } catch { throw new Error('Sem conexão. Confira a internet e tente de novo.'); }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && ficha) { ficha = null; mem(''); if (method === 'PUT') throw new Error('Seu acesso venceu. Entre de novo.'); }
    if (!r.ok) throw new Error(j.erro || 'Não deu certo agora. Tente de novo.');
    return j;
  }
  function entrada(msg) {
    const novo = /primeiro/.test(location.hash + location.search); sv.hidden = $('#sair').hidden = true;
    t.innerHTML = '<h1>' + (novo ? 'Criar acesso' : 'Entrar') + '</h1><form class="ent" novalidate>' + (msg ? '<p>' + E(msg) + '</p>' : '') + (novo ? '<label>Código de convite<input name="convite" autocapitalize="characters" autocomplete="off"></label>' : '') +
      '<label>E-mail<input name="email" type="email" autocomplete="username"></label><label>' + (novo ? 'Crie uma senha (8 caracteres ou mais)' : 'Senha') + '<input name="senha" type="password" autocomplete="' + (novo ? 'new' : 'current') + '-password"></label><p class="er" role="alert" hidden></p><button class="b">' + (novo ? 'Criar acesso' : 'Entrar') + '</button><a href="' + (novo ? '/barata/painel/' : '/barata/painel/?primeiro=1') + '">' + (novo ? 'Já tenho senha' : 'É o meu primeiro acesso') + '</a></form>';
    const f = $('form', t);
    f.onsubmit = async (e) => { e.preventDefault(); const b = $('.b', f), er = $('.er', f); b.disabled = true; er.hidden = true;
      try { const j = await pede('/api/' + (novo ? 'primeiro-acesso' : 'entrar') + '/', { a: A, ...Object.fromEntries(new FormData(f)) }); ficha = j.token; mem(ficha); history.replaceState(null, '', '/barata/painel/'); await abre(); } catch (x) { er.textContent = x.message; er.hidden = false; b.disabled = false; } };
  }
  async function abre() {
    try { const d = await pede('/api/loja/?a=' + A + '&painel=1'); C = d.cupons || []; aberto = -1; mexeu = false; desenha(); }
    catch (e) { t.innerHTML = '<p class="er">' + E(e.message) + '</p><p><button class="s" style="margin-top:14px">Tentar de novo</button></p>'; $('button', t).onclick = abre; }
  }
  // Mesma regra do servidor (valeCupom em api/_atleta.js), com o motivo escrito
  function estado(c) {
    if (c.ativo === false) return ['Desligado', 0]; if (!c.marca) return ['Falta o nome da marca', 0]; if (!c.beneficio) return ['Falta dizer o desconto', 0];
    if (!c.codigo && !c.link) return ['Falta o código ou o link', 0]; if (c.validade && c.validade < hoje()) return ['Venceu em ' + c.validade.split('-').reverse().join('/'), 0]; return [mexeu ? 'Vai para o ar ao salvar' : 'No ar', 1];
  }
  const img = (c) => (/^img\//.test(c.logo || '') ? '/barata/' + c.logo : c.logo);
  const cab = (c, i) => { const s = estado(c); return '<span class="lg">' + (c.logo ? '<img src="' + E(img(c)) + '" alt="">' : '<b>' + E((c.marca || '?')[0]) + '</b>') + '</span><span class="n"><b>' + E(c.marca || 'Nova parceria') + '</b><small class="' + (s[1] ? 'ok' : '') + '">' + E((c.beneficio ? c.beneficio + '. ' : '') + s[0]) + '</small></span><span class="ab">' + (aberto === i ? 'Fechar' : 'Editar') + '</span>'; };
  function desenha() {
    sv.hidden = $('#sair').hidden = false;
    t.innerHTML = '<h1>Cupons</h1><p class="sb">Ligue, coloque o desconto e o link, e salve. <a href="/barata/cupons/" target="_blank" rel="noopener">Ver a página de cupons</a></p>' +
      C.map((c, i) => '<section class="k"><button type="button" data-a="' + i + '" aria-expanded="' + (aberto === i) + '">' + cab(c, i) + '</button>' + (aberto !== i ? '' :
        '<div class="f"><label class="lig">Mostrar no site<input type="checkbox" data-k="ativo"' + (c.ativo !== false ? ' checked' : '') + '></label>' +
        campo('Marca', 'marca', c, 'maxlength="50"') + campo('Desconto', 'beneficio', c, 'maxlength="80" placeholder="10% em todo o site"') + campo('Código do cupom', 'codigo', c, 'maxlength="40" autocapitalize="characters" autocomplete="off" placeholder="BARATA10"', 'Deixe vazio se o desconto já vem no link.') +
        campo('Link da loja', 'link', c, 'type="url" inputmode="url" autocapitalize="off" autocomplete="off" placeholder="https://"') + campo('Vale até', 'validade', c, 'type="date"', 'Deixe vazio se não tem data. Depois do dia, o cupom some sozinho.') +
        '<div class="ac"><label class="s">' + (c.logo ? 'Trocar a logo' : 'Enviar a logo') + '<input type="file" accept="image/*" data-foto></label><button type="button" class="s" data-m="-1"' + (i ? '' : ' disabled') + '>Subir</button><button type="button" class="s" data-m="1"' + (i < C.length - 1 ? '' : ' disabled') + '>Descer</button><button type="button" class="s" data-x>Apagar</button></div></div>') + '</section>').join('') +
      '<button type="button" class="s" data-novo style="margin-top:16px;width:100%;justify-content:center;min-height:56px"' + (C.length >= 40 ? ' disabled' : '') + '>Adicionar parceria</button>';
  }
  const campo = (r, k, c, at, nota) => '<label>' + r + '<input data-k="' + k + '" value="' + E(c[k]) + '" ' + at + '>' + (nota ? '<small>' + nota + '</small>' : '') + '</label>';
  const mudou = () => { mexeu = true; rc.className = ''; rc.textContent = 'Você tem mudanças para salvar.'; };
  t.addEventListener('input', (e) => { const k = e.target.dataset.k; if (!k) return; const c = C[aberto]; c[k] = k === 'ativo' ? e.target.checked : e.target.value.trim(); mudou(); $('[data-a="' + aberto + '"]', t).innerHTML = cab(c, aberto); });
  // Aceita o link sem https:// na frente
  t.addEventListener('change', (e) => { if (e.target.dataset.k === 'link') { let v = e.target.value.trim(); if (v) v = 'https://' + v.replace(/^https?:\/\//i, ''); e.target.value = C[aberto].link = v; } if ('foto' in e.target.dataset) foto(e.target); });
  t.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.form) return; const d = b.dataset;
    if (d.a) { aberto = aberto === +d.a ? -1 : +d.a; desenha(); }
    else if (d.m) { const n = aberto + +d.m; [C[aberto], C[n]] = [C[n], C[aberto]]; aberto = n; mudou(); desenha(); }
    else if ('x' in d) { if (!confirm('Apagar ' + (C[aberto].marca || 'esta parceria') + '?')) return; C.splice(aberto, 1); aberto = -1; mudou(); desenha(); }
    else if ('novo' in d) { C.push({ marca: '', beneficio: '', codigo: '', link: '', validade: '', logo: '', ativo: true }); aberto = C.length - 1; mudou(); desenha(); $('[data-k=marca]', t).focus(); }
  });
  async function foto(inp) {
    const f = inp.files[0], c = C[aberto]; if (!f) return; rc.className = ''; rc.textContent = 'Enviando a logo.';
    try { const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Essa imagem não abriu. Tente em JPG ou PNG.')); i.src = URL.createObjectURL(f); });
      const s = Math.min(1, 700 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.max(1, im.width * s); cv.height = Math.max(1, im.height * s); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      c.logo = (await pede('/api/foto/', { imagem: cv.toDataURL('image/png') })).url; mudou(); desenha();
    } catch (x) { rc.className = 'er'; rc.textContent = x.message; }
  }
  $('#ok').onclick = async () => {
    const b = $('#ok'), ruim = C.find((c) => c.link && !/^https:\/\/[^\s'"<>\\]+\.[^\s'"<>\\]+$/.test(c.link)), sem = C.find((c) => !c.marca);
    if (ruim || sem) { rc.className = 'er'; rc.textContent = ruim ? 'O link de ' + (ruim.marca || 'uma parceria') + ' não está certo. Copie de novo do site da loja.' : 'Uma parceria está sem o nome da marca.'; aberto = C.indexOf(ruim || sem); desenha(); return; }
    b.disabled = true; rc.className = ''; rc.textContent = 'Salvando.';
    try { const j = await pede('/api/loja/', { cupons: C }, 'PUT'); C = j.dados.cupons; mexeu = false; desenha(); const n = C.filter((c) => estado(c)[1]).length; rc.textContent = 'Salvo. ' + (n === 1 ? '1 cupom no ar.' : n + ' cupons no ar.'); }
    catch (x) { rc.className = 'er'; rc.textContent = x.message + (ficha ? '' : ' Recarregue a página.'); }
    b.disabled = false;
  };
  $('#sair').onclick = () => { if (mexeu && !confirm('Sair sem salvar?')) return; ficha = null; mem(''); mexeu = false; entrada(); };
  addEventListener('beforeunload', (e) => { if (mexeu) e.preventDefault(); });
  if (ficha) abre(); else entrada();
})();
