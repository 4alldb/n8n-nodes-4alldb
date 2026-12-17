# n8n-nodes-4alldb

n8n community nodes for [4alldb](https://github.com/4alldb/4alldb): documents, semantic search, graph and files in one database, over its HTTP API.

- **4allDB** node: records, files, collections, indexes, graph, evidence proofs, discovery/derived rules, secrets, system tables, tokens, administration and free 4QL. Enterprise: databases, users, masks, dumps. Usable as an AI Agent tool.
- **4allDB Trigger**: starts a workflow for new or updated records.

[Installation](#installation) · [Server setup](#server-setup) · [Credentials](#credentials) · [First workflow](#first-workflow) · [Editions](#editions) · [Security](#security) · [Troubleshooting](#troubleshooting) · Docs: [English](docs/en) · [Português](docs/pt-BR)

## Installation

Requires n8n 3.x and 4alldb 0.4.0 or later.

The node uses the 0.4.0 features: generated graph (a Graph is optional, with `REQUIRE MATCH` and `NO AUTO`), evidence proofs (`EVIDENCE`, `PROVE RECORD/ABSENCE/FIND/INSIGHT`), discovery (`DISCOVER`, `RELATED TO`), derived rules and secret guard (`WITH DERIVED`, `PIN/DROP GRAPH RULE`, `MARK/UNMARK SECRET`). Upgrade notes from 0.3.0: data format 3 has no in-place migration — `EXPORT` with 0.3.0 and `IMPORT` into a new data directory; embedding model v3 requires one `REINDEX` (`VEC-STALE-MODEL` warns until then).

In n8n: **Settings → Community nodes → Install** → `@apolosan/n8n-nodes-4alldb`. While the package is not verified by n8n, self-hosted instances need `N8N_UNVERIFIED_PACKAGES_ENABLED=true`.

## Server setup

The HTTP API is **off by default**. In `/etc/4alldb.conf`:

```toml
http_port = 16181
```

Any address other than loopback requires TLS (`tls_cert`, `tls_key`); the 0.4.0 handshake uses the hybrid post-quantum group X25519MLKEM768 and falls back to X25519 for older clients. The client-side node needs no change for it.

Server 0.4.0 options: `evidence = "enforce"` (default; `off` disables proofs), `evidence_checkpoint_every = 256`, `derive = "suggest"` (default; `auto` lets active rules write generated-graph entities, `off` disables discovery), `slow_query_literals = false` (journal redaction). How n8n reaches the server:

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
| Records, files, search, graph, evidence, discovery, indexes, tokens, backup, export/import | ✔ | ✔ |
| Databases, users and roles, grants | — | ✔ |
| Masks and strict collections, dumps, separate binaries backup | — | ✔ |

The editor lists every operation; a Community server refuses the Enterprise ones with a clear message before anything is sent.

## Security

- Values are always sent as 4QL parameters and names are validated. **Raw 4QL Condition**, **Graph Match**, **Cypher**, mask **Rules** and **Execute 4QL** are statement text: never build them from untrusted data.
- Do not give an `admin` token to an AI agent. `Evidence > Create Checkpoint/Check` and `Discovery > Derive Rebuild/Pin/Drop Rule/Regenerate Graph/Mark/Unmark Secret` need admin; `Prove Insight` needs write and appends an evidence leaf.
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
| `4QL-GRAPH-GENERATED` | Informational warning: the record had no Graph, so the generated graph was stored |
| `DRV-SAMPLE-SMALL` | Informational warning: fewer than 30 records, so discovery insights are candidates only |
| `VEC-STALE-MODEL` | Vectors from an older model after upgrade; run Reindex |
| `EVD-DISABLED` / `EVD-NOT-TOMBSTONED` | `evidence = "off"` on the server; or proving absence of a record that still exists |

## Development

```sh
npm install
npm test            # build, unit and documentation tests
npm run lint
```

Against a **throwaway** server (the tests create and delete data): `contract/conformance.test.mjs`, `test/operations.live.mjs`, `test/e2e/*.mjs` — each file says how to run it.

## License

[MIT](LICENSE)
