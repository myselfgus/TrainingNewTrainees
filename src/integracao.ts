// O que um Worker precisa ter para usar um agente do tnt: binding com a identidade dele e a chamada.

import { NOME_WORKER } from "./tipos";

export function integracao(worker: string, agente: string, associado: boolean) {
	if (!NOME_WORKER.test(worker ?? "")) throw new Error(`worker: "${worker}" não é um nome de Worker válido (minúsculas, dígitos e hífen)`);
	return {
		worker,
		agente,
		associado,
		passos: [
			associado
				? `O Worker ${worker} já está associado ao agente ${agente}.`
				: `Associe o Worker: tnt_associar_worker { worker: "${worker}", agente: "${agente}" }.`,
			`No wrangler.jsonc do Worker ${worker}, em "services", acrescente o binding abaixo (props.quem é a identidade do Worker no tnt; não mude).`,
			"No código, chame env.TNT.usarAgente como no exemplo. A resposta tem status ok | negado | nao_encontrado | erro.",
			"Rode o typecheck, os testes e o deploy do Worker.",
		],
		wrangler: {
			services: [{ binding: "TNT", service: "tnt", entrypoint: "TntRpc", props: { quem: worker } }],
		},
		tipos: [
			"// env.d.ts / tipos do Worker",
			"type RespostaTnt =",
			'  | { status: "ok"; texto: string }',
			'  | { status: "negado" | "nao_encontrado" | "erro"; erro: string };',
			"interface Env {",
			"  TNT: Service & {",
			"    usarAgente(quem: string, agente: string, texto: string): Promise<RespostaTnt>;",
			"    agentesDoWorker(quem: string): Promise<{ id: string; descricao: string; motor: string; modelo: string }[]>;",
			"  };",
			"}",
		].join("\n"),
		codigo: [
			`const r = await env.TNT.usarAgente("${worker}", "${agente}", texto);`,
			'if (r.status !== "ok") throw new Error(`tnt ${r.status}: ${r.erro}`);',
			"return r.texto;",
		].join("\n"),
	};
}
