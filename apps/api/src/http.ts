import type { z } from "zod";
import { pode, type Permissao, type Pessoa } from "@codenity/shared";
import type { Contexto } from "./contexto";

export class Falha extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

export function exigir(teste: unknown, status: number, mensagem: string): asserts teste {
  if (!teste) throw new Falha(status, mensagem);
}

export const json = (dados: unknown, status = 200, headers: HeadersInit = {}) => {
  const h = new Headers(headers);
  h.set("cache-control", "no-store");
  return Response.json(dados, { status, headers: h });
};

export async function corpo<T>(req: Request, esquema: z.ZodType<T>) {
  exigir(req.headers.get("content-type")?.toLowerCase().split(";")[0]?.trim() === "application/json", 415, "Envie JSON.");
  const texto = await req.text();
  exigir(texto.length <= 64_000, 413, "Dados grandes demais.");
  let bruto: unknown;
  try { bruto = JSON.parse(texto); } catch { throw new Falha(400, "JSON inválido."); }
  const r = esquema.safeParse(bruto);
  if (!r.success) {
    const campo = r.error.issues[0]?.path.join(".");
    throw new Falha(400, campo ? "Revise o campo " + campo + "." : "Dados inválidos.");
  }
  return r.data;
}

export type Pedido = {
  req: Request;
  url: URL;
  params: Record<string, string>;
  ip: string;
  ctx: Contexto;
  eu: Pessoa;
};

type Metodo = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Opcoes = { publica?: boolean; permissao?: Permissao };
export type Rota = { metodo: Metodo; padrao: RegExp; nomes: string[]; opcoes: Opcoes; tratar: (p: Pedido) => Promise<Response> };

export function rota(metodo: Metodo, caminho: string, opcoes: Opcoes, tratar: Rota["tratar"]): Rota {
  const nomes: string[] = [];
  const padrao = new RegExp("^" + caminho.replace(/:([a-zA-Z]+)/g, (_, nome: string) => { nomes.push(nome); return "([^/]+)"; }) + "$");
  return { metodo, padrao, nomes, opcoes, tratar };
}

export function encontrar(rotas: Rota[], metodo: string, caminho: string) {
  let existe = false;
  for (const r of rotas) {
    const m = r.padrao.exec(caminho);
    if (!m) continue;
    existe = true;
    if (r.metodo !== metodo) continue;
    const params = Object.fromEntries(r.nomes.map((n, i) => [n, decodeURIComponent(m[i + 1] ?? "")]));
    return { rota: r, params };
  }
  throw existe ? new Falha(405, "Método não permitido.") : new Falha(404, "Rota não encontrada.");
}

export const exigirPermissao = (eu: Pessoa, permissao: Permissao) => exigir(pode(eu.perfil, permissao), 403, "Você não tem permissão para isso.");
