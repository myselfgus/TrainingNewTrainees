# Molde: orquestração

**Premissa.** Agente que recebe uma tarefa grande, divide em partes, entrega cada parte a outro agente e junta os resultados. Ele decide *quem* faz *o quê* e *em que ordem*.

**Quando usar.** A tarefa tem etapas com naturezas diferentes (pesquisar, construir, revisar) que cabem em agentes diferentes do catálogo.

**Motor sugerido.**
- `gemini` com `gemini-4-argon` (planejamento).
- `adk`: o Google ADK traz agentes de fluxo (sequencial, paralelo, laço) e grafos de workflow prontos.
- Para a decisão de roteamento (qual agente recebe cada parte), um agente de motor `decisao` (Clef) é mais barato e rápido que um LLM.

**Ferramentas sugeridas.** As próprias ferramentas do tnt: `tnt_listar_agentes` e `tnt_usar_agente` (via MCP do tnt na spec do orquestrador).

**Instruções base (ponto de partida).**
> Você recebe uma tarefa e a divide em etapas. Para cada etapa, escolha um agente do catálogo pela descrição dele, chame-o e confira o resultado antes de seguir. Ao final, junte os resultados e diga qual agente fez cada parte.

**O que quem acessar precisa construir.**
- Hoje não existe orquestração pronta no tnt. Caminhos: (a) um agente Agent1 cujas ferramentas incluem o MCP do próprio tnt; (b) um motor novo baseado em sub-agentes (`subAgent`) ou em Cloudflare Workflows para etapas longas; (c) um agente `adk` com workflow do ADK.
- Limite de etapas e de custo por tarefa.

**Invariantes.** O orquestrador não executa a etapa ele mesmo quando existe agente para ela. Toda delegação fica registrada.
