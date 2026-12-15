# Index

Indexes speed up equality and range filters on a document field.

| Operation | 4QL | Parameters |
|---|---|---|
| Create | `CREATE [UNIQUE] INDEX [name] ON c (field)` | Collection, Field, Index Name, Unique |
| Get Many | `SHOW INDEXES ON c` | Collection |
| Rebuild | `REBUILD INDEX name ON c` | Collection, Index |
| Delete | `DROP INDEX name ON c` | Collection, Index |

**Example.** Field `author.name` creates `ix_author_name`. Reserved fields (`_updated`, ...) cannot be indexed.
