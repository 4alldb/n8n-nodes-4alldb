# Discovery

Discovery reads what a collection says about itself and reports statistics only: no model, no network, nothing written to records or the evidence log. It requires 4allDB 0.4.0 and `derive` is `suggest` by default (`auto` lets active rules write generated-graph entities; `off` refuses with `DRV-DISABLED`).

| Operation | 4QL | Parameters |
|---|---|---|
| Discover | `DISCOVER [ON c] [KIND kind] [TOP n]` | Collection (optional), Kind, Top |
| Related To | `RELATED TO c ID $id [TOP n]` | Collection, Record ID, Top |
| Prove Insight | `PROVE INSIGHT $id ON c` | Collection, Insight ID |
| Show Graph Rules | `SHOW GRAPH RULES [ON c]` | Collection (optional) |
| Derive Status | `DERIVE STATUS` | — |
| Derive Rebuild | `DERIVE REBUILD [c]` | Collection (optional) |
| Pin Graph Rule | `PIN GRAPH RULE path ON c` | Collection, Rule Path |
| Drop Graph Rule | `DROP GRAPH RULE path ON c` | Collection, Rule Path |
| Regenerate Graph | `REGENERATE GRAPH [ON c]` | Collection (optional) |
| Mark Secret | `MARK SECRET c (path)` | Collection, Field Path |
| Unmark Secret | `UNMARK SECRET c (path)` | Collection, Field Path |
| Show Secrets | `SHOW SECRETS [ON c]` | Collection (optional) |

**Kinds.** `entity`, `property`, `identifier`, `date`, `reference`, `text`, `dependency`, `cooccurrence`, `anomaly`, `burst`, `community`, `hotspot`, `link`, `bridge`, `topic`, `affinity`, `duplicate`.

**Notes.**
- `Prove Insight` commits a row id returned by `Discover` (or a rule path from `Show Graph Rules`) and returns an `L2d` bundle in `evidence`.
- `Mark Secret` and `Unmark Secret` take a field path without `DOC.` (for example `author.token`). A field named or valued like a credential is closed automatically; `Show Secrets` never returns values.
- `Derive Rebuild`, `Pin Graph Rule`, `Drop Graph Rule` and `Regenerate Graph` need the admin role. Rules become `active` only in collections with at least 30 records; smaller ones are `candidate` with warning `DRV-SAMPLE-SMALL`.
- `Record > Search` with a Graph Match and `Graph > Query` can add `WITH DERIVED` to see the derived links for one query (see [Record](record.md) and [Graph](graph.md)).
