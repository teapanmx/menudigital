#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CERTS_DIR="$PROJECT_DIR/certs"
CERT_FILE="$CERTS_DIR/server.crt"
KEY_FILE="$CERTS_DIR/server.key"
EXTRA_DOMAIN="${1:-}"

mkdir -p "$CERTS_DIR"

HOSTS=("localhost" "127.0.0.1" "::1")
if [[ -n "$EXTRA_DOMAIN" ]]; then
  HOSTS+=("$EXTRA_DOMAIN")
fi

# Detectar IP LAN local
if command -v hostname >/dev/null 2>&1; then
  for ip in $(hostname -I 2>/dev/null || true); do
    if [[ "$ip" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ && "$ip" != 127.* ]]; then
      HOSTS+=("$ip")
    fi
  done
fi

echo "Generando certificados HTTPS para Los Hotchos del Rincón..."
echo "Hosts SAN: ${HOSTS[*]}"

if command -v mkcert >/dev/null 2>&1; then
  mkcert -install
  mkcert -cert-file "$CERT_FILE" -key-file "$KEY_FILE" "${HOSTS[@]}"
  echo "✅ Certificados confiables creados:"
  echo "   Certificado: $CERT_FILE"
  echo "   Clave priv.: $KEY_FILE"
  echo "   CA raíz:     $(mkcert -CAROOT)/rootCA.pem"
  exit 0
fi

if command -v openssl >/dev/null 2>&1; then
  CONF_FILE="$CERTS_DIR/openssl-san.cnf"
  {
    echo "[req]"
    echo "default_bits = 2048"
    echo "prompt = no"
    echo "default_md = sha256"
    echo "x509_extensions = v3_req"
    echo "distinguished_name = dn"
    echo "[dn]"
    echo "C = MX"
    echo "O = Los Hotchos del Rincon"
    echo "CN = localhost"
    echo "[v3_req]"
    echo "subjectAltName = @alt_names"
    echo "keyUsage = digitalSignature, keyEncipherment"
    echo "extendedKeyUsage = serverAuth"
    echo "[alt_names]"
    dns_i=1
    ip_i=1
    for h in "${HOSTS[@]}"; do
      if [[ "$h" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ || "$h" == "::1" ]]; then
        echo "IP.${ip_i} = ${h}"
        ip_i=$((ip_i + 1))
      else
        echo "DNS.${dns_i} = ${h}"
        dns_i=$((dns_i + 1))
      fi
    done
  } > "$CONF_FILE"

  openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
    -keyout "$KEY_FILE" -out "$CERT_FILE" -config "$CONF_FILE"
  rm -f "$CONF_FILE"

  echo "✅ Certificados autofirmados creados en $CERTS_DIR (válidos 365 días)."
  exit 0
fi

echo "❌ Instala 'mkcert' (recomendado) u 'openssl' y vuelve a ejecutar este script."
exit 1
