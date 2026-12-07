# GestorBarber · como colocar uma barbearia no ar

O GestorBarber é o mesmo sistema da Barbearia do Lucas (telas, perfis e regras), com a marca, as unidades e as regras de cada barbearia vindas de um cadastro, e os recursos liberados conforme o plano contratado.

Cada barbearia tem o próprio serviço no Render e o próprio banco. Todas usam o mesmo código: uma atualização no GitHub chega a todas.

## Planos e o que cada um libera

| Recurso | Essential | Professional | Premium |
|---|:-:|:-:|:-:|
| Agenda online, fila com senha, painel na TV | ✓ | ✓ | ✓ |
| Comandas, caixa e fechamento do dia | ✓ | ✓ | ✓ |
| Clientes: cadastrar, editar, pesquisar, importar e exportar | ✓ | ✓ | ✓ |
| Serviços, equipe e perfis (dono, recepção, barbeiro, cliente) | ✓ | ✓ | ✓ |
| Pesquisa de satisfação | ✓ | ✓ | ✓ |
| Planos de assinatura (criar, editar, cobrar) |  | ✓ | ✓ |
| Comissões, vales e repasse por fichas |  | ✓ | ✓ |
| Estoque e venda no balcão |  | ✓ | ✓ |
| Desconto na comanda com senha |  | ✓ | ✓ |
| Várias unidades |  |  | ✓ |
| Pagamento online (InfinitePay / Pagar.me) |  |  | ✓ |
| Auditoria, backup e restauração |  |  | ✓ |
| Limite de barbeiros | 3 | 6 | sem limite |

O plano vem da variável `GB_PLANO` (`essential`, `professional` ou `premium`). Só você muda: o dono da barbearia vê o plano dele em **Painel > Marca e regras**, mas não consegue trocar. Recurso fora do plano some do menu e o sistema recusa a chamada com a mensagem do plano necessário.

## Uma vez só: banco e repositório

1. **MongoDB Atlas**: crie um cluster (M0 grátis serve no começo; depois M10). Em *Database Access* crie um usuário; em *Network Access* libere `0.0.0.0/0`. Copie o link `mongodb+srv://...`: é o `MONGO_URL` de todos os clientes.
2. **GitHub**: suba esta pasta como um repositório privado (ex.: `gestorbarber`).

## Separação entre barbearias (importante)

O código **não separa dados por barbearia dentro de uma mesma instalação**. A separação vem de cada barbearia ter a **sua própria instalação**: serviço no Render, banco (`DB_NAME`), chave de login (`JWT_SECRET`), endereço e senha da TV. Por isso:

- **Teste grátis** (`sistema.gestorbarber.app.br`): é **uma instalação compartilhada** por todos que estão testando. Clientes, agenda, fila, caixa e TV são os mesmos para todos. O painel e a tela de cadastro avisam para usar **só dados de exemplo**.
- **Depois do pagamento**: a conta vira "assinante", **mas continua na demonstração** até você implantar o sistema exclusivo. O dono vê o aviso "Estamos montando o sistema exclusivo da sua barbearia". **Implante logo após o pagamento** (você recebe o e-mail "Novo cliente pagante").
- **Nunca** repita `DB_NAME`, nem aponte duas barbearias para o mesmo serviço ou domínio.

## Para cada barbearia nova (uns 10 minutos)

**Jeito rápido:** rode o gerador, que cria o arquivo do Render, registra a barbearia em `deploy/clientes/barbearias.csv` (recusa banco ou endereço repetido) e mostra o passo a passo e a mensagem pronta para o dono:

```
python deploy/nova-barbearia.py --apelido lucas --nome "Barbearia do Lucas" --plano professional --dono-email lucas@gmail.com --dono-nome "Lucas Silva"
```

O endereço padrão é `<apelido>.gestorbarber.app.br` (para usar o domínio do cliente: `--dominio agendar.barbeariadolucas.com.br`). Depois: `git push`, **Render > New > Blueprint** com *Blueprint Path* `deploy/clientes/<apelido>.yaml`, um **CNAME** no Registro.br (`<apelido>` → `gb-<apelido>.onrender.com`) e a TV em `https://<endereço>/tv`.

**Jeito manual:**

1. No Render: **New > Web Service**, escolha o repositório, *Runtime: Docker*, plano *Starter*. Ou use o `render.yaml` como modelo (troque o nome e o `DB_NAME`).
2. Variáveis de ambiente:
   - `MONGO_URL`: o link do Atlas.
   - `DB_NAME`: um nome único, ex.: `gb_navalhanegra`. **Nunca repita entre clientes.**
   - `JWT_SECRET`: um texto longo aleatório (o Render gera se usar o `render.yaml`).
   - `GB_PLANO`: `essential`, `professional` ou `premium`.
   - `SHOP_NAME`: nome da barbearia.
   - `ADMIN_EMAIL`, `ADMIN_NAME` e `ADMIN_PASSWORD`: o acesso do dono. No primeiro login o sistema pede uma senha nova.
   - `SUPPORT_EMAILS` (opcional): o seu e-mail de suporte, para você também entrar como master.
   - `SITE_URL`: o endereço público, ex.: `https://agendar.navalhanegra.com.br`.
   - E-mail (opcional): `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`.
3. Publique. Quando abrir, entre com o e-mail do dono.
4. Em **Painel > Marca e regras**: logo, cor, foto de capa, unidades, WhatsApp, Instagram, horário, chave PIX e regras (tolerância, dias do plano por semana, comissões, desconto do assinante, lembrete de cobrança).
5. Em **Serviços** e **Barbeiros**: a tabela e a equipe (com foto, unidade, comissão e escala).
6. Em **Clientes > Importar clientes**: a planilha de clientes (modelo igual ao *Exportar CSV*).
7. Em **Planos**: ajuste os três planos de exemplo ou crie novos com **Novo plano**.
8. Domínio próprio: Render > *Settings > Custom Domains* e o apontamento no Registro.br.

## Atualizar todas as barbearias

Faça a mudança, `git push` na `main`. Cada serviço no Render com *Auto-Deploy* publica sozinho.

## O que foi trocado em relação ao sistema do Lucas

- Nome, logo, cor, unidades, contatos e textos das mensagens vêm do cadastro da barbearia (`settings` id `tenant`).
- As regras que eram fixas no código viraram configuração: tolerância de chegada, dias do plano por semana, desconto do assinante em produtos, comissão de produto, comissão padrão do barbeiro, dias do lembrete de cobrança e PIX.
- Novo: criar, esconder e excluir planos de assinatura; importar clientes direto na aba Clientes; lupa na pesquisa de clientes.
- Saíram os dados do Lucas: unidades, equipe, e-mails dos masters, CPF do plano exclusivo, chave PIX, conta InfinitePay, planilhas de clientes e produtos, migrações de banco específicas dele e os testes que apontavam para o site dele.
- Layout, fontes (Playfair Display e Outfit), telas e perfis são os mesmos. A cor padrão é prata; cada barbearia escolhe a dela.

## Teste grátis (só na demonstração)

Na instalação de demonstração (`DB_NAME` começando com `gb_demo`, ou `GB_DEMO=1`) aparece o botão **Teste grátis** no site (`/teste-gratis`):

1. O dono da barbearia cria a conta (nome, barbearia, cidade, e-mail, WhatsApp, senha).
2. Escolhe o plano (Essential R$ 200, Professional R$ 400 ou Premium R$ 600) vendo o que cada um tem.
3. Entra direto no painel com os recursos daquele plano. Abas fora do plano aparecem com cadeado e o botão **Solicitar** manda o pedido para você.

A cada cadastro e a cada pedido chega um e-mail em `GB_ALERT_EMAIL` (padrão: `ADMIN_EMAIL`).
No painel, a aba **Master GestorBarber** (só para `ADMIN_EMAIL`/`SUPPORT_EMAILS`) mostra quem está testando, a linha do tempo de cada um, os pedidos, e permite trocar o plano, liberar recursos, dar +7 dias, bloquear ou reativar.

Variáveis opcionais: `GB_TRIAL_DIAS` (padrão 14), `GB_ALERT_EMAIL`, `GB_SUPORTE_WHATSAPP` (padrão 81999565635).

Para os e-mails saírem, configure um provedor. Com Gmail: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER=<seu gmail>`, `SMTP_PASSWORD=<senha de app do Google>`.
No teste ficam bloqueadas ações que alterariam a demonstração para todos: marca e regras, trocar papéis, excluir clientes, restaurar backup, limpar dados e importar equipe.

## Mensalidade pelo Mercado Pago

Na demonstração, o botão **Contratar** abre o checkout do Mercado Pago (Pix, cartão ou boleto) e o dinheiro cai na sua conta.
1. Em https://www.mercadopago.com.br/developers/panel crie uma aplicação e copie o **Access Token de produção**.
2. No Render, adicione a variável `MP_ACCESS_TOKEN` com esse valor. Confira também `SITE_URL=https://gestorbarber.onrender.com`.
3. Pronto: cada pagamento aprovado vira "assinante" com "pago até" (+30 dias por mês pago), você recebe e-mail e vê a receita no painel Master.
O aviso do pagamento chega em `/api/gb/mp/webhook` automaticamente (vai junto com cada cobrança).

## E-mail de envio pelo painel

Em **Painel › Marca e regras › E-mail de envio (SMTP)** o dono coloca o e-mail que envia as mensagens automáticas (servidor, porta, usuário e senha de app). O sistema testa a conexão antes de salvar, guarda a senha criptografada e usa essa configuração no lugar das variáveis `SMTP_*` do servidor. Gmail: `smtp.gmail.com`, porta 587, senha de app.

## Cobrança automática no cartão (Assinaturas do Mercado Pago)

Em **Contratar**, o dono escolhe **Cartão automático** (cobra todo mês sozinho) ou **Pix ou avulso**.
Para o sistema saber de cada cobrança mensal, configure uma vez no Mercado Pago:
Suas integrações › GestorBarber › **Webhooks › Configurar notificações** › Modo produtivo:
URL `https://sistema.gestorbarber.app.br/api/gb/mp/webhook` e eventos **Pagamentos** e **Planos e assinaturas**.
No painel Master aparece "Cartão automático · ativo" e o botão para cancelar.
