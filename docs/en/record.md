# Record

A record has a **Document** (JSON object), a **Note** (text searched by meaning and words), a **Graph** (Cypher that mentions `self`; in 4allDB 0.4 it can be omitted and is generated from the record) and optionally one **file**.

| Operation | 4QL | Main parameters |
|---|---|---|
| Create | `INSERT INTO c DOC $d NOTE $n [GRAPH $g [REQUIRE MATCH] [NO AUTO]] [BINARY STREAM $f]` | Collection, Document, Note, Graph, Attach File, Require Graph Match, Disable Generated Graph, Records per Statement |
| Get | `GET FROM c ID $id` | Collection, Record ID, Output |
| Get Many | `FIND IN scope [WHERE ...] ORDER BY ... SKIP n LIMIT m` | Filters, Raw 4QL Condition, Sort By, Return All / Limit, Other Scope |
| Search | `FIND IN scope WHERE NOTE NEAR $q USING mode ...` | Search Text, Mode, Min Score, Top K, Graph Match, Use Derived Graph, Filters |
| Update | `UPDATE c ID $id ...` or `UPDATE c WHERE ...` | Records to Update, Fields to Set, Fields to Remove, Other Changes |
| Delete | `DELETE FROM c ID $id` / `WHERE ...` / `ALL` | Records to Delete, Dry Run, Max Affected |

**Example.** Create: Document `{"title":"Dune","year":1965}`, Note `Politics on a desert planet.`, Graph `SET self:Book` (or leave Graph empty to store the generated graph; `NO AUTO` turns the generated complement off when a Graph is written).

**Writing by filter is safe by default.** With "Matching Filters" or "All Records", *Dry Run* is on: the output is `{ "dryRun": true, "wouldAffect": 3, "ids": [...] }` and nothing is written. Turn it off and set *Max Affected* to write.

**Output.** *Simplified* gives `{ id, ...document }`; *Selected Fields* returns only the fields you name; *Raw Response* returns the server answer in one item.

**Search (4allDB 0.4.0).** `Hybrid` ranks by `vector + 2 × lexical²`; `Lexical` is best for names and identifiers; `Top K` keeps the best candidates among the records that pass the `AND` conditions. *Use Derived Graph* adds the `HAS_FIELD` links implied by active discovery rules for that query only.

**Common errors.**
- `4QL-CYPHER-NO-SELF`: the graph must mention `self`.
- `4QL-GRAPH-GENERATED`: warning, not an error: the record had no Graph and the generated graph was stored.
- `4QL-GRAPH-REQUIRED`: *Require Graph Match* was on and a `MATCH` found nothing; nothing was stored.
- `4QL-VALUE: label Record is reserved`: use another label, such as `self:Item`.
- `4QL-INDEX-UNIQUE`: a unique index already holds that value.
- `REC-VERSION-CONFLICT`: *If Version* no longer matches.
