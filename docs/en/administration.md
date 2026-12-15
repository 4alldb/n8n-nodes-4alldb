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

Changing the password of the account used by a credential breaks that credential until you update it.
