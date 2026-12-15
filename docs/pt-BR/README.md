# n8n-nodes-4alldb em português

> **Atenção:** o 4alldb 0.3.0, primeira versão com a API HTTP, ainda não foi lançado.

Instalação, preparação do servidor (`http_port`, TLS, `docker-compose.yml`), credencial e solução de problemas estão no [README](../../README.md). Resumo:

1. No servidor 4alldb 0.3.0 ou superior, defina `http_port = 16181` (a API HTTP vem desligada). Fora do loopback, TLS é obrigatório.
2. No n8n 3.x: **Settings → Community nodes → Install** → `@apolosan/n8n-nodes-4alldb`.
3. Crie a credencial **4allDB API** com um token (`4alldb -c "CREATE TOKEN FOR admin"`).

Páginas por recurso: [record](record.md), [binary](binary.md), [collection](collection.md), [index](index.md), [graph](graph.md), [system-table](system-table.md), [token](token.md), [administration](administration.md), [query](query.md), [database](database.md), [user](user.md), [mask](mask.md), [dump](dump.md), [trigger](trigger.md).
