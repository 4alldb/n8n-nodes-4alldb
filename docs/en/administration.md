# Administration

| Operation | 4QL |
|---|---|
| Stats / Slow Statements / Server Help | `STATS`, `SHOW SLOW`, `HELP [topic]` |
| Server Info | `GET /v1/server` |
| Reindex / Compact | `REINDEX [c]`, `COMPACT` |
| Backup | `BACKUP TO $dir` |
| Backup with Separate Binaries (Enterprise) | `BACKUP TO $dir BINARIES TO $other` |
| Export / Import | `EXPORT [collections] TO $dir`, `IMPORT FROM $dir [DRY RUN]` |
| Change Password | `ALTER USER u SET PASSWORD $p` |

**Directories are on the 4allDB server**, not on the n8n machine. *Import* is a dry run by default.

In 4allDB 0.4.0, `Stats` also reports `derive_pending` and `derive_done` and the vector `model` version (`format_version` 3); `Slow Statements` hides passwords (the server journal replaces all values unless `slow_query_literals = true`). For evidence checks use the [Evidence](evidence.md) resource and for derived rules and secrets use [Discovery](discovery.md).

Changing the password of the account used by a credential breaks that credential until you update it.
