# Evidence

Every record write adds one leaf to an append-only Merkle log; checkpoints sign the root with ML-DSA-65 (post-quantum). Proofs return a bundle in `evidence` that `4alldb verify bundle.json --key public_key.txt` checks offline. Evidence requires 4allDB 0.4.0 and is on by default (`evidence = "enforce"`).

| Operation | 4QL | Parameters |
|---|---|---|
| Get Status | `EVIDENCE STATUS` | — |
| Create Checkpoint | `EVIDENCE CHECKPOINT` | — |
| Check | `EVIDENCE CHECK [c]` | Collection (optional) |
| Prove Record | `PROVE RECORD FROM c ID $id [WITH PAYLOAD]` | Collection, Record ID, With Payload |
| Prove Absence | `PROVE ABSENCE RECORD FROM c ID $id` | Collection, Record ID |
| Prove Find | `PROVE FIND IN c [WHERE ...] [RETURN ...] LIMIT n [WITH PAYLOAD]` | Collection, Filters, Raw 4QL Condition, Limit, Return Fields, With Payload |

**Output.** One item with the counters, the statement `rows` when present and `evidence` (the bundle or status: `public_key`, `key_id`, `root`, `latest_checkpoint`). `Prove Find` returns the matched rows in `rows` plus one inclusion bundle per row (at most 100).

`Create Checkpoint` and `Check` need the admin role; `Prove Insight` (see [Discovery](discovery.md)) appends a leaf and needs the write role.

**Common errors.** `EVD-DISABLED`: `evidence = "off"` on the server. `EVD-NOT-TOMBSTONED`: the record still exists, so it cannot be proved absent. `EVD-NOT-FOUND`, `EVD-NOT-ENROLLED`, `EVD-SCOPE`, `EVD-PROOF-TOO-LARGE`.
