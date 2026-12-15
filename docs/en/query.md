# Query

*Execute 4QL* runs any statement, including `EXPLAIN` and mass writes over several collections.

- **Statement:** `FIND IN books WHERE DOC.year > $year`
- **Parameters:** `{"year": 1965}`
- **Output:** one item per row, or the raw response.

Always send values as `$parameters`. `SET` and `USE` are refused because each request is independent.

`UPDATE`/`DELETE` on **one** collection write immediately; on several collections they are a dry run until you add `EXPECT n`.
