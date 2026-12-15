# Collection

| Operation | 4QL | Parameters |
|---|---|---|
| Create | `CREATE COLLECTION [IF NOT EXISTS] c COMPRESSION level` | Name, Compression, Ignore if It Exists |
| Get | `DESCRIBE c` | Collection |
| Get Many | `SHOW COLLECTIONS` | — |
| Set Compression | `ALTER COLLECTION c SET COMPRESSION level` | Collection, Compression |
| Set Strict Mode (Enterprise) | `ALTER COLLECTION c SET [NOT] STRICT` | Collection, Strict |
| Delete | `DROP COLLECTION c` | Collection, Type the Name to Confirm |

Deleting a collection removes all its records and cannot be undone.

**Common errors.** `4QL-COLL-EXISTS`, `4QL-COLL-NOT-FOUND`, `4QL-COLL-NAME` (letters, digits and `_`, up to 64).
