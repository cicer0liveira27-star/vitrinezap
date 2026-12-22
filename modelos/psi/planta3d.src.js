// A planta da marca em 3D, viva: nasce, dá uma volta, balança no vento, segue o dedo, gira ao toque e solta folhas.
import { WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, MeshStandardMaterial, TubeGeometry, SphereGeometry, ExtrudeGeometry,
  CubicBezierCurve3, LineCurve3, Vector3, Shape, HemisphereLight, DirectionalLight, PointLight, SRGBColorSpace } from 'three';
const X = (x) => (x - 586) / 100, Y = (y) => (240 - y) / 100, PE = Y(441);
const elastico = (t) => t <= 0 ? 0 : t >= 1 ? 1 : 1 + Math.pow(2, -9 * t) * Math.sin((t * 8.5 - .75) * 2.0944);
const suave = (t) => { t = Math.min(1, Math.max(0, t)); return 1 - Math.pow(1 - t, 3); };
export function planta(canvas, o = {}) {
  const r = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  r.setPixelRatio(Math.min(o.dpr || 1.75, devicePixelRatio || 1)); r.outputColorSpace = SRGBColorSpace;
  const s = new Scene(), cam = new PerspectiveCamera(30, 1, .1, 60); cam.position.z = o.longe || 8.7;
  s.add(new HemisphereLight(0xffffff, 0xe0a050, 1.9));
  const luz = new DirectionalLight(0xffffff, 2.7), brilho = new PointLight(0xffe2b0, 14, 12); luz.position.set(-3, 5, 6); brilho.position.set(2, 1, 3.4); s.add(luz, brilho);
  const vento = { value: 0 }, vz = { value: 0 };
  const casca = new MeshStandardMaterial({ color: o.caule || 0x85501f, roughness: .36, metalness: .05 });
  casca.onBeforeCompile = (h) => { h.uniforms.vento = vento; h.uniforms.vz = vz; h.vertexShader = 'uniform float vento,vz;\n' + h.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=vec3(position);float kk=(position.y+2.01)/4.;kk*=kk;transformed.x+=vento*kk;transformed.z+=vz*kk;'); };
  const borda = new MeshStandardMaterial({ color: o.caule || 0x85501f, roughness: .4 }), folha = new MeshStandardMaterial({ color: 0xe6bd72, roughness: .42 }), folha2 = new MeshStandardMaterial({ color: 0xc68a55, roughness: .5 });
  const g = new Group(); s.add(g); const R = .085, caules = [], folhas = [];
  const tubo = (c, ini, dur) => { const geo = new TubeGeometry(c, 60, R, 14), m = new Mesh(geo, casca), bola = () => new Mesh(new SphereGeometry(R, 14, 10), borda), pa = bola(), pb = bola(); g.add(m, pa, pb); caules.push({ c, geo, n: geo.index.count, pa, pb, ini, dur }); };
  const V = (x, y) => new Vector3(X(x), Y(y), 0);
  tubo(new LineCurve3(V(586, 441), V(586, 110)), .05, .7); tubo(new CubicBezierCurve3(V(586, 335), V(525, 335), V(484, 270), V(484, 175)), .35, .55); tubo(new CubicBezierCurve3(V(586, 335), V(647, 335), V(688, 270), V(688, 175)), .35, .55);
  const forma = (l, k, z) => { const f = new Shape(); f.moveTo(0, z); f.bezierCurveTo(k, l * .34, k, l * .66, 0, l - z); f.bezierCurveTo(-k, l * .66, -k, l * .34, 0, z); return f; };
  const ext = (d) => ({ depth: d, bevelEnabled: true, bevelSize: .025, bevelThickness: .035, bevelSegments: 4, curveSegments: 20 });
  const fol = (bx, by, px, py, larg, ini) => {
    const L = Math.hypot(px - bx, py - by) / 100, w = larg / 100, gg = new Group(), fora = new Mesh(new ExtrudeGeometry(forma(L, w * 1.36, 0), ext(.1)), borda), dentro = new Mesh(new ExtrudeGeometry(forma(L, w * .94, .085), ext(.2)), folha);
    fora.position.z = -.05; dentro.position.z = -.1; gg.add(fora, dentro); g.add(gg); folhas.push({ gg, ini, x: X(bx), y: Y(by), z0: Math.atan2(-(px - bx), -(py - by)), f: folhas.length * 1.7 });
  };
  fol(586, 108, 586, 33, 18, .7); fol(485, 172, 449, 104, 18, .82); fol(687, 172, 723, 104, 18, .9); fol(585, 252, 540, 222, 13, 1); fol(587, 291, 632, 261, 13, 1.08);
  // folhas soltas no ar
  const soltas = [], geoS = new ExtrudeGeometry(forma(.34, .1, 0), { depth: .02, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 2, curveSegments: 10 }); geoS.translate(0, -.17, 0);
  const alt = (o.longe || 8.7) * Math.tan(Math.PI / 12); let larg = alt;
  for (let i = 0; i < (o.folhas || 0); i++) { const m = new Mesh(geoS, i % 3 ? folha : folha2); m.visible = false; s.add(m); soltas.push({ m, x: Math.sin(i * 91.7) , y: Math.cos(i * 47.3) * alt * 1.1, z: -1.6 + (i * .61 % 1) * 2.6, v: .22 + (i * .37 % 1) * .3, f: i * 2.1, k: .7 + (i * .53 % 1) * .7, ex: 0, ey: 0 }); }
  let giro = 0, vg = 0, px = 0, py = 0, ax = 0, ay = 0, raj = 0, pulo = 0, fase = 'solta', ant = 0, festa = 0;
  const tam = () => { const w = canvas.clientWidth || 300, h = canvas.clientHeight || 300; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); larg = alt * w / h; }; tam(); new ResizeObserver(tam).observe(canvas);
  const api = {
    aponta(x, y) { ax = Math.max(-1, Math.min(1, x)); ay = Math.max(-1, Math.min(1, y)); },
    soFolhas() { g.visible = false; },
    sopra(f) { raj = Math.max(-2.4, Math.min(2.4, raj + f)); },
    toca() { vg += 9.5; pulo = 1; raj = 1.6; soltas.forEach((p, i) => { p.ex += Math.cos(i * 2.4) * 3.4; p.ey += 2 + Math.sin(i * 1.3) * 2; }); },
    fase(f) { fase = f; if (f === 'feito') { festa = 1; api.toca(); } },
    quadro(t) {
      const dt = Math.min(.05, Math.max(0, t - ant)); ant = t;
      px += (ax - px) * Math.min(1, dt * 4); py += (ay - py) * Math.min(1, dt * 4); raj *= Math.exp(-dt * 1.7); pulo = Math.max(0, pulo - dt * 1.5); festa = Math.max(0, festa - dt * .6);
      if (t > .95 && !api._v) { api._v = 1; vg = 8.6; }
      const alvoG = Math.round(giro / (Math.PI * 2)) * Math.PI * 2;
      if (fase === 'entrando') vg += (7 - vg) * Math.min(1, dt * 3); else { vg += (Math.abs(vg) < 4.2 ? (alvoG - giro) * 26 * dt : 0); vg *= Math.exp(-dt * (Math.abs(vg) < 4.2 ? 4.6 : 1.1)); }
      giro += vg * dt;
      vento.value = Math.sin(t * 1.15) * .13 + Math.sin(t * 2.3 + 1) * .05 + raj * .42 + px * .12; vz.value = Math.cos(t * .9) * .12;
      caules.forEach((k) => { const p = suave((t - k.ini) / k.dur); k.geo.setDrawRange(0, Math.floor(k.n / 6 * p) * 6); [[k.pa, 0], [k.pb, p]].forEach((q) => { const c = k.c.getPoint(q[1]), b = Math.pow((c.y - PE) / 4, 2); q[0].position.set(c.x + vento.value * b, c.y, vz.value * b); q[0].visible = p > 0; }); });
      folhas.forEach((f) => { const b = Math.pow((f.y - PE) / 4, 2); f.gg.position.set(f.x + vento.value * b, f.y, vz.value * b); f.gg.scale.setScalar(Math.max(.0001, elastico((t - f.ini) / .85)) * (1 + .03 * Math.sin(t * 1.7 + f.f))); f.gg.rotation.set(.16 * Math.sin(t * 1.9 + f.f), .34 * Math.sin(t * 1.4 + f.f * 2), f.z0 - vento.value * .55 + .07 * Math.sin(t * 2.6 + f.f) + raj * .12 * Math.sin(t * 11 + f.f)); });
      const pl = Math.sin(pulo * Math.PI), nas = Math.max(0, Math.sin(Math.min(1, Math.max(0, (t - .95) / .8)) * Math.PI));
      g.rotation.set(py * .16, giro + px * .42 + Math.sin(t * .6) * .1, 0); g.position.y = Math.sin(t * 1.1) * .05 + pl * .34 + nas * .3; const am = Math.sin(pulo * Math.PI * 3) * .05 * pulo; g.scale.set(1 + am, 1 - am, 1 + am);
      brilho.position.set(2.6 * Math.sin(t * .7), 1.2 + Math.sin(t * .5), 3.4); brilho.intensity = 16 + festa * 60;
      soltas.forEach((p) => { p.ex *= Math.exp(-dt * 1.6); p.ey *= Math.exp(-dt * 1.6); p.y += (-p.v + p.ey * 1.6) * dt; p.x += ((Math.sin(t * .8 + p.f) * .22 + raj * 1.1 + p.ex) * dt) / Math.max(1, larg); if (p.y < -alt * 1.15) { p.y = alt * 1.15; p.x = Math.sin(p.f + t); } if (p.x > 1.2) p.x = -1.2; if (p.x < -1.2) p.x = 1.2; p.m.visible = t > 1.5; p.m.position.set(p.x * larg, p.y, p.z); p.m.scale.setScalar(p.k * suave((t - 1.5) / .8)); p.m.rotation.set(t * .9 + p.f, t * .6 + p.f * 2, Math.sin(t * 1.2 + p.f) * .9); });
      r.render(s, cam);
    },
    // Roda sozinha, para quando sai da tela e respeita quem pediu menos movimento.
    vive(q) { let t0 = performance.now(), ac = 0, vis = true, id = 0, ult = t0; const passo = (n) => { id = 0; ac += Math.min(60, n - ult) / 1000; ult = n; const t = window.__q != null ? window.__q : ac; api.quadro(t); q && q(t); if (vis && !document.hidden && canvas.isConnected) id = requestAnimationFrame(passo); }; const liga = () => { if (!id && vis && !document.hidden) { ult = performance.now(); id = requestAnimationFrame(passo); } }; new IntersectionObserver((e) => { vis = e[0].isIntersecting; liga(); }).observe(canvas); document.addEventListener('visibilitychange', liga); liga();
      addEventListener('pointermove', (e) => api.aponta(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1), { passive: true }); let y = scrollY; addEventListener('scroll', () => { const d = scrollY - y; y = scrollY; api.sopra(d / 420); }, { passive: true }); canvas.addEventListener('pointerdown', () => api.toca()); },
  };
  return api;
}
