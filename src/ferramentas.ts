// Ferramentas que todo agente do tnt recebe: busca na web, leitura de página e navegador próprio.
// - web_buscar: Google Search (grounding) no Gemini do Vertex AI, pelo AI Gateway (cobrança na conta Google).
// - web_ler: lê uma URL como Markdown (agents/webfetch, fetch direto + conversão do Workers AI).
// - browser_*: navegador próprio (Browser Run) por agente. browser_execute dirige o Chrome por CDP com
//   sessão persistente (abas, cookies e logins ficam); browser_markdown/extract/links/scrape são leituras rápidas.

import { createBrowserTools } from "@cloudflare/think/tools/browser";
import { webFetchTool } from "agents/webfetch/ai-sdk";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import type { Env } from "./env";
import { vertexGenerate, vertexStream } from "./modelos";

export const MODELO_BUSCA = "gemini-3.8-flash";

export type ResultadoBusca = {
	resposta: string;
	fontes: { titulo?: string; url?: string }[];
	consultas: string[];
	ms: number;
};

/** Busca na web com Google Search pelo Gemini no Vertex AI. */
export async function buscarWeb(env: Env, consulta: string, signal?: AbortSignal): Promise<ResultadoBusca> {
	const inicio = Date.now();
	const j = await vertexGenerate(
		env,
		MODELO_BUSCA,
		{
			systemInstruction: {
				parts: [
					{
						text:
							"Pesquise na web com a ferramenta de busca e responda só com o que as páginas encontradas dizem, " +
							"com datas e números exatos quando houver. Não complete com conhecimento próprio. Responda no idioma da consulta.",
					},
				],
			},
			contents: [{ role: "user", parts: [{ text: consulta }] }],
			tools: [{ googleSearch: {} }],
			generationConfig: { temperature: 0, thinkingConfig: { thinkingLevel: "low" } },
		},
		signal,
		{ semCache: true },
	);
	const cand = j?.candidates?.[0];
	const resposta = (cand?.content?.parts ?? []).map((p: any) => p?.text ?? "").join("").trim();
	const gm = cand?.groundingMetadata ?? {};
	const fontes = (gm.groundingChunks ?? [])
		.map((c: any) => ({ titulo: c?.web?.title ?? c?.web?.domain, url: c?.web?.uri }))
		.filter((f: any) => f.url);
	return { resposta, fontes, consultas: gm.webSearchQueries ?? [], ms: Date.now() - inicio };
}

// Pesquisa profunda: Gemini 4 Argon com Google Search e leitura das páginas (url_context), raciocínio alto.
export const MODELO_PESQUISA = "gemini-4-argon";

export async function pesquisaProfunda(env: Env, pergunta: string, signal?: AbortSignal) {
	const inicio = Date.now();
	const r = await vertexStream(
		env,
		MODELO_PESQUISA,
		{
			systemInstruction: {
				parts: [
					{
						text:
							"Faça uma pesquisa ampla na web: várias buscas com ângulos diferentes, leia as páginas mais relevantes e compare as fontes. " +
							"Escreva um relatório organizado que responde à pergunta, só com o que as fontes dizem, com datas, versões e números exatos. " +
							"Indique onde as fontes discordam. Não complete com conhecimento próprio. Responda no idioma da pergunta.",
					},
				],
			},
			contents: [{ role: "user", parts: [{ text: pergunta }] }],
			tools: [{ googleSearch: {} }, { urlContext: {} }],
			generationConfig: { temperature: 0, thinkingConfig: { thinkingLevel: "high" } },
		},
		signal,
	);
	const relatorio = r.texto;
	const gm = r.grounding ?? {};
	const fontes = (gm.groundingChunks ?? [])
		.map((c: any) => ({ titulo: c?.web?.title ?? c?.web?.domain, url: c?.web?.uri }))
		.filter((f: any) => f.url);
	if (!relatorio) throw new Error(`a pesquisa terminou sem texto (finishReason: ${r.finishReason ?? "desconhecido"})`);
	return { relatorio, fontes, consultas: gm.webSearchQueries ?? [], ms: Date.now() - inicio };
}

export const DESCRICAO_BUSCA =
	"Busca na web (Google Search) e devolve um resumo do que as páginas dizem, com a lista de fontes (título e URL). " +
	"Use para qualquer fato atual ou que você não sabe. Para ler uma página inteira, use web_ler com a URL.";

/** Ferramentas de web e navegador no formato do AI SDK (motores gemini e cloudflare). */
export function ferramentasWeb(env: Env, ctx: DurableObjectState): ToolSet {
	return {
		web_buscar: tool({
			description: DESCRICAO_BUSCA,
			inputSchema: z.object({ consulta: z.string().min(2).describe("o que buscar, em linguagem natural") }),
			execute: async ({ consulta }, opts) => buscarWeb(env, consulta, opts?.abortSignal),
		}),
		web_ler: webFetchTool({ binding: env.AI }) as any,
		pesquisa_profunda: tool({
			description:
				"Pesquisa ampla na web (Gemini 4 Argon com Google Search e leitura das páginas): várias buscas, comparação de fontes e relatório com as fontes. Use para levantamentos; para um fato pontual use web_buscar. Leva de 1 a 3 minutos. Chame uma vez por pergunta: o resultado já é o relatório final.",
			inputSchema: z.object({ pergunta: z.string().min(10).describe("o que pesquisar, com o escopo e o formato do relatório") }),
			execute: async ({ pergunta }, opts) => pesquisaProfunda(env, pergunta, opts?.abortSignal),
		}),
		...createBrowserTools({
			ctx,
			browser: env.BROWSER as any,
			loader: env.LOADER,
			session: { mode: "dynamic" },
		} as any),
	};
}

// Regras fixas que vão no contexto de todo agente de texto, antes das instruções da spec.
export const REGRAS_BASE = [
	"Regras do ambiente tnt:",
	"- Você tem busca na web (web_buscar), leitura de páginas (web_ler), pesquisa ampla (pesquisa_profunda) e um navegador próprio (browser_*). Use-os para fatos atuais ou que você não sabe; diga de onde veio a informação (URL).",
	"- Quando uma ferramenta devolver dados, responda só com o que ela devolveu. Não acrescente campos, valores ou detalhes que não estão no retorno.",
	"- Depois de usar ferramentas, sempre termine com uma resposta em texto para quem perguntou.",
	"- Se não conseguir a informação, diga que não conseguiu e por quê.",
].join("\n");
