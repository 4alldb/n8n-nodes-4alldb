# Record

A record has a **Document** (JSON object), a **Note** (text searched by meaning and words), a **Graph** (Cypher that mentions `self`) and optionally one **file**.

| Operation | 4QL | Main parameters |
|---|---|---|
| Create | `INSERT INTO c DOC $d NOTE $n GRAPH $g [BINARY STREAM $f]` | Collection, Document, Note, Graph, Attach File, Require Graph Match, Records per Statement |
| Get | `GET FROM c ID $id` | Collection, Record ID, Output |
| Get Many | `FIND IN scope [WHERE ...] ORDER BY ... SKIP n LIMIT m` | Filters, Raw 4QL Condition, Sort By, Return All / Limit, Other Scope |
| Search | `FIND IN scope WHERE NOTE NEAR $q USING mode ...` | Search Text, Mode, Min Score, Top K, Graph Match, Filters |
| Update | `UPDATE c ID $id ...` or `UPDATE c WHERE ...` | Records to Update, Fields to Set, Fields to Remove, Other Changes |
| Delete | `DELETE FROM c ID $id` / `WHERE ...` / `ALL` | Records to Delete, Dry Run, Max Affected |

**Example.** Create: Document `{"title":"Dune","year":1965}`, Note `Politics on a desert planet.`, Graph `SET self:Book`.

**Writing by filter is safe by default.** With "Matching Filters" or "All Records", *Dry Run* is on: the output is `{ "dryRun": true, "wouldAffect": 3, "ids": [...] }` and nothing is written. Turn it off and set *Max Affected* to write.

**Output.** *Simplified* gives `{ id, ...document }`; *Selected Fields* returns only the fields you name; *Raw Response* returns the server answer in one item.

**Common errors.**
- `4QL-CYPHER-NO-SELF`: the graph must mention `self`.
- `4QL-VALUE: label Record is reserved`: use another label, such as `self:Item`.
- `4QL-INDEX-UNIQUE`: a unique index already holds that value.
- `REC-VERSION-CONFLICT`: *If Version* no longer matches.
