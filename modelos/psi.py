"""Atualiza os dados de saída do site de psicóloga.

Uso: python3 modelos/psi.py modelos/clientes/thayanycosta.json
Grava site/clientes/<apelido>/dados.js, usado na primeira carga e quando a API não responde.
Depois que a cliente salva pelo painel, valem os dados dela.
"""
import json, sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
d = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
saida = RAIZ / "site" / "clientes" / d["apelido"] / "dados.js"
saida.write_text("window.SEED=" + json.dumps(d, ensure_ascii=False, indent=1).replace("</", "<\\/") + ";\n", encoding="utf-8")
print("Gravado:", saida.relative_to(RAIZ))
