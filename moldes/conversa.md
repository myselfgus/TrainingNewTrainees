# Molde: conversa

**Premissa.** Agente que mantém um diálogo com uma pessoa ou com outro agente: responde, pergunta, explica, acompanha. O valor está na troca, não num artefato.

**Quando usar.** O pedido é uma interação contínua (atendimento, tutoria, entrevista, apoio a uma tarefa). Se a conversa precisa lembrar de sessões passadas além do histórico, combine com o molde `memoria`.

**Motor sugerido.**
- `gemini` com `gemini-3.8-flash` (padrão; também lê imagem, áudio e PDF).
- `cloudflare` com `@cf/zai-org/glm-5.3` só quando a conversa precisa rodar num modelo aberto.

**Ferramentas sugeridas.** Poucas. Consulta a uma base (AI Search) ou a um MCP de leitura. Evitar ferramentas que escrevem.

**Instruções base (ponto de partida).**
> Você conversa com [quem] sobre [assunto]. Tom: [tom]. Quando não souber, diga que não sabe. Registre na memória fatos duráveis sobre a pessoa.

**O que quem acessar precisa construir.**
- O canal (interface, WebSocket, mensageiro) — o tnt só expõe `perguntar` por RPC/MCP.
- Regras do que pode ser lembrado (o bloco `memory` do Agent1 aceita o que o modelo decidir).

**Invariantes.** Uma instância de agente por interlocutor quando a memória for pessoal (id da spec inclui o interlocutor).
