# Administration (administração)

| Operação | 4QL |
|---|---|
| Stats / Slow Statements / Server Help | `STATS`, `SHOW SLOW`, `HELP [tópico]` |
| Server Info | `GET /v1/server` |
| Reindex / Compact | `REINDEX [c]`, `COMPACT` |
| Backup | `BACKUP TO $dir` |
| Backup with Separate Binaries (Enterprise) | `BACKUP TO $dir BINARIES TO $outro` |
| Export / Import | `EXPORT [coleções] TO $dir`, `IMPORT FROM $dir [DRY RUN]` |
| Change Password | `ALTER USER u SET PASSWORD $p` |

**Os diretórios são do servidor 4allDB**, não da máquina do n8n. *Import* só simula por padrão.

Trocar a senha da conta usada por uma credencial invalida a credencial até você atualizá-la.
