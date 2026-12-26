/* Logo da Thayany e objetos em arame, em 3D. Mesmo metal da logo da Ana.
   F = FIO(canvas); F.pinta([{ o:'logo', x, y, t, rx, ry, rz, p, m, alfa, sombra, chapa }])
   x, y em px no canvas; t = altura em px; p = quanto já subiu (0 a 1); m = quanto abre para o fundo.
   FIO.mini(canvas2d, objeto, giro) desenha um objeto num canvas comum, dentro de um cartão. */
(function () {
  var LADOS = 9, S = Math.sin, C = Math.cos, PI = Math.PI;
  /* cada traço: [caminho SVG, início, duração, raio, profundidade(u, x, y)] */
  function logo() {
    var c = [586, 241, 1 / 206], r = .021;
    function ld(s) { return function (u, x) { return s * (.52 * S(u * PI * .5) - .30 * S(u * PI)); }; }
    function pe(s) { return function (u, x, y) { return s * (.52 + .5 * Math.max(0, y - .34) - .5 * (Math.abs(x) - .5)); }; }
    return { c: c, l: [
      ['M586 441V108', 0, .46, r, function (u) { return .10 * S(u * PI * 1.6); }],
      ['M586 335C525 335 484 270 484 175', .22, .40, r, ld(1)], ['M586 335C647 335 688 270 688 175', .27, .40, r, ld(-1)],
      ['M485 171C452 160 440 138 450 106C484 112 492 136 485 171Z', .60, .22, r, pe(1)], ['M687 171C720 160 732 138 722 106C688 112 680 136 687 171Z', .65, .22, r, pe(-1)],
      ['M541 223C562 219 579 229 584 252C562 255 546 244 541 223Z', .56, .18, r, function (u, x) { return .16 - .9 * x; }], ['M631 262C626 283 611 293 588 291C591 269 607 259 631 262Z', .50, .18, r, function (u, x) { return -.14 - .7 * x; }],
      ['M586 108C561 82 561 60 586 35C611 60 611 82 586 108Z', .74, .26, r, function (u, x) { return x * .55; }]
    ] };
  }
  var un = [0, 0, 1];
  function curvaFolha(u, x, y) { return .34 * y * y - .1 + .7 * x * x; }
  var OBJ = {
    logo: logo,
    folha: function () { var l = [['M0 -1.28C.02 -1.1 0 -1 0 -.9V.86', 0, .5, .022, curvaFolha], ['M0 -.95C-.62 -.55 -.66 .35 0 1C.66 .35 .62 -.55 0 -.95Z', .25, .6, .026, curvaFolha]]; [-.5, -.1, .3].forEach(function (y, i) { var w = [.33, .40, .27][i]; l.push(['M0 ' + y + 'C' + w * .5 + ' ' + (y + .1) + ' ' + w * .8 + ' ' + (y + .22) + ' ' + w + ' ' + (y + .34), .5 + i * .08, .25, .015, curvaFolha], ['M0 ' + y + 'C' + -w * .5 + ' ' + (y + .1) + ' ' + -w * .8 + ' ' + (y + .22) + ' ' + -w + ' ' + (y + .34), .5 + i * .08, .25, .015, curvaFolha]); }); return { c: un, l: l, cima: 1 }; },
    sol: function () { var l = [['M.5 0A.5 .5 0 0 1 -.5 0A.5 .5 0 0 1 .5 0Z', 0, .5, .03, function (u) { return .06 * S(u * PI * 4); }], ['M-.2 -.02C-.12 -.2 .12 -.2 .2 -.02', .5, .2, .024, function () { return .16; }], ['M-.17 .16V.09', .45, .1, .028, function () { return .16; }], ['M.17 .16V.09', .45, .1, .028, function () { return .16; }]], i, a, b, d; for (i = 0; i < 10; i++) { a = i / 10 * PI * 2; b = i % 2 ? .86 : 1; d = .1; l.push(['M' + C(a) * .64 + ' ' + S(a) * .64 + 'Q' + (C(a + d) * .78) + ' ' + (S(a + d) * .78) + ' ' + C(a) * b + ' ' + S(a) * b, .4 + i * .045, .15, .028, (function (i) { return function (u) { return (i % 2 ? -.16 : .16) * u; }; })(i)]); } return { c: un, l: l, cima: 1 }; },
    balao: function () { function f(u, x, y) { return -.35 * x * x; } return { c: un, cima: 1, l: [['M-.35 -.5L-.55 -.95L.02 -.52H.6C.9 -.52 1 -.36 1 -.1V.42C1 .68 .9 .84 .6 .84H-.6C-.9 .84 -1 .68 -1 .42V-.1C-1 -.36 -.9 -.5 -.6 -.5Z', 0, .7, .028, f], ['M0 -.22C-.5 .1 -.4 .5 -.14 .5C-.06 .5 0 .44 0 .36C0 .44 .06 .5 .14 .5C.4 .5 .5 .1 0 -.22Z', .5, .5, .026, function () { return .16; }]] }; },
    livro: function () { function p(u, x) { x = Math.abs(x); return .62 * x * x - .34 * S(Math.min(1, x) * PI); } var l = [['M0 -.62V.6', 0, .3, .028, p]]; [1, -1].forEach(function (s) { l.push(['M0 .6C' + s * .3 + ' .78 ' + s * .7 + ' .76 ' + s + ' .62V-.6C' + s * .7 + ' -.46 ' + s * .3 + ' -.46 0 -.62', .15, .55, .028, p]); [.38, .14, -.1].forEach(function (y, i) { l.push(['M' + s * .2 + ' ' + (y + .04) + 'C' + s * .4 + ' ' + (y + .12) + ' ' + s * .6 + ' ' + (y + .12) + ' ' + s * (i === 2 ? .56 : .8) + ' ' + (y + .06), .55 + i * .1, .2, .018, p]); }); }); return { c: un, l: l, cima: 1 }; },
    /* cérebro: dois lados arredondados, com as dobras, o cerebelo e o tronco */
    cerebro: function () {
      var cont = 'M-.98 -.02C-1.02 .3 -.86 .58 -.58 .68C-.44 .86 -.1 .92 .1 .82C.36 .9 .68 .76 .78 .52C1 .4 1.06 .08 .94 -.12C.96 -.3 .78 -.42 .6 -.4C.42 -.46 .2 -.44 .06 -.36C-.1 -.5 -.36 -.52 -.5 -.4C-.74 -.44 -.94 -.28 -.98 -.02Z', l = [[cont, 0, .55, .026, function () { return 0; }]];
      var dobras = ['M-.80 .02C-.70 .22 -.52 .10 -.56 -.06C-.62 -.2 -.42 -.26 -.34 -.12', 'M-.66 .44C-.52 .54 -.38 .42 -.44 .28C-.48 .14 -.26 .10 -.2 .24C-.14 .38 -.24 .56 -.10 .62', 'M.02 .66C.12 .54 .02 .40 .06 .28C.12 .12 .32 .20 .28 .36C.26 .50 .40 .62 .52 .52', 'M.44 .32C.54 .16 .70 .28 .76 .14C.80 .0 .66 -.08 .56 -.02', 'M-.24 -.28C-.04 -.14 .2 -.2 .34 -.06C.40 .02 .36 .1 .28 .06'];
      [1, -1].forEach(function (d) { var z = function (u, x, y) { return d * (.05 + .58 * Math.sqrt(Math.max(0, 1 - x * x * .96 - (y - .18) * (y - .18) * 2.5))); };
        l.push(['M-.84 -.02C-.9 .24 -.72 .5 -.48 .58C-.3 .74 -.02 .76 .14 .68C.42 .72 .62 .58 .68 .42C.86 .28 .88 .06 .78 -.10C.72 -.26 .52 -.28 .36 -.28C.14 -.34 -.3 -.38 -.44 -.28C-.64 -.32 -.8 -.2 -.84 -.02Z', .2, .45, .02, z]);
        dobras.forEach(function (c, i) { l.push([c, .4 + i * .07, .3, .021, z]); }); });
      l.push(['M.30 -.46C.34 -.68 .62 -.76 .78 -.64C.90 -.54 .84 -.40 .74 -.36', .6, .2, .024, function () { return 0; }], ['M.42 -.52C.52 -.60 .66 -.60 .76 -.52', .7, .15, .018, function () { return .1; }], ['M.10 -.40C.14 -.62 .18 -.78 .30 -.96', .65, .25, .03, function () { return 0; }]);
      return { c: un, l: l, cima: 1 };
    },
    /* coração: um fio só, dobrado, com as pontas que se cruzam embaixo */
    coracao: function () { return { c: un, cima: 1, l: [['M.20 -.93C-.24 -.66 -.98 -.18 -.98 .36C-.98 .72 -.72 .90 -.48 .90C-.22 .90 -.05 .72 0 .46C.05 .72 .22 .90 .48 .90C.72 .90 .98 .72 .98 .36C.98 -.18 .24 -.66 -.20 -.93', 0, 1, .042, function (u, x) { return .17 * C(u * PI) - .22 * x * x + .1; }]] }; },
    /* caminho: sobe em curva para o fundo, com degraus e uma bandeira no fim */
    caminho: function () {
      function cx(v) { return .46 * S(v * PI * 2.1) * (1 - v * .45); } function lg(v) { return .30 * (1 - v * .62); } function py(v) { return -.92 + 1.5 * Math.pow(v, .82); }
      function lin(s) { var d = ''; for (var i = 0; i <= 50; i++) { var v = i / 50; d += (i ? 'L' : 'M') + (cx(v) + s * lg(v)).toFixed(4) + ' ' + py(v).toFixed(4); } return d; }
      var z = function (u, x, y) { return .75 - 1.5 * Math.pow(Math.max(0, (y + .92) / 1.5), 1.2); }, l = [[lin(1), 0, .8, .028, z], [lin(-1), 0, .8, .028, z]];
      /* faixa tracejada no meio, como uma estrada */
      for (var i = 0; i < 8; i++) { var d = '', j; for (j = 0; j <= 6; j++) { var v = Math.pow((i + .15 + j / 6 * .55) / 8, .92); d += (j ? 'L' : 'M') + cx(v).toFixed(4) + ' ' + py(v).toFixed(4); } l.push([d, .06 + i / 8 * .72, .1, .030 - i * .0016, z]); }
      var tx = cx(1); l.push(['M' + tx + ' .58V.985', .78, .12, .026, function () { return -.75; }], ['M' + tx + ' .98C' + (tx + .14) + ' 1.04 ' + (tx + .2) + ' .9 ' + (tx + .36) + ' .95V.73C' + (tx + .2) + ' .68 ' + (tx + .14) + ' .82 ' + tx + ' .76', .86, .14, .024, function (u, x) { return -.75 + .2 * S((x - tx) * 12); }]);
      return { c: un, l: l, cima: 1 };
    },
    volta: function () { return { c: un, cima: 1, l: [['M-.62 .62A.88 .88 0 1 0 -.88 -.02', 0, .6, .03, function (u) { return -.3 + .6 * u; }], ['M-.92 .66H-.52M-.62 .62V.98', .02, .1, .03, function () { return -.3; }], ['M-.62 .62L-.94 .60', .02, .12, .03, function () { return -.3; }], ['M-.62 .62L-.60 .94', .02, .12, .03, function () { return -.3; }], ['M0 .46V0L.32 -.2', .5, .35, .03, function () { return .12; }]].filter(function (x, i) { return i !== 1; }) }; },
    planner: function () { var l = [['M-.8 -.78H.8V.7H-.8Z', 0, .5, .03, function () { return 0; }], ['M-.8 .36H.8', .3, .2, .024, function () { return 0; }]]; [-.45, 0, .45].forEach(function (x, i) { l.push(['M' + (x - .001) + ' .52C' + (x - .1) + ' .72 ' + (x - .06) + ' .95 ' + x + ' .94C' + (x + .06) + ' .93 ' + (x + .06) + ' .72 ' + (x + .001) + ' .6', .4 + i * .08, .2, .026, function (u) { return .22 * S(u * PI * 2 + .6); }]); }); [.1, -.2, -.5].forEach(function (y, j) { [-.5, -.17, .17, .5].forEach(function (x, i) { if (j === 2 && i > 1) return; if (j === 1 && i === 2) l.push(['M' + (x - .10) + ' ' + y + 'L' + (x - .02) + ' ' + (y - .09) + 'L' + (x + .16) + ' ' + (y + .14), .85, .15, .03, function () { return .10; }]); else l.push(['M' + (x - .06) + ' ' + y + 'H' + (x + .06), .5 + (j * 4 + i) * .03, .1, .022, function () { return .03; }]); }); }); return { c: un, l: l, cima: 1 }; },
    folhas: function () { var l = []; [[-.24, .16, -.3], [0, 0, 0], [.24, -.16, .3]].forEach(function (o, k) { var x = o[0], y = o[1], z = o[2], w = .56, h = .8; l.push(['M' + (x - w) + ' ' + (y - h) + 'H' + (x + w) + 'V' + (y + h - .3) + 'L' + (x + w - .3) + ' ' + (y + h) + 'H' + (x - w) + 'Z', k * .18, .4, .026, function () { return z; }]); if (k === 2) [.3, .06, -.18, -.42].forEach(function (d, i) { l.push(['M' + (x - .34) + ' ' + (y + d) + 'H' + (x + (i === 3 ? .02 : .34)), .7 + i * .06, .12, .02, function () { return z; }]); }); }); return { c: un, l: l, cima: 1 }; },
    porta: function () { return { c: un, cima: 1, l: [['M-.62 -1V.38C-.62 .74 -.34 1 0 1C.34 1 .62 .74 .62 .38V-1', 0, .5, .03, function () { return 0; }], ['M-.62 -1L.0 -1.02V.40C.0 .70 -.14 .95 -.32 .92C-.5 .86 -.62 .62 -.62 .38', .35, .45, .026, function (u, x) { return (x + .62) * 1.5; }], ['M-.10 -.06V-.2', .75, .1, .034, function () { return .8; }], ['M-1 -1H1', .1, .4, .026, function () { return 0; }]] }; }
  };
  var NS = 'http://www.w3.org/2000/svg', MAL = {};
  function malha(nome) {
    if (MAL[nome]) return MAL[nome];
    var O = OBJ[nome](), V = [], I = [], base = 0;
    O.l.forEach(function (t) {
      var p = document.createElementNS(NS, 'path'); p.setAttribute('d', t[0]); var L = p.getTotalLength(), k = O.c[2], n = Math.max(3, Math.min(120, Math.round(L * k / .034))), fecha = /Z$/.test(t[0]), P = [], i, j;
      for (i = 0; i <= n; i++) { var q = p.getPointAtLength(L * i / n), x = (q.x - O.c[0]) * k, y = (q.y - O.c[1]) * k * (O.cima ? 1 : -1); P.push([x, y, t[4](i / n, x, y)]); }
      function tg(i) { var a = P[i ? i - 1 : fecha ? n - 1 : 0], b = P[i < n ? i + 1 : fecha ? 1 : n], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], h = Math.hypot(d[0], d[1]) || 1e-5; return [d[0] / h, d[1] / h, d[2] / h]; }
      var an = fecha ? [] : [[0, .05, -1, -.98], [0, .7, -.7, -.7]]; for (i = 0; i <= n; i++) an.push([i, 1, 0, 0]); if (!fecha) an.push([n, .7, .7, .7], [n, .05, 1, .98]);
      an.forEach(function (r) { var T = tg(r[0]), Q = P[r[0]], s = t[1] + t[2] * r[0] / n * .97; for (j = 0; j < LADOS; j++) { var h = j / LADOS * PI * 2, c = C(h), e = S(h); V.push(Q[0], Q[1], Q[2], T[0], T[1], T[2], c * t[3] * r[1], e * t[3] * r[1], c, e, s, r[2] * t[3], r[3]); } });
      for (i = 0; i < an.length - 1; i++) for (j = 0; j < LADOS; j++) { var A = base + i * LADOS + j, B = base + i * LADOS + (j + 1) % LADOS; I.push(A, B, A + LADOS, B, B + LADOS, A + LADOS); }
      base += an.length * LADOS;
    });
    return MAL[nome] = { v: new Float32Array(V), i: new Uint16Array(I) };
  }
  var VS = 'attribute vec3 P,T;attribute vec4 S;attribute vec3 K;uniform mat3 R;uniform vec4 C;uniform vec4 U;uniform vec3 O;varying vec3 n,q;varying float f;void main(){float g=smoothstep(0.,.025,U.y-K.x);vec3 c=vec3(P.xy,P.z*U.x),t=normalize(vec3(T.xy,T.z*U.x)),a=normalize(vec3(-T.y,T.x,0.)),b=normalize(cross(t,a));vec3 p=c+(a*(S.x+S.z*C.w)+b*(S.y+S.w*C.w))*g+t*K.y*g;vec3 N=normalize((a*S.z+b*S.w)*(1.-abs(K.z))+t*K.z);p=R*p;n=R*N;q=p;f=U.y-K.x;float e=1./(1.-p.z*.2);p+=O*(p.z*.5+.45);gl_Position=vec4(C.xy+p.xy*e*C.z*vec2(1.,U.w),clamp(-p.z*.2+U.z,-.99,.99),1.);}',
    FS = 'precision highp float;varying vec3 n,q;varying float f;uniform vec4 L;uniform vec3 B;void main(){if(f<=0.)discard;if(L.w>.5){gl_FragColor=vec4(L.x);return;}vec3 N=normalize(n);if(N.z<0.)N=-N;vec3 r=reflect(vec3(0.,0.,-1.),N);vec3 b=B;float d=.5+.5*dot(N,normalize(vec3(-.45,.75,.55)));vec3 env=mix(vec3(.56,.44,.37),vec3(1.,.96,.91),smoothstep(-.35,.75,r.y));float ja=smoothstep(.80,.94,dot(r,normalize(vec3(-.42,.62,.66))))+.45*smoothstep(.9,.99,dot(r,normalize(vec3(.7,.25,.6))));float fr=pow(1.-N.z,2.6);vec3 c=b*(.42+.80*d)+env*b*.42+vec3(1.,.90,.80)*ja*.34+env*fr*.20;c*=.84+.30*smoothstep(-.6,.6,q.z);c=mix(c,vec3(.90,.83,.76),L.z*smoothstep(.05,-.75,q.z));c=mix(c,vec3(.522,.380,.310),L.y);gl_FragColor=vec4(c*L.x,L.x);}',
    VQ = 'attribute vec2 P;varying vec2 u;void main(){u=P*.5+.5;gl_Position=vec4(P,0.,1.);}',
    FQ = 'precision mediump float;varying vec2 u;uniform sampler2D s;uniform vec2 d;uniform vec4 k;void main(){float a=0.,w=0.;for(int i=-6;i<=6;i++){float g=exp(-float(i*i)/14.);a+=texture2D(s,u+d*float(i)).a*g;w+=g;}a/=w;gl_FragColor=k.a>0.?vec4(k.rgb*k.a*a,k.a*a):vec4(a);}';
  window.FIO = function (cv, op) {
    op = op || {}; var gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: !!op.guarda }); if (!gl) throw 0;
    function pg(v, f) { var p = gl.createProgram(); [[v, gl.VERTEX_SHADER], [f, gl.FRAGMENT_SHADER]].forEach(function (x) { var s = gl.createShader(x[1]); gl.shaderSource(s, x[0]); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }); ['P', 'T', 'S', 'K'].forEach(function (a, i) { gl.bindAttribLocation(p, i, a); }); gl.linkProgram(p); var u = {}; 'R C U O L B s d k'.split(' ').forEach(function (a) { u[a] = gl.getUniformLocation(p, a); }); return { p: p, u: u }; }
    var A = pg(VS, FS), Q = pg(VQ, FQ), bq = gl.createBuffer(), bufs = {}, fb = [], W = 0, H = 0, CW = 0, CH = 0, SW = 0, SH = 0, limpo = false;
    gl.bindBuffer(gl.ARRAY_BUFFER, bq); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    function alvo(w, h) { var t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (x) { gl.texParameteri(gl.TEXTURE_2D, x, gl.LINEAR); }); [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (x) { gl.texParameteri(gl.TEXTURE_2D, x, gl.CLAMP_TO_EDGE); }); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t: t, f: f }; }
    function mede() { CW = op.w || cv.clientWidth; CH = op.h || cv.clientHeight; var d = op.dpr || Math.min(devicePixelRatio || 1, 2), w = Math.round(CW * d), h = Math.round(CH * d); if (w === W && h === H || !w || !h) return; W = cv.width = w; H = cv.height = h; fb.forEach(function (x) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); }); var e = Math.min(1, 560 / Math.max(w, h)); SW = Math.max(2, Math.round(w * e)); SH = Math.max(2, Math.round(h * e)); fb = [alvo(SW, SH), alvo(SW, SH)]; }
    function tubos(o, som, z) {
      var b = bufs[o.o], m = malha(o.o); if (!b) { b = bufs[o.o] = [gl.createBuffer(), gl.createBuffer()]; gl.bindBuffer(gl.ARRAY_BUFFER, b[0]); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW); }
      gl.useProgram(A.p); gl.bindBuffer(gl.ARRAY_BUFFER, b[0]); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b[1]); [[0, 3, 0], [1, 3, 12], [2, 4, 24], [3, 3, 40]].forEach(function (x) { gl.enableVertexAttribArray(x[0]); gl.vertexAttribPointer(x[0], x[1], gl.FLOAT, false, 52, x[2]); });
      var a = o.rx || 0, c = o.ry || 0, d = o.rz || 0, cx = C(a), sx = S(a), cy = C(c), sy = S(c), cz = C(d), sz = S(d), al = o.alfa === undefined ? 1 : o.alfa;
      /* Rx * Ry * Rz, por colunas */
      gl.uniformMatrix3fv(A.u.R, false, [cy * cz, cx * sz + sx * sy * cz, sx * sz - cx * sy * cz, -cy * sz, cx * cz - sx * sy * sz, sx * cz + cx * sy * sz, sy, -sx * cy, cx * cy]);
      gl.uniform4f(A.u.C, o.x / CW * 2 - 1, 1 - o.y / CH * 2, o.t / CW, o.peso || 0); gl.uniform4f(A.u.U, o.m === undefined ? 1 : o.m, o.p === undefined || o.p >= 1 ? 9 : o.p * 1.03, z || 0, CW / CH); gl.uniform3f(A.u.O, som ? .15 : 0, som ? -.2 : 0, 0); gl.uniform4f(A.u.L, som ? (o.sombra === undefined ? 1 : o.sombra) * al : al, o.chapa || 0, /^ce|^ca/.test(o.o) ? .78 : 0, som ? 1 : 0); var B = o.cor || [.545, .405, .325]; gl.uniform3f(A.u.B, B[0], B[1], B[2]);
      gl.drawElements(gl.TRIANGLES, m.i.length, gl.UNSIGNED_SHORT, 0);
    }
    function quadro(de, para, dx, dy, k) { gl.bindFramebuffer(gl.FRAMEBUFFER, para); gl.viewport(0, 0, para ? SW : W, para ? SH : H); gl.useProgram(Q.p); [1, 2, 3].forEach(function (i) { gl.disableVertexAttribArray(i); }); gl.bindBuffer(gl.ARRAY_BUFFER, bq); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, de.t); gl.uniform1i(Q.u.s, 0); gl.uniform2f(Q.u.d, dx, dy); gl.uniform4fv(Q.u.k, k || [0, 0, 0, 0]); gl.disable(gl.DEPTH_TEST); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    function pinta(l) {
      mede(); if (!W) return; l = (l || []).filter(function (o) { var r = o.t * .85; return o.t > 2 && o.alfa !== 0 && o.p !== 0 && o.x > -r && o.x < CW + r && o.y > -r && o.y < CH + r; });
      if (!l.length && limpo) return; limpo = !l.length;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.disable(gl.BLEND); gl.clear(16640); if (!l.length) return;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb[0].f); gl.viewport(0, 0, SW, SH); gl.clear(16384); gl.disable(gl.DEPTH_TEST); l.forEach(function (o) { if (o.sombra !== 0) tubos(o, true); });
      quadro(fb[0], fb[1].f, 1.1 / SW, 0); quadro(fb[1], fb[0].f, 0, 1.1 / SH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.enable(gl.DEPTH_TEST); l.forEach(function (o, i) { tubos(o, false, .6 - i * .06); });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE); quadro(fb[0], null, 0, 0, [.36, .23, .17, .30]); gl.disable(gl.BLEND);
    }
    return { pinta: pinta, para: function () { var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } };
  };
  var ofi = null, ocv = null;
  FIO.mini = function (c, o, t) {
    if (ofi === false) return false;
    try { if (!ofi) { ocv = document.createElement('canvas'); ofi = FIO(ocv, { w: 300, h: 300, dpr: Math.min(1.5, devicePixelRatio || 1), guarda: true }); } } catch (e) { ofi = false; return false; }
    o.x = 150; o.y = 150; o.t = o.t || 210; ofi.pinta([o]); var w = ocv.width; if (c.width !== w || c.height !== w) c.width = c.height = w; var g = c.getContext('2d'); g.clearRect(0, 0, w, w); g.drawImage(ocv, 0, 0); return true;
  };
  function s(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); } FIO.s = s;
  /* a subida: o fio nasce embaixo, sobe pela haste, abre os ramos e fecha o botão, virando de lado até ficar de frente */
  FIO.sobe = function (t) { var g = s(t / 2.7); return { o: 'logo', p: Math.min(1, t / 2.5), m: 1.25 - .8 * g, ry: -1.25 * (1 - g) + g * S(t * .8) * .22, rx: .32 * (1 - g) + g * S(t * .55) * .06, dy: .22 * (1 - s(t / 2.2)) }; };
})();
