# System Table (tabelas do sistema)

*Get Many* lê as tabelas internas com `FIND <tabela>`.

| Tabela | Colunas |
|---|---|
| Collections | name, records, compression, created |
| Binaries | hash, name, media_type, size, stored_size, compression, ratio, chunks, uploaded |
| Indexes | collection, name, entries, path, unique |
| Nodes | id, labels, p |
| Relationships | id, type, p |
| Passages | record, owner, pos, source, lang, text, model, model_version |
| Chunks | hash, size, stored, compressed, refcount, pack, offset |

Nos filtros, *Field* é o nome da coluna. Deixe *Columns* vazio para receber todas.
