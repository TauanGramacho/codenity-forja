import type { Escrita } from "./dados";

export const prefixoAuditoria = "sistema/auditoria/";
const ocultos = new Set(["senha"]);
const descrever = (v: unknown) => v === undefined || v === "" || v === null ? "vazio" : typeof v === "string" ? v : JSON.stringify(v);

export type RegistroAuditoria = {
  id: string; acao: string; alvo: string; por: string; em: string;
  mudancas: { campo: string; antes: string; depois: string }[];
};

export function auditar(por: string, acao: string, alvo: string, antes: object | undefined, depois: object | undefined): Escrita {
  const a = (antes ?? {}) as Record<string, unknown>, d = (depois ?? {}) as Record<string, unknown>;
  const mudancas = [...new Set([...Object.keys(a), ...Object.keys(d)])]
    .filter(campo => campo !== "id" && JSON.stringify(a[campo]) !== JSON.stringify(d[campo]))
    .map(campo => ocultos.has(campo) ? { campo, antes: "protegida", depois: "alterada" }
      : { campo, antes: descrever(a[campo]).slice(0, 300), depois: descrever(d[campo]).slice(0, 300) });
  const id = crypto.randomUUID();
  const valor: RegistroAuditoria = { id, acao, alvo, por, em: new Date().toISOString(), mudancas };
  return { chave: prefixoAuditoria + valor.em + "/" + id, valor, tx: null };
}
