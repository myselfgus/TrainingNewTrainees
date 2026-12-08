// Fábrica: guarda specs e associações (Worker ↔ agente) e é dona das instâncias (sub-agentes).
// Um agente é de todos: vários Workers podem ser associados ao mesmo agente.

import { Agent } from "agents";
import { AgentADK } from "./agentes/agent-adk";
import { AgentDecisao } from "./agentes/agent-decisao";
import { Agent1 } from "./agentes/agent1";
import type { Env } from "./env";
import { IDS_MOLDES } from "./moldes";
import { NOME_WORKER, validarSpec, type AgentSpec, type Motor, type Resposta } from "./tipos";

// Quem chama pelo MCP (ou um Worker listado em OPERADORES) é o operador: não passa por associação.
export const OPERADOR = "operador";


function classeDoMotor(motor: Motor) {
	if (motor === "adk") return AgentADK;
	if (motor === "decisao") return AgentDecisao;
	return Agent1;
}

export class Fabrica extends Agent<Env> {
	onStart() {
		this.sql`CREATE TABLE IF NOT EXISTS agentes (id TEXT PRIMARY KEY, spec TEXT NOT NULL, atualizado TEXT NOT NULL)`;
		// "quem" é o nome do Worker associado ao agente.
		this.sql`CREATE TABLE IF NOT EXISTS permissoes (quem TEXT NOT NULL, agente TEXT NOT NULL, PRIMARY KEY (quem, agente))`;
		this.sql`DELETE FROM permissoes WHERE agente NOT IN (SELECT id FROM agentes)`;
	}

	private ler(id: string): AgentSpec | null {
		const r = this.sql<{ spec: string }>`SELECT spec FROM agentes WHERE id = ${id}`;
		return r.length ? (JSON.parse(r[0]!.spec) as AgentSpec) : null;
	}

	private workersDe(agente: string): string[] {
		return this.sql<{ quem: string }>`SELECT quem FROM permissoes WHERE agente = ${agente} ORDER BY quem`.map((r) => r.quem);
	}

	private async instancia(spec: AgentSpec) {
		return this.subAgent(classeDoMotor(spec.motor) as typeof Agent1, spec.id);
	}

	/**
	 * Cria ou atualiza um agente e associa os Workers pedidos.
	 * Um Worker que salva por RPC (sem ser operador) é associado automaticamente.
	 */
	async salvarAgente(quem: string, spec: AgentSpec, workers: string[] = []) {
		const erros = validarSpec(spec, IDS_MOLDES);
		for (const w of workers) if (!NOME_WORKER.test(w)) erros.push(`workers: "${w}" não é um nome de Worker válido`);
		if (erros.length) return { ok: false as const, erros };

		const anterior = this.ler(spec.id);
		if (anterior && anterior.motor !== spec.motor)
			return { ok: false as const, erros: ["motor: não muda num agente existente; remova e crie de novo"] };

		// Instância primeiro: se aplicar falhar (ex.: MCP inacessível), nada é gravado.
		try {
			await (await this.instancia(spec)).aplicar(spec);
		} catch (e) {
			return { ok: false as const, erros: [`instância: ${String((e as Error)?.message ?? e)}`] };
		}
		const json = JSON.stringify(spec);
		const agora = new Date().toISOString();
		this.sql`INSERT INTO agentes (id, spec, atualizado) VALUES (${spec.id}, ${json}, ${agora})
		         ON CONFLICT(id) DO UPDATE SET spec = ${json}, atualizado = ${agora}`;
		const associar = new Set(workers);
		if (quem !== OPERADOR) associar.add(quem);
		for (const w of associar) this.sql`INSERT OR IGNORE INTO permissoes (quem, agente) VALUES (${w}, ${spec.id})`;
		return { ok: true as const, id: spec.id, criado: !anterior, workers: this.workersDe(spec.id) };
	}

	listarAgentes() {
		return this.sql<{ spec: string; atualizado: string }>`SELECT spec, atualizado FROM agentes ORDER BY id`.map((r) => {
			const s = JSON.parse(r.spec) as AgentSpec;
			return {
				id: s.id,
				categoria: s.categoria,
				motor: s.motor,
				modelo: s.modelo,
				descricao: s.descricao,
				workers: this.workersDe(s.id),
				atualizado: r.atualizado,
			};
		});
	}

	obterAgente(id: string) {
		const spec = this.ler(id);
		return spec ? { ...spec, workers: this.workersDe(id) } : null;
	}

	// Spec gravada + Workers associados + o que a instância tem de fato (servidores MCP conectados).
	async inspecionarAgente(id: string) {
		const spec = this.ler(id);
		if (!spec) return { ok: false, erro: "não encontrado" };
		const inst = await this.instancia(spec);
		return { ok: true, spec, workers: this.workersDe(id), instancia: { mcp: await (inst as any).inspecionar() } };
	}

	async removerAgente(id: string) {
		const spec = this.ler(id);
		if (!spec) return { ok: false, erro: "não encontrado" };
		this.deleteSubAgent(classeDoMotor(spec.motor) as typeof Agent1, id);
		this.sql`DELETE FROM agentes WHERE id = ${id}`;
		this.sql`DELETE FROM permissoes WHERE agente = ${id}`;
		return { ok: true };
	}

	associar(worker: string, agente: string) {
		if (!NOME_WORKER.test(worker ?? "")) return { ok: false, erro: "worker: nome do Worker (minúsculas, dígitos e hífen)" };
		if (!this.ler(agente)) return { ok: false, erro: `agente ${agente} não existe` };
		this.sql`INSERT OR IGNORE INTO permissoes (quem, agente) VALUES (${worker}, ${agente})`;
		return { ok: true, agente, workers: this.workersDe(agente) };
	}

	desassociar(worker: string, agente: string) {
		const antes = this.sql`SELECT 1 FROM permissoes WHERE quem = ${worker} AND agente = ${agente}`.length;
		if (!antes) return { ok: false, erro: `${worker} não está associado a ${agente}` };
		this.sql`DELETE FROM permissoes WHERE quem = ${worker} AND agente = ${agente}`;
		return { ok: true, agente, workers: this.workersDe(agente) };
	}

	listarAssociacoes() {
		return this.sql<{ quem: string; agente: string }>`SELECT quem AS worker, agente FROM permissoes ORDER BY quem, agente` as unknown as {
			worker: string;
			agente: string;
		}[];
	}

	// Agentes associados a um Worker, com a descrição de cada um.
	agentesDoWorker(worker: string) {
		const ids = this.sql<{ agente: string }>`SELECT agente FROM permissoes WHERE quem = ${worker} ORDER BY agente`.map((r) => r.agente);
		return ids.map((id) => {
			const s = this.ler(id)!;
			return { id, descricao: s.descricao, motor: s.motor, modelo: s.modelo };
		});
	}

	async usar(quem: string, id: string, texto: string): Promise<Resposta> {
		const spec = this.ler(id);
		if (!spec) return { status: "nao_encontrado", erro: `agente ${id} não existe` };
		if (quem !== OPERADOR) {
			const ok = this.sql`SELECT 1 FROM permissoes WHERE quem = ${quem} AND agente = ${id}`;
			if (!ok.length)
				return { status: "negado", erro: `${quem} não está associado a ${id}. Associe com tnt_associar_worker (worker: "${quem}", agente: "${id}").` };
		}
		if (!texto.trim()) return { status: "erro", erro: "texto vazio" };
		try {
			return await (await this.instancia(spec)).perguntar(texto);
		} catch (e) {
			return { status: "erro", erro: String((e as Error)?.message ?? e) };
		}
	}
}
