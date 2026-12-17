# n8n-nodes-4alldb em português

O pacote exige n8n 3.x e 4alldb 0.4.0 ou superior. A partir da 0.4.0: grafo gerado (Graph opcional, com `REQUIRE MATCH` e `NO AUTO`), provas de evidência (`EVIDENCE`, `PROVE RECORD/ABSENCE/FIND/INSIGHT`), descoberta (`DISCOVER`, `RELATED TO`), regras derivadas e proteção de segredos (`WITH DERIVED`, `PIN/DROP GRAPH RULE`, `MARK/UNMARK SECRET`). Para subir da 0.3.0: o formato de dados 3 não tem migração no lugar — faça `EXPORT` na 0.3.0 e `IMPORT` num diretório novo; o modelo de embedding v3 pede um `REINDEX` (aviso `VEC-STALE-MODEL` até lá).

Instalação, preparação do servidor (`http_port`, TLS, `docker-compose.yml`), credencial e solução de problemas estão no [README](../../README.md). Resumo:

1. No servidor 4alldb 0.4.0 ou superior, defina `http_port = 16181` (a API HTTP vem desligada). Fora do loopback, TLS é obrigatório; o handshake 0.4.0 usa X25519MLKEM768 (pós-quântico híbrido) com queda para X25519 em clientes antigos. Opções: `evidence = "enforce"`, `evidence_checkpoint_every = 256`, `derive = "suggest"` (`auto`/`off`), `slow_query_literals = false`.
2. No n8n 3.x: **Settings → Community nodes → Install** → `@apolosan/n8n-nodes-4alldb`.
3. Crie a credencial **4allDB API** com um token (`4alldb -c "CREATE TOKEN FOR admin"`).

Páginas por recurso: [record](record.md), [binary](binary.md), [collection](collection.md), [index](index.md), [graph](graph.md), [evidence](evidence.md), [discovery](discovery.md), [system-table](system-table.md), [token](token.md), [administration](administration.md), [query](query.md), [database](database.md), [user](user.md), [mask](mask.md), [dump](dump.md), [trigger](trigger.md).
