/* eslint-disable */
/* <entrada-3d>: tela de entrada com a logo da marca em 3D. Mesmo movimento do Retrô Base.
   A logo nasce, flutua e segue o dedo; gira ao ser tocada e enquanto o login carrega; o botão cresce até virar o painel.
   Atributos: logo, sigla (usada sem logo), nome, destaque (final do nome em cor), frase, faixa, botao, criar,
              aberta (já começa no painel), fase (solta | entrando | feito), ola (texto da festa), fixa (cobre a tela).
   Cores (CSS): --e-cor, --e-fundo, --e-folha, --e-texto, --e-suave, --e-botao, --e-botao-texto, --e-fonte.
   Eventos: entrada-abrir, entrada-criar, entrada-fechar. Conteúdo: filhos vão para o painel; slot="topo" fica no canto. */
(function () {
  if (typeof window === "undefined" || !window.customElements || customElements.get("entrada-3d")) return;

  var VERT = [
    "attribute vec2 a;uniform vec4 lugar;uniform vec2 giro,lado;uniform float z,t,onda,abre,calma,hora;varying vec2 vU;varying vec3 vN;",
    "void main(){",
    " vec2 u=a*.5+.5;vU=u;",
    " float k=clamp((hora-.12-u.x*.5)/.85,0.,1.),j=k-1.,n=k<=0.?0.:1.+2.4*j*j*j+1.4*j*j;", /* nasce em fila, da esquerda para a direita */
    " vec3 p=vec3(a*lado,z*(1.+abre*2.6));",
    " p.y=-lado.y+(p.y+lado.y)*n;p.x*=.86+.14*n;p.y-=(1.-n)*.35;",
    " p.y+=onda*.07*sin(t*9.-u.x*6.)+calma*.012*sin(t*1.7+u.x*3.);",
    " float dz=onda*.3*cos(t*7.5-u.x*5.)+calma*.16*cos(t*1.2+u.x*2.4);",
    " p.z+=onda*.055*sin(t*7.5-u.x*5.)+calma*.05*sin(t*1.2+u.x*2.4);",
    " vec3 m=normalize(vec3(-dz*.5,0.,1.));",
    " mat2 gx=mat2(cos(giro.x),sin(giro.x),-sin(giro.x),cos(giro.x)),gy=mat2(cos(giro.y),sin(giro.y),-sin(giro.y),cos(giro.y));",
    " p.xz=gx*p.xz;p.yz=gy*p.yz;m.xz=gx*m.xz;m.yz=gy*m.yz;vN=m;",
    " float w=1.-p.z/4.2;gl_Position=vec4(lugar.xy*w+p.xy*lugar.zw,0.,w);",
    "}"].join("\n");
  var FRAG = [
    "precision highp float;uniform sampler2D foto,relevo;uniform vec3 tinta;uniform float face,t,hora,verso,some;varying vec2 vU;varying vec3 vN;",
    "void main(){",
    " vec4 c=texture2D(foto,vU);if(c.a<.02)discard;",
    " vec3 cor=c.rgb/max(c.a,.001);",
    " if(face<.5){cor=mix(cor*.4,tinta*.62,.5)*(.72+.4*vU.y);}",
    " else{",
    "  float e=.011;vec2 g=vec2(texture2D(relevo,vU+vec2(e,0.)).r-texture2D(relevo,vU-vec2(e,0.)).r,texture2D(relevo,vU+vec2(0.,e)).r-texture2D(relevo,vU-vec2(0.,e)).r);",
    "  vec3 n=normalize(vN*verso+vec3(-g*1.5,0.));n.z=abs(n.z);n=normalize(n);",
    "  float d=dot(n,normalize(vec3(-.45,.75,.6)))*.5+.5,luz=pow(max(dot(n,normalize(vec3(-.3,.6,.9))),0.),24.);",
    "  cor*=.62+.5*d;cor+=luz*.2;",
    "  float b=vU.x+vU.y*.45-mod(t*.42,3.4)+.5;cor+=exp(-b*b*70.)*.3;", /* brilho que atravessa a logo */
    " }",
    " cor+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)*.02;",
    " float al=c.a*min(max(hora-.12-vU.x*.5,0.)*5.,1.)*some;gl_FragColor=vec4(clamp(cor,0.,1.)*al,al);",
    "}"].join("\n");

  var CSS = [
    ":host{--c:var(--e-cor,#2a72db);--t:var(--e-texto,#fff);--s:var(--e-suave,#ffffffc9);display:block;position:relative;font-family:var(--e-fonte,inherit);color:var(--t)}",
    ":host([fixa]){position:fixed;inset:0;z-index:var(--e-z,70);overflow-y:auto;overscroll-behavior:contain;background:var(--e-fundo,#0b0c0f)}",
    ":host([hidden]){display:none}*{box-sizing:border-box}",
    ".palco{position:relative;isolation:isolate;display:flex;flex-direction:column;min-height:100vh;min-height:100dvh;overflow-x:clip;background:var(--e-fundo,#0b0c0f)}",
    ".fundo{position:fixed;inset:0;z-index:-1;background:radial-gradient(75% 55% at 72% 12%,var(--e-luz1,color-mix(in srgb,var(--c) 62%,transparent)),transparent 74%),radial-gradient(60% 42% at 8% 78%,var(--e-luz2,color-mix(in srgb,var(--c) 34%,transparent)),transparent 76%)}",
    "canvas{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1}",
    ".plana{display:none;width:100%;height:100%;object-fit:contain}.semgl canvas{display:none}.semgl .plana{display:block}",
    ".faixa{position:absolute;left:0;top:calc(env(safe-area-inset-top,0px) + 24px);margin:0;padding:7px 14px;background:var(--c);color:var(--e-botao-texto2,#fff);font-size:12px;font-weight:800;line-height:1;z-index:2}",
    ".topo{position:absolute;right:16px;top:calc(env(safe-area-inset-top,0px) + 14px);z-index:3}",
    ".marca{position:relative;display:flex;flex:1;flex-direction:column;align-items:center;justify-content:center;gap:28px;padding:96px 24px 32px;text-align:center}",
    ".alvo{width:min(84vw,470px);height:min(38vh,330px);flex:none}",
    ".nome{display:block;font-size:clamp(40px,12vw,68px);font-weight:700;line-height:1;letter-spacing:-.04em;overflow-wrap:anywhere}.nome i{font-style:normal;color:var(--e-destaque,var(--c))}.nome.longo{font-size:clamp(32px,8.4vw,52px)}",
    ".frase{margin:14px auto 0;max-width:310px;font-size:17px;line-height:1.45;color:var(--s)}",
    ".acoes{position:relative;z-index:2;display:grid;gap:6px;width:100%;max-width:460px;margin:0 auto;padding:0 20px calc(20px + env(safe-area-inset-bottom,0px))}",
    "button{font:inherit;cursor:pointer;border:0}button:focus-visible{outline:3px solid var(--c);outline-offset:3px}",
    ".entra{min-height:62px;border-radius:999px;background:var(--e-botao,#fff);color:var(--e-botao-texto,#14161b);font-size:18px;font-weight:700;letter-spacing:-.01em;box-shadow:0 18px 50px -14px #000c;transition:transform .2s cubic-bezier(.2,.8,.2,1)}.entra:active{transform:scale(.95)}",
    ".cria{min-height:48px;background:none;color:var(--t);font-size:16px;font-weight:600}",
    ".folha{display:none;position:relative;z-index:2;flex:1;justify-content:center;margin-top:-24px;padding:12px 28px calc(36px + env(safe-area-inset-bottom,0px));border-radius:28px 28px 0 0;background:var(--e-folha,#fff);color:var(--e-folha-texto,inherit)}",
    ".dentro{width:100%;max-width:400px}.veu{position:absolute;inset:0;border-radius:inherit;background:var(--e-botao,#fff);opacity:0;pointer-events:none}",
    ".volta{display:grid;place-items:center;width:96px;height:32px;margin:0 auto 4px;padding:0;background:none;color:inherit}.volta span{width:44px;height:5px;border-radius:9px;background:currentColor;opacity:.28}.volta b{display:none;font-size:14px;font-weight:600}",
    ".pe{height:32px;margin-bottom:4px}",
    ".aberta .acoes{display:none}.aberta .folha{display:flex}",
    ".aberta .marca{flex:none;flex-direction:row;justify-content:flex-start;gap:14px;padding:calc(env(safe-area-inset-top,0px) + 76px) 20px 48px;text-align:left}.aberta .alvo{width:94px;height:70px}.aberta .nome{font-size:29px}.aberta .nome.longo{font-size:24px}.aberta .frase{margin:6px 0 0;font-size:14.5px;max-width:none}",
    ".nasce>*{animation:sobe .7s .45s cubic-bezier(.2,1.25,.35,1) backwards}.nasce>*+*{animation-delay:.7s}@keyframes sobe{from{opacity:0;transform:translateY(80px)}}",
    ".festa .folha,.festa .acoes,.festa .topo,.festa .faixa{display:none}.festa .marca{flex:1;flex-direction:column;justify-content:center;gap:28px;padding:24px;text-align:center}.festa .alvo{width:min(84vw,470px);height:min(38vh,330px);margin:0}.festa .nome{font-size:clamp(34px,9vw,60px)}.festa .frase{margin:12px auto 0}",
    "@media(max-height:720px) and (max-width:1023px){.palco:not(.aberta) .marca{gap:16px;padding-top:76px;padding-bottom:20px}.palco:not(.aberta) .alvo{height:30vh}}",
    "@media(min-width:1024px){.aberta:not(.festa){display:grid;grid-template-columns:1.15fr 1fr}.aberta:not(.festa) .marca{flex-direction:column;align-items:flex-start;justify-content:flex-end;gap:32px;padding:48px}.aberta:not(.festa) .alvo{width:100%;height:min(46vh,400px);margin:12vh 0 auto}.aberta:not(.festa) .nome{font-size:46px}.aberta:not(.festa) .frase{max-width:400px;font-size:17px}.folha{margin:0;padding-top:64px;padding-bottom:64px;border-radius:0;align-items:center}.volta{display:block;width:auto;height:44px;margin:0 0 20px}.volta span{display:none}.volta b{display:block}.faixa{top:48px;padding:10px 20px;font-size:15px}.topo{right:20px;top:18px}}",
    "@media(prefers-reduced-motion:reduce){.nasce>*{animation:none}}"
  ].join("\n");

  var calmo = function () { return window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches; };
  function cor3(v) { /* qualquer cor CSS para 0..1 */
    var c = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); c.canvas.width = c.canvas.height = 1; c.fillStyle = "#2a72db"; c.fillStyle = v; c.fillRect(0, 0, 1, 1);
    var d = c.getImageData(0, 0, 1, 1).data; return [d[0] / 255, d[1] / 255, d[2] / 255];
  }

  /* Tira o fundo liso a partir das bordas (logo sem transparência), apara as sobras e calcula o relevo. */
  function preparar(img, sigla, tinta) {
    var M = 640, c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true });
    if (img) {
      var iw = img.naturalWidth || 512, ih = img.naturalHeight || 512, k = M / Math.max(iw, ih);
      c.width = Math.max(1, Math.round(iw * k)); c.height = Math.max(1, Math.round(ih * k)); x.imageSmoothingQuality = "high"; x.drawImage(img, 0, 0, c.width, c.height);
    } else {
      c.width = c.height = M; x.fillStyle = "rgb(" + tinta.map(function (v) { return Math.round(v * 255); }) + ")"; x.beginPath(); x.arc(M / 2, M / 2, M * 0.48, 0, 7); x.fill();
      var claro = tinta[0] * 0.3 + tinta[1] * 0.59 + tinta[2] * 0.11 > 0.55; x.lineWidth = M * 0.018; x.strokeStyle = x.fillStyle = claro ? "#14161b" : "#fff"; x.beginPath(); x.arc(M / 2, M / 2, M * 0.425, 0, 7); x.stroke();
      x.font = "700 " + M * (sigla.length > 2 ? 0.28 : 0.38) + "px system-ui,sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(sigla, M / 2, M * 0.515);
    }
    var W = c.width, H = c.height, id = x.getImageData(0, 0, W, H), d = id.data, n = W * H, i;
    var cantos = [0, W - 1, (H - 1) * W, n - 1], q = cantos[0] * 4;
    if (cantos.every(function (p) { return d[p * 4 + 3] > 240 && Math.abs(d[p * 4] - d[q]) + Math.abs(d[p * 4 + 1] - d[q + 1]) + Math.abs(d[p * 4 + 2] - d[q + 2]) < 60; })) {
      var fr = d[q], fg = d[q + 1], fb = d[q + 2], foi = new Uint8Array(n), fila = new Int32Array(n), a = 0, b = 0;
      var longe = function (p) { p *= 4; return Math.abs(d[p] - fr) + Math.abs(d[p + 1] - fg) + Math.abs(d[p + 2] - fb); };
      var poe = function (p) { if (!foi[p] && longe(p) < 72) { foi[p] = 1; fila[b++] = p; } };
      for (i = 0; i < W; i++) { poe(i); poe(n - 1 - i); } for (i = 0; i < H; i++) { poe(i * W); poe(i * W + W - 1); }
      while (a < b) { var p = fila[a++], px = p % W; if (px) poe(p - 1); if (px < W - 1) poe(p + 1); if (p >= W) poe(p - W); if (p < n - W) poe(p + W); }
      if (b < n * 0.985) for (i = 0; i < n; i++) if (foi[i]) d[i * 4 + 3] = Math.min(d[i * 4 + 3], Math.max(0, (longe(i) - 40) * 8));
      x.putImageData(id, 0, 0);
    }
    if (img && cantos.every(function (p) { return d[p * 4 + 3] > 240; })) { /* ícone quadrado cheio: arredonda os cantos */
      var rc = Math.min(W, H) * 0.22; x.globalCompositeOperation = "destination-in"; x.beginPath(); x.moveTo(rc, 0); x.arcTo(W, 0, W, H, rc); x.arcTo(W, H, 0, H, rc); x.arcTo(0, H, 0, 0, rc); x.arcTo(0, 0, W, 0, rc); x.closePath(); x.fill(); d = x.getImageData(0, 0, W, H).data;
    }
    var l = W, r = 0, s = H, e = 0; for (i = 0; i < n; i++) if (d[i * 4 + 3] > 24) { var cx = i % W, cy = (i / W) | 0; if (cx < l) l = cx; if (cx > r) r = cx; if (cy < s) s = cy; if (cy > e) e = cy; }
    if (r <= l || e <= s) return null;
    var w = r - l + 1, h = e - s + 1, T = 1024, f = document.createElement("canvas"); f.width = f.height = T; var fx = f.getContext("2d"), m = 12; fx.imageSmoothingQuality = "high"; fx.drawImage(c, l, s, w, h, m, m, T - 2 * m, T - 2 * m);
    var R = 256, g = document.createElement("canvas"); g.width = g.height = R; var gx = g.getContext("2d", { willReadFrequently: true }); gx.drawImage(f, 0, 0, R, R);
    var gd = gx.getImageData(0, 0, R, R), A = new Float32Array(R * R), B = new Float32Array(R * R); for (i = 0; i < R * R; i++) A[i] = gd.data[i * 4 + 3];
    for (var v = 0; v < 3; v++) { passa(A, B, 1, R); passa(B, A, R, 1); }
    function passa(de, pa, dx, dy) { for (var y0 = 0; y0 < R; y0++) { var soma = 0, rr = 3; for (var z = -rr; z <= rr; z++) soma += de[y0 * dy + Math.max(0, z) * dx]; for (var x0 = 0; x0 < R; x0++) { pa[y0 * dy + x0 * dx] = soma / (2 * rr + 1); soma += de[y0 * dy + Math.min(R - 1, x0 + rr + 1) * dx] - de[y0 * dy + Math.max(0, x0 - rr) * dx]; } } }
    for (i = 0; i < R * R; i++) { gd.data[i * 4] = gd.data[i * 4 + 1] = gd.data[i * 4 + 2] = A[i]; gd.data[i * 4 + 3] = 255; } gx.putImageData(gd, 0, 0);
    return { foto: f, relevo: g, w: w, h: h };
  }

  function motor(cv, host, alvo, arte, tinta, falhou) {
    var gl = cv.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: true }); if (!gl) { falhou(); return function () {}; }
    var pr = gl.createProgram(); [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]].forEach(function (s) { var o = gl.createShader(s[0]); gl.shaderSource(o, s[1]); gl.compileShader(o); gl.attachShader(pr, o); });
    gl.bindAttribLocation(pr, 0, "a"); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { falhou(); return function () {}; } gl.useProgram(pr);
    var NX = 36, NY = 6, V = [], I = [], i, j; for (j = 0; j <= NY; j++) for (i = 0; i <= NX; i++) V.push(i / NX * 2 - 1, j / NY * 2 - 1);
    for (j = 0; j < NY; j++) for (i = 0; i < NX; i++) { var o = j * (NX + 1) + i, p = o + NX + 1; I.push(o, o + 1, p, o + 1, p + 1, p); }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    [arte.foto, arte.relevo].forEach(function (c, k) { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, k === 0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); });
    var un = {}, u = function (n) { return n in un ? un[n] : (un[n] = gl.getUniformLocation(pr, n)); };
    var prop = arte.w / arte.h, lx = prop >= 1 ? 1 : prop, ly = prop >= 1 ? 1 / prop : 1, grosso = 0.2 * Math.min(1, Math.max(0.45, ly));
    gl.uniform1i(u("foto"), 0); gl.uniform1i(u("relevo"), 1); gl.uniform3fv(u("tinta"), tinta); gl.uniform2f(u("lado"), lx, ly);

    var parado = calmo(), mola = function (v, rig, atr) { return { v: v, d: 0, alvo: v, passo: function (dt) { if (parado) { this.v = this.alvo; return; } this.d += ((this.alvo - this.v) * rig - this.d * atr) * dt; this.v += this.d * dt; } }; };
    var x = mola(0, 130, 17), y = mola(0, 130, 17), s = mola(0, 130, 15), volta = mola(0, 26, 7.5), onda = mola(0, 60, 14), abre = mola(0, 90, 11), px = mola(0, 50, 11), py = mola(0, 50, 11), aperto = mola(0, 260, 11), todas = [x, y, s, volta, onda, abre, px, py, aperto];
    var antes = performance.now(), t = 0, pronto = false, era = "solta", id = 0, VOLTA = Math.PI * 2;
    var move = function (e) { px.alvo = (e.clientX / innerWidth - 0.5) * 2; py.alvo = (e.clientY / innerHeight - 0.5) * 2; };
    var toca = function (e) { var r = alvo.getBoundingClientRect(); if (e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) { aperto.d -= 3.2; volta.alvo += VOLTA; } };
    addEventListener("pointermove", move, { passive: true }); addEventListener("pointerdown", toca, { passive: true });
    var quadro = function (agora) {
      id = requestAnimationFrame(quadro); var dt = Math.min(Math.max(agora - antes, 0) / 1000, 0.05); antes = agora; t += dt;
      var r = alvo.getBoundingClientRect(); if (!r.width) return; var W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2), bw = Math.round(W * dpr), bh = Math.round(H * dpr);
      if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
      x.alvo = r.left + r.width / 2; y.alvo = r.top + r.height / 2; s.alvo = Math.min(r.width / (2.1 * lx), r.height / (2.25 * ly)); if (!pronto) { pronto = true; [x, y, s].forEach(function (m) { m.v = m.alvo; }); }
      var g = host.getAttribute("fase") || "solta";
      if (g !== era) { if (g === "entrando") volta.alvo += VOLTA; if (era === "entrando") volta.alvo = Math.ceil(volta.v / VOLTA) * VOLTA; era = g; }
      if (g === "entrando" && !parado) volta.alvo += dt * 3.4; onda.alvo = g === "entrando" ? 1 : 0; abre.alvo = g === "feito" ? 1 : 0;
      for (var q = 0; q < 2; q++) todas.forEach(function (m) { m.passo(dt / 2); });
      var esc = s.v * (1 + aperto.v * 0.6 + abre.v * 0.08), calma = parado ? 0 : 1, gx = volta.v - 0.16 + calma * Math.sin(t * 0.8) * 0.36 + px.v * 0.4, gy = calma * Math.sin(t * 0.63) * 0.12 + py.v * 0.22, frente = Math.cos(gx) * Math.cos(gy) >= 0;
      gl.viewport(0, 0, bw, bh); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(u("lugar"), x.v / W * 2 - 1, 1 - y.v / H * 2, esc * 2 / W, esc * 2 / H); gl.uniform2f(u("giro"), gx, gy); gl.uniform1f(u("t"), parado ? 0 : t); gl.uniform1f(u("hora"), parado ? 9 : t); gl.uniform1f(u("onda"), onda.v); gl.uniform1f(u("abre"), abre.v); gl.uniform1f(u("calma"), calma); gl.uniform1f(u("verso"), frente ? 1 : -1);
      var N = Math.max(14, Math.min(30, Math.round(esc * grosso / 3)));
      for (var c = 0; c < N; c++) { var kk = frente ? c : N - 1 - c, cara = c === N - 1; gl.uniform1f(u("z"), (kk / (N - 1) - 0.5) * grosso); gl.uniform1f(u("face"), cara ? 1 : 0); gl.uniform1f(u("some"), cara ? 1 : 1 - Math.min(Math.max(abre.v, 0), 1) * 0.45); gl.drawElements(gl.TRIANGLES, I.length, gl.UNSIGNED_SHORT, 0); }
    };
    id = requestAnimationFrame(quadro);
    var perdeu = function (e) { e.preventDefault(); cancelAnimationFrame(id); falhou(); }; cv.addEventListener("webglcontextlost", perdeu);
    return function () { cancelAnimationFrame(id); cv.removeEventListener("webglcontextlost", perdeu); removeEventListener("pointermove", move); removeEventListener("pointerdown", toca); var x2 = gl.getExtension("WEBGL_lose_context"); x2 && x2.loseContext(); };
  }

  class Entrada extends HTMLElement {
    static get observedAttributes() { return ["logo", "sigla", "nome", "destaque", "frase", "faixa", "botao", "criar", "fase", "ola", "aberta"]; }
    constructor() {
      super(); var r = this.attachShadow({ mode: "open" });
      r.innerHTML = "<style>" + CSS + '</style><div class="palco"><div class="fundo"></div><p class="faixa" hidden></p><div class="topo"><slot name="topo"></slot></div><section class="marca"><div class="alvo"><img class="plana" alt=""></div><div><span class="nome"></span><p class="frase"></p></div></section><canvas aria-hidden="true"></canvas><div class="acoes nasce"><button type="button" class="entra"></button><button type="button" class="cria"></button></div><section class="folha"><div class="dentro"><button type="button" class="volta" aria-label="Voltar"><span></span><b>Voltar</b></button><div class="pe" hidden></div><slot></slot></div><div class="veu"></div></section></div>';
      this.q = function (s) { return r.querySelector(s); }; var eu = this;
      this.q(".entra").onclick = function () { eu.abrir(); eu.avisa("entrada-abrir"); };
      this.q(".cria").onclick = function () { eu.abrir(); eu.avisa("entrada-criar"); };
      this.q(".volta").onclick = function () { eu.fechar(); };
      this.tecla = function (e) { if (e.key === "Escape" && eu.aberto && !eu.q(".volta").hidden && !e.defaultPrevented) eu.fechar(); };
    }
    avisa(n) { this.dispatchEvent(new CustomEvent(n, { bubbles: true })); }
    connectedCallback() {
      addEventListener("keydown", this.tecla); this.escreve();
      if (this.hasAttribute("aberta") && !this.aberto) this.mostra(true, true);
      this.liga();
    }
    disconnectedCallback() { removeEventListener("keydown", this.tecla); this.vez = (this.vez || 0) + 1; this.para && this.para(); this.para = null; cancelAnimationFrame(this.anim); }
    attributeChangedCallback(n, de, pa) { if (!this.isConnected || de === pa) return; if (n === "logo" || n === "sigla") this.liga(); else if (n === "aberta") { if (pa !== null && !this.aberto) this.mostra(true, true); } else this.escreve(); }
    escreve() {
      var a = this.getAttribute.bind(this), q = this.q, festa = a("fase") === "feito" && a("ola") !== null, nome = festa ? a("ola") : a("nome") || "", fim = festa ? "" : a("destaque") || "";
      var el = q(".nome"); el.textContent = nome; if (fim) { var i = document.createElement("i"); i.textContent = fim; el.appendChild(i); } el.classList.toggle("longo", (nome + fim).length > 13);
      q(".frase").textContent = a("frase") || ""; q(".faixa").textContent = a("faixa") || ""; q(".faixa").hidden = !a("faixa"); q(".entra").textContent = a("botao") || "Entrar"; q(".cria").textContent = a("criar") || ""; q(".cria").hidden = !a("criar"); q(".cria").style.display = a("criar") ? "" : "none";
      q(".palco").classList.toggle("festa", festa); q(".volta").style.visibility = a("fase") === "entrando" ? "hidden" : "";
    }
    liga() {
      var eu = this, src = this.getAttribute("logo"), vez = this.vez = (this.vez || 0) + 1, palco = this.q(".palco"); this.para && this.para(); this.para = null; palco.classList.remove("semgl");
      var velha = this.q("canvas"), cv = velha.cloneNode(); velha.replaceWith(cv);
      var vai = function (img) {
        if (vez !== eu.vez || !eu.isConnected) return; var plano = function () { if (!src) { var f = arte && arte.foto; if (f) eu.q(".plana").src = f.toDataURL(); } else eu.q(".plana").src = src; palco.classList.add("semgl"); }, arte = null;
        try { var tinta = cor3(getComputedStyle(eu).getPropertyValue("--e-cor").trim() || "#2a72db"); arte = preparar(img, (eu.getAttribute("sigla") || (eu.getAttribute("nome") || "?").slice(0, 1)).toUpperCase(), tinta); if (!arte) return plano(); eu.para = motor(cv, eu, eu.q(".alvo"), arte, tinta, plano); } catch (e) { plano(); }
      };
      if (!src) return vai(null);
      var im = new Image(); if (/^https?:/.test(src) && new URL(src).origin !== location.origin) im.crossOrigin = "anonymous"; im.onload = function () { vai(im); };
      im.onerror = function () { if (vez !== eu.vez) return; eu.q(".plana").onerror = function () { this.onerror = null; src = null; palco.classList.remove("semgl"); vai(null); }; eu.q(".plana").src = src; palco.classList.add("semgl"); }; im.src = src;
    }
    mostra(v, presa) { this.aberto = v; if (presa) this.presa = true; this.q(".palco").classList.toggle("aberta", v); this.q(".volta").hidden = !!this.presa; this.q(".volta").style.display = this.presa ? "none" : ""; this.q(".pe").hidden = !this.presa; this.q(".acoes").classList.remove("nasce"); }
    fechar() { if (this.presa || this.getAttribute("fase") === "entrando") return; cancelAnimationFrame(this.anim); this.q(".folha").style.clipPath = ""; this.mostra(false); this.avisa("entrada-fechar"); this.q(".entra").focus({ preventScroll: true }); }
    /* O painel nasce do tamanho do botão e cresce com uma mola até ocupar o lugar dele. */
    abrir() {
      if (this.aberto) return; var b = this.q(".entra").getBoundingClientRect(), f = this.q(".folha"), eu = this; this.mostra(true); if (this.hasAttribute("fixa")) this.scrollTop = 0; else scrollTo(0, 0); if (calmo()) return;
      var r = f.getBoundingClientRect(), lg = matchMedia("(min-width:1024px)").matches, ini = [b.top - r.top, r.right - b.right, r.bottom - b.bottom, b.left - r.left, 31, 31], fim = [0, 0, Math.max(0, r.bottom - innerHeight), 0, lg ? 0 : 28, 0];
      var k = 0, vel = 0, antes = performance.now(), corta = function () { var c = ini.map(function (v, j) { return v + (fim[j] - v) * k; }); f.style.clipPath = "inset(" + c[0] + "px " + c[1] + "px " + c[2] + "px " + c[3] + "px round " + Math.max(c[4], 0) + "px " + Math.max(c[4], 0) + "px " + Math.max(c[5], 0) + "px " + Math.max(c[5], 0) + "px)"; };
      corta(); cancelAnimationFrame(this.anim);
      var passo = function (agora) { var dt = Math.min(Math.max(agora - antes, 0) / 1000, 0.05); antes = agora; for (var i = 0; i < 4; i++) { vel += ((1 - k) * 150 - vel * 19.5) * dt / 4; k += vel * dt / 4; } if (Math.abs(1 - k) < 0.002 && Math.abs(vel) < 0.02) { f.style.clipPath = ""; return; } corta(); eu.anim = requestAnimationFrame(passo); };
      this.anim = requestAnimationFrame(passo);
      this.q(".veu").animate([{ opacity: 1 }, { opacity: 0 }], { duration: 340, delay: 60, easing: "ease-out", fill: "backwards" });
      var l = this.q("slot:not([name])").assignedElements(); while (l.length === 1 && l[0].children.length) l = [].slice.call(l[0].children);
      l.forEach(function (e, i) { e.animate([{ opacity: 0, transform: "translateY(26px)", filter: "blur(8px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }], { duration: 520, delay: 120 + i * 45, easing: "cubic-bezier(.2,1.2,.35,1)", fill: "backwards" }); });
    }
  }
  customElements.define("entrada-3d", Entrada);
})();
