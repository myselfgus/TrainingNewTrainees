import construcao from "../moldes/construcao.md";
import conversa from "../moldes/conversa.md";
import decisao from "../moldes/decisao.md";
import memoria from "../moldes/memoria.md";
import orquestracao from "../moldes/orquestracao.md";

// Categorias de agente. Para adicionar uma: criar moldes/<id>.md e importar aqui.
export const MOLDES: Record<string, string> = { construcao, conversa, orquestracao, memoria, decisao };

export const IDS_MOLDES = Object.keys(MOLDES);

// Primeira frase depois de "**Premissa.**"
export function premissa(id: string): string {
	const m = MOLDES[id]?.match(/\*\*Premissa\.\*\*\s*([^\n]+)/);
	return m?.[1]?.split(". ")[0] ?? id;
}

export function listarMoldes() {
	return IDS_MOLDES.map((id) => ({ id, premissa: premissa(id) }));
}
