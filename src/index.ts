import { WorkerEntrypoint } from "cloudflare:workers";
import { orientar } from "./agentes/agent0";
import type { Env } from "./env";
import { OPERADOR } from "./fabrica";
import { integracao } from "./integracao";
import { handleMcp, TOOLS } from "./mcp";
import { MOLDES, listarMoldes } from "./moldes";
import { MODELO_PADRAO, type AgentSpec } from "./tipos";

export { Agent1 } from "./agentes/agent1";
export { AgentADK } from "./agentes/agent-adk";
export { AgentDecisao } from "./agentes/agent-decisao";
export { Fabrica } from "./fabrica";
// Runtime de execução isolada usado pelo navegador dos agentes (browser_execute).
export { CodemodeRuntime } from "@cloudflare/codemode";

// RPC para outros Workers. No wrangler do Worker que chama:
// "services": [{ "binding": "TNT", "service": "tnt", "entrypoint": "TntRpc", "props": { "quem": "<nome-do-worker>" } }]
// Com props.quem, a identidade vem da configuração do binding e o argumento `quem` é ignorado.
// Workers listados em OPERADORES (ex.: wdw) agem como operador: criam agentes para outros Workers e os associam.
export class TntRpc extends WorkerEntrypoint<Env, { quem?: string }> {
	private fab() {
		return this.env.Fabrica.getByName("principal");
	}
	private identidade(arg: string): string {
		const p = (this.ctx as unknown as { props?: { quem?: string } }).props?.quem?.trim();
		return p || arg;
	}
	private operador(arg: string): boolean {
		const lista = (this.env.OPERADORES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
		return lista.includes(this.identidade(arg));
	}
	private quem(arg: string): string {
		return this.operador(arg) ? OPERADOR : this.identidade(arg);
	}

	orientar(pedido: string) {
		return orientar(this.env, pedido);
	}
	listarMoldes() {
		return listarMoldes();
	}
	lerMolde(id: string) {
		return MOLDES[id] ?? null;
	}
	listarAgentes() {
		return this.fab().listarAgentes();
	}
	obterAgente(id: string) {
		return this.fab().obterAgente(id);
	}
	// Agentes associados ao Worker que chama.
	agentesDoWorker(quem: string) {
		return this.fab().agentesDoWorker(this.identidade(quem));
	}
	// Quem cria (sem ser operador) é associado. O operador associa os Workers em `workers`.
	salvarAgente(quem: string, spec: AgentSpec, workers: string[] = []) {
		const q = this.quem(quem);
		return this.fab().salvarAgente(q, { ...spec, modelo: spec.modelo || MODELO_PADRAO[spec.motor] }, q === OPERADOR ? workers : []);
	}
	usarAgente(quem: string, id: string, texto: string) {
		return this.fab().usar(this.quem(quem), id, texto);
	}
	// Só operador.
	async associarWorker(quem: string, worker: string, agente: string) {
		if (!this.operador(quem)) return { ok: false, erro: "só um operador (MCP ou Worker em OPERADORES) associa Workers" };
		return this.fab().associar(worker, agente);
	}
	async desassociarWorker(quem: string, worker: string, agente: string) {
		if (!this.operador(quem)) return { ok: false, erro: "só um operador (MCP ou Worker em OPERADORES) desassocia Workers" };
		return this.fab().desassociar(worker, agente);
	}
	// Binding, tipos e chamada que o Worker precisa para usar o agente.
	async integracaoWorker(worker: string, agente: string) {
		const a = await this.fab().obterAgente(agente);
		if (!a) return { ok: false, erro: `agente ${agente} não existe` };
		try {
			return { ok: true, ...integracao(worker, agente, a.workers.includes(worker)) };
		} catch (e) {
			return { ok: false, erro: String((e as Error)?.message ?? e) };
		}
	}
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const { pathname, origin } = new URL(request.url);
		if (pathname === "/mcp" || pathname.startsWith("/mcp/")) return handleMcp(request, env);
		if (pathname === "/" || pathname === "/api/health") {
			return Response.json({
				servico: "tnt",
				nome: "TNT — TrainingNewTrainees",
				mcp: `${origin}/mcp`,
				rpc: { service: "tnt", entrypoint: "TntRpc" },
				ferramentas: TOOLS.map((t) => t.name),
				moldes: Object.keys(MOLDES),
				motores: MODELO_PADRAO,
				gateway: env.AI_GATEWAY,
			});
		}
		return new Response("not found", { status: 404 });
	},
} satisfies ExportedHandler<Env>;
