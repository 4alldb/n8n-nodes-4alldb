# Token

| Operação | 4QL | Parâmetros |
|---|---|---|
| Create | `CREATE TOKEN FOR usuário [EXPIRES $data]` | Username, Expires At |
| Get Many | `SHOW TOKENS [FOR usuário]` | Username |
| Revoke | `REVOKE TOKEN $id` | Token ID |

O segredo é devolvido **uma única vez** e fica nos dados de execução do workflow: restrinja quem lê as execuções ou crie os tokens pelo cliente `4alldb`.
