#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export NODE_ENV=production
export PORT=4173
url="http://127.0.0.1:$PORT"
if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null; then
  if curl --silent --fail --max-time 2 "$url/" | grep -q '<title>Культурный архив</title>'; then
    open "$url/"
    exit 0
  fi
  echo "Порт $PORT занят другим приложением."
  exit 1
fi
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 24 ? 1 : 0)'; then
  echo 'Для запуска установите Node.js 24.'
  exit 1
fi
[[ -d node_modules ]] || npm ci --include=dev
[[ -f dist/index.html ]] || npm run build
(
  for attempt in {1..50}; do
    if curl --silent --fail --max-time 1 "$url/" | grep -q '<title>Культурный архив</title>'; then
      open "$url/"
      exit 0
    fi
    sleep 0.2
  done
) &
echo 'Оставьте это окно открытым. Чтобы остановить архив, нажмите Ctrl+C.'
exec node server/index.mjs
