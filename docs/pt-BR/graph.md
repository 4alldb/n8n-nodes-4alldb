# Graph (grafo)

| Operação | 4QL | Parâmetros |
|---|---|---|
| Query | `CYPHER $q [WITH DERIVED]` | Cypher, Use Derived Graph |
| Write | `GRAPH WRITE $q [EXPECT n] [FORCE]` | Cypher, Expected Changes, Force |

**Exemplos.**
- Query: `MATCH (b:Book)-[:WRITTEN_BY]->(a:Author) RETURN a.name, count(b)`
- Write: `MATCH (a:Author {name: 'Frank Herbert'}) SET a.born = 1920`, Expected Changes `1`, Force ligado.

*Write* sem *Expected Changes* só simula. Nós que pertencem a um registro exigem *Force* (papel admin); o nó `self` do próprio registro não pode ser alterado aqui — use *Record > Update*. Relações geradas (`REFERS_TO`, `LINKS_TO`, `IN_LANGUAGE`, `HAS_<FIELD>`) são protegidas de *Write* (`GRF-FORBIDDEN`); use *Discovery > Regenerate Graph* para recalculá-las. *Use Derived Graph* acrescenta os vínculos derivados `HAS_<FIELD>` em uma consulta.

O texto Cypher faz parte do comando: nunca o monte a partir de dados não confiáveis.
