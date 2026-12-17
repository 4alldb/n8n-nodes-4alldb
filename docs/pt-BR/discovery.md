# Discovery (descoberta)

Discovery lê o que a coleção diz sobre si mesma e reporta apenas estatísticas: sem modelo, sem rede, nada gravado nos registros nem no log de evidências. Exige 4allDB 0.4.0 e `derive` vem como `suggest` (`auto` deixa regras ativas gravarem entidades no grafo gerado; `off` recusa com `DRV-DISABLED`).

| Operação | 4QL | Parâmetros |
|---|---|---|
| Discover | `DISCOVER [ON c] [KIND kind] [TOP n]` | Collection (opcional), Kind, Top |
| Related To | `RELATED TO c ID $id [TOP n]` | Collection, Record ID, Top |
| Prove Insight | `PROVE INSIGHT $id ON c` | Collection, Insight ID |
| Show Graph Rules | `SHOW GRAPH RULES [ON c]` | Collection (opcional) |
| Derive Status | `DERIVE STATUS` | — |
| Derive Rebuild | `DERIVE REBUILD [c]` | Collection (opcional) |
| Pin Graph Rule | `PIN GRAPH RULE path ON c` | Collection, Rule Path |
| Drop Graph Rule | `DROP GRAPH RULE path ON c` | Collection, Rule Path |
| Regenerate Graph | `REGENERATE GRAPH [ON c]` | Collection (opcional) |
| Mark Secret | `MARK SECRET c (path)` | Collection, Field Path |
| Unmark Secret | `UNMARK SECRET c (path)` | Collection, Field Path |
| Show Secrets | `SHOW SECRETS [ON c]` | Collection (opcional) |

**Kinds.** `entity`, `property`, `identifier`, `date`, `reference`, `text`, `dependency`, `cooccurrence`, `anomaly`, `burst`, `community`, `hotspot`, `link`, `bridge`, `topic`, `affinity`, `duplicate`.

**Observações.**
- `Prove Insight` grava o id de uma linha devolvida por `Discover` (ou um caminho de regra de `Show Graph Rules`) e devolve um pacote `L2d` em `evidence`.
- `Mark Secret` e `Unmark Secret` usam um caminho sem `DOC.` (por exemplo `author.token`). Um campo com nome ou valor parecido com credencial já é fechado automaticamente; `Show Secrets` nunca devolve valores.
- `Derive Rebuild`, `Pin Graph Rule`, `Drop Graph Rule` e `Regenerate Graph` exigem o papel admin. As regras só ficam `active` em coleções com pelo menos 30 registros; as menores ficam `candidate` com o aviso `DRV-SAMPLE-SMALL`.
- `Record > Search` com Graph Match e `Graph > Query` podem acrescentar `WITH DERIVED` para ver os vínculos derivados em uma consulta (veja [Record](record.md) e [Graph](graph.md)).
