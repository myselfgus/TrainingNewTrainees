// Agent1: uma classe Think que lê a própria spec.
// Motores: "gemini" (Gemini no Vertex AI) e "cloudflare" (Workers AI), ambos pelo AI Gateway.
// Todo Agent1 tem busca na web, leitura de páginas e navegador próprio, além dos MCP da spec.

import { Think, skills, type Session } from "@cloudflare/think";
import type { Env } from "../env";
import { REGRAS_BASE, ferramentasWeb } from "../ferramentas";
import { modeloGemini, modeloWorkersAI } from "../modelos";
import type { AgentSpec, Motorizado, Resposta } from "../tipos";

export class Agent1 extends Think<Env> implements Motorizado {
	maxSteps = 30;

	private spec(): AgentSpec | null {
		return this.getConfig<AgentSpec>();
	}

	getModel() {
		const s = this.spec();
		if (!s) throw new Error("agente sem spec");
		if (s.motor === "gemini") return modeloGemini(this.env, s.modelo);
		if (s.motor === "cloudflare") return modeloWorkersAI(this.env, s.modelo);
		throw new Error(`motor ${s.motor} não roda no Agent1`);
	}

	getTools() {
		return ferramentasWeb(this.env, this.ctx);
	}

	// "regras": fixas do tnt. "soul": instruções da spec. "memory": o que o modelo aprende e grava neste agente.
	configureSession(session: Session) {
		return session
			.withContext("regras", { provider: { get: async () => REGRAS_BASE } })
			.withContext("soul", { provider: { get: async () => this.spec()?.instrucoes ?? "" } })
			.withContext("memory", {
				description: "Fatos duráveis aprendidos nas conversas com este agente.",
				maxTokens: 2000,
			});
	}

	getSkills() {
		const p = this.spec()?.skillsPrefix;
		return p ? [skills.r2(this.env.SKILLS, { prefix: p })] : [];
	}

	// Grava a spec e deixa os servidores MCP da instância iguais aos da spec (remove os que saíram).
	async aplicar(spec: AgentSpec) {
		this.configure<AgentSpec>(spec);
		const desejados = new Map((spec.mcp ?? []).map((s) => [s.nome, s.url]));
		const estado = (this.getMcpServers() as any)?.servers ?? {};
		const atuais = new Map<string, string>(); // nome -> url
		for (const [id, srv] of Object.entries<any>(estado)) {
			const nome = srv?.name ?? id;
			const url = srv?.server_url ?? srv?.url ?? "";
			if (desejados.get(nome) !== url) await this.removeMcpServer(id);
			else atuais.set(nome, url);
		}
		for (const [nome, url] of desejados) if (!atuais.has(nome)) await this.addMcpServer(nome, url);
	}

	async descrever() {
		return this.spec();
	}

	// Lista o que a instância tem de fato: servidores MCP conectados.
	async inspecionar() {
		const estado = (this.getMcpServers() as any)?.servers ?? {};
		return Object.entries<any>(estado).map(([id, s]) => ({ id, nome: s?.name, url: s?.server_url, estado: s?.state }));
	}

	private textoDaMensagem(id?: string): string {
		const msg = id ? this.messages.find((m) => m.id === id) : [...this.messages].reverse().find((m) => m.role === "assistant");
		return (msg?.parts ?? [])
			.filter((p: any) => p.type === "text")
			.map((p: any) => p.text)
			.join("")
			.trim();
	}

	/**
	 * Cada pergunta vira uma submissão durável da fila do Think: o turno roda no ciclo do próprio agente,
	 * independente da chamada que o pediu. Se quem chamou cair no meio (timeout do cliente, RPC cancelado),
	 * o turno termina mesmo assim e a fila não fica presa; a próxima pergunta entra depois dele.
	 */
	async perguntar(texto: string): Promise<Resposta> {
		if (!this.spec()) return { status: "erro", erro: "agente sem spec" };
		const sub = await this.submitMessages([{ id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text: texto }] }]);
		const fim = await this.waitForSubmission(sub.submissionId, { timeoutMs: 15 * 60_000 });
		if (!fim) return { status: "erro", erro: "submissão não encontrada" };
		if (fim.status !== "completed") return { status: "erro", erro: fim.error ?? `turno ${fim.status}` };
		const resposta = this.textoDaMensagem(fim.messageId);
		if (!resposta) return { status: "erro", erro: "o modelo terminou o turno sem resposta em texto" };
		return { status: "ok", texto: resposta };
	}
}
