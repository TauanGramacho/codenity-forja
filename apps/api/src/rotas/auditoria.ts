import { prefixoAuditoria, type RegistroAuditoria } from "@codenity/db";
import { json, rota } from "../http";

export const rotasAuditoria = [
  rota("GET", "/api/auditoria", { permissao: "auditoria.ver" }, async ({ ctx }) =>
    json((await ctx.db.recentes<RegistroAuditoria>(prefixoAuditoria, 500)).map(r => r.valor))),
];
