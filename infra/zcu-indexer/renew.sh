#!/usr/bin/env bash
set -euo pipefail
STACK_DIR="${STACK_DIR:-/opt/zcu-indexer}"
cd "$STACK_DIR"
mkdir -p data/certbot/www
# certbot's deploy hook runs only when a certificate actually changes. Its
# marker is on the webroot bind mount, so the host can reload nginx safely.
docker run --rm \
  -v "$STACK_DIR/data/certbot/conf:/etc/letsencrypt" \
  -v "$STACK_DIR/data/certbot/www:/var/www/certbot" \
  certbot/certbot renew --webroot -w /var/www/certbot --quiet \
  --deploy-hook 'touch /var/www/certbot/.renewed'
if [ -f data/certbot/www/.renewed ]; then
  docker compose exec -T nginx nginx -t
  docker compose exec -T nginx nginx -s reload
  rm -f data/certbot/www/.renewed
fi