# Guia de uso do tnt

O tnt é a fábrica de agentes da conta. Ele guarda **moldes** (categorias de agente, em texto), **specs** de agentes (dados), as **instâncias** que executam cada spec e as **associações** entre Workers e agentes.

## Para que serve

Os agentes do tnt são agentes de produção: fazem parte de um Worker em produção e atendem quem usa esse Worker (a pessoa ou o sistema consumidor). Não são agentes de desenvolvimento: construir, revisar, testar, pesquisar e otimizar código são os subagentes que todo projeto do WDW já recebe quando é criado (builder, reviewer, tester, researcher, optimizer).

Um agente do tnt é de todos: cada Worker que precisa de um agente de IA em produção usa um agente do tnt em vez de construir o próprio. O mesmo agente pode ser associado a vários Workers. Assim todo agente segue a mesma spec, os mesmos motores, as mesmas ferramentas (web e navegador) e fica num lugar só.

## Dar um agente a um Worker

1. `tnt_orientar` com o que o agente deve fazer em produção e para qual Worker. O Clef confere se é um agente de produção (`producao`); um pedido de agente de desenvolvimento (revisar, testar, escrever código do projeto) volta com `decidido: false` e a indicação dos subagentes do WDW. Se já existe um agente que serve, ele aparece em `reusar` (probabilidade do Clef ≥ 0.6). Senão, vêm o molde, o motor, um rascunho de spec e as pendências. `decidido: true` só quando molde, motor e clareza do pedido passam dos limiares.
2. Reusar: `tnt_associar_worker` com `worker` e `agente`. Criar: `tnt_ler_molde` no molde sugerido e `tnt_salvar_agente` com a spec e `workers: ["<nome-do-worker>"]`.
3. `tnt_integracao_worker` com `worker` e `agente`: devolve o binding para o `wrangler.jsonc` do Worker (com `props.quem`), os tipos e a chamada em TypeScript.
4. No Worker: aplicar o binding, chamar `env.TNT.usarAgente(...)`, rodar typecheck, testes e deploy.

Para testar um agente pelo MCP: `tnt_usar_agente`.

Outras ferramentas: `tnt_listar_moldes`, `tnt_listar_agentes` (com os Workers de cada agente), `tnt_obter_agente`, `tnt_inspecionar_agente` (spec + o que a instância tem de fato), `tnt_remover_agente`, `tnt_desassociar_worker`, `tnt_listar_associacoes`, `tnt_guia` (este texto).

## A spec

| Campo | Regra |
| --- | --- |
| `id` | minúsculas, dígitos e hífen, 2 a 48 caracteres. Salvar com um id existente atualiza o agente. |
| `categoria` | id de um molde: `construcao`, `conversa`, `orquestracao`, `memoria`, `decisao` |
| `descricao` | para que serve. É o que outros agentes leem para escolher este. |
| `motor` | `gemini`, `adk`, `cloudflare` ou `decisao`. Para trocar o motor de um agente, remova e crie de novo. |
| `modelo` | depende do motor (abaixo). Se vazio, usa o padrão do motor. |
| `instrucoes` | texto fixo do agente. No motor `decisao`, é o contexto que acompanha o texto avaliado. |
| `mcp` | opcional. Lista `{ nome, url }` de servidores MCP (url `https://`). As ferramentas deles entram no agente. Ao salvar, a instância fica com exatamente estes servidores (os que saíram da spec são desconectados). |
| `skillsPrefix` | opcional. Pasta no bucket R2 `tnt-skills` com as skills do agente (uma subpasta por skill, com `SKILL.md`). |
| `perguntas` | só no motor `decisao`. `{ nome: { type, instructions, criteria? } }`, até 64. `noul` = sim/não; `choice` com `criteria` = `{ opcao: descrição }` (a opção `outro` é acrescentada sempre); `score` com `criteria` = lista de níveis. |
| `limiar` | só no motor `decisao`. Confiança mínima de 0 a 1 (padrão 0.5). |

## Motores e modelos

Todo modelo passa pelo AI Gateway `voither`. O Gemini roda no Vertex AI (projeto `gen-lang-client-0826796855`, local `global`) com a credencial BYOK do provedor google-vertex-ai guardada no gateway. Nenhuma chave fica no código.

| Motor | Classe | `modelo` | Padrão |
| --- | --- | --- | --- |
| `gemini` | Agent1 (Think) | `gemini-...` (ex.: `gemini-3.8-flash`, `gemini-4-argon`) | `gemini-3.8-flash` |
| `adk` | AgentADK (Google ADK) | `gemini-...` | `gemini-3.8-flash` |
| `cloudflare` | Agent1 (Think) | modelo de texto do Workers AI `@cf/...` | `@cf/zai-org/glm-5.3` |
| `decisao` | AgentDecisao | `@cf/cloudflare/clef` ou `@cf/cloudflare/clef-flash` | `@cf/cloudflare/clef` |

`gemini` é o motor padrão para agentes de texto.

## Ferramentas que todo agente de texto tem

Motores `gemini`, `adk` e `cloudflare`, além dos MCP da spec:

| Ferramenta | O que faz |
| --- | --- |
| `web_buscar` | Busca na web com Google Search (grounding do Gemini no Vertex AI). Devolve o resumo do que as páginas dizem, as fontes (título e URL) e as consultas feitas. |
| `web_ler` | Lê uma URL como Markdown, JSON ou texto, em janelas (continua com `offset`). |
| `pesquisa_profunda` | Pesquisa ampla com Gemini 4 Argon, Google Search e leitura das páginas: várias buscas, comparação de fontes e relatório com as fontes (1 a 3 minutos, por streaming). |
| `browser_execute` | Navegador próprio do agente (Browser Run, Chromium). O modelo escreve código contra o Chrome DevTools Protocol (`cdp.send`, `cdp.attachToTarget`, `cdp.spec`). A sessão é persistente: abas, cookies e logins ficam entre chamadas. |
| `browser_markdown`, `browser_extract`, `browser_links`, `browser_scrape` | Leituras rápidas de uma página renderizada pelo navegador, sem sessão. |

Regras fixas que todo agente de texto recebe antes das instruções da spec: usar as ferramentas de web para fatos atuais, dizer a URL de onde veio a informação, responder só com o que as ferramentas devolveram e sempre terminar com texto.

## Memória e histórico

- `gemini` e `cloudflare` (Agent1): histórico da conversa e um bloco de memória que o modelo escreve, no SQLite do agente.
- `adk`: histórico da conversa no SQLite do agente (últimas 40 mensagens entram em cada chamada).
- `decisao`: sem histórico; cada chamada avalia só o texto recebido.

## Resposta do motor `decisao`

`texto` é um JSON:

```json
{ "limiar": 0.5, "decidido": true, "abaixo_do_limiar": [],
  "decisoes": { "rota": { "decisao": "a", "confianca": 0.91, "bruto": { "choice": "a", "probabilities": { "a": 0.95, "b": 0.03, "outro": 0.02 } } } } }
```

`decisao` é a opção escolhida (`choice`), `true`/`false` (`noul`, sim quando a probabilidade é 0.5 ou mais) ou o nível (`score`). Uma pergunta fica em `abaixo_do_limiar` quando a confiança é menor que o limiar ou a escolha é `outro`; nesse caso a decisão deve voltar para uma pessoa ou para um agente de texto.

## Associação Worker ↔ agente

- Um Worker só usa por RPC os agentes associados a ele. O nome do Worker é o `props.quem` do binding dele (o argumento `quem` é ignorado quando há `props.quem`).
- Quem usa pelo MCP é o operador: usa qualquer agente e associa Workers.
- Workers listados na variável `OPERADORES` do tnt (hoje: `wdw`) também agem como operador pelo RPC: criam agentes para outros Workers e os associam. É assim que o WDW/DWD cria o agente de um Worker.
- Um Worker que não é operador e cria um agente por RPC fica associado a ele.

## Usar o tnt de outro Worker (RPC)

No `wrangler.jsonc` do Worker (o mesmo que `tnt_integracao_worker` devolve):

```jsonc
"services": [{ "binding": "TNT", "service": "tnt", "entrypoint": "TntRpc", "props": { "quem": "nome-do-worker" } }]
```

No código:

```ts
const r = await env.TNT.usarAgente("nome-do-worker", "id-do-agente", "texto");
// r = { status: "ok", texto } | { status: "negado" | "nao_encontrado" | "erro", erro }
```

Métodos do `TntRpc`:
- todos: `orientar(pedido)`, `listarMoldes()`, `lerMolde(id)`, `listarAgentes()`, `obterAgente(id)`, `agentesDoWorker(quem)`, `usarAgente(quem, id, texto)`, `integracaoWorker(worker, agente)`, `salvarAgente(quem, spec, workers?)`;
- só operador: `associarWorker(quem, worker, agente)`, `desassociarWorker(quem, worker, agente)`; `workers` em `salvarAgente`.

## Respostas de `tnt_usar_agente`

- `{ status: "ok", texto }`: sempre com texto. Se o modelo termina o turno sem texto, o tnt pede a resposta final uma vez; se ainda vier vazio, volta `erro`.
- `{ status: "nao_encontrado" }`: o agente não existe.
- `{ status: "negado" }`: o Worker não está associado ao agente (só por RPC). A mensagem diz como associar.
- `{ status: "erro", erro }`: falha do modelo, do gateway, do fornecedor ou da spec.
