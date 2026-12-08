// Todo modelo do tnt passa pelo AI Gateway (env.AI_GATEWAY, padrão "voither").
// - Gemini: Vertex AI (projeto VERTEX_PROJECT_ID, local VERTEX_LOCATION), credencial BYOK do provedor
//   google-vertex-ai guardada no gateway. Nenhuma chave no código.
// - Workers AI (@cf/...): mesmo gateway, pelo binding AI.
// - Clef: modelo de decisão do Workers AI, mesmo gateway.

import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createAI } from "agents/models/ai-sdk";
import { wrapLanguageModel, type LanguageModel, type LanguageModelMiddleware } from "ai";
import type { Env } from "./env";
import type { PerguntaClef } from "./tipos";

export function gatewayId(env: Env): string {
	return env.AI_GATEWAY || "voither";
}

function vertexPath(env: Env): string {
	const projeto = env.VERTEX_PROJECT_ID || "gen-lang-client-0826796855";
	const local = env.VERTEX_LOCATION || "global";
	return `v1/projects/${projeto}/locations/${local}/publishers/google`;
}

/**
 * Assinaturas de raciocínio (thoughtSignature) valem para o modelo que as gerou e só são exigidas no turno atual.
 * Por isso o histórico vai sem elas: das mensagens anteriores à última mensagem do usuário saem as partes de
 * raciocínio e as assinaturas. As do turno atual (mesmo modelo, mesma tarefa) continuam.
 */
export function semAssinaturasAnteriores(params: any) {
	const prompt: any[] = params.prompt ?? [];
	let ultimaUsuario = -1;
	prompt.forEach((m, i) => {
		if (m.role === "user") ultimaUsuario = i;
	});
	return {
		...params,
		prompt: prompt.map((m, i) => {
			if (i > ultimaUsuario || m.role !== "assistant" || !Array.isArray(m.content)) return m;
			return {
				...m,
				content: m.content
					.filter((p: any) => p.type !== "reasoning")
					.map((p: any) => {
						if (!p.providerOptions) return p;
						const opts = Object.fromEntries(
							Object.entries(p.providerOptions).map(([k, v]: [string, any]) => {
								if (!v || typeof v !== "object" || !("thoughtSignature" in v)) return [k, v];
								const { thoughtSignature: _, ...resto } = v;
								return [k, resto];
							}),
						);
						return { ...p, providerOptions: opts };
					}),
			};
		}),
	};
}

const historicoSemAssinaturas: LanguageModelMiddleware = {
	transformParams: async ({ params }) => semAssinaturasAnteriores(params),
};

/** Gemini no Vertex AI pelo AI Gateway (para o AI SDK / Think). */
export function modeloGemini(env: Env, id: string): LanguageModel {
	const vertex = createGoogleGenerativeAI({
		apiKey: "cloudflare", // o gateway troca pela credencial BYOK google-vertex-ai
		baseURL: `https://aiplatform.googleapis.com/${vertexPath(env)}`,
	});
	return wrapLanguageModel({
		model: createAI({ binding: env.AI, gateway: gatewayId(env) })(vertex(id.replace(/^models\//, ""))) as any,
		middleware: historicoSemAssinaturas,
	});
}

/** Modelo de texto do Workers AI pelo AI Gateway. */
export function modeloWorkersAI(env: Env, id: string): LanguageModel {
	return createAI({ binding: env.AI, gateway: gatewayId(env) })(id as never);
}

/**
 * Chamada crua ao generateContent do Vertex AI pelo AI Gateway (binding AI, caminho nativo do
 * provedor google-vertex-ai). Usada pelo motor adk e pela busca na web com Google Search.
 */
export async function vertexGenerate(env: Env, modelo: string, corpo: unknown, signal?: AbortSignal, opcoes: { semCache?: boolean } = {}): Promise<any> {
	const url =
		`https://workers-binding.ai/ai-gateway/gateways/${encodeURIComponent(gatewayId(env))}` +
		`/google-vertex-ai/${vertexPath(env)}/models/${encodeURIComponent(modelo.replace(/^models\//, ""))}:generateContent`;
	const inicio = Date.now();
	const r = await (env.AI as unknown as { fetch: typeof fetch }).fetch(url, {
		method: "POST",
		headers: { "content-type": "application/json", ...(opcoes.semCache ? { "cf-aig-skip-cache": "true" } : {}) },
		body: JSON.stringify(corpo),
		signal,
	});
	const texto = await r.text();
	console.log(JSON.stringify({ vertex: modelo, status: r.status, ms: Date.now() - inicio, logId: r.headers.get("cf-aig-log-id") }));
	if (!r.ok) throw new Error(`Vertex AI ${r.status}: ${texto.slice(0, 800)}`);
	return JSON.parse(texto);
}

/**
 * streamGenerateContent do Vertex AI pelo AI Gateway (SSE). Para respostas longas (pesquisa com várias buscas):
 * a conexão recebe dados enquanto o modelo trabalha, o que evita o corte por tempo (524) de uma resposta única.
 * Devolve o texto inteiro e o último groundingMetadata recebido.
 */
export async function vertexStream(env: Env, modelo: string, corpo: unknown, signal?: AbortSignal) {
	const url =
		`https://workers-binding.ai/ai-gateway/gateways/${encodeURIComponent(gatewayId(env))}` +
		`/google-vertex-ai/${vertexPath(env)}/models/${encodeURIComponent(modelo.replace(/^models\//, ""))}:streamGenerateContent?alt=sse`;
	const inicio = Date.now();
	const r = await (env.AI as unknown as { fetch: typeof fetch }).fetch(url, {
		method: "POST",
		// Pesquisa é sempre atual: o gateway guarda respostas em cache por semanas.
		headers: { "content-type": "application/json", "cf-aig-skip-cache": "true" },
		body: JSON.stringify(corpo),
		signal,
	});
	if (!r.ok || !r.body) {
		const t = await r.text();
		console.log(JSON.stringify({ vertex: modelo, stream: true, status: r.status, ms: Date.now() - inicio }));
		throw new Error(`Vertex AI ${r.status}: ${t.slice(0, 800)}`);
	}
	let texto = "";
	let grounding: any = null;
	let finishReason: string | undefined;
	let resto = "";
	const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
	for (;;) {
		const { value, done } = await leitor.read();
		if (done) break;
		resto += value;
		const linhas = resto.split("\n");
		resto = linhas.pop() ?? "";
		for (const linha of linhas) {
			if (!linha.startsWith("data:")) continue;
			const dado = linha.slice(5).trim();
			if (!dado) continue;
			const j = JSON.parse(dado);
			const c = j?.candidates?.[0];
			for (const p of c?.content?.parts ?? []) if (typeof p?.text === "string" && !p.thought) texto += p.text;
			if (c?.groundingMetadata) grounding = c.groundingMetadata;
			if (c?.finishReason) finishReason = c.finishReason;
		}
	}
	console.log(JSON.stringify({ vertex: modelo, stream: true, status: r.status, ms: Date.now() - inicio, finishReason }));
	return { texto: texto.trim(), grounding, finishReason };
}

export type RespostaClef = {
	type?: string;
	noul?: number;
	choice?: string;
	probabilities?: Record<string, number>;
	confidence?: number;
	score?: number;
	[k: string]: unknown;
};

/** Clef (decisão): perguntas fechadas sobre um estado, devolve probabilidades. */
export async function clef(
	env: Env,
	modelo: string,
	state: unknown,
	questions: Record<string, PerguntaClef>,
): Promise<Record<string, RespostaClef>> {
	const variante = modelo.split("/").pop() || "clef";
	const run = env.AI.run as unknown as (m: string, i: unknown, o?: unknown) => Promise<{ answers?: Record<string, RespostaClef> }>;
	const r = await run.call(env.AI, modelo, { model: variante, state, questions }, { gateway: { id: gatewayId(env) } });
	if (!r?.answers) throw new Error("Clef não devolveu answers");
	return r.answers;
}

/** Confiança de uma resposta do Clef, de 0 a 1. */
export function confianca(r: RespostaClef | undefined): number {
	if (!r) return 0;
	if (typeof r.confidence === "number") return r.confidence;
	if (typeof r.noul === "number") return Math.abs(r.noul - 0.5) * 2;
	if (r.choice && r.probabilities) return r.probabilities[r.choice] ?? 0;
	return 0;
}
