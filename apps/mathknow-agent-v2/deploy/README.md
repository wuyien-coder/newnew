# MathKnow AI v2 · Server deployment

This deployment is an overlay on the repository's existing production Compose stack. It does not edit the root Compose files or the original application source. Keep all v2 deployment files under this directory.

## Recommended small showcase server

- Tencent Cloud Lighthouse, Shanghai region
- Ubuntu 24.04 LTS
- 2 vCPU / 4 GB RAM
- Prefer 90 GB SSD, 6 Mbps, 800 GB monthly traffic if the 80 RMB/month package is available
- No GPU: inference is delegated to the configured model API
- Open inbound TCP 22 (SSH), 80 (HTTP); later add 443 (HTTPS). Do not expose 8000/8011/PostgreSQL/Redis.

The exact available package and renewal price must be confirmed in the Tencent Cloud console before purchase.

## Prerequisites

1. A Linux server with Docker Engine, Docker Compose plugin, `curl`, and `sqlite3`.
2. Repository checked out on `feature/mathknow-agent-v2`.
3. The original project production environment file `.env.full` at repository root. Start from `.env.full.example`; set strong unique database and application tokens and a valid model API key.
5. The source database must contain the MathKnow people/relations tables and the original API must be configured to use that same database.
6. Ensure the root compose stack's existing data/index/model paths and PostgreSQL volume are backed up before first production startup.

Do not commit `.env.full`, API keys, database files, or backups.

## First deployment

From repository root:

```bash
cp .env.full.example .env.full
# Edit .env.full and fill real secrets locally on the server.
bash apps/mathknow-agent-v2/deploy/deploy-v2.sh
```

The deployment script validates the merged Compose configuration, starts the original API plus v2 API and Nginx gateway, and polls both health endpoints.

Open `http://SERVER_PUBLIC_IP/`. In the UI's Connection Settings, set:
- Main API Base URL: `http://SERVER_PUBLIC_IP`
- Graph API Base URL: `http://SERVER_PUBLIC_IP`
- App access token: the exact `MATHKB_SERVER__API_TOKEN` value from `.env.full`

Both APIs are reverse-proxied through Nginx on port 80. Their internal ports are not published to the public host. The browser's model-provider API key must remain on the server and must never be pasted into the UI.

## Service layout

- Existing `api:8000`: original RAG / Agent API and corpus.
- New `v2-api:8011`: v2 graph, tasks, reports and evaluation API.
- New `v2-web:80`: static v2 UI and same-origin reverse proxy.
- Original PostgreSQL/Redis services remain defined by the root Compose file.
- The v2 SQLite file is isolated at `apps/mathknow-agent-v2/deploy/data/mathknow_v2.sqlite3`; it is not stored in the original knowledge database and is not exposed by Nginx.

The v2 graph API uses the same configured source database URL but opens SQLite in read-only mode or uses read-only PostgreSQL transactions. Do not point it at a different or empty database.

## Operations

View logs:

```bash
docker compose --env-file .env.full -f docker-compose.yml -f docker-compose.full.yml -f apps/mathknow-agent-v2/deploy/docker-compose.v2.yml logs -f api v2-api v2-web
```

Check health:

```bash
curl -fsS http://127.0.0.1/health
curl -fsS http://127.0.0.1/v2-health
```

Back up v2 reports/tasks/evaluations:

```bash
bash apps/mathknow-agent-v2/deploy/backup-v2.sh
```

Restore from a verified backup:

```bash
bash apps/mathknow-agent-v2/deploy/restore-v2.sh /absolute/path/to/backup.sqlite3
```

Also back up the original PostgreSQL volume and uploaded corpus separately. The v2 SQLite backup does not include the source knowledge base.

## HTTPS and domain

For initial IP-based smoke testing, HTTP is sufficient. Before sharing the public portfolio, configure a domain and HTTPS at the Nginx gateway (for example, with a host-level reverse proxy or a dedicated TLS proxy). If using a mainland China region and a domain name, check current ICP filing requirements with the provider. Do not expose port 8011 or database ports as a workaround.

## Important known limits

- The current v2 API PDF export returns a clear 503 unless `reportlab` is installed in the runtime image; Chinese PDF additionally requires `MATHKNOW_V2_PDF_FONT` to point to a CJK TTF font. Markdown export is available without that optional dependency.
- Evaluation values are only as meaningful as the manually annotated test cases supplied by the user.
- The existing relation schema has no original-document/page/URL fields; relation record IDs are database provenance, not source citations.
- This repository configuration is a deployment bundle, not proof of a live deployment. Run the acceptance checks in `../docs/DELIVERY-ACCEPTANCE.md` after provisioning the server.
