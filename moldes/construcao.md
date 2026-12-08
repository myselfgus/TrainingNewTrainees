# Molde: construção

**Premissa.** Agente de produção que entrega ao consumidor do Worker um artefato a partir de um pedido: documento, relatório, formulário preenchido, plano escrito. O resultado é verificável fora do agente (compila, valida, passa num teste, segue um formato).

**Quando usar.** O pedido do consumidor termina num "entregável" com forma conhecida. Código do próprio projeto não: isso é o builder do WDW. Se o resultado for só uma resposta de conversa, use o molde `conversa`.

**Motor sugerido.**
- `gemini` com `gemini-4-argon` para artefatos que pedem raciocínio longo; `gemini-3.8-flash` para os simples.
- `adk` quando a construção tem etapas fixas (gerar, verificar, corrigir).
- `cloudflare` com `@cf/zai-org/glm-5.3` só quando o artefato precisa sair de um modelo aberto.

**Ferramentas sugeridas.** Servidores MCP que escrevem onde o artefato vai morar (repositório, bucket, WDW). Um verificador (teste, linter, schema) como ferramenta separada.

**Instruções base (ponto de partida).**
> Você constrói [tipo de artefato]. Antes de entregar, confira contra [critério verificável]. Se o pedido não define o critério, pergunte antes de construir.

**O que quem acessar precisa construir.**
- O verificador do artefato (o agente não deve se autoavaliar).
- O destino do artefato (MCP ou RPC do Worker onde ele é gravado).

**Invariantes.** Nenhum artefato é entregue sem passar no verificador. O agente não grava fora do destino declarado.
