// Agent0: orienta quem chega ao tnt querendo um agente.
// Usa o Clef (modelo de decisão, pelo AI Gateway): escolhe molde e motor e responde perguntas sim/não.
// O Clef não escreve texto; a orientação vem do molde escolhido.
// Só declara "decidido" quando a escolha passa dos limiares abaixo; o resto vira pendência.

import type { Env } from "../env";
import { clef, confianca, type RespostaClef } from "../modelos";
import { IDS_MOLDES, MOLDES, listarMoldes, premissa } from "../moldes";
import { MODELO_PADRAO, type Motor, type PerguntaClef } from "../tipos";

export const MODELO_AGENT0 = "@cf/cloudflare/clef";

// Limiares do Agent0.
export const LIMIAR_CATEGORIA = 0.6; // probabilidade mínima do molde escolhido
export const LIMIAR_MOTOR = 0.5; // probabilidade mínima do motor escolhido
export const LIMIAR_CLARO = 0.5; // pedido_claro mínimo
export const LIMIAR_PRODUCAO = 0.5; // abaixo disso o pedido é de agente de desenvolvimento, não do tnt
export const LIMIAR_REUSO = 0.6; // probabilidade mínima para indicar um agente existente
export const FAIXA_INCERTA: [number, number] = [0.3, 0.7]; // sim/não nessa faixa vira pendência de confirmação

const MOTORES_DESCRITOS: Record<Exclude<Motor, "decisao">, string> = {
	gemini:
		"Gemini (Vertex AI): agente de texto com ferramentas, web e navegador; também lê imagem, áudio, vídeo e PDF. Padrão para a maioria dos agentes.",
	adk: "Google ADK com Gemini: fluxos de vários passos, agentes sequenciais/paralelos, ecossistema Google.",
	cloudflare: "Modelo aberto do Workers AI (GLM 5.3): quando o agente precisa rodar num modelo aberto hospedado na Cloudflare.",
};

function sim(r: RespostaClef | undefined): number | undefined {
	return typeof r?.noul === "number" ? r.noul : undefined;
}
function prob(r: RespostaClef | undefined): number {
	return r?.choice && r.probabilities ? (r.probabilities[r.choice] ?? 0) : 0;
}

export async function orientar(env: Env, pedido: string) {
	const questions: Record<string, PerguntaClef> = {
		categoria: {
			type: "choice",
			instructions: "Qual categoria de agente atende melhor a este pedido?",
			criteria: {
				...Object.fromEntries(IDS_MOLDES.map((id) => [id, premissa(id)])),
				outro: "Nenhuma das categorias acima.",
			},
		},
		motor: {
			type: "choice",
			instructions: "Qual motor combina com o que o agente vai fazer? (só vale se a categoria não for decisão)",
			criteria: MOTORES_DESCRITOS,
		},
		precisa_ferramentas: {
			type: "noul",
			instructions: "O agente precisa agir em sistemas externos além da web (ler ou gravar em outro serviço da conta)?",
		},
		precisa_memoria: {
			type: "noul",
			instructions: "O agente precisa lembrar de informações entre conversas diferentes?",
		},
		producao: {
			type: "noul",
			instructions:
				"O agente vai rodar em produção dentro de um Worker, atendendo quem usa esse Worker (uma pessoa ou um sistema consumidor), e não ajudar a desenvolver o código do projeto (escrever, revisar, testar ou otimizar código)?",
		},
		pedido_claro: {
			type: "noul",
			instructions: "O pedido diz o que o agente deve fazer e para quem ou para qual sistema?",
		},
	};

	// Agentes que já existem: o primeiro passo é reusar (associar o Worker) em vez de criar outro.
	const catalogo = ((await env.Fabrica.getByName("principal").listarAgentes()) as { id: string; descricao: string; workers: string[] }[]).slice(0, 60);
	if (catalogo.length)
		questions.reusar = {
			type: "choice",
			instructions: "Algum agente existente já faz o que o pedido descreve, de modo que bastaria usá-lo?",
			criteria: {
				...Object.fromEntries(catalogo.map((a) => [a.id, a.descricao.slice(0, 300)])),
				nenhum: "Nenhum agente existente faz isso.",
			},
		};

	let answers: Record<string, RespostaClef> | null = null;
	let falha: string | undefined;
	try {
		answers = await clef(env, MODELO_AGENT0, pedido, questions);
	} catch (e) {
		falha = String((e as Error)?.message ?? e);
	}

	if (!answers) return { decidido: false, erro: `Clef: ${falha ?? "sem resposta"}` };

	const categoriaEscolhida = answers.categoria?.choice;
	const pCategoria = prob(answers.categoria);
	// Molde decisão usa sempre o motor decisao (Clef); nos outros, o Clef escolhe entre os motores de texto.
	const motor: Motor =
		categoriaEscolhida === "decisao" ? "decisao" : ((answers.motor?.choice as Motor | undefined) ?? "gemini");
	const pMotor = categoriaEscolhida === "decisao" ? 1 : prob(answers.motor);
	const claro = sim(answers.pedido_claro) ?? 0;
	const ferramentas = sim(answers.precisa_ferramentas) ?? 0;
	const memoria = sim(answers.precisa_memoria) ?? 0;

	const pendencias: string[] = [];
	const producao = sim(answers.producao) ?? 0;
	if (producao < LIMIAR_PRODUCAO)
		pendencias.push(
			`Parece um agente de desenvolvimento (producao = ${producao.toFixed(2)}). O tnt cria agentes de produção dos Workers; escrever, revisar, testar, pesquisar e otimizar código são os subagentes do WDW (builder, reviewer, tester, researcher, optimizer), que todo projeto já tem.`,
		);
	const reusoId = answers.reusar?.choice;
	const pReuso = prob(answers.reusar);
	const reusar =
		reusoId && reusoId !== "nenhum" && reusoId !== "outro" && pReuso >= LIMIAR_REUSO
			? { agente: reusoId, probabilidade: Number(pReuso.toFixed(4)), workers: catalogo.find((a) => a.id === reusoId)?.workers ?? [] }
			: null;
	if (reusar)
		pendencias.push(
			`Já existe o agente ${reusar.agente} (${pReuso.toFixed(2)}): em vez de criar outro, associe o Worker a ele com tnt_associar_worker e veja a integração com tnt_integracao_worker.`,
		);
	if (claro < LIMIAR_CLARO)
		pendencias.push("Pedido pouco claro: diga o que o agente faz e para quem ou para qual sistema (campo descricao).");
	if (!categoriaEscolhida || categoriaEscolhida === "outro")
		pendencias.push("Nenhum molde serve: escreva um molde novo em moldes/ antes de criar o agente.");
	else if (pCategoria < LIMIAR_CATEGORIA)
		pendencias.push(
			`Molde incerto (${categoriaEscolhida} com ${pCategoria.toFixed(2)}, mínimo ${LIMIAR_CATEGORIA}): confira as probabilidades e escolha o molde.`,
		);
	if (motor !== "decisao" && pMotor < LIMIAR_MOTOR)
		pendencias.push(
			`Motor incerto (${motor} com ${pMotor.toFixed(2)}, mínimo ${LIMIAR_MOTOR}): escolha o motor; o padrão do tnt é gemini.`,
		);
	if (ferramentas >= FAIXA_INCERTA[1])
		pendencias.push("Precisa de ferramentas além da web: liste os servidores MCP no campo mcp ou construa o que faltar.");
	else if (ferramentas > FAIXA_INCERTA[0])
		pendencias.push(
			`Incerto se precisa de ferramentas além da web (${ferramentas.toFixed(2)}): confirme e, se sim, preencha mcp.`,
		);
	if (memoria >= FAIXA_INCERTA[1])
		pendencias.push("Precisa de memória entre conversas: leia o molde memoria (a memória pronta é por agente).");
	else if (memoria > FAIXA_INCERTA[0]) pendencias.push(`Incerto se precisa de memória entre conversas (${memoria.toFixed(2)}).`);
	if (motor === "decisao")
		pendencias.push("Defina as perguntas fechadas (campo perguntas) e o limiar de confiança (campo limiar).");

	const valido = !!categoriaEscolhida && categoriaEscolhida !== "outro" && !!MOLDES[categoriaEscolhida];
	const decidido = valido && producao >= LIMIAR_PRODUCAO && pCategoria >= LIMIAR_CATEGORIA && claro >= LIMIAR_CLARO && (motor === "decisao" || pMotor >= LIMIAR_MOTOR);

	return {
		decidido,
		reusar,
		limiares: { producao: LIMIAR_PRODUCAO, reuso: LIMIAR_REUSO, categoria: LIMIAR_CATEGORIA, motor: LIMIAR_MOTOR, pedido_claro: LIMIAR_CLARO, faixa_incerta: FAIXA_INCERTA },
		modelo: MODELO_AGENT0,
		respostas: answers, // probabilidades brutas do Clef
		confianca: { categoria: confianca(answers.categoria), motor: confianca(answers.motor) },
		categoria: categoriaEscolhida,
		motor,
		molde: valido ? MOLDES[categoriaEscolhida!] : undefined,
		rascunho_spec: valido
			? {
					id: "<defina>",
					categoria: categoriaEscolhida,
					descricao: "<para que serve>",
					motor,
					modelo: MODELO_PADRAO[motor],
					instrucoes: "<parta das instruções base do molde>",
					...(motor === "decisao"
						? {
								perguntas: {
									"<nome>": { type: "choice", instructions: "<pergunta>", criteria: { "<opcao>": "<descrição>" } },
								},
								limiar: 0.5,
							}
						: { mcp: [] }),
				}
			: undefined,
		pendencias,
	};
}
