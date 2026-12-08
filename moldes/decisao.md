# Molde: decisão

**Premissa.** Agente que responde perguntas fechadas sobre um estado: sim/não, escolha entre opções definidas, nota numa escala. Não escreve texto; devolve probabilidades.

**Quando usar.** Roteamento (qual agente, qual fluxo), classificação, verificação antes de uma ação ("essa chamada pode causar dano?"), checar se uma resposta está sustentada pela fonte.

**Motor.** `decisao`, com o modelo de decisão Clef: `@cf/cloudflare/clef` (precisão) ou `@cf/cloudflare/clef-flash` (latência). É o mesmo modelo do Agent0. Passa pelo AI Gateway.

**A spec.**
- `instrucoes`: contexto fixo que acompanha o texto avaliado (ex.: a lista de rotas e o que cada uma faz).
- `perguntas`: até 64, cada uma `{ type: "noul" | "choice" | "score", instructions, criteria? }`. Em `choice`, `criteria` = `{ opcao: descrição }`; o tnt acrescenta sempre a opção `outro`, porque o modelo não responde "não sei". Em `score`, `criteria` = lista de níveis.
- `limiar`: confiança mínima (0 a 1, padrão 0.5).

**Exemplo.**
```json
{ "id": "roteador", "categoria": "decisao", "motor": "decisao", "modelo": "@cf/cloudflare/clef",
  "descricao": "Escolhe qual agente recebe um pedido",
  "instrucoes": "Agentes: revisor (revisa textos), pesquisador (busca fatos na web).",
  "perguntas": { "agente": { "type": "choice", "instructions": "Qual agente atende este pedido?",
                 "criteria": { "revisor": "revisa textos", "pesquisador": "busca fatos na web" } } },
  "limiar": 0.6 }
```

**Resposta.** `texto` é um JSON com `decidido`, `abaixo_do_limiar` e, por pergunta, `decisao`, `confianca` e a resposta bruta do Clef (probabilidades).

**O que quem acessar precisa construir.** O que fazer com cada decisão e com o que ficou abaixo do limiar (devolver a uma pessoa ou a um agente de texto).

**Invariantes.** A decisão é sempre acompanhada das probabilidades. Abaixo do limiar, ou com escolha `outro`, a decisão volta para um humano ou para um agente de texto.
