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

No 4allDB 0.4.0, `Stats` também informa `derive_pending` e `derive_done` e a versão do `model` de vetores (`format_version` 3); `Slow Statements` esconde senhas (o journal do servidor troca todos os valores por `?`, a menos que `slow_query_literals = true`). Para checagens de evidência use o recurso [Evidence](evidence.md) e para regras derivadas e segredos use [Discovery](discovery.md).

Trocar a senha da conta usada por uma credencial invalida a credencial até você atualizá-la.
