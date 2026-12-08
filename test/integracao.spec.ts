import { describe, expect, it } from "vitest";
import { integracao } from "../src/integracao";

describe("integracao", () => {
	it("devolve binding com props.quem do Worker e a chamada", () => {
		const r = integracao("wsm", "revisor", false);
		expect(r.wrangler.services[0]).toEqual({ binding: "TNT", service: "tnt", entrypoint: "TntRpc", props: { quem: "wsm" } });
		expect(r.codigo).toContain('env.TNT.usarAgente("wsm", "revisor", texto)');
		expect(r.passos[0]).toContain("tnt_associar_worker");
	});
	it("não pede associação quando já existe", () => {
		expect(integracao("wsm", "revisor", true).passos[0]).toContain("já está associado");
	});
	it("recusa nome de Worker inválido", () => {
		expect(() => integracao('w"; x', "revisor", false)).toThrow(/não é um nome de Worker válido/);
	});
});
