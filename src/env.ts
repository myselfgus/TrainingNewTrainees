import type { Fabrica } from "./fabrica";

export interface Env {
	AI: Ai; // Workers AI e AI Gateway (todo modelo passa pelo gateway AI_GATEWAY)
	BROWSER: Fetcher; // Browser Run: navegador próprio de cada agente
	LOADER: WorkerLoader; // execução isolada do código que o modelo escreve para o navegador
	SKILLS: R2Bucket;
	Fabrica: DurableObjectNamespace<Fabrica>;
	AI_GATEWAY: string; // gateway com BYOK do provedor google-vertex-ai
	VERTEX_PROJECT_ID: string;
	VERTEX_LOCATION: string;
	OPERADORES: string; // Workers (nome em props.quem) que agem como operador, separados por vírgula
}
