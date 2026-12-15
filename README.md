# n8n-nodes-4alldb

n8n community nodes for [4alldb](https://github.com/4alldb/4alldb): documents, semantic search, graph and files in one database, over its HTTP API.

- **4allDB** node: records, files, collections, indexes, graph, system tables, tokens, administration and free 4QL. Enterprise: databases, users, masks, dumps. Usable as an AI Agent tool.
- **4allDB Trigger**: starts a workflow for new or updated records.

[Installation](#installation) · [Server setup](#server-setup) · [Credentials](#credentials) · [First workflow](#first-workflow) · [Editions](#editions) · [Security](#security) · [Troubleshooting](#troubleshooting) · Docs: [English](docs/en) · [Português](docs/pt-BR)

## Installation

Requires n8n 3.x and 4alldb 0.3.0 or later.

> **Note:** 4alldb 0.3.0, the first version with the HTTP API, is not released yet. Until it is, the nodes have no public server build to connect to.

In n8n: **Settings → Community nodes → Install** → `@apolosan/n8n-nodes-4alldb`. While the package is not verified by n8n, self-hosted instances need `N8N_UNVERIFIED_PACKAGES_ENABLED=true`.

## Server setup

The HTTP API is **off by default**. In `/etc/4alldb.conf`:

```toml
http_port = 16181
```

Any address other than loopback requires TLS (`tls_cert`, `tls_key`). How n8n reaches the server:

| Arrangement | Server | n8n |
|---|---|---|
| Same Linux host | `bind = "127.0.0.1"`, no TLS | container with `network_mode: host`; URL `http://127.0.0.1:16181` |
| Private network, own CA | `bind` on that address, `tls_cert`/`tls_key` | mount the CA and set `NODE_EXTRA_CA_CERTS`; URL `https://db.internal:16181` |
| n8n Cloud or internet | bind on loopback, reverse proxy with a public certificate | URL of the proxy |

```yaml
# docker-compose.yml (same host)
services:
  n8n:
    image: n8nio/n8n:3.5.8
    network_mode: host
    environment:
      N8N_UNVERIFIED_PACKAGES_ENABLED: 'true'
      N8N_DEFAULT_BINARY_DATA_MODE: filesystem # large files stay out of memory
      # NODE_EXTRA_CA_CERTS: /certs/ca.pem    # own certificate authority
    volumes:
      - n8n:/home/node/.n8n
volumes:
  n8n:
```

## Credentials

Create a **4allDB API** credential:

| Field | Value |
|---|---|
| Server URL | e.g. `https://db.example.com:16181` |
| Authentication | **Access Token** (recommended) or Username and Password |
| Database | `default`; another one only on Enterprise |
| Message Language | language of the server error messages (en-US, pt-BR) |

Create a token with `4alldb -c "CREATE TOKEN FOR admin"`; it is shown once. The credential test calls `GET /v1/server`.

## First workflow

1. **4allDB** → Collection → Create → `books`.
2. **4allDB** → Record → Create: Document `{"title":"Dune"}`, Note `Politics on a desert planet.`, Graph `SET self:Book`.
3. **4allDB** → Record → Search: `desert`.

Or import a file from [examples/](examples): CRUD, file ingestion, semantic search, graph, trigger, scheduled backup, enterprise, AI agent.

## Editions

| Feature | Community | Enterprise |
|---|---|---|
| Records, files, search, graph, indexes, tokens, backup, export/import | ✔ | ✔ |
| Databases, users and roles, grants | — | ✔ |
| Masks and strict collections, dumps, separate binaries backup | — | ✔ |

The editor lists every operation; a Community server refuses the Enterprise ones with a clear message before anything is sent.

## Security

- Values are always sent as 4QL parameters and names are validated. **Raw 4QL Condition**, **Graph Match**, **Cypher**, mask **Rules** and **Execute 4QL** are statement text: never build them from untrusted data.
- Writes by filter are a dry run unless you turn it off; deletes of collections and databases ask for the name.
- Do not give an `admin` token to an AI agent. On Enterprise use a `read` user; Community has only `admin`, so expose only read operations as tools.
- New token secrets and passwords typed as parameters are stored in workflows and execution data.

## Troubleshooting

| Symptom | Cause |
|---|---|
| Connection refused | `http_port` not set, or a container that cannot reach the host loopback |
| `SRV-TLS-REQUIRED` at server start | non-loopback `bind` without certificate |
| `AUTH-FAILED` | wrong or revoked token |
| `SRV-CONN-LIMIT` | more simultaneous requests than `max_connections` (64, shared with TCP; idle connections hold a slot for 10 s) |
| `4QL-VALUE: label Record is reserved` | use another label in Graph |
| `4QL-EDITION` | Enterprise feature on a Community server |

## Development

```sh
npm install
npm test            # build, unit and documentation tests
npm run lint
```

Against a **throwaway** server (the tests create and delete data): `contract/conformance.test.mjs`, `test/operations.live.mjs`, `test/e2e/*.mjs` — each file says how to run it.

## License

[MIT](LICENSE)
