# 4allDB Trigger

Polls one collection and starts the workflow for records **created**, **updated**, or both, with optional filters.

- The first activation reports nothing: it only remembers where the collection stands.
- *Fetch Test Event* returns the most recent record without moving the mark.
- Deletions are not detected.
- Each poll scans the collection (update times cannot be indexed): choose an interval that fits its size (n8n's minimum is one minute).
