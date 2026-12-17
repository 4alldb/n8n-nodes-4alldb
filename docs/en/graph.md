# Graph

| Operation | 4QL | Parameters |
|---|---|---|
| Query | `CYPHER $q [WITH DERIVED]` | Cypher, Use Derived Graph |
| Write | `GRAPH WRITE $q [EXPECT n] [FORCE]` | Cypher, Expected Changes, Force |

**Examples.**
- Query: `MATCH (b:Book)-[:WRITTEN_BY]->(a:Author) RETURN a.name, count(b)`
- Write: `MATCH (a:Author {name: 'Frank Herbert'}) SET a.born = 1920`, Expected Changes `1`, Force on.

*Write* without *Expected Changes* is a dry run. Nodes owned by a record need *Force* (admin role); the record's own `self` node cannot be changed here — use *Record > Update*. Generated relations (`REFERS_TO`, `LINKS_TO`, `IN_LANGUAGE`, `HAS_<FIELD>`) are protected from *Write* (`GRF-FORBIDDEN`); use *Discovery > Regenerate Graph* to recompute them. *Use Derived Graph* adds the derived `HAS_<FIELD>` links for one query.

The Cypher text is part of the statement: never build it from untrusted data.
