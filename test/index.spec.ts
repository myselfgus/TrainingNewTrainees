import { describe, expect, it } from "vitest";
import { comOutro, validarSpec, type AgentSpec } from "../src/tipos";

const moldes = ["construcao", "conversa", "orquestracao", "memoria", "decisao"];
const base: AgentSpec = {
	id: "revisor",
	categoria: "construcao",
	descricao: "Revisa textos",
	motor: "gemini",
	modelo: "gemini-3.8-flash",
	instrucoes: "Você revisa textos.",
};
const decisao: AgentSpec = {
	...base,
	id: "roteador",
	categoria: "decisao",
	motor: "decisao",
	modelo: "@cf/cloudflare/clef",
	perguntas: { rota: { type: "choice", instructions: "Qual rota?", criteria: { a: "A", b: "B" } } },
	limiar: 0.6,
};

describe("validarSpec", () => {
	it("aceita spec válida em cada motor", () => {
		expect(validarSpec(base, moldes)).toEqual([]);
		expect(validarSpec({ ...base, modelo: "gemini-4-argon" }, moldes)).toEqual([]);
		expect(validarSpec({ ...base, motor: "adk" }, moldes)).toEqual([]);
		expect(validarSpec({ ...base, motor: "cloudflare", modelo: "@cf/zai-org/glm-5.3" }, moldes)).toEqual([]);
		expect(validarSpec(decisao, moldes)).toEqual([]);
	});

	it("recusa id, categoria e motor inválidos", () => {
		const erros = validarSpec({ ...base, id: "X", categoria: "nada", motor: "outro" as any }, moldes);
		expect(erros.some((e) => e.startsWith("id"))).toBe(true);
		expect(erros.some((e) => e.startsWith("categoria"))).toBe(true);
		expect(erros.some((e) => e.startsWith("motor"))).toBe(true);
	});

	it("recusa modelo incompatível com o motor e os prefixos removidos", () => {
		const m = (s: Partial<AgentSpec>) => validarSpec({ ...base, ...s }, moldes).some((e) => e.startsWith("modelo"));
		expect(m({ motor: "cloudflare", modelo: "gemini-3.8-flash" })).toBe(true);
		expect(m({ motor: "cloudflare", modelo: "anthropic:claude-opus-5-5" })).toBe(true);
		expect(m({ motor: "cloudflare", modelo: "google:gemini-3.8-flash" })).toBe(true);
		expect(m({ motor: "cloudflare", modelo: "@cf/cloudflare/clef" })).toBe(true);
		expect(m({ motor: "adk", modelo: "@cf/x/y" })).toBe(true);
	});

	it("motor decisao exige Clef e perguntas; perguntas só no decisao", () => {
		expect(validarSpec({ ...decisao, perguntas: {} }, moldes).some((e) => e.startsWith("perguntas"))).toBe(true);
		expect(validarSpec({ ...decisao, modelo: "@cf/zai-org/glm-5.3" }, moldes).some((e) => e.startsWith("modelo"))).toBe(true);
		expect(validarSpec({ ...decisao, limiar: 2 }, moldes).some((e) => e.startsWith("limiar"))).toBe(true);
		expect(validarSpec({ ...base, perguntas: decisao.perguntas }, moldes).some((e) => e.startsWith("perguntas"))).toBe(true);
	});

	it("recusa instruções vazias e MCP sem https", () => {
		const erros = validarSpec({ ...base, instrucoes: " ", mcp: [{ nome: "x", url: "http://a" }] }, moldes);
		expect(erros.some((e) => e.startsWith("instrucoes"))).toBe(true);
		expect(erros.some((e) => e.startsWith("mcp"))).toBe(true);
	});
});

describe("comOutro", () => {
	it("acrescenta a opção outro nas escolhas", () => {
		const r = comOutro(decisao.perguntas!);
		expect(Object.keys((r.rota as any).criteria)).toEqual(["a", "b", "outro"]);
	});
});

import { semAssinaturasAnteriores } from "../src/modelos";

describe("semAssinaturasAnteriores", () => {
	it("tira assinaturas e raciocínio só antes da última mensagem do usuário", () => {
		const sig = { google: { thoughtSignature: "x", outro: 1 } };
		const out = semAssinaturasAnteriores({
			prompt: [
				{ role: "user", content: [{ type: "text", text: "a" }] },
				{ role: "assistant", content: [{ type: "reasoning", text: "r" }, { type: "tool-call", providerOptions: sig }] },
				{ role: "user", content: [{ type: "text", text: "b" }] },
				{ role: "assistant", content: [{ type: "tool-call", providerOptions: sig }] },
			],
		});
		expect(out.prompt[1].content).toEqual([{ type: "tool-call", providerOptions: { google: { outro: 1 } } }]);
		expect(out.prompt[3].content[0].providerOptions).toEqual(sig);
	});
});
