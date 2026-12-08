// Tipos e invariantes do tnt. Ver AGENTS.md.

// gemini: Agent1 (Think) com Gemini no Vertex AI pelo AI Gateway.
// adk: AgentADK (Google ADK) com Gemini no Vertex AI pelo AI Gateway.
// cloudflare: Agent1 (Think) com modelo do Workers AI pelo AI Gateway.
// decisao: AgentDecisao com o modelo de decisão Clef (não escreve texto, devolve probabilidades).
export const MOTORES = ["gemini", "adk", "cloudflare", "decisao"] as const;
export type Motor = (typeof MOTORES)[number];

export type ServidorMcp = { nome: string; url: string };

// Pergunta fechada do Clef (motor decisao).
export type PerguntaClef =
	| { type: "noul"; instructions: string }
	| { type: "choice"; instructions: string; criteria: Record<string, string> }
	| { type: "score"; instructions: string; criteria: string[] };

// Um agente do catálogo. Criar agente = gravar uma destas na Fábrica.
export interface AgentSpec {
	id: string;
	categoria: string; // id de um molde em moldes/
	descricao: string; // para que serve (é o que outros agentes leem para escolher)
	motor: Motor;
	modelo: string;
	instrucoes: string;
	mcp?: ServidorMcp[]; // ferramentas além de web e navegador
	skillsPrefix?: string; // pasta no R2 tnt-skills, ex.: "revisor/"
	perguntas?: Record<string, PerguntaClef>; // só motor decisao
	limiar?: number; // só motor decisao: confiança mínima (0 a 1). Padrão 0.5
}

// Modelo usado quando a spec não define um.
export const MODELO_PADRAO: Record<Motor, string> = {
	gemini: "gemini-3.8-flash",
	adk: "gemini-3.8-flash",
	cloudflare: "@cf/zai-org/glm-5.3",
	decisao: "@cf/cloudflare/clef",
};

export const MODELOS_CLEF = ["@cf/cloudflare/clef", "@cf/cloudflare/clef-flash"];
export const LIMIAR_PADRAO = 0.5;

// Interface que toda classe de motor implementa.
export interface Motorizado {
	aplicar(spec: AgentSpec): Promise<void>;
	perguntar(texto: string): Promise<Resposta>;
	descrever(): Promise<AgentSpec | null>;
}

export type Resposta =
	| { status: "ok"; texto: string }
	| { status: "erro"; erro: string }
	| { status: "negado"; erro: string }
	| { status: "nao_encontrado"; erro: string };

// Nome de Worker Cloudflare (o mesmo de props.quem no binding dele).
export const NOME_WORKER = /^[a-z0-9][a-z0-9-]{0,62}$/;

const ID = /^[a-z0-9][a-z0-9-]{0,46}[a-z0-9]$/;
const NOME_PERGUNTA = /^[a-z0-9_]{1,48}$/;

// Devolve a lista de regras violadas; vazia = spec válida.
export function validarSpec(spec: Partial<AgentSpec>, moldes: string[]): string[] {
	const erros: string[] = [];
	if (!spec.id || !ID.test(spec.id)) erros.push("id: minúsculas, dígitos e hífen, 2 a 48 caracteres");
	if (!spec.categoria || !moldes.includes(spec.categoria))
		erros.push(`categoria: uma de ${moldes.join(", ")}`);
	if (!spec.motor || !MOTORES.includes(spec.motor)) erros.push(`motor: um de ${MOTORES.join(", ")}`);
	if (!spec.descricao?.trim()) erros.push("descricao: texto não vazio");
	if (!spec.instrucoes?.trim()) erros.push("instrucoes: texto não vazio");
	const m = spec.modelo ?? "";
	if ((spec.motor === "gemini" || spec.motor === "adk") && !/^gemini-[a-z0-9.-]+$/.test(m))
		erros.push("modelo: para motor gemini/adk use um id gemini-... (ex.: gemini-3.8-flash, gemini-4-argon)");
	if (spec.motor === "cloudflare" && (!/^@cf\/[a-z0-9._-]+\/[a-z0-9._-]+$/.test(m) || MODELOS_CLEF.includes(m)))
		erros.push("modelo: para motor cloudflare use um modelo de texto do Workers AI (@cf/...)");
	if (spec.motor === "decisao") {
		if (!MODELOS_CLEF.includes(m)) erros.push(`modelo: para motor decisao use ${MODELOS_CLEF.join(" ou ")}`);
		const ps = Object.entries(spec.perguntas ?? {});
		if (!ps.length) erros.push("perguntas: o motor decisao precisa de ao menos uma pergunta");
		if (ps.length > 64) erros.push("perguntas: no máximo 64");
		for (const [nome, p] of ps) {
			if (!NOME_PERGUNTA.test(nome)) erros.push(`perguntas.${nome}: nome com minúsculas, dígitos e _`);
			if (!p || !["noul", "choice", "score"].includes((p as any).type))
				erros.push(`perguntas.${nome}: type noul, choice ou score`);
			else if (!p.instructions?.trim()) erros.push(`perguntas.${nome}: instructions não vazio`);
			else if (p.type === "choice" && Object.keys(p.criteria ?? {}).length < 2)
				erros.push(`perguntas.${nome}: choice precisa de ao menos 2 opções em criteria`);
			else if (p.type === "score" && (!Array.isArray(p.criteria) || p.criteria.length < 2))
				erros.push(`perguntas.${nome}: score precisa de ao menos 2 níveis em criteria`);
		}
		if (spec.limiar !== undefined && !(spec.limiar >= 0 && spec.limiar <= 1)) erros.push("limiar: número de 0 a 1");
	} else if (spec.perguntas || spec.limiar !== undefined) {
		erros.push("perguntas/limiar: só no motor decisao");
	}
	for (const s of spec.mcp ?? []) {
		if (!s?.nome || !/^https:\/\//.test(s?.url ?? "")) erros.push("mcp: cada item precisa de nome e url https://");
	}
	return erros;
}

// Toda escolha do Clef ganha a opção "outro": o modelo não responde "não sei".
export function comOutro(perguntas: Record<string, PerguntaClef>): Record<string, PerguntaClef> {
	return Object.fromEntries(
		Object.entries(perguntas).map(([k, p]) =>
			p.type === "choice" && !("outro" in p.criteria)
				? [k, { ...p, criteria: { ...p.criteria, outro: "Nenhuma das opções acima." } }]
				: [k, p],
		),
	);
}
