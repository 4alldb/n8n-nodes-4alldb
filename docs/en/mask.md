# Mask (Enterprise)

Masks are rules the documents of a collection must follow.

| Operation | 4QL |
|---|---|
| Create | `CREATE MASK name ON c (rules)` |
| Get Many / Check | `SHOW MASKS ON c`, `CHECK MASK ON c` |
| Delete | `DROP MASK name ON c` |

**Rules example:** `number integer, KEY (number), status string REQUIRED IN ['open', 'paid'], total decimal(12,2) CHECK >= 0`

A refused write returns `MASK-VIOLATION` and nothing changes. See *Collection > Set Strict Mode*.
