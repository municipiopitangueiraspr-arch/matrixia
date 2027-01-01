#!/usr/bin/env bash
# MatrixIA MS12: instalação de base (sem cadastro/credenciais/ativação do worker).
set -Eeuo pipefail
umask 077
die(){ printf 'MIA: %s\n' "$*" >&2; exit 1; }
trap 'printf "MIA: instalação interrompida na etapa da linha %s. Não repita às cegas.\n" "$LINENO" >&2' ERR
[[ $EUID -eq 0 ]] || die "Execute como administrador root no seu VPS autorizado."
. /etc/os-release
[[ "${ID:-}" == ubuntu && "${VERSION_ID:-}" == 24.04 ]] || die "Este instalador foi preparado para Ubuntu 24.04 LTS. Confirme o sistema antes de prosseguir."
[[ $(uname -m) == x86_64 ]] || die "Arquitetura diferente do VPS AMD64 esperado."
[[ $(awk '/MemTotal:/{print $2}' /proc/meminfo) -ge 6000000 ]] || die "Memória insuficiente."
[[ $(df -Pk /usr | awk 'NR==2{print $4}') -ge 15000000 ]] || die "Reserve pelo menos 15 GB livres."
version=0.40.26
archive_sha=af4d3fd9162092b20626fcf1c28903d45fffe4b32a58a10343121467122a802d
source_revision=6cd87446e0165402f753024a01753be29da823de
source_url="https://raw.githubusercontent.com/municipiopitangueiraspr-arch/matrixia/$source_revision/g01-source/backend/mia-lab/vps"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
echo "MIA: conferindo dependências básicas."
apt-get update -qq
apt-get install -y --no-install-recommends ca-certificates curl zstd python3
fetch_checked(){ local name="$1" url="$2" digest="$3"; curl --fail --show-error --silent --location --proto '=https' --proto-redir '=https' --connect-timeout 20 --retry 2 "$url" -o "$tmp/$name"; printf '%s  %s\n' "$digest" "$tmp/$name" | sha256sum -c -; }
# Arquivos do motor já revisados, fixados ao commit de compatibilidade MS15.
fetch_checked mia_worker.py "$source_url/mia_worker.py" 2aa12bf65ac273e69bc26d4e304ae45d97933ff7804dc0a54f70fcbb415910bc
fetch_checked mia-worker.service "$source_url/mia-worker.service" 4118476bd6e728e7d2fbcb19a72a5995eadd02b4b5746715f4cfbadedd45e55a
fetch_checked ollama-mia.conf "$source_url/ollama-mia.conf" 97dc42b65ccf1fa1edea1aedacfdd0b44106426baab942ee261e55448bdc762b
fetch_checked make-credential.py "$source_url/make-credential.py" 332fb4e488baacbe3177ec5bcd77acd6930a14ed9f39d9ada4f1d00b1165d543
replace_only_same_or_new(){ local src="$1" dest="$2" mode="$3"; [[ ! -e "$dest" ]] || cmp -s "$src" "$dest" || die "Há configuração diferente em $dest; precisa de revisão, não será sobrescrita."; install -o root -g root -m "$mode" "$src" "$dest"; }
if command -v ollama >/dev/null; then
  echo "MIA: Ollama já instalado; sem reinstalação ou substituição."
  ollama --version 2>&1 | grep -F "$version" >/dev/null || die "Versão existente diferente da referência $version. Não será substituída."
  systemctl cat ollama.service >/dev/null 2>&1 || die "Ollama existe sem serviço de sistema. Revise antes de continuar."
else
  [[ ! -e /usr/lib/ollama && ! -e /usr/bin/ollama && ! -e /etc/systemd/system/ollama.service ]] || die "Restos de instalação anterior detectados; revise antes de continuar."
  echo "MIA: baixando distribuição oficial Ollama v$version (pode demorar alguns minutos)."
  fetch_checked ollama.tar.zst "https://github.com/ollama/ollama/releases/download/v$version/ollama-linux-amd64.tar.zst" "$archive_sha"
  tar --zstd -xf "$tmp/ollama.tar.zst" -C /usr
  getent group ollama >/dev/null || groupadd --system ollama
  id ollama >/dev/null 2>&1 || useradd --system -g ollama -m -d /usr/share/ollama -s /usr/sbin/nologin ollama
  # A private umask can leave the archive's implicit parent directory root-only.
  # Keep it non-writable by the service; give only its group traversal/read access.
  [[ -d /usr/lib/ollama && ! -L /usr/lib/ollama && $(stat -c %u /usr/lib/ollama) == 0 ]] || die "Diretório inesperado do motor Ollama."
  chgrp ollama /usr/lib/ollama
  chmod 750 /usr/lib/ollama
  install -d -o ollama -g ollama -m 750 /usr/share/ollama
  cat >"$tmp/ollama.service" <<'UNIT'
[Unit]
Description=Ollama local
After=network-online.target
Wants=network-online.target
[Service]
ExecStart=/usr/bin/ollama serve
User=ollama
Group=ollama
Restart=on-failure
RestartSec=5
Environment="HOME=/usr/share/ollama"
Environment="OLLAMA_HOST=127.0.0.1:11434"
[Install]
WantedBy=multi-user.target
UNIT
  replace_only_same_or_new "$tmp/ollama.service" /etc/systemd/system/ollama.service 644
fi
runuser -u ollama -- test -x /usr/lib/ollama/llama-server || die "O usuário do serviço não consegue acessar llama-server; revise o grupo e a permissão do diretório do motor."
install -d -m 755 /etc/systemd/system/ollama.service.d
replace_only_same_or_new "$tmp/ollama-mia.conf" /etc/systemd/system/ollama.service.d/mia.conf 644
systemctl daemon-reload
systemctl enable --now ollama.service
systemctl restart ollama.service
for i in $(seq 1 30); do curl -fsS --max-time 2 http://127.0.0.1:11434/api/version >/dev/null && break; sleep 2; done
curl -fsS --max-time 5 http://127.0.0.1:11434/api/version >/dev/null || die "Ollama não iniciou."
# Não aceitar escuta pública da API.
listeners=$(ss -H -ltn 'sport = :11434' | awk '{print $4}')
[[ "$listeners" == "127.0.0.1:11434" ]] || die "API não está restrita a loopback; interrompa e revise."
echo "MIA: baixando o modelo Qwen 3.5 4B."
OLLAMA_HOST=127.0.0.1:11434 ollama pull qwen3.5:4b
getent group mia-worker >/dev/null || groupadd --system mia-worker
id mia-worker >/dev/null 2>&1 || useradd --system -g mia-worker -M -s /usr/sbin/nologin mia-worker
install -d -o root -g root -m 755 /opt/matrixia-mia
replace_only_same_or_new "$tmp/mia_worker.py" /opt/matrixia-mia/mia_worker.py 644
replace_only_same_or_new "$tmp/make-credential.py" /opt/matrixia-mia/make-credential.py 644
replace_only_same_or_new "$tmp/mia-worker.service" /etc/systemd/system/mia-worker.service 644
systemctl daemon-reload
echo "MIA: verificando digest e executando pergunta sintética local."
python3 -B /opt/matrixia-mia/mia_worker.py --check-model
python3 -B - <<'PY'
import sys,json,time,threading
sys.path.insert(0,"/opt/matrixia-mia")
from mia_worker import Http, Worker, MODEL
http=Http();w=Worker(None,http,threading.Event(),2);w.verify_model()
request={"model":MODEL,"messages":[{"role":"system","content":"Classifique a intenção. Resuma de forma estruturada somente o tipo do pedido, overview para perguntas gerais sobre tarefas de hoje."},{"role":"user","content":"O que tenho para fazer hoje?"}],"response_format":{"json_schema":{"schema":{"type":"object","properties":{"kind":{"type":"string","enum":["overview","unsupported"]}},"required":["kind"],"additionalProperties":False}}}}
started=time.monotonic();result=w.infer(request)
if result!={"kind":"overview"}:
    raise SystemExit("MIA: modelo não passou no teste sintético. Não acione o worker.")
print(json.dumps({"smoke":"OK","elapsed_seconds":round(time.monotonic()-started,2)}))
PY
# Não iniciar worker, não cadastrar contas, não enviar perguntas ou segredos.
echo "MIA_BASE_PRONTA — Ollama local e Qwen conferidos; falta autorizar a conta piloto antes de iniciar o motor."
