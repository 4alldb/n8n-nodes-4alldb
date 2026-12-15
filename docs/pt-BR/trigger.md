# 4allDB Trigger

Consulta uma coleção periodicamente e inicia o workflow para registros **criados**, **atualizados** ou ambos, com filtros opcionais.

- A primeira ativação não relata nada: só guarda o ponto atual da coleção.
- *Fetch Test Event* devolve o registro mais recente sem mover a marca.
- Exclusões não são detectadas.
- Cada consulta varre a coleção (o horário de atualização não pode ser indexado): escolha um intervalo compatível com o tamanho dela (o mínimo do n8n é um minuto).
