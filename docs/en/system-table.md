# System Table

*Get Many* reads the internal tables with `FIND <table>`.

| Table | Columns |
|---|---|
| Collections | name, records, compression, created |
| Binaries | hash, name, media_type, size, stored_size, compression, ratio, chunks, uploaded |
| Indexes | collection, name, entries, path, unique |
| Nodes | id, labels, p |
| Relationships | id, type, p |
| Passages | record, owner, pos, source, lang, text, model, model_version |
| Chunks | hash, size, stored, compressed, refcount, pack, offset |

Filters use the column name as *Field*. Leave *Columns* empty to get all of them.
