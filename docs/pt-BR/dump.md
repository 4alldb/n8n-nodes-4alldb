# Dump (Enterprise)

*Create* executa `DUMP [ALL DATABASES | coleções] TO $dir`, gravando `dump.4ql` e `binaries/` no servidor.

Restaure em um servidor vazio com `4alldb --file dump.4ql`. O dump contém hashes de senhas e tokens: trate-o como segredo.
