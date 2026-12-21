import { auditar } from "@codenity/db";
import { chavePolitica, pessoa, type Usuario } from "@codenity/auth";
import { mensagens } from "@codenity/email";
import { ativar, codigoAcesso, desafio, login, pedidoSenha, redefinicao, seguranca, trocaSenha, type DuasEtapas, type Pessoa } from "@codenity/shared";
import { corpo, exigir, Falha, json, rota } from "../http";
import type { Contexto } from "../contexto";
import { agendarLinkSenha } from "../tarefas/email";

async function abrirSessao(ctx: Contexto, req: Request, u: Usuario, lembrar: boolean, dispositivo?: string) {
  const cookie = await ctx.sessoes.abrir(req, u.email, lembrar, [auditar(u.email, "login", u.email, undefined, undefined)]);
  const headers = new Headers({ "set-cookie": cookie });
  if (dispositivo) headers.append("set-cookie", dispositivo);
  return json(pessoa(u), 200, headers);
}

async function mandarCodigo(ctx: Contexto, id: string, email: string, codigo: string) {
  try {
    await ctx.correio!.enviar(mensagens.codigo(email, codigo, ctx.sistema));
  } catch {
    ctx.verificacao.descartar(id);
    throw new Falha(502, "Não foi possível enviar o código de acesso. Tente de novo em instantes.");
  }
  return json(ctx.verificacao.resposta(id));
}

async function estadoDuasEtapas(ctx: Contexto, u: Pessoa): Promise<DuasEtapas> {
  const exigida = await ctx.verificacao.exigida(u, ctx.email);
  return { disponivel: ctx.email, exigida, ativa: exigida || Boolean(ctx.email && u.duasEtapas) };
}

export const rotasAuth = [
  rota("GET", "/api/saude", { publica: true }, async ({ ctx }) => {
    await ctx.db.listar("sistema/migracao", 1);
    return json({ ok: true });
  }),

  rota("GET", "/api/acesso", { publica: true }, async ({ ctx }) => json({ sistema: ctx.sistema, recuperacao: ctx.email && Boolean(ctx.origem) })),

  rota("POST", "/api/login", { publica: true }, async ({ req, ip, ctx }) => {
    const d = await corpo(req, login);
    const chaves = ["ip:" + ip, "email:" + d.email];
    ctx.limitador.contar(chaves);
    const u = await ctx.contas.conferir(d.email, d.senha);
    exigir(u, 401, "E-mail ou senha inválidos.");
    ctx.limitador.limpar(chaves);
    if (await ctx.verificacao.exige(pessoa(u), ctx.email) && !await ctx.verificacao.confiavel(req, u)) {
      let novo: { id: string; codigo: string };
      try { novo = ctx.verificacao.criar(u.email, d.lembrar); } catch { throw new Falha(503, "Tente novamente em alguns minutos."); }
      return mandarCodigo(ctx, novo.id, u.email, novo.codigo);
    }
    return abrirSessao(ctx, req, u, d.lembrar);
  }),

  rota("POST", "/api/login/reenviar", { publica: true }, async ({ req, ctx }) => {
    const d = await corpo(req, desafio);
    const novo = ctx.verificacao.reenviar(d.desafio);
    exigir(novo !== undefined, 400, "O código venceu. Entre de novo para receber outro.");
    exigir(novo !== false, 429, "Muitos envios. Entre de novo em alguns minutos.");
    return mandarCodigo(ctx, d.desafio, novo.email, novo.codigo);
  }),

  rota("POST", "/api/login/codigo", { publica: true }, async ({ req, ip, ctx }) => {
    const d = await corpo(req, codigoAcesso);
    ctx.limitador.contar(["codigo-ip:" + ip], 20);
    const r = ctx.verificacao.conferir(d.desafio, d.codigo);
    exigir(!("erro" in r), 400, "erro" in r ? r.erro : "");
    const u = (await ctx.contas.porEmail(r.email))?.valor;
    exigir(u?.ativo, 401, "Entre para continuar.");
    return abrirSessao(ctx, req, u, r.lembrar, d.confiar ? await ctx.verificacao.confiar(u) : undefined);
  }),

  rota("POST", "/api/logout", { publica: true }, async ({ req, ctx }) => json({ ok: true }, 200, { "set-cookie": await ctx.sessoes.fechar(req) })),

  rota("GET", "/api/sessao", {}, async ({ eu }) => json(eu)),

  rota("GET", "/api/conta/duas-etapas", {}, async ({ ctx, eu }) => json(await estadoDuasEtapas(ctx, eu))),

  rota("PUT", "/api/conta/duas-etapas", {}, async ({ req, ctx, eu }) => {
    const { ativo } = await corpo(req, ativar);
    exigir(ctx.email, 409, "O envio de e-mail não está configurado no servidor.");
    const r = (await ctx.contas.porEmail(eu.email))!;
    const { duasEtapas: _, ...resto } = r.valor;
    const valor: Usuario = ativo ? { ...resto, duasEtapas: true } : resto;
    await ctx.db.gravar({ chave: r.chave, valor, tx: r.tx }, auditar(eu.email, "duas etapas", eu.email, { duasEtapas: Boolean(r.valor.duasEtapas) }, { duasEtapas: ativo }));
    return json(await estadoDuasEtapas(ctx, pessoa(valor)));
  }),

  rota("GET", "/api/seguranca", { permissao: "seguranca.editar" }, async ({ ctx }) => json({ ...await ctx.verificacao.politica(), email: ctx.email })),

  rota("PUT", "/api/seguranca", { permissao: "seguranca.editar" }, async ({ req, ctx, eu }) => {
    const d = await corpo(req, seguranca);
    exigir(d.duasEtapas === "desligada" || ctx.email, 409, "Configure o envio de e-mail no servidor antes de ligar a verificação.");
    const r = await ctx.db.obter<typeof d>(chavePolitica);
    await ctx.db.gravar({ chave: chavePolitica, valor: d, tx: r?.tx ?? null }, auditar(eu.email, "verificação em duas etapas", "política", r?.valor, d));
    return json({ ...d, email: ctx.email });
  }),

  rota("PUT", "/api/senha", {}, async ({ req, ctx, eu }) => {
    const d = await corpo(req, trocaSenha);
    ctx.limitador.contar(["senha:" + eu.email]);
    const r = (await ctx.contas.porEmail(eu.email))!;
    exigir(await Bun.password.verify(d.atual, r.valor.senha), 400, "A senha atual não confere.");
    exigir(d.atual !== d.nova, 400, "Escolha uma senha diferente da atual.");
    ctx.limitador.limpar(["senha:" + eu.email]);
    const outras = ctx.sessoes.de(eu.email, req);
    await ctx.db.gravar(...await ctx.contas.trocarSenha(r, d.nova), ...ctx.sessoes.remover(outras));
    ctx.sessoes.esquecer(outras);
    return json({ ...eu, trocarSenha: false });
  }),

  rota("POST", "/api/senha/link", {}, async ({ ctx, eu }) => {
    exigir(ctx.email && ctx.origem, 409, "O envio de e-mail não está configurado no servidor.");
    ctx.limitador.contar(["link-senha:" + eu.email], 3);
    await agendarLinkSenha(eu.email, false);
    await ctx.db.gravar(auditar(eu.email, "link de senha", eu.email, undefined, undefined));
    return json({ ok: true });
  }),

  rota("POST", "/api/senha/esqueci", { publica: true }, async ({ req, ip, ctx }) => {
    const d = await corpo(req, pedidoSenha);
    exigir(ctx.email && ctx.origem, 409, "Peça uma nova senha ao administrador.");
    ctx.limitador.contar(["recuperar-ip:" + ip], 10);
    ctx.limitador.contar(["recuperar:" + d.email], 3);
    const u = (await ctx.contas.porEmail(d.email))?.valor;
    if (u?.ativo) await agendarLinkSenha(u.email, false);
    return json({ ok: true });
  }),

  rota("POST", "/api/senha/redefinir", { publica: true }, async ({ req, ip, ctx }) => {
    const d = await corpo(req, redefinicao);
    ctx.limitador.contar(["redefinir-ip:" + ip]);
    const u = await ctx.contas.redefinir(d.token, d.nova);
    exigir(u, 400, "Este link não vale mais. Peça outro.");
    const todas = ctx.sessoes.de(u.email);
    await ctx.db.gravar(...ctx.sessoes.remover(todas));
    ctx.sessoes.esquecer(todas);
    return json({ ok: true });
  }),
];
