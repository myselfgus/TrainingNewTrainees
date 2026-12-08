// AgentDecisao: motor "decisao". Responde perguntas fechadas da spec sobre o texto recebido,
// com o modelo de decisão Clef (pelo AI Gateway). Não escreve texto livre: devolve, como JSON,
// a escolha de cada pergunta, as probabilidades, a confiança e quais ficaram abaixo do limiar.
// Abaixo do limiar a decisão é marcada para voltar a um humano ou a um agente de texto.

import { Agent } from "agents";
import type { Env } from "../env";
import { clef, confianca, type RespostaClef } from "../modelos";
import { traceAgent, traceModel } from "../tracing";
import { LIMIAR_PADRAO, comOutro, type AgentSpec, type Motorizado, type Resposta } from "../tipos";

type Estado = { spec: AgentSpec | null };

function decisao(r: RespostaClef | undefined): string | number | boolean | null {
	if (!r) return null;
	if (typeof r.choice === "string") return r.choice;
	if (typeof r.noul === "number") return r.noul >= 0.5;
	if (typeof r.score === "number") return r.score;
	return null;
}

export class AgentDecisao extends Agent<Env, Estado> implements Motorizado {
	initialState: Estado = { spec: null };

	async aplicar(spec: AgentSpec) {
		this.setState({ spec });
	}

	async descrever() {
		return this.state.spec;
	}

	async inspecionar() {
		return [];
	}

	async perguntar(texto: string): Promise<Resposta> {
		const spec = this.state.spec;
		if (!spec?.perguntas) return { status: "erro", erro: "agente sem perguntas" };
		const limiar = spec.limiar ?? LIMIAR_PADRAO;
		let answers: Record<string, RespostaClef>;
		try {
			// O contexto fixo (instrucoes) vai junto do estado avaliado.
			answers = await traceAgent(spec.id, this.name, null, "perguntar", () =>
				traceModel(spec.modelo, () => clef(this.env, spec.modelo, `${spec.instrucoes}\n\n---\n\n${texto}`, comOutro(spec.perguntas!))),
			);
		} catch (e) {
			return { status: "erro", erro: String((e as Error)?.message ?? e) };
		}
		const decisoes: Record<string, unknown> = {};
		const abaixo: string[] = [];
		for (const nome of Object.keys(spec.perguntas)) {
			const r = answers[nome];
			const c = confianca(r);
			const d = decisao(r);
			decisoes[nome] = { decisao: d, confianca: Number(c.toFixed(4)), bruto: r ?? null };
			if (c < limiar || d === "outro") abaixo.push(nome);
		}
		return {
			status: "ok",
			texto: JSON.stringify({ limiar, decidido: abaixo.length === 0, abaixo_do_limiar: abaixo, decisoes }),
		};
	}
}
