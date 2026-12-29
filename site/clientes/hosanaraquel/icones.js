// Ícones dos serviços da Hosana, desenhados para se mexer. O nome do serviço escolhe o ícone e o grupo.
(() => {
  'use strict';
  const f = (v) => v.toFixed(1), limpa = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const p = (d, c = '', i = 0) => '<path class="' + c + '" style="--n:' + i + '" pathLength="1" d="' + d + '"/>';
  // Olho com cílios: n fios, tamanho de cada um, e quantas pontas por fio
  function cilios(n, tam, pontas) {
    let o = '';
    for (let i = 0; i < n; i++) {
      const u = .04 + .92 * i / (n - 1), x = (1 - u) ** 2 * 7 + 2 * u * (1 - u) * 24 + u * u * 41, y = (1 - u) ** 2 * 31 + 2 * u * (1 - u) * 11 + u * u * 31, a = (-150 + 120 * u) * Math.PI / 180, t = tam(u);
      for (let k = 0; k < pontas; k++) { const b = a + (k - (pontas - 1) / 2) * .34, dx = Math.cos(b) * t, dy = Math.sin(b) * t; o += p('M' + f(x) + ' ' + f(y) + 'Q' + f(x + dx * .55) + ' ' + f(y + dy * .75) + ' ' + f(x + dx) + ' ' + f(y + dy), 'fio', i); }
    }
    return '<g class="pisca"><path d="M7 31Q24 11 41 31Q24 45 7 31Z"/><circle class="iris" cx="24" cy="30" r="5.5"/></g><g class="fios">' + o + '</g>';
  }
  const DEDO = '<path d="M13 45V29a11 11 0 0 1 22 0v16"/>', BRILHO = (x, y, i) => '<path class="faisca" style="--n:' + i + '" d="M' + x + ' ' + (y - 4) + 'v8M' + (x - 4) + ' ' + y + 'h8"/>';
  const FRASCO = '<path d="M14 26h20l2 5v10a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3V31z"/><path class="liq" d="M13.5 34h21v7.500a1 1 0 0 1-1 1h-19a1 1 0 0 1-1-1z"/><g class="tampa"><path d="M19.5 5h9l1 15h-11z"/><path d="M24 20v14"/></g>';
  const PE = '<path d="M17 45c-4 0-5-4-4-9s-1-8-1-12c0-6 5-9 10-8s9 4 8 10-4 8-4 13-4 6-9 6z"/>' + [[12.5, 11.5, 2], [17, 8.5, 2.2], [22, 7.5, 2.4], [27.2, 8.5, 2.6], [33.5, 11.5, 3.6]].map(([x, y, r], i) => '<circle class="dedinho" style="--n:' + i + '" cx="' + x + '" cy="' + y + '" r="' + r + '"/>').join('');
  const D = {
    tufoClassico: () => cilios(7, () => 7, 1), tufoGatinho: () => cilios(8, (u) => 3.5 + 9 * u * u, 1), tufoMega: () => cilios(14, () => 9, 1),
    brasileiro: () => cilios(6, () => 8.5, 2), egipcio: () => cilios(5, () => 9.5, 3), gatinho: () => cilios(6, (u) => 4 + 9 * u * u, 2),
    molde: () => DEDO + '<path class="molde" d="M10 25l6-19M38 25L32 6"/><path class="cresce" d="M18 29V12q6-9 12 0v17q-6 5-12 0z"/>',
    tip: () => DEDO + '<path class="cresce fixa" d="M18 29v-7h12v7q-6 5-12 0z"/><path class="desce" d="M18 21V10q6-7 12 0v11z"/>' + p('M22 13v12', 'gloss'),
    banho: () => '<path d="M10 25h28v15a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z"/><path class="onda" d="M10 32q3.5-3 7 0t7 0 7 0 7 0"/><g class="tampinha"><rect x="8" y="16" width="32" height="8" rx="2.5"/></g>' + BRILHO(24, 9, 0),
    esmalte: () => FRASCO, esmalteGel: () => FRASCO + BRILHO(41, 20, 0) + BRILHO(8, 17, 1), pe: () => PE, peGel: () => PE + BRILHO(40, 24, 0) + BRILHO(38, 37, 1),
    manutencao: () => '<path d="M18 33V20q6-9 12 0v13q-6 5-12 0z"/>' + p('M22 22v9', 'gloss') + '<g class="volta"><path d="M7 25A17 17 0 0 1 36 13M41 23A17 17 0 0 1 12 35"/><path d="M36 7v6.500h-6.500M12 41v-6.500h6.5"/></g>',
    flor: () => '<path class="cresce" d="M24 24C10 24 8 10 8 8c2 0 16 2 16 16zM24 24c0 14-14 16-16 16 0-2 2-16 16-16zM24 24c14 0 16 14 16 16-2 0-16-2-16-16z"/><circle cx="33" cy="15" r="5"/>',
  };
  function qual(nome) {
    const n = limpa(nome), gel = /gel/.test(n);
    if (/manutencao/.test(n)) return ['Unhas', 'Manutenção', 'manutencao'];
    if (/tuf/.test(n)) return ['Cílios', 'Tufinhos', /mega/.test(n) ? 'tufoMega' : /gatinho/.test(n) ? 'tufoGatinho' : 'tufoClassico'];
    if (/volume|cilio|fio a fio/.test(n)) return ['Cílios', 'Extensões fio a fio', /egip/.test(n) ? 'egipcio' : /gatinho/.test(n) ? 'gatinho' : 'brasileiro'];
    if (/esmalt/.test(n)) return ['Unhas', 'Esmaltação', /pes\b/.test(n) ? (gel ? 'peGel' : 'pe') : gel ? 'esmalteGel' : 'esmalte'];
    if (/molde|f1/.test(n)) return ['Unhas', 'Aplicação e banho', 'molde'];
    if (/tip/.test(n)) return ['Unhas', 'Aplicação e banho', 'tip'];
    if (/banho|unha/.test(n)) return ['Unhas', 'Aplicação e banho', 'banho'];
    return ['Outros', 'Outros', 'flor'];
  }
  const ANEL = '<i class="anel" aria-hidden="true">' + '<b></b>'.repeat(8) + '</i>';
  window.HRI = { qual, ANEL, icone: (k) => '<span class="ic" aria-hidden="true">' + ANEL + '<svg viewBox="0 0 48 48">' + D[k]() + '</svg></span>' };
})();
