# Vitrinezap

Sites com agenda, catálogo e Pix para negócios de Recife: salões, nail designers, estúdios de cílios, consultórios, clínicas e pequenos comércios.

## O que tem aqui

- `site/`: o site de vendas e a página do link da bio (`/bio`). Publicado na Vercel em https://vitrinezap-recife.vercel.app
- `backend/` e `frontend/`: o painel de cada cliente (agenda, serviços, preços, clientes, caixa, Pix), com login próprio.
- `deploy/novo-cliente-vitrinezap.py`: implanta um cliente novo e gera a mensagem de boas-vindas.
- `render.yaml`: modelo do Render para um cliente.
- `modelos/`: 7 layouts de site prontos (cardápio, boutique, studio, clínica, serviços, portfólio e cartão) e 36 exemplos. Veja `modelos/LEIAME.md`.
- `marca/`: logo 3D em alta e o script que a desenha.

## Cliente novo

```
python3 deploy/novo-cliente-vitrinezap.py --apelido studiobela --nome "Studio Bela" \
  --nicho salao --plano agenda --dono-email bela@gmail.com --dono-nome "Isabela Souza" \
  --whatsapp 81999990000
```

Nichos: `salao`, `nail`, `cilios`, `psicologia`, `clinica`, `estetica`.
Planos com painel: `agenda`, `catalogo`, `completo`. O plano Vitrine é só uma página, sem painel.

O cliente entra no painel com o e-mail dele e uma senha provisória, e cria a própria senha no primeiro acesso.
