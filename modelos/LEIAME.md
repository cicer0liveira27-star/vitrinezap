# Modelos de site da Vitrinezap

Sete layouts prontos e 36 exemplos ao vivo em vitrinezaphub.com.br/modelos.
O cliente escolhe um e você só preenche os dados dele.

| Modelo | Para quem | Exemplos ao vivo (/modelos/...) |
| --- | --- | --- |
| `cardapio` | Delivery: hamburgueria, açaí, pizzaria, marmita, doceria, lanchonete | brasa-burger, acai-da-praia, forno-de-casa, panela-da-vo, doce-clara |
| `boutique` | Moda, semijoias, praia, infantil, streetwear, perfumaria, lingerie | atelie-mare, brilho-semijoias, mare-alta, pequeno-recife, rua-7, essencia-perfumaria, recife-lingerie |
| `studio` | Salão, nail, barbearia, cílios, estética e massagem | studio-bela, nail-rose, barbearia-capitao, olhar-lash, corpo-leve |
| `clinica` | Clínicas, odonto, fisio, nutrição, psicologia, veterinária | clinica-derme, sorriso-casa-forte, fisio-movimento, nutri-clara-mendes, ana-lima-psicologa, vet-amigo |
| `servicos` | Prestador de serviço com orçamento: assistência técnica, ar-condicionado, limpeza, personal, pet shop | conserta-cel, friozinho, limpa-sofa, rafa-personal, patinha-banho-tosa |
| `portfolio` | Trabalho visual: fotografia, maquiagem, decoração de festas, tatuagem | luz-de-mare, make-by-julia, festa-encantada, tinta-preta |
| `cartao` | Página única para a bio do Instagram (plano Vitrine): autônomos, barracas, aulas | tapioca-da-rita, ze-barbeiro, neide-costura, prof-livia |

O arquivo de cada exemplo está em `modelos/exemplos/` (ex.: `cardapio-pizzaria.json`). Para começar um cliente,
copie o exemplo mais parecido com o negócio dele.

Mudou um layout ou um exemplo? Rode `python3 modelos/gerar-exemplos.py`: ele gera de novo todos os exemplos
e atualiza `site/modelos/`. Exemplo novo também precisa entrar na lista da galeria (`site/modelos/index.html`).

## Cliente fechou: passo a passo (cabe em 3 dias)

1. **Dia 1:** faça as perguntas do roteiro e peça fotos, logo, lista de preços e o modelo escolhido.
2. Copie o exemplo do modelo para `modelos/clientes/<apelido>.json`
   (ex.: `cp modelos/exemplos/studio-salao.json modelos/clientes/studio-bela.json`).
3. Troque no arquivo: `apelido`, `nome`, `titulo`, `sobre`, `whatsapp`, `cor`, `tema` (claro ou escuro), endereço, horários
   e a lista de produtos ou serviços com os preços dele.
4. Fotos: ponha em `modelos/clientes/fotos/<apelido>/` e use `"foto": "fotos/nome-do-arquivo.jpg"` em cada item.
   Logo: `"logo": "fotos/logo.png"`. Capa: `"capa": "fotos/capa.jpg"`. Sem foto, o site usa a cor do cliente com a inicial.
5. Gere o site: `python3 modelos/gerar.py modelos/clientes/<apelido>.json`
   O gerador avisa se faltar algo (nome, WhatsApp, preço em número, vírgula errada).
6. Abra `modelos/saida/<apelido>/index.html` no navegador e confira tudo com o cliente.
7. **Dia 2 ou 3:** publique a pasta `modelos/saida/<apelido>` na Vercel (projeto novo com o apelido) e mande o link.
   O cliente põe esse link na bio do Instagram.

## O que cada campo faz

- `modelo`: boutique, studio, clinica, cardapio, servicos, portfolio ou cartao.
- `cor`: cor principal no formato #RRGGBB. `tema`: claro ou escuro (boutique e studio).
- Boutique: `corTexto` troca a cor dos textos e `corSobre` a cor do texto em cima da cor principal (use as cores da logo do cliente). `pix` {chave, tipo, nome} mostra a chave com botão de copiar quando a cliente escolhe Pix.
- `faixa`: aviso no topo da loja (boutique). `maior18`: true mostra o aviso de maioridade.
- `destaques`: frases curtas embaixo do título.
- Boutique: `categorias`, `produtos` (nome, categoria, preco, precoAntigo, tamanhos, selo, descricao, foto), `entrega`, `pagamento`.
- Studio: `servicos` (categoria, nome, preco, aPartir, duracao, descricao), `galeria`, `equipe`, `regras`, `diasFechados` (0 = domingo).
- Clínica: `servicos`, `profissionais` (nome, especialidade, registro, sobre, foto), `convenios`, `mostrarPrecos`
  (false para psicologia), `modalidades`, `responsavelTecnico`, `verboAgendar`, `perguntas`.

- Cardápio: `itens` (categoria, nome, descricao, preco, precoAntigo, selo, foto, `tamanhos` [{nome, preco}], `adicionais` [{nome, preco}]),
  `funcionamento` [{dias: [0 a 6, 0 = domingo], abre: "18:00", fecha: "23:30"}] (fecha depois da meia-noite funciona),
  `bairros` [{nome, taxa}], `retirada` (false esconde "Retirar no local"), `pedidoMinimo`, `tempoEntrega`, `pagamento`, `capa`, `faixa`.
  As abas do cardápio seguem a ordem das categorias nos itens. Itens com `selo` aparecem em "Mais pedidos".
- Serviços: `profissao`, `servicos` (nome, descricao, preco, aPartir, prazo, icone), `mostrarPrecos`, `area` (bairros),
  `diferenciais` [{titulo, texto}], `galeria` [{foto, legenda}], `perguntas`, `passos`, `garantia`, `urgencia` (faixa de plantão),
  `verbo` (texto do botão, ex.: "Agendar aula grátis"), `prazos` (opções de "Para quando?"), `registro` (CREF etc.).
  Ícones: ferramenta, raio, gota, floco, celular, casa, pata, haltere, camera, brilho, carro, tela, sofa, relogio, escudo, coracao.
- Portfólio: `galeria` [{foto, categoria, legenda}] (as categorias viram filtro), `pacotes` [{nome, descricao, preco, aPartir, inclui, destaque}],
  `responsavel`, `retrato`, `bio`, `numeros` [{valor, texto}], `tipos` (opções do formulário), `rotuloTipo`, `rotuloLocal`, `verbo`.
  No `titulo`, o trecho entre *asteriscos* fica em itálico.
- Cartão: `frase`, `foto` (redonda), `estilo` (gradiente, pontos, liso ou foto, que usa a `capa` borrada no fundo), `cor2`,
  `links` [{texto, sub, zap ou url, icone, destaque}] (com `zap` o botão abre o WhatsApp com essa mensagem),
  `vitrine` [{nome, preco, foto}], `pix` {chave, tipo, nome}, `funcionamento`, `endereco` (vira link do mapa), `tiktok`.
  Ícones: zap, instagram, calendario, sacola, mapa, estrela, cardapio, video, livro, presente, link, moto, tesoura, pix, tiktok, youtube.

Os pedidos e horários chegam no WhatsApp do cliente. Para agenda com login e painel, use o plano Agenda (deploy/novo-cliente-vitrinezap.py).

## Fotos de exemplo (Pexels e Unsplash)

Os exemplos usam fotos gratuitas do Pexels, ligadas direto pelo endereço:
`https://images.pexels.com/photos/<número>/pexels-photo-<número>.jpeg?auto=compress&cs=tinysrgb&w=700`
O número é o final do link da foto no site do Pexels. Do Unsplash, use
`https://images.unsplash.com/photo-<código>?auto=format&fit=crop&w=800&q=75`. Para o cliente real, troque pelas fotos dele:
fotos reais do espaço e dos produtos vendem mais e evitam que o site pareça genérico.
Evite usar foto de pessoa do Pexels como se fosse a profissional do cliente.

## Painel da dona (lojas do modelo Boutique)

Cada dona entra em `/painel/` com e-mail e senha e muda sozinha: nome, textos, cor, WhatsApp, endereço, horário,
produtos (foto, preço, tamanhos, selo), entrega, Pix e a InfiniteTag da InfinitePay. O site lê esses dados ao vivo
pela API (`site/api/`), que guarda tudo no Vercel Blob (loja `vitrinezap-lojas`). Muda no site em até 1 minuto.

1. Gere o site normalmente (`gerar.py`) e publique.
2. Crie o acesso: `python3 modelos/convite.py modelos/clientes/<apelido>.json`. Ele mostra o código e a mensagem para a dona. Dá para mandar tudo por e-mail: painel do administrador, ficha do cliente, aba Loja, Preparar e-mail (o topo com as telas do cliente sai de `marca/email-entrega.py`).
3. Commit, push e publique. A dona faz o primeiro acesso com o código.
4. Esqueceu a senha? Rode o `convite.py` de novo, publique e mande o código novo.

Entrega e retirada (painel): a dona liga "Faço entrega" e/ou "A cliente pode retirar", cadastra o frete por bairro,
o valor para outros bairros (vazio = combinar no WhatsApp), frete grátis acima de um valor e as unidades de retirada.
Na retirada o site não pede bairro; com mais de uma unidade, a cliente escolhe onde retirar. O frete entra no total e no
pagamento da InfinitePay.

InfinitePay: com a InfiniteTag salva, aparece no site o botão "Pagar agora" (Pix sem taxa ou cartão em até 12x).
A dona precisa ligar "Habilitar checkout integrado" nas Configurações do Checkout da InfinitePay. O passo a passo
está no próprio painel. Os preços cobrados saem do cadastro no servidor, não do navegador.

## Hospedagem na Render (lojas e painel)

O arquivo `render-lojas.yaml` cria na Render o site estático (grátis) e a API das lojas (`lojas-api/`, Starter US$ 7/mês),
com os dados no MongoDB Atlas (banco `vitrinezap_lojas`; fotos no GridFS). O convite de cada loja fica em
`lojas-api/lojas/<apelido>.json` (só o hash do código). Depois de criar, o `api` de cada cliente em
`modelos/clientes/<apelido>.json` passa a ser `https://vitrinezap-lojas-api.onrender.com/api`.

## Site de psicóloga (Thayany Costa)

Endereço curto: vitrinezaphub.com.br/thayanycosta/ (regra em `site/vercel.json`).
Página própria em `site/clientes/thayanycosta/`, com `bio/` (link da bio) e `painel/` (ela troca fotos do anel, histórias,
mensagens, cupons, kit, dúvidas e lê as opiniões). Dados com `"tipo": "psi"`: a API usa `site/api/_psi.js` para limpar e
`site/api/opiniao.js` para as opiniões. Só funciona com a API da Vercel (a `lojas-api` da Render ainda não tem essas rotas).

1. Mudou `modelos/clientes/thayanycosta.json`? Rode `python3 modelos/psi.py modelos/clientes/thayanycosta.json`.
2. Acesso dela: `python3 modelos/convite.py modelos/clientes/thayanycosta.json`, depois commit, push e publicar.
3. Para mostrar sem servidor, abra com `?demo` no fim do endereço: o painel salva só naquele navegador.
4. Desde 26/12/2026 o visual é o novo (areia e marrom, barra em pílula). Os objetos em arame (logo, folhas, cérebro, coração, caminho) são do `fio3d.js`, usado no site, na bio e no painel.
5. Fotos que o painel troca no site novo: `roda` (as quatro primeiras entram na frase), `fotoArco` e `fotoSobre` (vazio usa a original).

Desde 22/12: produtos (aba Produtos do painel, aparecem no site e na bio), depoimentos sobre produtos em carrossel horizontal (aba Depoimentos)
e a bio virou mini site (resumo, Quero ser paciente, Sobre a psicoterapia e Meus serviços). Cor predominante: marrom (fundos), bege só nos cartões. Serviços = atendimentos; Produtos = materiais à venda.
A parte de opiniões com o coração saiu do site e do painel. Contato da Vitrinezap no rodapé: `comum.js` (T.credito) e `modelos/_credito.html`.

Desde 23/12, a aba Bio do painel edita também: outros botões (até 8, com ordem, link e liga/desliga), número e mensagem do WhatsApp, nomes das partes e o que aparece. Fica em `bio.botoes`, `bio.mensagem`, `bio.titulo*`, `bio.textoLer` e `bio.textoSite`; vazio usa o texto padrão.

Opinião sobre atendimento nunca vai para o site (sigilo e regras do CFP). Só as do kit e dos textos podem ser mostradas.

### Domínio próprio (psithayanycosta)

O site já reconhece `psithayanycosta.` com qualquer final, com ou sem www (`site/middleware.js` e `site/vercel.json`).
No dia da troca:

1. Compre o domínio no nome e CPF da Thayany (.com.br no registro.br).
2. Na Vercel, projeto `vitrinezap`, Settings, Domains: adicione o domínio e o `www` (o `www` redirecionando para o sem www).
3. No registro.br, em DNS, crie os registros que a Vercel mostrar na tela do domínio. Espere os dois ficarem válidos.
4. A regra do domínio só vale depois de publicada: confirme que a versão no ar já tem `site/middleware.js`. Confira se `https://<dominio>/`, `/bio/` e `/painel/` abrem com cadeado.
5. Só então rode `python3 modelos/dominio.py modelos/clientes/thayanycosta.json psithayanycosta.com.br`, faça commit, push e
   publique. O comando troca o endereço oficial (Google, prévia do WhatsApp, mensagens compartilhadas), cria `robots.txt` e
   `sitemap.xml` e faz o endereço antigo levar ao novo. Para desfazer: `git revert` desse commit.
6. Troque o link na bio do Instagram. No painel, ela entra de novo uma vez com o mesmo e-mail e senha.

### Página da Vitrinezap (desde 22/12)

Uma página só: `site/index.html` (visual da antiga bio). `/bio` leva para ela. Os preços ficam na lista `P` e os cupons em `CUPONS`,
no script dessa página. Link com cupom: `/thay` (leva para `/?cupom=PSITHAY10#planos`) e `/nasceabella` (cupom `NASCEABELLA10`). Se mudar preço ou cupom, mude também em `site/api/_planos.js`, que é de onde saem os valores cobrados; link curto novo vai em `site/middleware.js`.

## Site de psicóloga (Ana Moreno, antes Ana Raquel)

Página própria em `site/clientes/anaraquel/`, com `bio/` e `painel/`. Endereço: vitrinezaphub.com.br/anamoreno/ (o antigo /anaraquel/ leva para ele). O apelido na API, na pasta e na conta continua `anaraquel`. Mesma API e mesmo formato de dados da Thayany
(`"tipo": "psi"`), com dois campos a mais: `whatsappLink` (link curto, usado enquanto não houver número) e `fotoTerapia`.

- Marca: `site/clientes/anaraquel/fotos/icone.svg` e `avatar.svg`. Cores #6F4B3F, #EDDBC7, #E9E0D7. Logo em Belleza. Site, bio e painel com duas letras: Newsreader nos títulos e Instrument Sans no resto. Arquivos em `marca/anaraquel/`.
- Logo "cérebro em flor": em 2D no `T.simbolo` (`comum.js`). O 3D é só um cérebro (`cerebro3d.js`, sem biblioteca): abertura do site (uma vez por visita), seção com um ponto por região e porta do painel. Sem folhas nem pétalas, para não parecer com o da Thayany.
- Primeira foto: cartão de vidro (`.fosco` e `.oi` no `site.css`), com fala da própria psicóloga. Não usar depoimento de paciente.
- Logo em 3D: `logo3d.js` (fio que forma o cérebro com as iniciais). A abertura é uma só para site e painel (`T.abertura` no `comum.js`); o cérebro (`cerebro3d.js`) fica apenas na seção de regiões do site.
- Fundo de cor em movimento: `T.fundo`. WhatsApp: `whatsapp` com número (o link curto `wa.me/message` ignora o texto); mensagens em `T.msg`.
- Fotos com ganchos: `ganchos` no JSON (foto, rotulo, texto, legenda, foco). A troca com bolha de vidro é o `vidro.js`; os botões que levam a outra parte usam a View Transitions API.
- Navegação: barra de baixo (`T.barra` em `comum.js`, `.barra` em `estilo.css`), usada no site e no painel do celular.
- `mensagens` são frases opcionais (até 3) antes de "Você não precisa dar conta de tudo sozinha". A primeira foto de `roda` é a da abertura.
- Fotos dela tiradas do Instagram (`ana.webp`, `ana-sobre.webp`): pedir as originais em alta. `veu.jpg` é o fundo claro. A da bio (`ana-bio.webp`) é dela, enviada pelo Cícero, já recortada.
- Está com `noindex`. O `modelos/dominio.py` tira quando o domínio entrar.
- Domínio: ainda não escolhido com o nome novo. O site já reconhece `psianamoreno.*` e `psianaraquel.*`. Falta registrar e seguir os passos de "Domínio próprio".
- Acesso ao painel: `python3 modelos/convite.py modelos/clientes/anaraquel.json`.

## Loja e bio da Eje Moda Fitness (desde 24/12)

Páginas próprias em `site/clientes/ejemodafitness/` e `site/clientes/eje-bio/`. Não gere de novo com `gerar.py`: apagaria o layout.

- Endereços curtos: `/ejemodafitness/` e `/eje-bio/` (regras no `vercel.json` e lista `ABERTO` do `middleware.js`). Os com `/clientes/` seguem valendo.
- `ejemodafitness/marca.css` é a base das duas (cores, letra Jost, degradê, logo com fotos). Mudou ali, muda na loja e na bio. As cores não vêm mais do painel.
- A abertura usa duas peças com modelo (lista `FOCO` em `index.html`). Se elas saírem do painel, entram as duas primeiras com foto.
- A bio lê a mesma API da loja: peças, preços, horário, endereço e WhatsApp saem do painel. Não há mais dado para editar em `eje-bio.json`.
- Painel com o visual dela: `/eje-painel/`, em `site/clientes/eje-painel/`. O funcionamento é o mesmo do `/painel/` (`site/painel/painel.js`, usado pelos dois); a página só define `window.PAINEL` e o estilo. Mudou o `painel.js`, confira os dois e suba o `?v=`.
- Tocar em uma peça na bio abre a loja nela (`#nome-da-peca`).
- O bloco `dados` dentro de cada página é só reserva, para quando a API não responder.

## Modelos novos (24/12/2026)

`lume-unhas`, `casa-amora`, `solar-semijoias` e `tutu-banho-tosa` não passam pelo `gerar.py`: são páginas próprias em `site/modelos/<apelido>/index.html`.
Fotos, fontes e o que têm em comum ficam em `site/modelos/_novos/`. Fotos: Pexels e Unsplash. O número do WhatsApp está em `_novos/base.js`.

## Página do goleiro Barata Jr (desde 26/12)

Página própria em `site/clientes/barata/`, primeira do modelo "jogador". Endereço: vitrinezaphub.com.br/barata/ (regra no `vercel.json` e lista `ABERTO` do `middleware.js`).

- Textos dos títulos, links, patrocinadores, produtos, cupons e contato: `dados.js`. Textos da abertura e da história: `index.html`. Peças em 3D: `3d.js`.
- A loja e os cupons estão escondidos porque os valores são de exemplo. Para mostrar, troque os valores em `dados.js` e `data-loja="nao"` por `data-loja="sim"` na segunda linha do `index.html`.
- Recados ("Vamos conversar") vão por e-mail (endereço em `contato`, no `dados.js`). Pedidos da loja vão pelo Direct: o botão copia o texto e abre a conversa (o Instagram não aceita texto pronto no link).
- Aberta para o Google desde 30/12, com a aprovação dele. Só o painel tem `noindex`.
- História (30/12): parte `#sobre` do `index.html`, escrita a partir da entrevista gravada com ele, com dois trechos na voz dele em `voz/`. Ele autorizou o uso da voz e das partes da mãe e da dispensa.
- Cupons das parcerias (desde 30/12): página em `/barata/cupons/`, painel em `/barata/painel/` (marca, desconto, código, link, validade, logo, ordem e liga/desliga). Usa a API das lojas com `tipo: "atleta"` (`site/api/_atleta.js`, `site/api/_lojas/barata.json`). O público só recebe cupom ligado, completo e na validade. Os botões de cupom da bio aparecem quando há algum no ar. Acesso novo: `python3 modelos/convite.py modelos/clientes/barata.json`. Teste: `cd site && node --test testes/atleta.test.js`.
- Cupom `BARATA20`: 20% na landing page de jogador, de R$ 150 por R$ 120. O texto e o preço ficam na seção `.vz` do `index.html`; a venda é fechada no WhatsApp da Vitrinezap. Não entra na lista `CUPONS` dos planos mensais.
- Publicar na Vercel: a pasta do projeto é `site`. Publicação feita pela API precisa de `projectSettings.rootDirectory: "site"`; sem isso todos os endereços dão 404. Teste antes com `target: "staging"`.

## Site com agendamento sem custo extra (Hosana Raquel)

Endereço: vitrinezaphub.com.br/hosanaraquel/ e painel da dona em /hosanaraquel/painel/. Roda dentro do próprio site da Vitrinezap
(Vercel Functions e Blob), sem serviço no Render: `site/api/_rota-agenda.js` (rotas e e-mails) e `site/api/_agenda.js` (dados e horários livres).
O endereço é /api/agenda/, que o `vercel.json` leva a /api/assinar por causa do limite de 12 funções.

- Cliente novo: em `site/api/_lojas/APELIDO.json`, `"tipo": "agenda"`, `"agenda": [["Serviço", preço, minutos], ...]`, `whatsapp`, `cor` e `conviteHash`.
- A dona entra com o código de convite, marca dias, durações e abre a agenda. Fechada, o site leva ao WhatsApp.
- Pagamento pelo site é opcional (InfiniteTag dela). Sem isso, a cliente marca e paga no dia.
- A agenda fica num arquivo cifrado com chave tirada do `BLOB_READ_WRITE_TOKEN`. Trocar esse token apaga o acesso às agendas: exporte antes.
- Testes: `cd site && node --test --experimental-test-module-mocks testes/*.test.js`
