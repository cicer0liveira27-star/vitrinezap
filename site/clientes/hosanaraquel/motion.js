// Movimento do site: logo que se monta, degradê metálico líquido, menu de vidro, fotos com desfoque e entradas.
// Quem pede menos movimento no aparelho recebe tudo parado; o botão "Pausar movimento" faz o mesmo.
(() => {
  'use strict';
  const R = document.documentElement, HORARIO = document.body.dataset.pagina === 'horario', RAIZ = HORARIO ? '../' : '';
  const $ = (q, e = document) => e.querySelector(q), $$ = (q, e = document) => [...e.querySelectorAll(q)];
  const mem = (s, k, v) => { try { return v === undefined ? s().getItem(k) : s().setItem(k, v); } catch { return null; } };
  const L = () => localStorage, S = () => sessionStorage;
  const salvo = mem(L, 'hr-parado');
  let parado = salvo ? salvo === '1' : matchMedia('(prefers-reduced-motion:reduce)').matches;
  R.classList.toggle('parado', parado);
  const NS = 'http://www.w3.org/2000/svg';
  const el = (t, a = {}, p) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (p) p.append(e); return e; };

  // ---------- Tempo ----------
  const lim = (x) => Math.max(0, Math.min(1, x)), seg = (t, a, b) => lim((t - a) / (b - a)), mix = (a, b, k) => a + (b - a) * k;
  const io = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2), sai = (x) => 1 - Math.pow(1 - x, 3);
  const mola = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2));
  const visiveis = new WeakMap(), olho = new IntersectionObserver((l) => l.forEach((x) => { visiveis.set(x.target, x.isIntersecting); if (x.isIntersecting && x.target.aoVer) x.target.aoVer(); }));
  const ve = (e) => visiveis.get(e) !== false;
  const tarefas = new Set(); let rodando = false;
  function volta(t) { rodando = false; tarefas.forEach((f) => { if (f(t) === false) tarefas.delete(f); }); if (tarefas.size) liga(); }
  function liga() { if (!rodando) { rodando = true; requestAnimationFrame(volta); } }
  const roda = (f) => { tarefas.add(f); liga(); };

  // ---------- Formas: círculo e pétala com os mesmos quatro trechos, para uma virar a outra ----------
  const circ = (r) => { const k = .5523 * r, o = []; for (let i = 0; i < 4; i++) { const a = (-135 + 90 * i) * Math.PI / 180, b = a + Math.PI / 2; o.push([r * Math.cos(a), r * Math.sin(a), r * Math.cos(a) - k * Math.sin(a), r * Math.sin(a) + k * Math.cos(a), r * Math.cos(b) + k * Math.sin(b), r * Math.sin(b) - k * Math.cos(b)]); } return o.flat(); };
  const petala = (s) => { const c = s / 2, m = s * .70711 - c, n = c - s * .70711, k = .2652 * s, d = k * .70711;
    return [[-c, -c, -c + k, -c, m - d, n - d], [m, n, m + d, n + d, c, c - k], [c, c, c - k, c, -m + d, -n + d], [-m, -n, -m - d, -n - d, -c, -c + k]].flat(); };
  const f1 = (v) => v.toFixed(1);
  function caminho(p, x, y, g, e = 1) {
    const c = Math.cos(g) * e, s = Math.sin(g) * e, q = (i) => f1(x + p[i] * c - p[i + 1] * s) + ' ' + f1(y + p[i] * s + p[i + 1] * c);
    let d = 'M' + q(0); for (let i = 0; i < 24; i += 6) d += 'C' + q(i + 2) + ' ' + q(i + 4) + ' ' + q((i + 6) % 24); return d + 'Z';
  }
  const junta = (a, b, k) => a.map((v, i) => mix(v, b[i], k));

  // ---------- Logo: quatro pontos se juntam, giram em flor, viram uma linha e cada um abre em três letras ----------
  const M = window.HRM, PET = petala(60.9), P0 = circ(18), PER = circ(19.49), FLOR = [[30.45, 30.45, 0], [30.45, 91.35, Math.PI / 2], [91.35, 91.35, 0], [91.35, 30.45, 0]];
  let conta = 0;
  class Marca {
    constructor(so) { // so = apenas a flor
      const n = 'hrg' + ++conta; this.so = so; this.t = 9;
      const s = this.svg = el('svg', { viewBox: so ? '-4 -4 129.8 129.8' : '0 -4 786.8 128.8', class: so ? 'marca flor-so' : 'marca', 'aria-hidden': 'true' });
      this.g = el('linearGradient', { id: n, gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 420, y2: 120, spreadMethod: 'repeat' }, el('defs', {}, s));
      [0, .3, .46, .54, .7, 1].forEach((o, i) => el('stop', { offset: o, class: 'st' + [0, 1, 2, 2, 1, 0][i] }, this.g));
      const f = 'url(#' + n + ')';
      this.pecas = FLOR.map((_, i) => el('path', { fill: f, class: i === 3 ? 'per' : '' }, s));
      if (!so) {
        this.letras = M.l.map(() => el('path', { fill: f, 'fill-rule': 'evenodd' }, s));
        this.nome = el('path', { d: M.nome, fill: f }, s); this.tag = el('path', { d: M.tag, fill: f }, s);
      }
      this.fim(); olho.observe(s);
    }
    brilho(t) { this.g.setAttribute('gradientTransform', 'translate(' + f1((t / 11) % 420) + ' 0)'); }
    fim() { this.flor(0); if (!this.so) { this.letras.forEach((l) => l.setAttribute('d', '')); this.nome.style.opacity = this.tag.style.opacity = 1; this.tag.removeAttribute('transform'); } }
    flor(k) { // k: 0 a 1, a flor recolhe em pontos, gira e abre de novo no lugar
      const m = 1 - Math.pow(Math.sin(Math.PI * k), 2) * .999, g = io(k) * Math.PI * 2, ap = mix(.62, 1, m);
      this.pecas.forEach((e, i) => { const [x, y, a] = FLOR[i], dx = (x - 60.9) * ap, dy = (y - 60.9) * ap, c = Math.cos(g), s = Math.sin(g);
        e.setAttribute('d', caminho(junta(P0, i === 3 ? PER : PET, m), 60.9 + dx * c - dy * s, 60.9 + dx * s + dy * c, a + g)); });
    }
    quadro(t) {
      const C = [393, 58];
      this.pecas.forEach((e, i) => {
        const [fx, fy, a] = FLOR[i], pop = mola(seg(t, .08 * i, .08 * i + .5)), m1 = io(seg(t, .5, 1)), m2 = io(seg(t, 1.3, 1.62)), g = Math.PI * 2 * io(seg(t, .4, 1.4)), lin = io(seg(t, 1.32, 1.75)), fi = io(seg(t, 1.95 + .05 * i, 2.65 + .05 * i));
        const m = m1 * (1 - m2), ap = mix(.62, 1, m), dx = (fx - 60.9) * ap, dy = (fy - 60.9) * ap, c = Math.cos(g), s = Math.sin(g);
        let x = mix(C[0] + dx * c - dy * s, C[0] + (i - 1.5) * 46, lin), y = mix(C[1] + dx * s + dy * c, C[1], lin);
        x = mix(x, fx, fi); y = mix(y, fy, fi) - Math.sin(Math.PI * fi) * 26 * (i % 2 ? 1 : -1);
        e.setAttribute('d', caminho(junta(P0, i === 3 ? PER : PET, Math.max(m, fi)), x, y, a + g * (1 - fi) - (1 - fi) * fi * 3, pop));
      });
      this.letras.forEach((e, k) => {
        const p = Math.floor(k / 3), ini = 1.72 + Math.abs(k - 5.5) * .035, q = seg(t, ini, ini + .75), v = mola(q);
        if (!q) return e.setAttribute('d', '');
        const X = C[0] + (p - 1.5) * 46, Y = C[1], [fora, ...furos] = M.l[k], n = fora.length / 2; let d = '';
        for (let j = 0; j < n; j++) { const a = -Math.PI / 2 + j * 2 * Math.PI / n; d += (j ? 'L' : 'M') + f1(mix(X + 18 * Math.cos(a), fora[j * 2], v)) + ' ' + f1(mix(Y + 18 * Math.sin(a), fora[j * 2 + 1], v)); }
        d += 'Z'; const h = sai(seg(q, .35, 1));
        furos.forEach((u) => { let cx = 0, cy = 0; const z = u.length / 2; for (let j = 0; j < z; j++) { cx += u[j * 2] / z; cy += u[j * 2 + 1] / z; } for (let j = 0; j < z; j++) d += (j ? 'L' : 'M') + f1(mix(X, mix(cx, u[j * 2], h), v)) + ' ' + f1(mix(Y, mix(cy, u[j * 2 + 1], h), v)); d += 'Z'; });
        e.setAttribute('d', d);
      });
      const z = sai(seg(t, 2.5, 3)); this.nome.style.opacity = 0; this.tag.style.opacity = z; this.tag.setAttribute('transform', 'translate(0 ' + f1((1 - z) * 16) + ')');
    }
    toca(depois) { if (this.tocando) return; this.tocando = true; const i = performance.now(); this.pula = false;
      const T = 3.15; this.quadro(0);
      roda((n) => { const t = (n - i) / 1000; if (t >= T || this.pula || parado) { this.fim(); this.tocando = false; if (depois) depois(); return false; } this.quadro(t); this.brilho(n); }); }
    gira() { if (this.tocando || parado) return; this.tocando = true; const i = performance.now(); roda((n) => { const k = (n - i) / 1700; if (k >= 1 || parado) { this.flor(0); this.tocando = false; return false; } this.flor(k); }); }
  }
  const marcas = [];
  $$('img[data-marca]').forEach((im) => { const m = new Marca(im.dataset.marca === 'flor'); m.casa = im.parentElement; im.replaceWith(m.svg); marcas.push(m); m.casa.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !parado && !R.classList.contains('abrindo')) m.so ? m.gira() : m.toca(); }); });
  const vida = (n) => { if (parado) return false; marcas.forEach((m) => { if (!ve(m.svg) || !m.svg.isConnected) return; m.brilho(n); m.vez = m.vez || n + 7000; if (n > m.vez) { m.vez = n + 8000; m.gira(); } }); };

  // Abertura: a logo se monta no meio da tela e depois vai para o topo. Uma vez por visita; qualquer toque pula.
  const topo = marcas[0];
  if (!HORARIO && topo && !parado && R.classList.contains('abrindo') && scrollY < 40) {
    mem(S, 'hr-abriu', '1');
    const c = topo.svg.getBoundingClientRect(), W = innerWidth, H = innerHeight, e = Math.min(620, W * .82) / c.width;
    topo.svg.style.transformOrigin = '0 0'; topo.svg.style.transform = 'translate(' + (W / 2 - c.width * e / 2 - c.left) + 'px,' + (H / 2 - c.height * e / 2 - c.top) + 'px) scale(' + e + ')';
    const pula = () => { topo.pula = true; }, ev = ['pointerdown', 'keydown', 'wheel', 'touchmove']; ev.forEach((x) => addEventListener(x, pula, { passive: true }));
    topo.toca(() => { ev.forEach((x) => removeEventListener(x, pula)); topo.svg.style.transition = parado ? 'none' : 'transform .9s cubic-bezier(.7,0,.15,1)'; topo.svg.style.transform = 'none'; R.classList.remove('abrindo'); R.classList.add('entrou'); });
  } else { R.classList.remove('abrindo'); R.classList.add('entrou'); }

  // ---------- Degradê metálico líquido (um só WebGL desenha para todos os fundos) ----------
  const telas = $$('canvas.metal'); let gl, prog, uT, uM, mouse = [.5, .5], alvo = [.5, .5];
  if (telas.length) try {
    const c = document.createElement('canvas'); c.width = 560; c.height = 360; gl = c.getContext('webgl', { antialias: false, preserveDrawingBuffer: true });
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision highp float;varying vec2 v;uniform float t;uniform vec2 m;' +
      'vec3 cor(float x){vec3 a=vec3(.54,.27,.325),b=vec3(.69,.38,.43),c=vec3(.82,.545,.57),d=vec3(.95,.77,.76),e=vec3(1.,.95,.935);' +
      'return x<.3?mix(a,b,x/.3):x<.55?mix(b,c,(x-.3)/.25):x<.8?mix(c,d,(x-.55)/.25):mix(d,e,(x-.8)/.2);}' +
      'void main(){vec2 p=v*vec2(1.55,1.);p+=(m-.5)*.12;vec2 q=p*1.7;' +
      'for(float i=1.;i<5.;i++){q.x+=.42/i*sin(i*1.9*q.y+t*.31+i*1.3);q.y+=.42/i*cos(i*1.6*q.x-t*.23+i*.7);}' +
      'float f=.5+.5*sin(q.x*1.9+q.y*1.35);float g=.5+.5*sin(q.x*3.1-q.y*2.2+t*.2);float x=.16+.58*f+.14*g;x+=pow(f,10.)*.2;' +
      'gl_FragColor=vec4(cor(clamp(x,0.,1.)),1.);}'));
    gl.linkProgram(prog); gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0);
    uT = gl.getUniformLocation(prog, 't'); uM = gl.getUniformLocation(prog, 'm'); gl.viewport(0, 0, 560, 360);
    telas.forEach((x) => { x.width = 560; x.height = 360; x.c2 = x.getContext('2d'); olho.observe(x); });
    addEventListener('pointermove', (e) => { alvo = [e.clientX / innerWidth, 1 - e.clientY / innerHeight]; }, { passive: true });
  } catch { gl = null; }
  const pinta = (n) => { mouse = mouse.map((v, i) => mix(v, alvo[i], .04)); gl.uniform1f(uT, 4 + n / 1000); gl.uniform2f(uM, mouse[0], mouse[1]); gl.drawArrays(gl.TRIANGLES, 0, 3); telas.forEach((x) => { if (ve(x)) x.c2.drawImage(gl.canvas, 0, 0); }); };
  let ult = 0; const metal = (n) => { if (parado) return false; if (n - ult > 30 && telas.some(ve)) { ult = n; pinta(n); } };
  if (gl) { pinta(0); telas.forEach((x) => { x.c2.drawImage(gl.canvas, 0, 0); x.classList.add('pronto'); }); }

  // ---------- Fotos: uma sai desfocada enquanto a outra entra em foco ----------
  const FOTOS = [['olho', 'Extensões de cílios', 'Olho de perto com cílios longos e volumosos'], ['esmalte', 'Esmaltação', 'Mão recebendo esmalte rosa'], ['unhas', 'Unhas em gel', 'Mão com unhas cor-de-rosa e uma flor'], ['tufinhos', 'Tufinhos', 'Cílios e pinça sobre fundo rosa'], ['pinca', 'Fio a fio', 'Aplicação de cílios com pinças']];
  function troca(caixa, i) {
    const velha = [...caixa.children].filter((x) => x.tagName === 'IMG').pop(), n = new Image(); n.alt = FOTOS[i][2]; n.src = RAIZ + 'fotos/' + FOTOS[i][0] + '.webp'; n.width = 1080; n.height = 990; n.className = 'chega';
    const poe = () => { $$(':scope>img', caixa).filter((x) => x !== velha).forEach((x) => x.remove()); velha.after(n); velha.classList.add('vai'); velha.alt = ''; n.offsetWidth; n.classList.remove('chega'); setTimeout(() => velha.remove(), 1200); };
    n.decode ? n.decode().then(poe, poe) : poe();
  }
  const petalas = $$('.flor .foto'); let naFlor = [0, 1, 2], px = 0;
  if (petalas.length) { olho.observe($('.flor')); setInterval(() => { if (parado || document.hidden || !ve($('.flor')) || !R.classList.contains('entrou')) return; const i = px++ % 3, livre = FOTOS.map((_, k) => k).filter((k) => !naFlor.includes(k)), k = livre[(px >> 1) % livre.length]; naFlor[i] = k; troca(petalas[i], k); }, 3400); }
  const gal = $('#galeria');
  if (gal) {
    const quadro = $('.quadro', gal), tit = $('.quadro p', gal), mi = $('.minis', gal); let at = 0, prox = 0;
    mi.innerHTML = FOTOS.map((f, i) => '<button type="button" aria-label="Ver foto: ' + f[1] + '"' + (i ? '' : ' aria-current="true"') + '><img src="' + RAIZ + 'fotos/' + f[0] + '-p.webp" alt="" width="72" height="72" loading="lazy"></button>').join('');
    const vai = (i) => { if (i === at) return; at = i; troca(quadro, i); $$('button', mi).forEach((b, k) => (k === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'))); tit.classList.add('muda'); setTimeout(() => { tit.textContent = FOTOS[i][1]; tit.classList.remove('muda'); }, 320); };
    mi.onclick = (e) => { const b = e.target.closest('button'); if (b) { prox = Date.now() + 9000; vai($$('button', mi).indexOf(b)); } };
    olho.observe(quadro); setInterval(() => { if (!parado && !document.hidden && visiveis.get(quadro) && Date.now() > prox) { prox = Date.now() + 3600; vai((at + 1) % FOTOS.length); } }, 400); prox = Date.now() + 3600;
  }

  // ---------- Ícones dos serviços: só se mexem enquanto estão na tela ----------
  const viva = new IntersectionObserver((l) => l.forEach((x) => x.target.classList.toggle('viva', x.isIntersecting)), { rootMargin: '40px' });
  const acha = () => $$('.ic:not([data-o]),.anel:not([data-o])').forEach((e) => { e.dataset.o = 1; viva.observe(e); });
  new MutationObserver(() => {
    acha();
    const im = $('#lugar .bilhete>img'); if (im) { const m = new Marca(true); im.replaceWith(m.svg); marcas.push(m); if (!parado) m.gira(); }
  }).observe(document.body, { childList: true, subtree: true });
  acha();

  // ---------- Vidro: o brilho acompanha o dedo ou o mouse ----------
  document.addEventListener('pointermove', (e) => { const b = e.target.closest && e.target.closest('.bt,.vidro,.perola'); if (b) { const r = b.getBoundingClientRect(); b.style.setProperty('--mx', (e.clientX - r.left) + 'px'); b.style.setProperty('--my', (e.clientY - r.top) + 'px'); } }, { passive: true });

  // ---------- Menu que se abre na vertical ----------
  const I = { marcar: '<rect x="4" y="6" width="16" height="14" rx="4"/><path d="M8 3v5M16 3v5M9 14l2 2 4-4"/>', fotos: '<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="9.5" cy="9.5" r="1.6"/><path d="M5 18l5-5 3 3 3-3 3 3"/>', zap: '<path d="M4.5 19.5l1.2-3.8A8 8 0 1 1 9 18.6zM9 9c0 3 3 6 6 6l1-1.8-2-1-1 .8c-1-.5-1.6-1.1-2-2l.8-1-1-2z"/>', pausa: '<path class="pau" d="M9 6v12M15 6v12"/><path class="tocar" d="M8 5.500v13l10.5-6.500z"/>' };
  const nav = document.createElement('nav'); nav.className = 'menu'; nav.setAttribute('aria-label', 'Atalhos');
  const it = (ic, txt, tag) => '<' + tag + ' class="item"><span class="rot">' + txt + '</span><span class="vidro"><svg viewBox="0 0 24 24" aria-hidden="true">' + I[ic] + '</svg></span></' + tag.split(' ')[0] + '>';
  nav.innerHTML = '<div class="itens" id="itens">' + it('marcar', 'Marcar horário', 'a href="' + (HORARIO ? '../' : '') + '#marcar"') + (HORARIO ? '' : it('fotos', 'Ver fotos', 'a href="#galeria"')) + it('zap', 'WhatsApp', 'a data-zap hidden href="#" target="_blank" rel="noopener"') + it('pausa', '', 'button type="button" id="pausar"') + '</div><button type="button" class="vidro abre-menu" aria-expanded="false" aria-controls="itens" aria-label="Abrir atalhos"><i><b></b><b></b><b></b><b></b></i></button>';
  document.body.append(nav);
  const bm = $('.abre-menu', nav), pa = $('#pausar'), itens = $('.itens', nav);
  const abre = (s) => { nav.classList.toggle('aberto', s); bm.setAttribute('aria-expanded', s); bm.setAttribute('aria-label', s ? 'Fechar atalhos' : 'Abrir atalhos'); itens.inert = !s; $$('.item:not([hidden])', nav).reverse().forEach((x, i) => x.style.setProperty('--i', i)); };
  abre(false); bm.onclick = () => abre(!nav.classList.contains('aberto'));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('aberto')) { abre(false); bm.focus(); } });
  document.addEventListener('click', (e) => { if (!nav.contains(e.target) || e.target.closest('a')) abre(false); });
  const ma = $('#marcar'); if (ma) new IntersectionObserver((l) => nav.classList.toggle('recolhe', l[0].isIntersecting), { rootMargin: '-25% 0px -25% 0px' }).observe(ma);
  new IntersectionObserver((l) => nav.classList.toggle('some', l[0].isIntersecting)).observe($('.cred'));

  // ---------- Entradas ao rolar ----------
  const ent = new IntersectionObserver((l) => l.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('viu'); ent.unobserve(x.target); } }), { rootMargin: '0px 0px -8% 0px' });
  $$('[data-entra]').forEach((e) => ent.observe(e));

  function estado() {
    R.classList.toggle('parado', parado); $('.rot', pa).textContent = parado ? 'Ligar movimento' : 'Pausar movimento'; pa.classList.toggle('off', parado);
    if (!parado) { roda(vida); if (gl) roda(metal); }
  }
  pa.onclick = () => { parado = !parado; mem(L, 'hr-parado', parado ? '1' : '0'); estado(); };
  estado();
})();
