# Graph

| Operation | 4QL | Parameters |
|---|---|---|
| Query | `CYPHER $q` | Cypher |
| Write | `GRAPH WRITE $q [EXPECT n] [FORCE]` | Cypher, Expected Changes, Force |

**Examples.**
- Query: `MATCH (b:Book)-[:WRITTEN_BY]->(a:Author) RETURN a.name, count(b)`
- Write: `MATCH (a:Author {name: 'Frank Herbert'}) SET a.born = 1920`, Expected Changes `1`, Force on.

*Write* without *Expected Changes* is a dry run. Nodes owned by a record need *Force* (admin role); the record's own `self` node cannot be changed here — use *Record > Update*.

The Cypher text is part of the statement: never build it from untrusted data.
