// AgentADK: agente cuja execução é o Google ADK (LlmAgent + InMemoryRunner) dentro do Durable Object.
// O modelo é Gemini no Vertex AI pelo AI Gateway (GeminiGateway abaixo), sem chave no código.
// Ferramentas: as mesmas de todo agente do tnt (web_buscar, web_ler, browser_*).
// O histórico da conversa fica no SQLite do agente e entra em cada chamada ao modelo.

import { BaseLlm, BaseTool, InMemoryRunner, LlmAgent, createLlmResponse } from "@google/adk";
import { Agent } from "agents";
import { asSchema, type ToolSet } from "ai";
import type { Env } from "../env";
import { REGRAS_BASE, ferramentasWeb } from "../ferramentas";
import { vertexGenerate } from "../modelos";
import { traceAgent, traceModel } from "../tracing";
import type { AgentSpec, Motorizado, Resposta } from "../tipos";

type Estado = { spec: AgentSpec | null };
type Conteudo = { role: "user" | "model"; parts: { text: string }[] };

const HISTORICO_MAX = 40; // mensagens (user + model) levadas a cada chamada

// Campos de GenerateContentConfig que vão em generationConfig no REST do Vertex AI.
const CAMPOS_GERACAO = [
	"temperature",
	"topP",
	"topK",
	"candidateCount",
	"maxOutputTokens",
	"stopSequences",
	"presencePenalty",
	"frequencyPenalty",
	"seed",
	"responseMimeType",
	"responseSchema",
	"responseJsonSchema",
	"thinkingConfig",
	"mediaResolution",
];

/** Modelo do ADK que chama o generateContent do Vertex AI pelo AI Gateway. */
class GeminiGateway extends BaseLlm {
	static override readonly supportedModels = [/^gemini-.*/];
	constructor(
		private readonly env: Env,
		model: string,
		private readonly historico: Conteudo[],
	) {
		super({ model });
	}

	async *generateContentAsync(req: any, _stream?: boolean, signal?: AbortSignal) {
		const cfg = req?.config ?? {};
		const corpo: Record<string, unknown> = { contents: [...this.historico, ...(req?.contents ?? [])] };
		const si = cfg.systemInstruction;
		if (si) corpo.systemInstruction = typeof si === "string" ? { parts: [{ text: si }] } : Array.isArray(si) ? { parts: si } : si;
		if (cfg.tools?.length) corpo.tools = cfg.tools;
		if (cfg.toolConfig) corpo.toolConfig = cfg.toolConfig;
		if (cfg.safetySettings) corpo.safetySettings = cfg.safetySettings;
		const gc: Record<string, unknown> = {};
		for (const k of CAMPOS_GERACAO) if (cfg[k] !== undefined) gc[k] = cfg[k];
		if (Object.keys(gc).length) corpo.generationConfig = gc;
		const j = await traceModel(this.model, () => vertexGenerate(this.env, this.model, corpo, signal ?? cfg.abortSignal), (r: any) => ({
			entrada: r?.usageMetadata?.promptTokenCount,
			saida: r?.usageMetadata?.candidatesTokenCount,
			raciocinio: r?.usageMetadata?.thoughtsTokenCount,
		}));
		yield createLlmResponse(j);
	}

	async connect(): Promise<never> {
		throw new Error("conexão ao vivo não suportada pelo motor adk do tnt");
	}
}

/** Uma ferramenta do AI SDK exposta ao ADK. */
class FerramentaAiSdk extends BaseTool {
	constructor(
		nome: string,
		private readonly t: any,
		private readonly parametros: unknown,
	) {
		super({ name: nome, description: t.description ?? nome });
	}

	override _getDeclaration() {
		return { name: this.name, description: this.description, parametersJsonSchema: this.parametros } as any;
	}

	async runAsync({ args }: { args: Record<string, unknown> }) {
		try {
			const saida = await this.t.execute(args, { toolCallId: crypto.randomUUID(), messages: [] });
			const paraModelo = this.t.toModelOutput ? this.t.toModelOutput({ output: saida }) : undefined;
			return { resultado: paraModelo?.value ?? saida };
		} catch (e) {
			return { erro: String((e as Error)?.message ?? e) };
		}
	}
}

async function paraAdk(tools: ToolSet): Promise<BaseTool[]> {
	const lista: BaseTool[] = [];
	for (const [nome, t] of Object.entries(tools)) {
		const esquema = await (asSchema((t as any).inputSchema) as any).jsonSchema;
		lista.push(new FerramentaAiSdk(nome, t, esquema));
	}
	return lista;
}

export class AgentADK extends Agent<Env, Estado> implements Motorizado {
	initialState: Estado = { spec: null };

	onStart() {
		this.sql`CREATE TABLE IF NOT EXISTS historico (n INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, texto TEXT NOT NULL)`;
	}

	async aplicar(spec: AgentSpec) {
		this.setState({ spec });
	}

	async descrever() {
		return this.state.spec;
	}

	async inspecionar() {
		return [];
	}

	private historico(): Conteudo[] {
		const linhas = this.sql<{ role: string; texto: string }>`SELECT role, texto FROM historico ORDER BY n DESC LIMIT ${HISTORICO_MAX}`;
		return linhas.reverse().map((l) => ({ role: l.role as Conteudo["role"], parts: [{ text: l.texto }] }));
	}

	async perguntar(texto: string): Promise<Resposta> {
		const spec = this.state.spec;
		if (!spec) return { status: "erro", erro: "agente sem spec" };

		return traceAgent(spec.id, this.name, null, "perguntar", async (): Promise<Resposta> => {
		const agente = new LlmAgent({
			name: spec.id.replace(/-/g, "_"),
			description: spec.descricao,
			model: new GeminiGateway(this.env, spec.modelo, this.historico()),
			instruction: `${REGRAS_BASE}\n\n${spec.instrucoes}`,
			tools: await paraAdk(ferramentasWeb(this.env, this.ctx)),
		});
		const runner = new InMemoryRunner({ agent: agente, appName: "tnt" });

		let ultimo = "";
		for await (const ev of runner.runEphemeral({
			userId: this.name,
			newMessage: { role: "user", parts: [{ text: texto }] },
		})) {
			const e = ev as any;
			if (e.errorMessage) return { status: "erro", erro: `${e.errorCode ?? ""} ${e.errorMessage}`.trim() };
			const t = (e.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
			if (t && !e.partial) ultimo = t;
		}
		ultimo = ultimo.trim();
		if (!ultimo) return { status: "erro", erro: "o modelo terminou sem resposta em texto" };
		this.sql`INSERT INTO historico (role, texto) VALUES ('user', ${texto})`;
		this.sql`INSERT INTO historico (role, texto) VALUES ('model', ${ultimo})`;
		return { status: "ok", texto: ultimo };
		});
	}
}
