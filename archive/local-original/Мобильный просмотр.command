#!/bin/zsh
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! curl -fsS --max-time 2 http://127.0.0.1:4173/ | grep -q '<title>Культурный архив</title>'; then
 echo "Сначала запустите «Открыть архив.command»"
 exit 1
fi
exec node output/mobile-v2/phone.mjs
