#!/usr/bin/env python3
"""
Vitrinezap · gera o site de um cliente a partir de um modelo pronto.

    python3 modelos/gerar.py modelos/clientes/studiobela.json

O arquivo .json tem as respostas do roteiro (nome, WhatsApp, cor, produtos ou serviços...).
O campo "modelo" escolhe o layout: boutique, studio, clinica, cardapio, servicos, portfolio ou cartao.
Fotos: ponha na pasta modelos/clientes/fotos/<apelido>/ e use "fotos/arquivo.jpg" no .json.

Sai em modelos/saida/<apelido>/ uma pasta pronta para publicar na Vercel.
"""
import json
import re
import shutil
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
MODELOS = {"boutique", "studio", "clinica", "cardapio", "servicos", "portfolio", "cartao"}
# lista obrigatória de cada modelo
LISTA = {"boutique": "produtos", "studio": "servicos", "clinica": "servicos", "cardapio": "itens",
         "servicos": "servicos", "portfolio": "galeria", "cartao": "links"}


def erro(msg):
    print(f"\nERRO: {msg}\n", file=sys.stderr)
    sys.exit(1)


def main():
    if len(sys.argv) != 2:
        erro("use: python3 modelos/gerar.py caminho/do/cliente.json")
    arq = Path(sys.argv[1])
    try:
        d = json.loads(arq.read_text(encoding="utf-8"))
    except FileNotFoundError:
        erro(f"não achei {arq}")
    except json.JSONDecodeError as e:
        erro(f"o arquivo {arq.name} tem um erro na linha {e.lineno}, coluna {e.colno}: {e.msg}. "
             "Confira vírgulas e aspas perto dali.")

    modelo = d.get("modelo")
    if modelo not in MODELOS:
        erro(f'"modelo" precisa ser um destes: {", ".join(sorted(MODELOS))}')
    for campo in ("apelido", "nome", "whatsapp"):
        if not str(d.get(campo, "")).strip():
            erro(f'falta o campo "{campo}"')
    apelido = d["apelido"].strip().lower()
    if not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?", apelido):
        erro("apelido: só letras minúsculas, números e hífen (ex.: studio-bela)")
    zap = re.sub(r"\D", "", str(d["whatsapp"]))
    if not zap.startswith("55"):
        zap = "55" + zap
    if len(zap) not in (12, 13):
        erro("WhatsApp inválido: use DDD + número, ex.: 81999990000")
    d["whatsapp"] = zap
    cor = d.get("cor", "")
    if cor and not re.fullmatch(r"#[0-9A-Fa-f]{6}", cor):
        erro('"cor" precisa ser no formato #RRGGBB, ex.: #C2185B')

    lista = LISTA[modelo]
    if not d.get(lista):
        erro(f'o modelo {modelo} precisa da lista "{lista}"')
    for n, item in enumerate(d[lista], 1):
        if modelo == "portfolio":
            if not item.get("foto"):
                erro(f'a foto {n} da "galeria" está sem "foto"')
            continue
        rotulo = item.get("nome") or item.get("texto")
        if not rotulo:
            erro(f'o item {n} de "{lista}" está sem {"texto" if modelo == "cartao" else "nome"}')
        if modelo == "boutique" and not isinstance(item.get("preco"), (int, float)):
            erro(f'o produto "{rotulo}" precisa de "preco" em número, ex.: 89.9')
        if modelo == "cardapio":
            tams = item.get("tamanhos") or []
            if tams:
                if not all(isinstance(t.get("preco"), (int, float)) and t.get("nome") for t in tams):
                    erro(f'"{rotulo}": cada tamanho precisa de "nome" e "preco" em número')
            elif not isinstance(item.get("preco"), (int, float)):
                erro(f'"{rotulo}" precisa de "preco" em número (ou de "tamanhos")')
            for a in item.get("adicionais") or []:
                if not a.get("nome") or not isinstance(a.get("preco", 0), (int, float)):
                    erro(f'"{rotulo}": cada adicional precisa de "nome" e "preco" em número')

    modelo_html = (AQUI / f"{modelo}.html").read_text(encoding="utf-8")
    dados = json.dumps(d, ensure_ascii=False, indent=1).replace("</", "<\\/")
    html = modelo_html.replace("/*DADOS*/", dados, 1)
    credito = (Path(__file__).resolve().parent / "_credito.html").read_text(encoding="utf-8")
    html = html.replace("</head>", credito + "\n</head>", 1)

    saida = AQUI / "saida" / apelido
    if saida.exists():
        shutil.rmtree(saida)
    saida.mkdir(parents=True)
    (saida / "index.html").write_text(html, encoding="utf-8")
    fotos = arq.parent / "fotos" / apelido
    if fotos.is_dir():
        shutil.copytree(fotos, saida / "fotos")

    print(f"""
OK! Site da {d["nome"]} gerado com o modelo {modelo}:
  modelos/saida/{apelido}/index.html

Para ver: abra esse arquivo no navegador.
Para publicar: na Vercel, crie um projeto novo e envie a pasta modelos/saida/{apelido}
(ou me peça para publicar). O endereço fica {apelido}.vercel.app ou o domínio do cliente.
""")


if __name__ == "__main__":
    main()
