# User (Enterprise)

| Operação | 4QL |
|---|---|
| Create | `CREATE USER u PASSWORD $p ROLE papel` |
| Set Role | `ALTER USER u SET ROLE papel` |
| Delete / Get Many | `DROP USER u`, `SHOW USERS` |
| Grant / Revoke | `GRANT papel ON DATABASE d TO u`, `REVOKE ON DATABASE d FROM u` |

Papéis: `read`, `write`, `admin`. Para trocar senha use *Administration > Change Password*.

Para agentes de IA e workflows expostos, crie um usuário `read` e use o token dele.
