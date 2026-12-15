# Index (índice)

Índices aceleram filtros de igualdade e de intervalo sobre um campo do documento.

| Operação | 4QL | Parâmetros |
|---|---|---|
| Create | `CREATE [UNIQUE] INDEX [nome] ON c (campo)` | Collection, Field, Index Name, Unique |
| Get Many | `SHOW INDEXES ON c` | Collection |
| Rebuild | `REBUILD INDEX nome ON c` | Collection, Index |
| Delete | `DROP INDEX nome ON c` | Collection, Index |

**Exemplo.** O campo `author.name` cria `ix_author_name`. Campos reservados (`_updated`, ...) não podem ser indexados.
