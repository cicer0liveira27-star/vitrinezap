#!/usr/bin/env bash
# Aplica um pacote de atualização (atualizacao-vNN.tar.gz) e publica no GitHub.
# O Render percebe o push e coloca o site novo no ar sozinho (uns 5 a 10 minutos).
# Uso:  bash atualizar.sh                 (pega o atualizacao-v*.tar.gz mais recente desta pasta)
#       bash atualizar.sh caminho/do/arquivo.tar.gz
set -e
cd "$(dirname "$0")"
f="${1:-$(ls -t atualizacao-v*.tar.gz 2>/dev/null | head -1)}"
[ -f "$f" ] || { echo "Arraste o arquivo atualizacao-vNN.tar.gz para esta pasta primeiro."; exit 1; }
nome="$(basename "$f" .tar.gz)"
tar -xzf "$f"
rm -f "$f"
python3 -m py_compile backend/server.py && echo "Sistema OK"
git add -A
git commit -qm "Atualização ${nome#atualizacao-}" || echo "(nada mudou)"
git push
echo "ENVIADO PARA O GITHUB: o Render publica em alguns minutos."
