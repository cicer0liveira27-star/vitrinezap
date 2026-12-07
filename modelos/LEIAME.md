# Modelos de site da Vitrinezap

Três layouts prontos. O cliente escolhe um em vitrinezap-recife.vercel.app/modelos e você só preenche os dados dele.

| Modelo | Para quem | Exemplos ao vivo |
| --- | --- | --- |
| `boutique` | Moda, lingerie, acessórios, presentes, doces, lojas | /modelos/atelie-mare (claro), /modelos/recife-lingerie (escuro, com aviso de 18 anos) |
| `studio` | Salão, nail, cílios, sobrancelhas, estética | /modelos/studio-bela |
| `clinica` | Clínicas, consultórios, psicologia, nutrição, fisioterapia | /modelos/clinica-derme, /modelos/ana-lima-psicologa (sem preços) |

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

- `modelo`: boutique, studio ou clinica.
- `cor`: cor principal no formato #RRGGBB. `tema`: claro ou escuro (boutique e studio).
- `faixa`: aviso no topo da loja (boutique). `maior18`: true mostra o aviso de maioridade.
- `destaques`: frases curtas embaixo do título.
- Boutique: `categorias`, `produtos` (nome, categoria, preco, precoAntigo, tamanhos, selo, descricao, foto), `entrega`, `pagamento`.
- Studio: `servicos` (categoria, nome, preco, aPartir, duracao, descricao), `galeria`, `equipe`, `regras`, `diasFechados` (0 = domingo).
- Clínica: `servicos`, `profissionais` (nome, especialidade, registro, sobre, foto), `convenios`, `mostrarPrecos`
  (false para psicologia), `modalidades`, `responsavelTecnico`, `verboAgendar`, `perguntas`.

Os pedidos e horários chegam no WhatsApp do cliente. Para agenda com login e painel, use o plano Agenda (deploy/novo-cliente-vitrinezap.py).

## Fotos de exemplo (Pexels)

Os exemplos usam fotos gratuitas do Pexels, ligadas direto pelo endereço:
`https://images.pexels.com/photos/<número>/pexels-photo-<número>.jpeg?auto=compress&cs=tinysrgb&w=700`
O número é o final do link da foto no site do Pexels. Para o cliente real, troque pelas fotos dele:
fotos reais do espaço e dos produtos vendem mais e evitam que o site pareça genérico.
Evite usar foto de pessoa do Pexels como se fosse a profissional do cliente.
