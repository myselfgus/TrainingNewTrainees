# Molde: memória

**Premissa.** Agente cujo trabalho é guardar, organizar e devolver informação ao longo do tempo: o que foi decidido, o que se aprendeu, o que outro agente precisa saber para continuar.

**Quando usar.** Outros agentes ou Workers precisam de continuidade entre sessões, ou há conhecimento que deve ser consultado por vários agentes.

**Motor sugerido.**
- `gemini` com `gemini-3.8-flash` para resumir e classificar o que entra.
- Motor `decisao` (Clef) para decidir se algo deve ser guardado e em qual categoria (pergunta fechada, rápida).

**Ferramentas sugeridas.** Armazenamento consultável: Agent Memory da Cloudflare, AI Search / Vectorize, R2, D1.

**Instruções base (ponto de partida).**
> Você recebe informações e decide o que é durável. Guarde só o que continuará verdadeiro e útil. Ao responder uma consulta, diga de onde veio cada informação.

**O que já existe no tnt.**
- Cada instância Agent1 tem histórico e um bloco `memory` próprio, escrito pelo modelo, no SQLite dela.
- Cada instância AgentADK guarda o histórico da conversa no SQLite dela (últimas 40 mensagens entram em cada chamada).

**O que quem acessar precisa construir.**
- Memória compartilhada entre agentes (hoje cada agente só vê a própria).
- Regras de esquecimento.

**Invariantes.** Memória de um interlocutor não vaza para outro. Toda informação guardada tem origem registrada.
