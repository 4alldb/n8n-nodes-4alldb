# Record (registro)

Um registro tem um **Document** (objeto JSON), uma **Note** (texto buscado por significado e por palavras), um **Graph** (Cypher que menciona `self`) e, opcionalmente, um **arquivo**.

| Operação | 4QL | Principais parâmetros |
|---|---|---|
| Create | `INSERT INTO c DOC $d NOTE $n GRAPH $g [BINARY STREAM $f]` | Collection, Document, Note, Graph, Attach File, Require Graph Match, Records per Statement |
| Get | `GET FROM c ID $id` | Collection, Record ID, Output |
| Get Many | `FIND IN escopo [WHERE ...] ORDER BY ... SKIP n LIMIT m` | Filters, Raw 4QL Condition, Sort By, Return All / Limit, Other Scope |
| Search | `FIND IN escopo WHERE NOTE NEAR $q USING modo ...` | Search Text, Mode, Min Score, Top K, Graph Match, Filters |
| Update | `UPDATE c ID $id ...` ou `UPDATE c WHERE ...` | Records to Update, Fields to Set, Fields to Remove, Other Changes |
| Delete | `DELETE FROM c ID $id` / `WHERE ...` / `ALL` | Records to Delete, Dry Run, Max Affected |

**Exemplo.** Create: Document `{"title":"Duna","year":1965}`, Note `Política em um planeta deserto.`, Graph `SET self:Book`.

**Escrever por filtro é seguro por padrão.** Com "Matching Filters" ou "All Records", *Dry Run* vem ligado: a saída é `{ "dryRun": true, "wouldAffect": 3, "ids": [...] }` e nada é gravado. Desligue-o e informe *Max Affected* para gravar.

**Saída.** *Simplified* devolve `{ id, ...documento }`; *Selected Fields* só os campos informados; *Raw Response* a resposta do servidor em um item.

**Erros comuns.**
- `4QL-CYPHER-NO-SELF`: o grafo precisa mencionar `self`.
- `4QL-VALUE: label Record is reserved`: use outro rótulo, como `self:Item`.
- `4QL-INDEX-UNIQUE`: um índice único já tem esse valor.
- `REC-VERSION-CONFLICT`: *If Version* não confere mais.
