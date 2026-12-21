#!/usr/bin/env bash
set -euo pipefail

if [[ "$#" -ne 2 ]]; then
  echo "Uso: deploy-docker.sh pasta-do-sistema versao" >&2
  exit 2
fi
dir="$1"
versao="$2"
novo="$dir/releases/$versao"
config="$dir/.env"
if [[ ! -f "$config" ]]; then
  echo "Crie $config com a configuração do sistema. Veja docs/deploy.md." >&2
  exit 1
fi

umask 077
{ cat "$config"; printf '\nAPP_VERSAO=%s\n' "$versao"; } > "$novo/.env"

subir() {
  (cd "$1" && docker compose up -d --remove-orphans)
}

saudavel() {
  local id estado
  id="$(cd "$1" && docker compose ps -q app)"
  for _ in $(seq 1 60); do
    estado="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id")"
    if [[ "$estado" == "healthy" ]]; then return 0; fi
    if [[ "$estado" == "unhealthy" || "$estado" == "exited" ]]; then return 1; fi
    sleep 3
  done
  return 1
}

anterior=""
if [[ -L "$dir/atual" ]]; then anterior="$(readlink -f "$dir/atual")"; fi

subir "$novo"
if ! saudavel "$novo"; then
  echo "A versão $versao não respondeu. Últimas linhas do registro:" >&2
  (cd "$novo" && docker compose logs --tail 60 app) >&2 || true
  if [[ -n "$anterior" && -d "$anterior" && "$anterior" != "$novo" ]]; then
    echo "Voltando para a versão anterior." >&2
    subir "$anterior"
    saudavel "$anterior" || echo "A versão anterior também não respondeu. Verifique o servidor." >&2
  fi
  exit 1
fi

ln -sfn "$novo" "$dir/atual"
find "$dir/releases" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' | sort -rn | tail -n +4 | cut -d' ' -f2- | xargs -r rm -rf
echo "Sistema atualizado para $versao."
manter="$(ls -1 "$dir/releases")"
docker image ls forja-app --format '{{.Tag}}' | while read -r tag; do
  if ! grep -qx "$tag" <<< "$manter"; then docker image rm "forja-app:$tag" > /dev/null 2>&1 || true; fi
done
