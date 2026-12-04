#!/bin/bash
# Salva uma cópia do projeto no GitHub (sistema da corretora).
# Uso:  ./salvar.sh "o que mudou"
cd "$(dirname "$0")" || exit 1
MSG="${1:-atualização}"
git add -A
if git diff --cached --quiet; then
  echo "Nada novo para salvar."
  exit 0
fi
git commit -q -m "$(date '+%d/%m/%Y %H:%M') - $MSG" && git push -q && echo "✅ Salvo no GitHub: $MSG" || echo "❌ Não consegui salvar. Me mande a mensagem acima."
