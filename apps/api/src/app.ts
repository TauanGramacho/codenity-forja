import { Conflito } from "@codenity/db";
import { LimiteExcedido, pessoa } from "@codenity/auth";
import type { Contexto } from "./contexto";
import { encontrar, exigir, exigirPermissao, Falha, json, type Rota } from "./http";
import { rotasAuth } from "./rotas/auth";
import { rotasAuditoria } from "./rotas/auditoria";
import { rotasClientes } from "./rotas/clientes";
import { rotasProjetos } from "./rotas/projetos";
import { rotasUsuarios } from "./rotas/usuarios";

export const rotas: Rota[] = [...rotasAuth, ...rotasUsuarios, ...rotasClientes, ...rotasProjetos, ...rotasAuditoria];

const liberadasSemTrocar = new Set(["/api/sessao", "/api/senha"]);

export function criarApp(ctx: Contexto) {
  async function tratar(req: Request, ip: string) {
    const url = new URL(req.url);
    if (req.method !== "GET" && req.method !== "HEAD") {
      const recebida = req.headers.get("origin");
      exigir(req.headers.get("sec-fetch-site") !== "cross-site" && (!recebida || recebida === (ctx.origem ?? url.origin)), 403, "Origem inválida.");
    }
    const { rota, params } = encontrar(rotas, req.method === "HEAD" ? "GET" : req.method, url.pathname);
    if (rota.opcoes.publica) return rota.tratar({ req, url, params, ip, ctx, eu: undefined! });
    const email = ctx.sessoes.dono(req);
    const u = email ? (await ctx.contas.porEmail(email))?.valor : undefined;
    exigir(u?.ativo, 401, "Entre para continuar.");
    const eu = pessoa(u);
    exigir(!eu.trocarSenha || liberadasSemTrocar.has(url.pathname), 403, "Troque a senha para continuar.");
    if (rota.opcoes.permissao) exigirPermissao(eu, rota.opcoes.permissao);
    return rota.tratar({ req, url, params, ip, ctx, eu });
  }

  return async function fetch(req: Request, ip: string) {
    try {
      return await tratar(req, ip);
    } catch (erro) {
      if (erro instanceof Falha) return json({ erro: erro.message }, erro.status);
      if (erro instanceof LimiteExcedido) return json({ erro: erro.message }, 429);
      if (erro instanceof Conflito) return json({ erro: erro.message }, 409);
      console.error("Falha na API", erro instanceof Error ? erro.message : erro);
      return json({ erro: "Não foi possível concluir a operação." }, 500);
    }
  };
}
