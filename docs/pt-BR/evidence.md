# Evidence (evidências)

Toda gravação de registro acrescenta uma folha a um log Merkle só de acréscimo; checkpoints assinam a raiz com ML-DSA-65 (pós-quântico). As provas devolvem um pacote em `evidence` que `4alldb verify bundle.json --key public_key.txt` confere offline. Evidências exigem 4allDB 0.4.0 e vêm ligadas por padrão (`evidence = "enforce"`).

| Operação | 4QL | Parâmetros |
|---|---|---|
| Get Status | `EVIDENCE STATUS` | — |
| Create Checkpoint | `EVIDENCE CHECKPOINT` | — |
| Check | `EVIDENCE CHECK [c]` | Collection (opcional) |
| Prove Record | `PROVE RECORD FROM c ID $id [WITH PAYLOAD]` | Collection, Record ID, With Payload |
| Prove Absence | `PROVE ABSENCE RECORD FROM c ID $id` | Collection, Record ID |
| Prove Find | `PROVE FIND IN c [WHERE ...] [RETURN ...] LIMIT n [WITH PAYLOAD]` | Collection, Filters, Raw 4QL Condition, Limit, Return Fields, With Payload |

**Saída.** Um item com os contadores, as `rows` do comando quando houver e `evidence` (o pacote ou o status: `public_key`, `key_id`, `root`, `latest_checkpoint`). `Prove Find` devolve os registros em `rows` e um pacote de inclusão por linha (no máximo 100).

`Create Checkpoint` e `Check` exigem o papel admin; `Prove Insight` (veja [Discovery](discovery.md)) acrescenta uma folha e exige o papel write.

**Erros comuns.** `EVD-DISABLED`: `evidence = "off"` no servidor. `EVD-NOT-TOMBSTONED`: o registro ainda existe, então não pode ser provado ausente. `EVD-NOT-FOUND`, `EVD-NOT-ENROLLED`, `EVD-SCOPE`, `EVD-PROOF-TOO-LARGE`.
