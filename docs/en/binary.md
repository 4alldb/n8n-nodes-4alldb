# Binary

Files are stored inside records and streamed both ways.

| Operation | 4QL | Parameters |
|---|---|---|
| Set | `UPDATE c ID $id BINARY STREAM $f` | Collection, Record ID, Input Binary Field, Compression |
| Download | `FETCH BINARY FROM c ID $id [RANGE a..b]` | Put Output File in Field, Only a Byte Range |
| Remove | `UPDATE c ID $id REMOVE BINARY` | Collection, Record ID |

To create a record together with its file use *Record > Create* with *Attach File*.

The server accepts files up to `http_max_upload_bytes` (default 1 GiB). On n8n, set `N8N_DEFAULT_BINARY_DATA_MODE=filesystem` so large files are not held in memory.

**Common errors.** `BIN-NONE`: the record has no file. `BIN-RANGE`: invalid byte range.
