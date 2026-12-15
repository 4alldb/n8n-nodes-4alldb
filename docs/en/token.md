# Token

| Operation | 4QL | Parameters |
|---|---|---|
| Create | `CREATE TOKEN FOR user [EXPIRES $date]` | Username, Expires At |
| Get Many | `SHOW TOKENS [FOR user]` | Username |
| Revoke | `REVOKE TOKEN $id` | Token ID |

The secret is returned **once** and stays in the execution data of the workflow: restrict who can read executions, or create tokens with the `4alldb` client instead.
