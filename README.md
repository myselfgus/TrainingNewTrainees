<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/marca/voither-fina-escuro.svg">
    <img src="docs/marca/voither-fina.svg" alt="Voither" width="240">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/marca/modulos-escuro.svg">
    <img src="docs/marca/modulos.svg" alt="Módulos da Voither: Praticien, Utente, Kalender, Ambiance, Sema, Apotheca, Ward e Polypress" width="420">
  </picture>
</p>

<h1 align="center">TNT · Training New Trainees</h1>

<p align="center">
  <img alt="Em produção" src="https://img.shields.io/badge/status-em%20produ%C3%A7%C3%A3o-3f3f46?style=flat-square">
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers%20%C2%B7%20Agents%20SDK%20%C2%B7%20Think-27272a?style=flat-square">
  <img alt="Motores" src="https://img.shields.io/badge/motores-Gemini%20%C2%B7%20ADK%20%C2%B7%20Workers%20AI%20%C2%B7%20decis%C3%A3o-3f3f46?style=flat-square">
  <img alt="Acesso" src="https://img.shields.io/badge/acesso-MCP%20%C2%B7%20RPC-27272a?style=flat-square">
</p>

---

O **TNT** é a **fábrica de agentes** da plataforma. Quando um Worker precisa de um agente de IA em produção, ele não constrói o seu: o agente é criado aqui, e o Worker é **associado** a ele. Um mesmo agente pode servir vários Workers.

O que motiva isso é evitar que cada Worker reinvente a mesma coisa de um jeito ligeiramente diferente: como chamar o modelo, como guardar a conversa, que ferramentas de web dar ao agente, como limitar quem pode usar. No TNT essas decisões são tomadas uma vez.

Três ideias organizam o código:

1. **Um agente é dado, não código.** Criar um agente é gravar uma especificação: instruções, motor, modelo e ferramentas. Só se escreve código novo quando é preciso um **motor** novo.
2. **A fábrica é dona das instâncias.** Cada especificação tem uma instância que a executa, criada como subagente da fábrica. Gravar a especificação e configurar a instância acontecem juntos, ou nenhum dos dois acontece.
3. **Orientar com probabilidade, não com palpite.** Antes de criar, um orientador classifica o pedido com um modelo de decisão. Quando a confiança fica abaixo do limiar, o resultado é uma **pendência** a resolver, e não uma sugestão dada como certa.

O TNT cuida de agentes de **produção**, que atendem quem usa um Worker. Agentes que ajudam a desenvolver código (construir, revisar, testar) são outra coisa e ficam no [WorkerDevelopWorker](https://github.com/myselfgus/WorkerDevelopWorker).

## Sumário

- [Na Voither](#na-voither)
- [Arquitetura](#arquitetura)
- [Como um Worker ganha um agente](#como-um-worker-ganha-um-agente)
- [A especificação](#a-especificação)
- [Moldes](#moldes)
- [O orientador](#o-orientador)
- [Salvar um agente](#salvar-um-agente)
- [Motores](#motores)
- [O turno durável](#o-turno-durável)
- [O motor de decisão](#o-motor-de-decisão)
- [Ferramentas de todo agente de texto](#ferramentas-de-todo-agente-de-texto)
- [Memória e histórico](#memória-e-histórico)
- [Associação e controle de uso](#associação-e-controle-de-uso)
- [Modelos e gateway](#modelos-e-gateway)
- [Pontos de acesso](#pontos-de-acesso)
- [Segurança](#segurança)
- [Recursos e dados](#recursos-e-dados)
- [Tecnologia](#tecnologia)
- [Comandos](#comandos)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Testes](#testes)
- [Sobre esta cópia pública](#sobre-esta-cópia-pública)
- [Autoria](#autoria)

## Na Voither

A **Voither** é a plataforma. Cada módulo dela tem um nome, um ícone e uma cor. Este repositório (Worker `tnt`) é infraestrutura comum aos módulos.

| | Módulo | Papel | Cor | Código público |
|---|---|---|---|---|
| <img src="docs/marca/praticien.svg" alt="" height="22"> | Voither Praticien | médico | esmeralda `#00764F` | [StagePraticien](https://github.com/myselfgus/StagePraticien) |
| <img src="docs/marca/utente.svg" alt="" height="22"> | Voither Utente | paciente | safira `#3A58C3` | [WorkerPatientAgent](https://github.com/myselfgus/WorkerPatientAgent) |
| <img src="docs/marca/kalender.svg" alt="" height="22"> | Voither Kalender | agenda | água-marinha `#008399` | [StageSchedular](https://github.com/myselfgus/StageSchedular) |
| <img src="docs/marca/ambiance.svg" alt="" height="22"> | Voither Ambiance | consulta | rubi `#AF283D` | [StageAmbiance](https://github.com/myselfgus/StageAmbiance), [WorkerScribeMeetings](https://github.com/myselfgus/WorkerScribeMeetings) |
| <img src="docs/marca/sema.svg" alt="" height="22"> | Voither Sema | linguagem | ametista `#7945AB` | [StageSemiolex](https://github.com/myselfgus/StageSemiolex) |
| <img src="docs/marca/apotheca.svg" alt="" height="22"> | Voither Apotheca | prescrição | topázio `#AB7306` | [apotheca](https://github.com/myselfgus/apotheca) |
| <img src="docs/marca/ward.svg" alt="" height="22"> | Voither Ward | gestão | cornalina `#B64E10` | — |
| <img src="docs/marca/polypress.svg" alt="" height="22"> | Voither Polypress | mídia | turmalina `#A8347F` | [WorkerMultimodalMedia](https://github.com/myselfgus/WorkerMultimodalMedia) |

Infraestrutura comum aos módulos: [WorkerDevelopWorker](https://github.com/myselfgus/WorkerDevelopWorker), [UsersAccessEntrance](https://github.com/myselfgus/UsersAccessEntrance), [TrainingNewTrainees](https://github.com/myselfgus/TrainingNewTrainees), [LinguisticClinicalCorpus](https://github.com/myselfgus/LinguisticClinicalCorpus), [StageRTT](https://github.com/myselfgus/StageRTT), [StageMCP](https://github.com/myselfgus/StageMCP).

### Com quem este serviço conversa

```mermaid
flowchart LR
  n_tnt(["TNT<br/>tnt"])
  n_dr_doctor["Voither Praticien<br/>dr-doctor"]:::praticien
  n_wls["Voither Sema<br/>wls"]:::sema
  n_apotheca["Voither Apotheca<br/>apotheca"]:::apotheca
  n_wdw["WDW<br/>wdw"]
  n_dr_doctor -->|"TntRpc"| n_tnt
  n_wls -->|"TntRpc"| n_tnt
  n_apotheca -->|"TntRpc"| n_tnt
  n_wdw -->|"TntRpc"| n_tnt
  classDef praticien stroke:#00764F,stroke-width:2px
  classDef sema stroke:#7945AB,stroke-width:2px
  classDef apotheca stroke:#AB7306,stroke-width:2px
  style n_tnt stroke-width:4px
```

As setas vêm das ligações de serviço declaradas no `wrangler.jsonc` deste repositório e dos outros repositórios públicos da Voither. O rótulo da seta é o ponto de entrada chamado (`fetch` quando a chamada é HTTP).

## Arquitetura

```mermaid
flowchart LR
    subgraph Entradas
        MCP["MCP<br/>operador"]
        RPC["TntRpc<br/>Workers associados"]
    end

    subgraph TNT["Worker tnt"]
        A0["Agent0<br/>orientador"]
        F["Fabrica<br/>especificações e associações"]
        subgraph INST["Instâncias, uma por especificação"]
            A1["Agent1<br/>Think"]
            ADK["AgentADK<br/>Google ADK"]
            DEC["AgentDecisao"]
        end
        FER["Ferramentas comuns<br/>web, pesquisa e navegador"]
    end

    MO["moldes/ e guia.md<br/>embutidos no Worker"]
    SK[("R2<br/>skills dos agentes")]
    GW["AI Gateway<br/>Vertex AI e Workers AI"]
    BR["Browser Run<br/>e Worker Loader"]
    EXT["Servidores MCP<br/>da especificação"]

    MCP --> A0
    MCP --> F
    RPC --> A0
    RPC --> F
    F --> A1 & ADK & DEC
    A0 --> MO
    A0 --> F
    A1 & ADK --> FER
    FER --> BR
    A1 --> SK
    A1 --> EXT
    A0 & A1 & ADK & DEC & FER --> GW
```

A `Fabrica` é um agente do Agents SDK com uma única instância, chamada `principal`. Ela guarda duas tabelas no seu SQLite e cria as instâncias de agente como **subagentes**, o que dá a cada instância armazenamento próprio e isolado, endereçado pelo identificador do agente.

## Como um Worker ganha um agente

```mermaid
sequenceDiagram
    autonumber
    participant O as Operador (assistente ou WDW)
    participant T as TNT
    participant W as Worker da plataforma

    O->>T: tnt_orientar (preciso de um agente que...)
    T-->>O: reusar um agente existente, ou molde, motor, rascunho e pendências
    alt já existe um agente que serve
        O->>T: tnt_associar_worker
    else é preciso criar
        O->>T: tnt_ler_molde
        O->>T: tnt_salvar_agente (especificação e Workers)
    end
    T-->>O: agente pronto e associado
    O->>T: tnt_integracao_worker
    T-->>O: binding, tipos e código de chamada
    Note over W: o binding entra na configuração do Worker
    W->>T: usarAgente(agente, texto) por RPC
    T-->>W: ok com o texto, ou negado, não encontrado, erro
```

`tnt_integracao_worker` devolve pronto o que o Worker precisa: o trecho de `services` para a configuração, com a identidade do Worker em `props.quem`, os tipos em TypeScript e as três linhas da chamada.

## A especificação

| Campo | Regra |
|---|---|
| `id` | minúsculas, dígitos e hífen, de 2 a 48 caracteres. Salvar com um `id` existente atualiza o agente |
| `categoria` | o identificador de um molde |
| `descricao` | para que serve. É o texto que o orientador lê para decidir se este agente já atende um pedido novo |
| `motor` | `gemini`, `adk`, `cloudflare` ou `decisao`. Não muda em um agente existente |
| `modelo` | precisa ser compatível com o motor. Vazio, usa o padrão do motor |
| `instrucoes` | texto fixo do agente. No motor `decisao`, é o contexto que acompanha o texto avaliado |
| `mcp` | opcional: servidores MCP `{ nome, url }`, só com `https://` |
| `skillsPrefix` | opcional: pasta no bucket de skills, com uma subpasta por skill |
| `perguntas` e `limiar` | só no motor `decisao` |

`validarSpec` devolve a lista de regras violadas, e uma lista vazia significa especificação válida. Ela é uma função pura, e por isso a mesma validação serve ao MCP, ao RPC e aos testes.

## Moldes

Um molde é uma **categoria de agente descrita em texto**: a premissa, quando usar, o motor sugerido, como preencher a especificação, o que quem vai usar ainda precisa construir e as invariantes. Os moldes ficam em [`moldes/`](moldes) como arquivos Markdown e são embutidos no Worker na construção.

| Molde | Premissa |
|---|---|
| `conversa` | agente que conversa com uma pessoa |
| `construcao` | agente que constrói algo passo a passo |
| `decisao` | agente que responde perguntas fechadas sobre um estado e devolve probabilidades |
| `memoria` | agente que guarda e recupera o que aprendeu |
| `orquestracao` | agente que coordena outros agentes |

Acrescentar uma categoria é escrever um arquivo novo e importá-lo. A primeira frase da premissa de cada molde é o que o orientador usa como critério de escolha, de modo que o texto do molde é, ao mesmo tempo, documentação e parte da decisão.

## O orientador

`Agent0` responde a "preciso de um agente que faça isto". Ele não escreve texto: faz ao modelo de decisão um conjunto de perguntas fechadas, em uma única chamada, e interpreta as probabilidades.

```mermaid
flowchart TD
    P["Pedido em texto livre"] --> Q["Uma chamada ao modelo de decisão<br/>com todas as perguntas"]
    Q --> R1["categoria: qual molde?"]
    Q --> R2["motor: qual motor de texto?"]
    Q --> R3["reusar: algum agente existente já faz isto?"]
    Q --> R4["producao, pedido_claro,<br/>precisa_ferramentas, precisa_memoria"]

    R4 --> PR{"producao<br/>≥ 0,5?"}
    PR -- não --> PD1["Pendência: parece agente de<br/>desenvolvimento, não é do TNT"]
    R3 --> RE{"reuso<br/>≥ 0,6?"}
    RE -- sim --> PD2["Pendência: associe o Worker<br/>ao agente existente"]
    R1 --> CA{"molde<br/>≥ 0,6?"}
    CA -- não --> PD3["Pendência: molde incerto,<br/>ou nenhum molde serve"]
    R2 --> MO{"motor<br/>≥ 0,5?"}
    MO -- não --> PD4["Pendência: escolha o motor"]
    R4 --> CL{"pedido_claro<br/>≥ 0,5?"}
    CL -- não --> PD5["Pendência: diga o que o agente<br/>faz e para quem"]

    PR -- sim --> D
    CA -- sim --> D
    MO -- sim --> D
    CL -- sim --> D["decidido: true<br/>molde, motor e rascunho de especificação"]
```

- **Reusar vem primeiro.** O catálogo de agentes existentes entra como opções de uma pergunta, com a descrição de cada um. Se algum já faz o que o pedido descreve, a orientação é associar o Worker a ele.
- **Faixa incerta.** Para as perguntas de sim ou não, uma probabilidade entre 0,3 e 0,7 não é tratada nem como sim nem como não: vira uma pendência de confirmação.
- **Molde `decisao` fixa o motor.** Se a categoria escolhida é decisão, o motor é o de decisão, sem perguntar.
- **Probabilidades à mostra.** A resposta traz as probabilidades brutas e os limiares usados, para quem recebe poder discordar com informação.
- **Rascunho.** Com molde válido, vem um rascunho de especificação com o motor e o modelo padrão já preenchidos, e marcadores no que falta.

## Salvar um agente

```mermaid
flowchart TD
    S["salvarAgente(especificação, Workers)"] --> V{"A especificação e os nomes<br/>de Worker são válidos?"}
    V -- não --> E1["Recusa com a lista de erros<br/>nada é gravado"]
    V -- sim --> M{"Já existe com<br/>outro motor?"}
    M -- sim --> E2["Recusa: o motor não muda,<br/>remova e crie de novo"]
    M -- não --> I["Aplica na instância primeiro<br/>configuração e servidores MCP"]
    I -- falhou --> E3["Recusa com o erro da instância<br/>nada é gravado"]
    I -- ok --> G["Grava a especificação"]
    G --> A["Associa os Workers pedidos<br/>e quem salvou, se não for operador"]
    A --> OK["ok: criado ou atualizado,<br/>com os Workers associados"]
```

A ordem importa. A instância é configurada **antes** de a especificação ser gravada: se um servidor MCP da especificação estiver inacessível, a falha aparece ali e o catálogo não fica com um agente que não funciona. Ao aplicar, a instância fica com **exatamente** os servidores MCP da especificação, e os que saíram são desconectados.

O motor não muda em um agente existente porque cada motor é uma classe diferente, com armazenamento próprio. Trocar exigiria migrar o estado de uma para a outra.

## Motores

Um motor é uma classe que implementa três métodos: `aplicar(spec)`, `perguntar(texto)` e `descrever()`.

```mermaid
classDiagram
    class Motorizado {
        <<interface>>
        aplicar(spec)
        perguntar(texto)
        descrever()
    }
    class Agent1 {
        Think
        sessão com regras, soul e memory
        ferramentas de web e navegador
        servidores MCP e skills
        fila durável de turnos
    }
    class AgentADK {
        Google ADK
        LlmAgent e InMemoryRunner
        histórico no SQLite
        ferramentas de web e navegador
    }
    class AgentDecisao {
        perguntas fechadas
        limiar de confiança
        sem histórico
    }
    Motorizado <|.. Agent1
    Motorizado <|.. AgentADK
    Motorizado <|.. AgentDecisao
```

| Motor | Classe | Modelo | Para quê |
|---|---|---|---|
| `gemini` (padrão) | `Agent1` | Gemini no Vertex AI | agente de texto com ferramentas; também lê imagem, áudio, vídeo e PDF |
| `cloudflare` | `Agent1` | modelo aberto de texto do Workers AI | quando o agente precisa rodar em modelo aberto hospedado na Cloudflare |
| `adk` | `AgentADK` | Gemini no Vertex AI | fluxos de vários passos no ecossistema do Google ADK |
| `decisao` | `AgentDecisao` | modelo de decisão do Workers AI | perguntas fechadas com probabilidade |

**`Agent1`** é uma única classe Think que lê a própria especificação. O contexto de cada conversa é montado em três blocos: `regras`, fixas do TNT; `soul`, as instruções da especificação; e `memory`, o que o modelo aprende e grava naquele agente. Cada turno tem no máximo 30 passos.

**`AgentADK`** roda o Google ADK dentro do Durable Object. O ADK espera falar com o Gemini diretamente, então há uma classe de modelo própria, `GeminiGateway`, que traduz a chamada do ADK para o `generateContent` do Vertex AI pelo AI Gateway, sem chave no código. As ferramentas comuns do TNT são convertidas para o formato de ferramenta do ADK.

## O turno durável

Uma chamada RPC pode cair no meio: o Worker que perguntou atinge o tempo limite, ou é reiniciado. Em `Agent1`, isso não derruba o turno.

```mermaid
sequenceDiagram
    autonumber
    participant W as Worker que pergunta
    participant F as Fabrica
    participant A as Agent1
    participant Q as Fila de turnos do Think
    participant M as Modelo e ferramentas

    W->>F: usarAgente(agente, texto)
    F->>A: perguntar(texto)
    A->>Q: submete a mensagem
    Q-->>A: identificador da submissão
    A->>Q: espera a submissão terminar (até 15 minutos)
    Q->>M: roda o turno no ciclo do próprio agente
    M-->>Q: resposta
    alt quem chamou ainda está lá
        Q-->>A: concluído
        A-->>W: ok com o texto
    else quem chamou caiu
        Note over Q: o turno termina do mesmo jeito<br/>e a fila segue para a próxima pergunta
    end
```

Cada pergunta vira uma submissão durável na fila do Think. O turno roda no ciclo do agente, independente da chamada que o pediu. Se quem chamou desiste, o turno termina mesmo assim e a fila não fica presa.

## O motor de decisão

`AgentDecisao` não gera texto. Ele recebe um texto, aplica as perguntas fechadas da especificação e devolve um JSON.

```mermaid
flowchart TD
    T["Texto a avaliar"] --> C["Contexto: instruções da especificação<br/>seguidas do texto"]
    C --> O["Toda pergunta de escolha ganha a opção outro"]
    O --> M["Modelo de decisão"]
    M --> P["Para cada pergunta:<br/>decisão, confiança e resposta bruta"]
    P --> L{"Confiança ≥ limiar<br/>e a escolha não é outro?"}
    L -- sim --> OKP["Pergunta decidida"]
    L -- não --> AB["Pergunta abaixo do limiar"]
    OKP & AB --> R["decidido: true só se nenhuma<br/>ficou abaixo do limiar"]
```

Três tipos de pergunta: `noul` (sim ou não), `choice` (uma entre opções descritas) e `score` (um nível em uma escala). A opção `outro` é acrescentada a toda escolha porque um modelo de decisão sempre escolhe alguma coisa: sem ela, um texto que não se encaixa em nenhuma opção seria empurrado para a menos pior. O que fica abaixo do limiar deve voltar a uma pessoa ou a um agente de texto, e essa parte é de quem usa o agente.

Usos típicos são roteamento, classificação, verificar se uma ação pode causar dano antes de executá-la e checar se uma resposta está sustentada pela fonte.

## Ferramentas de todo agente de texto

Os motores `gemini`, `adk` e `cloudflare` recebem o mesmo conjunto, além dos servidores MCP da especificação:

| Ferramenta | O que faz |
|---|---|
| `web_buscar` | busca na web com o Google Search do Gemini. Devolve o resumo do que as páginas dizem, as fontes com título e URL, e as consultas feitas |
| `web_ler` | lê uma URL como Markdown, em janelas |
| `pesquisa_profunda` | pesquisa ampla: várias buscas, leitura das páginas, comparação das fontes e relatório. Leva de 1 a 3 minutos |
| `browser_execute` | o **navegador próprio** do agente. O modelo escreve código contra o Chrome DevTools Protocol, executado em um Worker isolado. A sessão é persistente: abas, cookies e logins ficam entre chamadas |
| `browser_markdown`, `browser_extract`, `browser_links`, `browser_scrape` | leituras rápidas de uma página renderizada, sem sessão |

Junto com as ferramentas vêm quatro **regras fixas**, que entram no contexto antes das instruções de qualquer agente: usar a web para fatos atuais e dizer a URL de onde veio a informação; responder só com o que a ferramenta devolveu, sem acrescentar campos ou valores; sempre terminar com uma resposta em texto; e, se não conseguir a informação, dizer que não conseguiu e por quê.

## Memória e histórico

| Motor | O que guarda |
|---|---|
| `gemini` e `cloudflare` | o histórico da conversa e um bloco de memória de até 2.000 tokens, que o próprio modelo escreve, no SQLite do agente |
| `adk` | o histórico da conversa no SQLite do agente. As últimas 40 mensagens entram em cada chamada |
| `decisao` | nada. Cada chamada avalia só o texto recebido |

A memória é **por agente**, não por Worker nem por usuário. Como um agente pode servir vários Workers, o que ele aprende em um contexto fica disponível nos outros. Isso é intencional para conhecimento geral do agente e é uma razão para não usar a memória do agente para dados de uma pessoa específica.

## Associação e controle de uso

A fábrica guarda duas tabelas:

```mermaid
erDiagram
    AGENTES ||--o{ PERMISSOES : "é usado por"
    AGENTES {
        text id PK
        text spec "JSON da especificação"
        text atualizado
    }
    PERMISSOES {
        text quem PK "nome do Worker"
        text agente PK
    }
```

```mermaid
flowchart TD
    U["usar(quem, agente, texto)"] --> E{"O agente<br/>existe?"}
    E -- não --> NE["nao_encontrado"]
    E -- sim --> O{"Quem chama<br/>é operador?"}
    O -- sim --> T
    O -- não --> A{"O Worker está<br/>associado ao agente?"}
    A -- não --> NG["negado<br/>com a instrução de como associar"]
    A -- sim --> T{"O texto<br/>está vazio?"}
    T -- sim --> ER["erro"]
    T -- não --> P["perguntar na instância"]
    P --> OK["ok com o texto, ou erro"]
```

Agente inexistente ou sem associação devolve recusa **antes** de qualquer chamada a modelo.

**De onde vem a identidade.** No binding de serviço, o Worker que chama declara `props: { quem: "<nome>" }`. Quando `props.quem` existe, a identidade vem dali, da configuração do binding, e o argumento `quem` da chamada é ignorado. Sem `props.quem`, vale o argumento. O código de integração gerado pelo TNT sempre inclui `props.quem`.

**Operadores.** Quem chega pelo MCP é operador. Um Worker também pode ser operador se o seu nome estiver na variável `OPERADORES`: ele cria agentes para outros Workers e os associa. Só operador associa e desassocia. Um Worker comum que salva um agente por RPC é associado automaticamente ao agente que salvou, e só a ele.

## Modelos e gateway

Todo modelo passa pelo AI Gateway. O Gemini roda no Vertex AI com a credencial do provedor guardada no gateway, e os modelos do Workers AI usam o mesmo gateway pelo binding do Worker. Nenhuma chave fica no código nem nos segredos do Worker.

As chamadas a agentes e a modelos são registradas com nome do agente, modelo, duração e tokens de entrada, de saída e de raciocínio.

## Pontos de acesso

### MCP

`/mcp`, por Streamable HTTP, em JSON-RPC, sem sessão. A implementação é direta, sem biblioteca de servidor MCP, e cobre `initialize`, `tools/list`, `tools/call`, `resources/list`, `resources/read` e `ping`.

| Grupo | Ferramentas |
|---|---|
| Orientação | `tnt_guia`, `tnt_orientar`, `tnt_listar_moldes`, `tnt_ler_molde` |
| Catálogo | `tnt_listar_agentes`, `tnt_obter_agente`, `tnt_inspecionar_agente`, `tnt_salvar_agente`, `tnt_remover_agente` |
| Uso | `tnt_usar_agente` |
| Associação | `tnt_associar_worker`, `tnt_desassociar_worker`, `tnt_listar_associacoes`, `tnt_integracao_worker` |

`tnt_inspecionar_agente` mostra a especificação gravada ao lado do que a instância tem de fato (os servidores MCP conectados e o estado de cada um), para detectar diferença entre o que foi pedido e o que está rodando. O guia completo, [`guia.md`](guia.md), é servido como a ferramenta `tnt_guia` e como o recurso `tnt://guia`.

### TntRpc

Entrada por service binding (`entrypoint: "TntRpc"`).

| Método | Quem pode |
|---|---|
| `orientar`, `listarMoldes`, `lerMolde`, `listarAgentes`, `obterAgente` | qualquer Worker com o binding |
| `agentesDoWorker` | devolve os agentes associados a quem chama |
| `usarAgente` | Worker associado ao agente, ou operador |
| `salvarAgente` | qualquer Worker (fica associado ao que salvou); operador pode associar outros |
| `associarWorker`, `desassociarWorker` | só operador |
| `integracaoWorker` | qualquer Worker com o binding |

### HTTP

`GET /` e `GET /api/health` devolvem o nome do serviço, as ferramentas, os moldes e os motores com seus modelos padrão.

## Segurança

- **O MCP não tem autenticação no código.** Quem alcança `/mcp` age como operador: cria, remove e usa qualquer agente. O Worker pressupõe uma camada de acesso à frente do endereço.
- **RPC só por service binding**, com a identidade do Worker declarada na configuração do binding.
- **Cada Worker só usa os agentes associados a ele.** A recusa acontece antes de qualquer chamada a modelo.
- **Só operador associa e desassocia.**
- **Servidores MCP só por `https://`.**
- **Nenhuma chave de modelo no código nem nos segredos do Worker.**
- **Código do navegador em Worker isolado.** O que o modelo escreve para dirigir o navegador roda em um ambiente carregado dinamicamente, separado do Worker principal.
- **A memória é do agente.** Não é lugar para dado pessoal, porque o agente pode servir vários Workers.

## Recursos e dados

Onde este Worker guarda dados e o que ele usa da Cloudflare, lido do `wrangler.jsonc`.

```mermaid
flowchart LR
  W(["Worker<br/>tnt"])
  W --- r1[("R2<br/>tnt-skills")]
  W --- r2{{"Durable Object<br/>Fabrica"}}
  W --- r3["Workers AI"]
  W --- r4["Browser Rendering"]
  W --- r5["Worker Loader"]
```

| Recurso | Nome | Binding |
|---|---|---|
| R2 | `tnt-skills` | `SKILLS` |
| Durable Object | `Fabrica` | `Fabrica` |
| Workers AI | — | — |
| Browser Rendering | — | — |
| Worker Loader | — | — |

## Tecnologia

| Camada | Uso |
|---|---|
| Cloudflare Workers | MCP e RPC |
| Agents SDK e Durable Objects com SQLite | a fábrica e as instâncias, como subagentes |
| Think | motores `gemini` e `cloudflare`: sessão, memória, skills e fila durável de turnos |
| Google ADK | motor `adk` |
| AI Gateway com Vertex AI e Workers AI | todos os modelos |
| Browser Run e Worker Loader | o navegador de cada agente |
| R2 | skills |
| AI SDK e zod | ferramentas e esquemas |

## Comandos

| Comando | O que roda |
|---|---|
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | `wrangler deploy --dry-run` |
| `npm run deploy` | `wrangler deploy` |
| `npm run test` | `vitest run` |

Nesta cópia, os endereços e identificadores do `wrangler.jsonc` são exemplos. Para publicar, é preciso trocar pelos da própria conta Cloudflare.

## Estrutura do repositório

```
src/
  index.ts              entrada do Worker e TntRpc
  mcp.ts                servidor MCP
  fabrica.ts            Fabrica: especificações, associações e instâncias
  tipos.ts              AgentSpec, motores e validarSpec
  agentes/
    agent0.ts           orientador
    agent1.ts           motores gemini e cloudflare (Think)
    agent-adk.ts        motor adk (Google ADK)
    agent-decisao.ts    motor decisao
  ferramentas.ts        web, pesquisa, navegador e regras fixas
  modelos.ts            AI Gateway, Vertex AI, Workers AI e modelo de decisão
  integracao.ts         binding, tipos e código para o Worker
  moldes.ts             carrega os moldes
  tracing.ts            registro das chamadas
moldes/                 categorias de agente, em texto
guia.md                 guia de uso, servido pelo MCP
test/                   testes
```

## Testes

`npm test` roda os testes com Vitest. Eles cobrem a validação da especificação em cada motor (identificador, categoria, modelo compatível, perguntas só no motor de decisão, instruções vazias, MCP sem `https`), a inclusão da opção `outro`, a limpeza de assinaturas de raciocínio no histórico enviado ao modelo e o código de integração gerado para o Worker.

## Sobre esta cópia pública

- **Estado do código:** igual ao da fonte em 24/11/2026 (commit `b6e79be` da fonte).
- **O que muda em relação à fonte:** 1 arquivo, em que endereços e identificadores de implantação foram trocados por exemplos. Os outros arquivos de código são idênticos, um a um.
- **O que não vem:** as notas internas de desenvolvimento e o histórico de commits, que ficam na fonte.
- **Uso:** público para leitura; todos os direitos reservados. Veja [LICENSE](LICENSE).

## Autoria

Criado e mantido por **Gustavo Mendes e Silva** (IREAJE). Contato: doctor@drgustavomendes.com.
