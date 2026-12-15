# User (Enterprise)

| Operation | 4QL |
|---|---|
| Create | `CREATE USER u PASSWORD $p ROLE role` |
| Set Role | `ALTER USER u SET ROLE role` |
| Delete / Get Many | `DROP USER u`, `SHOW USERS` |
| Grant / Revoke | `GRANT role ON DATABASE d TO u`, `REVOKE ON DATABASE d FROM u` |

Roles: `read`, `write`, `admin`. Change a password with *Administration > Change Password*.

For AI agents and public workflows create a `read` user and use its token.
