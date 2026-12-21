import { auditar, type Registro } from "@codenity/db";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { cliente, type Cliente, type Marca } from "@codenity/shared";
import { z } from "zod";
import { corpo, exigir, Falha, json, rota } from "../http";
import type { Contexto } from "../contexto";

const prefixo = "app/cliente/";
const chave = (id: string) => prefixo + id;
const comVersao = (r: Registro<Cliente>) => ({ ...r.valor, versao: r.tx });
const versao = z.object({ versao: z.string().regex(/^\d+$/) });

async function buscar(ctx: Contexto, id: string | undefined) {
  const r = id && z.uuid().safeParse(id).success ? await ctx.db.obter<Cliente>(chave(id)) : undefined;
  exigir(r, 404, "Cliente não encontrado.");
  return r;
}

export const rotasClientes = [
  rota("GET", "/api/clientes", { permissao: "clientes.ver" }, async ({ url, ctx }) => {
    const arquivados = url.searchParams.get("arquivados") === "true";
    const lista = (await ctx.db.listar<Cliente>(prefixo)).filter(r => r.valor.arquivado === arquivados);
    return json(lista.map(comVersao).sort((a, b) => a.nome.localeCompare(b.nome)));
  }),

  rota("POST", "/api/clientes", { permissao: "clientes.editar" }, async ({ req, ctx, eu }) => {
    const d = await corpo(req, cliente);
    const agora = new Date().toISOString();
    const valor: Cliente = { id: crypto.randomUUID(), ...d, arquivado: false, criadoEm: agora, criadoPor: eu.email, alteradoEm: agora, alteradoPor: eu.email };
    await ctx.db.gravar({ chave: chave(valor.id), valor, tx: null }, auditar(eu.email, "criar cliente", valor.id, undefined, valor));
    return json(comVersao((await ctx.db.obter<Cliente>(chave(valor.id)))!), 201);
  }),

  rota("GET", "/api/clientes/:id", { permissao: "clientes.ver" }, async ({ params, ctx }) => json(comVersao(await buscar(ctx, params.id)))),

  rota("PUT", "/api/clientes/:id", { permissao: "clientes.editar" }, async ({ req, params, ctx, eu }) => {
    const d = await corpo(req, cliente.extend(versao.shape));
    const r = await buscar(ctx, params.id);
    exigir(r.tx === d.versao, 409, "Outra pessoa alterou este cliente. Atualize a tela e tente de novo.");
    const { versao: _, ...campos } = d;
    const valor: Cliente = { ...r.valor, ...campos, alteradoEm: new Date().toISOString(), alteradoPor: eu.email };
    await ctx.db.gravar({ chave: r.chave, valor, tx: r.tx }, auditar(eu.email, "alterar cliente", valor.id, r.valor, valor));
    return json(comVersao((await ctx.db.obter<Cliente>(r.chave))!));
  }),

  rota("POST", "/api/clientes/:id/arquivar", { permissao: "clientes.arquivar" }, async ({ req, params, ctx, eu }) =>
    marcar(ctx, eu.email, params.id, true, await corpo(req, versao))),

  rota("POST", "/api/clientes/:id/restaurar", { permissao: "clientes.arquivar" }, async ({ req, params, ctx, eu }) =>
    marcar(ctx, eu.email, params.id, false, await corpo(req, versao))),

  rota("GET", "/api/clientes/:id/historico", { permissao: "clientes.ver" }, async ({ params, ctx }) => {
    const r = await buscar(ctx, params.id);
    return json(await ctx.db.historico<Cliente>(r.chave));
  }),
];

async function marcar(ctx: Contexto, por: string, id: string | undefined, arquivado: boolean, d: { versao: string }) {
  const r = await buscar(ctx, id);
  exigir(r.tx === d.versao, 409, "Outra pessoa alterou este cliente. Atualize a tela e tente de novo.");
  exigir(r.valor.arquivado !== arquivado, 409, arquivado ? "O cliente já está arquivado." : "O cliente não está arquivado.");
  const valor: Cliente = { ...r.valor, arquivado, alteradoEm: new Date().toISOString(), alteradoPor: por };
  await ctx.db.gravar({ chave: r.chave, valor, tx: r.tx }, auditar(por, arquivado ? "arquivar cliente" : "restaurar cliente", valor.id, r.valor, valor));
  return json(comVersao((await ctx.db.obter<Cliente>(r.chave))!));
}

const tipos: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
const assinaturas: Record<string, (b: Uint8Array) => boolean> = {
  png: b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  jpg: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  jpeg: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: b => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP",
};
const localLogo = (ctx: Contexto, id: string) => join(ctx.arquivos, "marcas", id);

async function marcaAtiva(ctx: Contexto, id: string | undefined) {
  const r = id && z.uuid().safeParse(id).success ? await ctx.db.obter<Cliente>(chave(id)) : undefined;
  exigir(r && !r.valor.arquivado, 404, "Cliente não encontrado.");
  return r.valor;
}

rotasClientes.push(
  rota("POST", "/api/clientes/:id/logo", { permissao: "clientes.editar" }, async ({ req, params, ctx, eu }) => {
    exigir(req.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data"), 415, "Envie a imagem como formulário.");
    exigir(Number(req.headers.get("content-length") ?? 0) <= 1_100_000, 413, "Escolha uma imagem PNG, JPG ou WEBP de até 1 MB.");
    const r = await buscar(ctx, params.id);
    let arquivo: FormDataEntryValue | null;
    try { arquivo = (await req.formData()).get("logo"); } catch { throw new Falha(400, "Formulário inválido."); }
    let logo = "";
    if (arquivo instanceof File && arquivo.size > 0) {
      logo = arquivo.name.split(".").at(-1)?.toLowerCase() ?? "";
      const inicio = new Uint8Array(await arquivo.slice(0, 12).arrayBuffer());
      exigir(tipos[logo] && arquivo.size <= 1024 * 1024 && assinaturas[logo]!(inicio), 400, "Escolha uma imagem PNG, JPG ou WEBP de até 1 MB.");
      await mkdir(join(ctx.arquivos, "marcas"), { recursive: true });
      await Bun.write(localLogo(ctx, r.valor.id), arquivo);
    }
    const { logo: _, ...resto } = r.valor;
    const valor: Cliente = { ...resto, ...(logo && { logo }), alteradoEm: new Date().toISOString(), alteradoPor: eu.email };
    await ctx.db.gravar({ chave: r.chave, valor, tx: r.tx },
      auditar(eu.email, logo ? "enviar logo" : "retirar logo", valor.id, { logo: r.valor.logo ? "definida" : "" }, { logo: logo ? "definida" : "" }));
    return json(comVersao((await ctx.db.obter<Cliente>(r.chave))!));
  }),

  rota("GET", "/api/marca/:id", { publica: true }, async ({ params, ctx }) => {
    const c = await marcaAtiva(ctx, params.id);
    return json({ id: c.id, nome: c.nome, titulo: c.titulo ?? "", frase: c.frase ?? "", cor: c.cor ?? "", logo: Boolean(c.logo) } satisfies Marca);
  }),

  rota("GET", "/api/marca/:id/logo", { publica: true }, async ({ params, ctx }) => {
    const c = await marcaAtiva(ctx, params.id);
    const arquivo = Bun.file(localLogo(ctx, c.id));
    exigir(c.logo && tipos[c.logo] && await arquivo.exists(), 404, "Imagem não encontrada.");
    return new Response(arquivo, { headers: { "content-type": tipos[c.logo]!, "cache-control": "no-cache", "x-content-type-options": "nosniff" } });
  }),
);
