# Binary (arquivo)

Arquivos ficam dentro dos registros e trafegam em stream nos dois sentidos.

| Operação | 4QL | Parâmetros |
|---|---|---|
| Set | `UPDATE c ID $id BINARY STREAM $f` | Collection, Record ID, Input Binary Field, Compression |
| Download | `FETCH BINARY FROM c ID $id [RANGE a..b]` | Put Output File in Field, Only a Byte Range |
| Remove | `UPDATE c ID $id REMOVE BINARY` | Collection, Record ID |

Para criar o registro já com o arquivo use *Record > Create* com *Attach File*.

O servidor aceita arquivos até `http_max_upload_bytes` (padrão 1 GiB). No n8n, defina `N8N_DEFAULT_BINARY_DATA_MODE=filesystem` para não manter arquivos grandes em memória.

**Erros comuns.** `BIN-NONE`: o registro não tem arquivo. `BIN-RANGE`: intervalo de bytes inválido.
