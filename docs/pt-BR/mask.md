# Mask (Enterprise)

Máscaras são regras que os documentos de uma coleção precisam cumprir.

| Operação | 4QL |
|---|---|
| Create | `CREATE MASK nome ON c (regras)` |
| Get Many / Check | `SHOW MASKS ON c`, `CHECK MASK ON c` |
| Delete | `DROP MASK nome ON c` |

**Exemplo de regras:** `number integer, KEY (number), status string REQUIRED IN ['open', 'paid'], total decimal(12,2) CHECK >= 0`

Uma escrita recusada devolve `MASK-VIOLATION` e nada muda. Veja *Collection > Set Strict Mode*.
