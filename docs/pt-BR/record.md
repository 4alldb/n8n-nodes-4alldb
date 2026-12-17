# Record (registro)

Um registro tem um **Document** (objeto JSON), uma **Note** (texto buscado por significado e por palavras), um **Graph** (Cypher que menciona `self`; no 4allDB 0.4 pode ser omitido e é gerado a partir do registro) e, opcionalmente, um **arquivo**.

| Operação | 4QL | Principais parâmetros |
|---|---|---|
| Create | `INSERT INTO c DOC $d NOTE $n [GRAPH $g [REQUIRE MATCH] [NO AUTO]] [BINARY STREAM $f]` | Collection, Document, Note, Graph, Attach File, Require Graph Match, Disable Generated Graph, Records per Statement |
| Get | `GET FROM c ID $id` | Collection, Record ID, Output |
| Get Many | `FIND IN escopo [WHERE ...] ORDER BY ... SKIP n LIMIT m` | Filters, Raw 4QL Condition, Sort By, Return All / Limit, Other Scope |
| Search | `FIND IN escopo WHERE NOTE NEAR $q USING modo ...` | Search Text, Mode, Min Score, Top K, Graph Match, Use Derived Graph, Filters |
| Update | `UPDATE c ID $id ...` ou `UPDATE c WHERE ...` | Records to Update, Fields to Set, Fields to Remove, Other Changes |
| Delete | `DELETE FROM c ID $id` / `WHERE ...` / `ALL` | Records to Delete, Dry Run, Max Affected |

**Exemplo.** Create: Document `{"title":"Duna","year":1965}`, Note `Política em um planeta deserto.`, Graph `SET self:Book` (ou deixe Graph vazio para gravar o grafo gerado; `NO AUTO` desliga o complemento gerado quando há Graph).

**Escrever por filtro é seguro por padrão.** Com "Matching Filters" ou "All Records", *Dry Run* vem ligado: a saída é `{ "dryRun": true, "wouldAffect": 3, "ids": [...] }` e nada é gravado. Desligue-o e informe *Max Affected* para gravar.

**Saída.** *Simplified* devolve `{ id, ...documento }`; *Selected Fields* só os campos informados; *Raw Response* a resposta do servidor em um item.

**Busca (4allDB 0.4.0).** `Hybrid` ordena por `vector + 2 × lexical²`; `Lexical` é melhor para nomes e identificadores; `Top K` mantém os melhores candidatos entre os registros que passam nas condições `AND`. *Use Derived Graph* acrescenta os vínculos `HAS_FIELD` implicados pelas regras ativas de descoberta só nessa consulta.

**Erros comuns.**
- `4QL-CYPHER-NO-SELF`: o grafo precisa mencionar `self`.
- `4QL-GRAPH-GENERATED`: aviso, não erro: o registro não tinha Graph e o grafo gerado foi gravado.
- `4QL-GRAPH-REQUIRED`: *Require Graph Match* estava ligado e um `MATCH` não achou nada; nada foi gravado.
- `4QL-VALUE: label Record is reserved`: use outro rótulo, como `self:Item`.
- `4QL-INDEX-UNIQUE`: um índice único já tem esse valor.
- `REC-VERSION-CONFLICT`: *If Version* não confere mais.
