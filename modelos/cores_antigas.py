"""Cores iguais em celular antigo: repete os degradês "in oklab" em sRGB para quem não entende o recurso.

Uso: python3 modelos/cores_antigas.py thayanycosta   (rode depois de mudar cor em site.css, estilo.css ou painel/index.html)
"""
import re, sys
from pathlib import Path
P = Path(__file__).resolve().parent.parent / "site" / "clientes" / sys.argv[1]
INI, FIM = "/* cores para navegador antigo: gerado por modelos/cores_antigas.py */", "/* fim das cores antigas */"
MISTURA = [("color-mix(in oklab,var(--areia) 62%,var(--casca))", "#A66E3C"), ("color-mix(in oklab,var(--terra) 78%,#2a1d12)", "#442712"), ("color-mix(in oklab,var(--noz) 90%,transparent)", "rgba(107,64,35,.9)")]

def blocos(css):  # (prefixo da @media ou '', regra)
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S); i = 0; pilha = []; ini = 0; saida = []
    while i < len(css):
        c = css[i]
        if c == "{": pilha.append(css[ini:i].strip()); ini = i + 1
        elif c == "}":
            sel = pilha.pop(); corpo = css[ini:i]
            if corpo.strip() and "{" not in corpo and not any("keyframes" in x for x in pilha) and not sel.startswith("@"): saida.append((list(pilha), sel, corpo))
            ini = i + 1
        elif c == ";" and not pilha: ini = i + 1
        i += 1
    return saida

def simples(css):
    s = ""
    for pais, sel, corpo in blocos(css):
        ds = [d for d in re.split(r";(?![^(]*\))", corpo) if "in oklab" in d]
        if not ds: continue
        r = sel + "{" + ";".join(d.strip() for d in ds) + "}"
        for a, b in MISTURA: r = r.replace(a, b)
        r = re.sub(r"\(in oklab,", "(", r); r = re.sub(r" in oklab(?=,)", "", r)
        assert "oklab" not in r, r
        for m in pais: r = m + "{" + r + "}"
        s += r + "\n"
    return s

for nome in ("estilo.css", "site.css", "painel/index.html"):
    f = P / nome; t = f.read_text(encoding="utf-8")
    t = re.sub(r"\n?" + re.escape(INI) + r".*?" + re.escape(FIM) + r"\n?", "", t, flags=re.S)
    html = nome.endswith("html"); m = re.search(r"<style>(.*?)</style>", t, re.S) if html else None
    css = m.group(1) if html else t
    b = INI + "\n@supports not (background:linear-gradient(in oklab,red,blue)){\n" + simples(css) + "}\n" + FIM + "\n"
    novo = css.rstrip() + "\n" + b
    f.write_text(t.replace(css, novo) if html else novo, encoding="utf-8"); print(nome, b.count("\n") - 4, "regras")
