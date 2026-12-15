# Query (4QL livre)

*Execute 4QL* roda qualquer comando, inclusive `EXPLAIN` e escritas em várias coleções.

- **Statement:** `FIND IN books WHERE DOC.year > $year`
- **Parameters:** `{"year": 1965}`
- **Output:** um item por linha, ou a resposta crua.

Envie sempre os valores como `$parâmetros`. `SET` e `USE` são recusados porque cada requisição é independente.

`UPDATE`/`DELETE` em **uma** coleção gravam na hora; em várias coleções só simulam até você acrescentar `EXPECT n`.
