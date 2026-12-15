# Collection (coleção)

| Operação | 4QL | Parâmetros |
|---|---|---|
| Create | `CREATE COLLECTION [IF NOT EXISTS] c COMPRESSION nível` | Name, Compression, Ignore if It Exists |
| Get | `DESCRIBE c` | Collection |
| Get Many | `SHOW COLLECTIONS` | — |
| Set Compression | `ALTER COLLECTION c SET COMPRESSION nível` | Collection, Compression |
| Set Strict Mode (Enterprise) | `ALTER COLLECTION c SET [NOT] STRICT` | Collection, Strict |
| Delete | `DROP COLLECTION c` | Collection, Type the Name to Confirm |

Excluir uma coleção apaga todos os registros e não pode ser desfeito.

**Erros comuns.** `4QL-COLL-EXISTS`, `4QL-COLL-NOT-FOUND`, `4QL-COLL-NAME` (letras, dígitos e `_`, até 64).
