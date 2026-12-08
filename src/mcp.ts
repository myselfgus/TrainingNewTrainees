// MCP (Streamable HTTP, JSON-RPC, sem sessão) em /mcp. Sem auth no código: o dono configura no painel.

import guia from "../guia.md";
import { orientar } from "./agentes/agent0";
import type { Env } from "./env";
import { OPERADOR } from "./fabrica";
import { integracao } from "./integracao";
import { MOLDES, listarMoldes } from "./moldes";
import { MODELO_PADRAO, MOTORES, type AgentSpec } from "./tipos";

const VERSOES = ["2025-11-25", "2025-06-18", "2025-03-26"];

const CORS = {
	"access-control-allow-origin": "*",
	"access-control-allow-methods": "GET, POST, OPTIONS",
	"access-control-allow-headers": "content-type, authorization, mcp-protocol-version, mcp-session-id, accept",
	"access-control-expose-headers": "mcp-session-id",
};

const specSchema = {
	type: "object",
	required: ["id", "categoria", "descricao", "motor", "instrucoes"],
	properties: {
		id: { type: "string", description: "minúsculas, dígitos e hífen" },
		categoria: { type: "string", description: `molde: ${Object.keys(MOLDES).join(", ")}` },
		descricao: { type: "string", description: "para que serve o agente" },
		motor: { type: "string", enum: [...MOTORES] },
		modelo: {
			type: "string",
			description: `gemini/adk: gemini-... (Vertex AI pelo AI Gateway); cloudflare: @cf/... (Workers AI); decisao: @cf/cloudflare/clef ou clef-flash. Padrão: ${JSON.stringify(MODELO_PADRAO)}`,
		},
		instrucoes: { type: "string" },
		mcp: {
			type: "array",
			items: { type: "object", required: ["nome", "url"], properties: { nome: { type: "string" }, url: { type: "string" } } },
		},
		skillsPrefix: { type: "string", description: "pasta no R2 tnt-skills com as skills (opcional)" },
		perguntas: {
			type: "object",
			description:
				'só motor decisao: { nome: { type: "noul"|"choice"|"score", instructions, criteria? } }. choice: criteria = { opcao: descrição } (a opção "outro" é acrescentada); score: criteria = [níveis]',
		},
		limiar: { type: "number", description: "só motor decisao: confiança mínima de 0 a 1 (padrão 0.5)" },
	},
};

// Resumo que vai no initialize. O guia completo está em guia.md (ferramenta tnt_guia e resource tnt://guia).
const INSTRUCOES = [
	"Fábrica de agentes. Antes de criar ou usar agentes, leia tnt_guia (ou o resource tnt://guia).",
	"Para dar um agente a um Worker: tnt_orientar (reusa um existente ou indica molde e motor) → tnt_salvar_agente com workers (ou tnt_associar_worker para reusar) → tnt_integracao_worker (binding e código para o Worker).",
	"Motores: gemini (padrão) e adk com gemini-... no Vertex AI; cloudflare com @cf/... do Workers AI; decisao com o Clef. Tudo pelo AI Gateway.",
	"Todo agente de texto tem busca na web, leitura de páginas e navegador próprio.",
	"Um agente serve a vários Workers. Cada Worker usa os agentes associados a ele por RPC (entrypoint TntRpc, props.quem = nome do Worker).",
].join(" ");

const RESOURCES = [
	{ uri: "tnt://guia", name: "guia", title: "Guia de uso do tnt", mimeType: "text/markdown", texto: guia },
	...Object.entries(MOLDES).map(([id, texto]) => ({
		uri: `tnt://moldes/${id}`,
		name: `molde-${id}`,
		title: `Molde: ${id}`,
		mimeType: "text/markdown",
		texto,
	})),
];

const ID = { type: "string", description: "id do agente" };
const WORKER = { type: "string", description: "nome do Worker Cloudflare (o mesmo de props.quem no binding dele), ex.: wsm" };

export const TOOLS = [
	{
		name: "tnt_guia",
		description: "Guia de uso do tnt: fluxo para dar um agente a um Worker, campos da spec, motores, ferramentas dos agentes, associação e RPC.",
		inputSchema: { type: "object", properties: {} },
	},
	{
		name: "tnt_orientar",
		description:
			"Primeiro passo antes de criar um agente. Recebe a descrição do que o agente deve fazer e devolve: um agente existente que já sirva (reusar), ou o molde e o motor para criar um novo, com probabilidades (Clef), rascunho de spec e pendências.",
		inputSchema: { type: "object", required: ["pedido"], properties: { pedido: { type: "string", description: "o que o agente deve fazer e para qual Worker" } } },
	},
	{ name: "tnt_listar_moldes", description: "Lista as categorias de agente (moldes) com a premissa de cada uma.", inputSchema: { type: "object", properties: {} } },
	{
		name: "tnt_ler_molde",
		description: "Texto completo de um molde: premissa, quando usar, motor, ferramentas, instruções base, o que falta construir, invariantes.",
		inputSchema: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
	},
	{ name: "tnt_listar_agentes", description: "Agentes existentes, com descrição, motor e Workers associados a cada um.", inputSchema: { type: "object", properties: {} } },
	{ name: "tnt_obter_agente", description: "Spec completa de um agente e os Workers associados.", inputSchema: { type: "object", required: ["id"], properties: { id: ID } } },
	{
		name: "tnt_inspecionar_agente",
		description: "Spec gravada, Workers associados e o que a instância tem de fato (servidores MCP conectados, com estado).",
		inputSchema: { type: "object", required: ["id"], properties: { id: ID } },
	},
	{
		name: "tnt_salvar_agente",
		description:
			"Cria ou atualiza um agente a partir de uma spec (valida os invariantes) e associa os Workers listados em workers. Antes de criar, use tnt_orientar para ver se já existe um agente que sirva.",
		inputSchema: {
			type: "object",
			required: ["spec"],
			properties: { spec: specSchema, workers: { type: "array", items: WORKER, description: "Workers que vão usar o agente (opcional)" } },
		},
	},
	{
		name: "tnt_usar_agente",
		description: "Manda um texto para um agente e devolve a resposta dele (status ok | nao_encontrado | erro).",
		inputSchema: { type: "object", required: ["id", "texto"], properties: { id: ID, texto: { type: "string" } } },
	},
	{
		name: "tnt_remover_agente",
		description: "Apaga o agente, a memória dele e as associações com Workers.",
		inputSchema: { type: "object", required: ["id"], properties: { id: ID } },
	},
	{
		name: "tnt_associar_worker",
		description: "Associa um Worker a um agente existente: o Worker passa a poder usar o agente por RPC. Um agente pode ter vários Workers.",
		inputSchema: { type: "object", required: ["worker", "agente"], properties: { worker: WORKER, agente: ID } },
	},
	{
		name: "tnt_desassociar_worker",
		description: "Tira a associação de um Worker com um agente.",
		inputSchema: { type: "object", required: ["worker", "agente"], properties: { worker: WORKER, agente: ID } },
	},
	{ name: "tnt_listar_associacoes", description: "Lista os pares Worker ↔ agente.", inputSchema: { type: "object", properties: {} } },
	{
		name: "tnt_integracao_worker",
		description:
			"O que um Worker precisa para usar um agente: o binding para o wrangler.jsonc (com props.quem), os tipos e a chamada em TypeScript, e se a associação já existe.",
		inputSchema: { type: "object", required: ["worker", "agente"], properties: { worker: WORKER, agente: ID } },
	},
];

function completarSpec(spec: AgentSpec): AgentSpec {
	return { ...spec, modelo: spec.modelo || MODELO_PADRAO[spec.motor] };
}

export async function executar(env: Env, nome: string, a: Record<string, any>): Promise<unknown> {
	const fab = env.Fabrica.getByName("principal");
	switch (nome) {
		case "tnt_guia":
			return { texto: guia };
		case "tnt_orientar":
			return orientar(env, String(a.pedido ?? ""));
		case "tnt_listar_moldes":
			return listarMoldes();
		case "tnt_ler_molde":
			return MOLDES[a.id] ? { id: a.id, texto: MOLDES[a.id] } : { erro: `molde ${a.id} não existe. Moldes: ${Object.keys(MOLDES).join(", ")}` };
		case "tnt_listar_agentes":
			return fab.listarAgentes();
		case "tnt_obter_agente":
			return (await fab.obterAgente(a.id)) ?? { erro: `agente ${a.id} não existe; veja tnt_listar_agentes` };
		case "tnt_inspecionar_agente":
			return fab.inspecionarAgente(a.id);
		case "tnt_salvar_agente":
			return fab.salvarAgente(OPERADOR, completarSpec(a.spec), Array.isArray(a.workers) ? a.workers.map(String) : []);
		case "tnt_usar_agente":
			return fab.usar(OPERADOR, a.id, String(a.texto ?? ""));
		case "tnt_remover_agente":
			return fab.removerAgente(a.id);
		case "tnt_associar_worker":
			return fab.associar(String(a.worker ?? ""), String(a.agente ?? ""));
		case "tnt_desassociar_worker":
			return fab.desassociar(String(a.worker ?? ""), String(a.agente ?? ""));
		case "tnt_listar_associacoes":
			return fab.listarAssociacoes();
		case "tnt_integracao_worker": {
			const ag = await fab.obterAgente(String(a.agente ?? ""));
			if (!ag) return { ok: false, erro: `agente ${a.agente} não existe; veja tnt_listar_agentes` };
			try {
				return { ok: true, ...integracao(String(a.worker ?? ""), ag.id, ag.workers.includes(String(a.worker ?? ""))) };
			} catch (e) {
				return { ok: false, erro: String((e as Error)?.message ?? e) };
			}
		}
		default:
			throw new Error(`ferramenta desconhecida: ${nome}`);
	}
}

function json(body: unknown, status = 200) {
	return new Response(body === null ? null : JSON.stringify(body), {
		status,
		headers: { ...(body === null ? {} : { "content-type": "application/json; charset=utf-8" }), ...CORS },
	});
}

async function responder(env: Env, msg: any) {
	const { id, method, params } = msg ?? {};
	if (id === undefined || id === null) return null; // notificação
	try {
		switch (method) {
			case "initialize": {
				const pedida = params?.protocolVersion;
				return {
					jsonrpc: "2.0",
					id,
					result: {
						protocolVersion: VERSOES.includes(pedida) ? pedida : VERSOES[0],
						capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
						serverInfo: { name: "tnt", title: "TNT — TrainingNewTrainees", version: "0.1.0" },
						instructions: INSTRUCOES,
					},
				};
			}
			case "resources/list":
				return {
					jsonrpc: "2.0",
					id,
					result: { resources: RESOURCES.map(({ texto, ...r }) => r) },
				};
			case "resources/read": {
				const r = RESOURCES.find((x) => x.uri === params?.uri);
				if (!r) return { jsonrpc: "2.0", id, error: { code: -32002, message: `resource não encontrado: ${params?.uri}` } };
				return { jsonrpc: "2.0", id, result: { contents: [{ uri: r.uri, mimeType: r.mimeType, text: r.texto }] } };
			}
			case "resources/templates/list":
				return { jsonrpc: "2.0", id, result: { resourceTemplates: [] } };
			case "ping":
				return { jsonrpc: "2.0", id, result: {} };
			case "tools/list":
				return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
			case "tools/call": {
				try {
					const dados = await executar(env, params?.name, params?.arguments ?? {});
					return {
						jsonrpc: "2.0",
						id,
						result: {
							content: [{ type: "text", text: JSON.stringify(dados, null, 2) }],
							structuredContent: (typeof dados === "object" && dados !== null && !Array.isArray(dados) ? dados : { resultado: dados }) as Record<string, unknown>,
						},
					};
				} catch (e) {
					return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: String((e as Error)?.message ?? e) }], isError: true } };
				}
			}
			default:
				return { jsonrpc: "2.0", id, error: { code: -32601, message: `método desconhecido: ${method}` } };
		}
	} catch (e) {
		return { jsonrpc: "2.0", id, error: { code: -32603, message: String((e as Error)?.message ?? e) } };
	}
}

export async function handleMcp(request: Request, env: Env): Promise<Response> {
	if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
	if (request.method === "GET") return json({ error: "use POST" }, 405);
	if (request.method === "DELETE") return json(null, 204);
	if (request.method !== "POST") return json({ error: "método não suportado" }, 405);

	let corpo: any;
	try {
		corpo = await request.json();
	} catch {
		return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } }, 400);
	}
	if (Array.isArray(corpo)) {
		const res = (await Promise.all(corpo.map((m) => responder(env, m)))).filter(Boolean);
		return res.length ? json(res) : json(null, 202);
	}
	const r = await responder(env, corpo);
	return r ? json(r) : json(null, 202);
}
