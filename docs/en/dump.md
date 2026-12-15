# Dump (Enterprise)

*Create* runs `DUMP [ALL DATABASES | collections] TO $dir`, writing `dump.4ql` and `binaries/` on the server.

Restore into an empty server with `4alldb --file dump.4ql`. The dump holds password and token hashes: treat it as a secret.
