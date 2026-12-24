# Vitrinezap: layout "liquid glass"

Ideia central: **vitrine molhada**. A Vitrinezap é de Recife, vende para quem vive de praia, bairro e WhatsApp. O vidro é a vitrine; a água por trás dele é o mar visto do Pina. O vermelho é o da boia de salva-vidas: aparece só onde alguém precisa agir.

## Paleta (só 3 cores, mais tons delas)

| Papel | Token | Hex |
|---|---|---|
| Fundo principal | `--espuma` | `#F3F6F4` |
| Camada clara / vidro | `--branco` | `#FFFFFF` |
| Borda, faixa cinza | `--nevoa` | `#E6ECE9` |
| Texto, títulos, seções escuras | `--abismo` | `#0B2B26` |
| Superfície escura elevada | `--abismo2` | `#123B34` |
| Fundo mais fundo | `--abismo3` | `#061A17` |
| Ação (botão principal, preço em destaque, número da sacola) | `--boia` | `#E8412F` |
| Hover da ação, vermelho em texto pequeno | `--boia2` | `#C9301F` |

Transparências usam `rgba()` desses mesmos valores. Texto secundário é `--abismo` a 74% (5,9:1 sobre a espuma).
Contraste do vermelho: branco sobre `#E8412F` dá 4,0:1, então o botão principal usa gradiente `#E8412F → #C9301F`, texto 17px em peso 700 e sombra de texto; vermelho em texto pequeno usa sempre `#C9301F` (5,4:1 sobre branco). Preço grande (40px) pode usar `#E8412F`.
Botões de WhatsApp: vermelho (principal) ou verde abissal, com o ícone do WhatsApp. Nada do verde do WhatsApp, nem do amarelo/ciano/azul antigos.

## Tipografia

- **Sora** 600/700 nos títulos, espaçamento -0,04em, caixa normal (sem rótulo em caixa alta).
- **Geist** 400/500/600 no texto, 16–17px no celular.
- Escala: 44/36 (h1 celular), 64–76 (h1 desktop), 32–48 (h2), 19–22 (h3), 15–17 (texto).

## Componentes (site/assets/glass.css + glass.js)

| Componente | Base no 21st | Onde entra |
|---|---|---|
| `.lg` superfície de vidro: `backdrop-filter: blur() saturate()` + `-webkit-`, borda com brilho especular em cima, sombra interna | Liquid Glass Card (designali-in) | cards, chips, celulares |
| Refração `[data-refrata]`: filtro SVG por elemento com `feTurbulence` (ondulação) + `feImage` (mapa da borda gerado em canvas) + `feDisplacementMap` | Apple Tahoe Liquid Glass Button (jahed) | navbar, cards dos planos, cartão do pedido, botões principais, barra fixa |
| `.lg-btn` botão de vidro com **menisco**: brilho que segue o dedo/mouse e se achata ao apertar | Apple Tahoe Liquid Glass Button | todos os botões |
| `LG.gota()` gota d'água que estica e se divide entre itens (física de molas da Nimbus UI, desenhada em CSS) | Liquid Glass Navbar (gughigug) | navbar flutuante e abas dos modelos |
| `LG.agua()` fundo de água em WebGL (~3 KB), com esfera líquida atrás do título e um único brilho vermelho; fallback em CSS | Animated Shader Background (minhxthanh) + Liquid Metal Hero (chowlol202) | capa das duas páginas |
| `LG.correntes()` linhas de correnteza em SVG animadas | Background Paths (kokonutd) | seções escuras (dor, planos, contato) |
| Acordeão de vidro com abertura animada (`::details-content`) | biblioteca liquid-glass | FAQ |

A refração com `feDisplacementMap` dentro de `backdrop-filter` só funciona no Chrome/Edge/Android. Safari e Firefox recebem o vidro com blur + saturação + brilho, que já é o look do iOS.

## Celular (390 px) — prioridade, 90% das visitas da bio

```
┌──────────────────────────────┐
│ (◉ vitrinezap | Modelos Planos | ⇥) ← pílula de vidro flutuante, gota no item ativo
│                              │
│  [Sites para negócios de Recife] chip
│  Pare de vender pelo direct… │  ← h1 sobre água + esfera
│  sub                         │
│  [ Quero meu site ] vermelho │
│  [ Ver modelos ]   vidro     │
│        ▯  ▮  ▯               │  ← 3 celulares com moldura de vidro (iframes reais)
├──────────────────────────────┤
│ ███ dor (abismo) + correntes │  ← cartão do pedido em vidro claro refratando
│ nichos 2 colunas (sólido)    │
│ modelos: abas de vidro + gota│
│ recursos (bento sólido)      │
│ case Eje                     │
│ passos (sequência real 1–4)  │
│ ███ planos em vidro sobre água escura; destaque claro
│ FAQ acordeão de vidro        │
│ ███ contato                  │
└──────────────────────────────┘
 (  [ Quero meu site ]   (◎)  ) ← barra fixa de vidro
```

## Desktop (1440 px)

Navbar em pílula centralizada no topo. Capa da página principal em 2 colunas: título à esquerda, celular de vidro com modelo real à direita e o aviso "Novo horário" flutuando por cima dele. Planos em 4 colunas, o destacado mais alto e claro. FAQ em 2 colunas (título fixo à esquerda).

## Movimento

- Uma entrada orquestrada na capa: linhas do título sobem, celulares se abrem em leque, chips aparecem com um "pop" de gota. ~1,4 s, uma vez.
- Interação: menisco nos botões, gota que corre entre os itens, onda ao tocar.
- Água e correntes são lentas e param fora da tela. Com `prefers-reduced-motion` tudo fica parado (água em um quadro só).

## Desempenho

- Sem bibliotecas. glass.js + shader < 20 KB sem minificar.
- WebGL renderizado em meia resolução, limitado a 30 fps, pausado fora da tela.
- Iframes dos modelos só ganham `src` quando aparecem; os da capa só depois do `load`.
- Imagens com `loading="lazy"`.

## Página inicial (24/12/2026)

- Uma ação principal em toda a página: **Quero meu site** (`/comecar/`). O resto é link sublinhado.
- Ordem: capa com os três sites reais, "Qual é o seu negócio?", como funciona, avaliações, preços, dúvidas, contato.
- "Qual é o seu negócio?" junta nicho, exemplo, plano e preço num toque só. Os dados ficam em `TIPOS`, no `index.html`; plano e mensalidade precisam bater com `P`.
- As telas dos celulares são gravações em `assets/telas/` (mp4 sem som e capa em webp). O vídeo só baixa quando o celular aparece na tela, e com movimento reduzido fica só a capa.
- Mudou o site de uma cliente? A gravação não muda sozinha: grave de novo.
