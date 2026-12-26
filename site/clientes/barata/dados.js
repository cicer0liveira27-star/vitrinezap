// Modelo "Jogador" da Vitrinezap. Para outro atleta, troque este arquivo e as fotos da pasta img.
window.DADOS = {
  nome: 'Barata',
  // Pedidos e recados são fechados no Direct deste perfil.
  instagram: 'baratagoleiro98',
  avisoPedido: 'Oi, Barata! Quero fechar este pedido:',
  // WhatsApp da Vitrinezap, usado só no botão "Quero a minha".
  whatsapp: '5581988671017',
  links: [
    ['Instagram', '@baratagoleiro98', 'https://www.instagram.com/baratagoleiro98/'],
    ['Kings League', 'Meu perfil oficial', 'https://kingsleague.pro/pt/jogadores/34619-barata'],
    ['G3X FC', 'Meu time, @g3xfc', 'https://www.instagram.com/g3xfc/']
  ],
  // [nome, logo, largura em px, link (vazio = sem link)]
  patrocinadores: [
    ['TG Luvas', 'p-tg', 132, 'https://www.instagram.com/tgluvas/'],
    ['Adez', 'p-adez', 158, ''],
    ['Adidas Brasil', 'p-adidas', 92, 'https://www.instagram.com/adidasbrasil/'],
    ['Prosocks', 'p-prosocks', 172, ''],
    ['APX', 'p-apx', 140, '']
  ],
  // arte: video, treino ou figurinhas
  produtos: [
    { id: 'video', nome: 'Vídeo com seu nome', sub: 'Para aniversário, para o time ou para quem perdeu a aposta', preco: 59.9, arte: 'video' },
    { id: 'treino', nome: 'Treino de goleiro', sub: 'Uma aula comigo, no Recife', preco: 120, arte: 'treino' },
    { id: 'figurinhas', nome: 'Figurinhas com autógrafo', sub: 'Pacote com 5', preco: 29.9, arte: 'figurinhas' }
  ],
  // pct: desconto em %. so: vale só para esse produto. menos: desconto em reais. min: compra mínima.
  cupons: [
    { cod: 'BARATA10', valor: '10%', texto: 'em qualquer coisa da loja', pct: 10 },
    { cod: 'VIDEO15', valor: '15%', texto: 'no vídeo com seu nome', pct: 15, so: 'video' },
    { cod: 'FECHADO98', valor: 'R$ 20', texto: 'em compras a partir de R$ 150', menos: 20, min: 150 }
  ],
  // [ano, título, texto, foto, descrição da foto, ponto da foto que nunca é cortado]
  titulos: [
    ['2026', 'Campeão mundial de clubes', 'G3X 9 a 5 Alpak, em Milão. Na final, defendi o pênalti do presidente deles.', 't-clubes', 'Barata ajoelhado ao lado da taça do Mundial de Clubes, mostrando a medalha', '50% 12%'],
    ['2026', 'Melhor defesa do ano', 'Vencedor no Golden Crown, a premiação anual da Kings League.', 't-defesa', 'Barata de uniforme laranja, pedindo silêncio com a luva', '40% 15%'],
    ['2026', 'Goleiro do Best 7 da temporada', 'Escolhido para a seleção do ano, com 33,5% dos votos entre os goleiros.', 't-best7', 'Barata sorrindo com a taça nas mãos', '50% 8%'],
    ['2025', 'Campeão mundial com o Brasil', 'Mundial de seleções, na Itália. Na final, 6 a 2 na Colômbia.', 't-brasil', 'Barata com a taça da seleção e a bandeira de Pernambuco no gramado', '50% 5%'],
    ['2024', 'Melhor goleiro do Mundial de Clubes', 'O primeiro da história, no México. O G3X ficou com o vice.', 't-goleiro', 'Barata vibrando em campo, de punhos fechados', '55% 15%']
  ],
  // [arquivo, descrição, altura na figurinha, deslocamento horizontal]
  fotos: [['dedos', 'Apontando para o alto', 1130, 0], ['bola', 'Com a bola', 1010, 40], ['lado', 'De braços cruzados', 1130, 0], ['bracos', 'De frente', 1190, 0]],
  contato: [['Instagram', '@baratagoleiro98'], ['E-mail', 'contatobaratajr@gmail.com']]
};
