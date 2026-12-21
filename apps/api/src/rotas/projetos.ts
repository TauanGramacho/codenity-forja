import { auditar, Conflito, type Registro } from "@codenity/db";
import { acoesDoProjeto, criarSlug, mensagemProjeto, novoProjeto, podeAbrirProjeto, portaLivre, slugLivre,
  type AcessoApp, type EventoProjeto, type Pessoa, type Projeto, type ProjetoTela } from "@codenity/shared";
import { z } from "zod";
import type { Contexto } from "../contexto";
import { arquivosAlterados } from "../projetos/pastas";
import { corpo, exigir, json, rota, type Pedido } from "../http";
import { chaveLog, chavePorta, chaveProjeto, chaveSlug, prefixoProjetos, type LogProjeto } from "../projetos/chaves";
import { lerAcesso, limparConfigIa, modeloPronto } from "../projetos/pastas";
import { pastaDe, urlDe } from "../projetos/plataforma";
import { agendarIniciar, agendarParar, agendarPreparo, pedirPublicacao } from "../tarefas/projetos";

const versao = z.object({ versao: z.string().regex(/^\d+$/) });
const naoEncontrado = "Projeto não encontrado.";

const tela = (ctx: Contexto, r: Registro<Projeto>): ProjetoTela => ({ ...r.valor, versao: r.tx, url: urlDe(ctx.plataforma, r.valor) });

async function buscar(ctx: Contexto, eu: Pessoa, id: string | undefined) {
  const r = id && z.uuid().safeParse(id).success ? await ctx.db.obter<Projeto>(chaveProjeto(id)) : undefined;
  exigir(r && podeAbrirProjeto(eu, r.valor), 404, naoEncontrado);
  return r;
}

async function exigirAcao(p: Pedido, acao: keyof ReturnType<typeof acoesDoProjeto>, mensagem: string) {
  const r = await buscar(p.ctx, p.eu, p.params.id);
  exigir(acoesDoProjeto(r.valor)[acao], 409, mensagem);
  return r;
}

const registrar = (ctx: Contexto, eu: Pessoa, acao: string, p: Projeto, detalhes?: object) =>
  ctx.db.gravar(auditar(eu.email, acao, p.id, undefined, { projeto: p.nome, ...detalhes }));

function eventos(req: Request, ctx: Contexto, inicial: Projeto) {
  const codificar = new TextEncoder();
  let fechar = () => {};
  const corpoSse = new ReadableStream<Uint8Array>({
    start(controle) {
      const mandar = (texto: string) => {
        try { controle.enqueue(codificar.encode(texto)); } catch { fechar(); }
      };
      const enviar = (e: EventoProjeto) => mandar("data: " + JSON.stringify(e) + "\n\n");
      let tirarMotor = inicial.sessao ? ctx.plataforma.motor.ouvir(inicial.sessao, enviar) : undefined;
      const tirarAvisos = ctx.plataforma.avisos.ouvir(inicial.id, e => {
        enviar(e);
        if (e.tipo === "projeto" && !tirarMotor) void ctx.db.obter<Projeto>(chaveProjeto(inicial.id)).then(r => {
          if (r?.valor.sessao && !tirarMotor) tirarMotor = ctx.plataforma.motor.ouvir(r.valor.sessao, enviar);
        }).catch(() => {});
      });
      const ping = setInterval(() => mandar(": ping\n\n"), 15_000);
      fechar = () => {
        clearInterval(ping);
        tirarAvisos();
        tirarMotor?.();
        try { controle.close(); } catch {}
      };
      req.signal.addEventListener("abort", () => fechar(), { once: true });
      mandar("retry: 3000\n\n");
    },
    cancel() { fechar(); },
  });
  return new Response(corpoSse, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}

export const rotasProjetos = [
  rota("GET", "/api/projetos", { permissao: "projetos.usar" }, async ({ url, ctx, eu }) => {
    const arquivados = url.searchParams.get("arquivados") === "true";
    const lista = (await ctx.db.listar<Projeto>(prefixoProjetos)).filter(r => r.valor.arquivado === arquivados && podeAbrirProjeto(eu, r.valor));
    return json(lista.map(r => tela(ctx, r)).sort((a, b) => b.alteradoEm.localeCompare(a.alteradoEm)));
  }),

  rota("POST", "/api/projetos", { permissao: "projetos.usar" }, async ({ req, ctx, eu }) => {
    const d = await corpo(req, novoProjeto);
    exigir(await modeloPronto(ctx.plataforma.pastas), 503, "O modelo de projeto não foi encontrado no servidor. Veja docs/como-rodar.md.");
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const todos = await ctx.db.listar<Projeto>(prefixoProjetos);
      const porta = portaLivre(todos.map(r => r.valor.porta), ctx.plataforma.portas);
      exigir(porta, 409, "Não há portas livres para um novo projeto. Fale com a administração.");
      const agora = new Date().toISOString();
      const valor: Projeto = {
        id: crypto.randomUUID(), slug: slugLivre(criarSlug(d.nome), new Set(todos.map(r => r.valor.slug))), nome: d.nome, descricao: d.descricao,
        dono: eu.email, porta, estado: "preparando", mensagemEstado: "Copiando o modelo e abrindo a conversa…", pedidos: 0, arquivado: false,
        criadoEm: agora, criadoPor: eu.email, alteradoEm: agora, alteradoPor: eu.email,
      };
      try {
        await ctx.db.gravar(
          { chave: chaveProjeto(valor.id), valor, tx: null },
          { chave: chaveSlug(valor.slug), valor: valor.id, tx: null },
          { chave: chavePorta(valor.porta), valor: valor.id, tx: null },
          auditar(eu.email, "criar projeto", valor.id, undefined, valor),
        );
      } catch (erro) {
        if (erro instanceof Conflito) continue;
        throw erro;
      }
      await agendarPreparo(valor.id);
      return json(tela(ctx, (await ctx.db.obter<Projeto>(chaveProjeto(valor.id)))!), 201);
    }
    return json({ erro: "Muitos projetos sendo criados ao mesmo tempo. Tente de novo." }, 409);
  }),

  rota("GET", "/api/projetos/:id", { permissao: "projetos.usar" }, async ({ params, ctx, eu }) => json(tela(ctx, await buscar(ctx, eu, params.id)))),

  rota("POST", "/api/projetos/:id/arquivar", { permissao: "projetos.usar" }, async ({ req, params, ctx, eu }) => {
    const d = await corpo(req, versao);
    const r = await buscar(ctx, eu, params.id);
    exigir(r.tx === d.versao, 409, "O projeto mudou. Atualize a tela e tente de novo.");
    exigir(!r.valor.arquivado, 409, "O projeto já está arquivado.");
    exigir(r.valor.estado !== "preparando", 409, "Espere o projeto terminar de ser preparado.");
    const valor: Projeto = { ...r.valor, arquivado: true, mensagemEstado: "Desligando…", alteradoEm: new Date().toISOString(), alteradoPor: eu.email };
    await ctx.db.gravar({ chave: r.chave, valor, tx: r.tx }, auditar(eu.email, "arquivar projeto", valor.id, r.valor, valor));
    if (valor.sessao) await ctx.plataforma.motor.interromper(pastaDe(ctx.plataforma, valor), valor.sessao).catch(() => {});
    await agendarParar(valor.id, true);
    return json(tela(ctx, (await ctx.db.obter<Projeto>(r.chave))!));
  }),

  rota("POST", "/api/projetos/:id/restaurar", { permissao: "projetos.usar" }, async ({ req, params, ctx, eu }) => {
    const d = await corpo(req, versao);
    const r = await buscar(ctx, eu, params.id);
    exigir(r.tx === d.versao, 409, "O projeto mudou. Atualize a tela e tente de novo.");
    exigir(r.valor.arquivado, 409, "O projeto não está arquivado.");
    const valor: Projeto = { ...r.valor, arquivado: false, estado: "parado", mensagemEstado: "Restaurado. Clique em Iniciar para subir.", alteradoEm: new Date().toISOString(), alteradoPor: eu.email };
    await ctx.db.gravar({ chave: r.chave, valor, tx: r.tx }, auditar(eu.email, "restaurar projeto", valor.id, r.valor, valor));
    return json(tela(ctx, (await ctx.db.obter<Projeto>(r.chave))!));
  }),

  rota("GET", "/api/projetos/:id/conversa", { permissao: "projetos.usar" }, async ({ params, ctx, eu }) => {
    const r = await buscar(ctx, eu, params.id);
    if (!r.valor.sessao) return json({ mensagens: [], ocupado: false });
    return json(await ctx.plataforma.motor.conversa(pastaDe(ctx.plataforma, r.valor), r.valor.sessao));
  }),

  rota("POST", "/api/projetos/:id/conversa", { permissao: "projetos.usar" }, async p => {
    const d = await corpo(p.req, mensagemProjeto);
    const r = await exigirAcao(p, "conversar", "O projeto ainda está sendo preparado.");
    const { motor } = p.ctx.plataforma;
    const pasta = pastaDe(p.ctx.plataforma, r.valor);
    exigir(!await motor.ocupado(pasta, r.valor.sessao!), 409, "A IA ainda está trabalhando na mensagem anterior.");
    await limparConfigIa(pasta);
    await motor.enviar(pasta, r.valor.sessao!, d.texto);
    await registrar(p.ctx, p.eu, "conversar com a IA", r.valor, { mensagem: d.texto });
    return json({ ok: true }, 202);
  }),

  rota("POST", "/api/projetos/:id/interromper", { permissao: "projetos.usar" }, async ({ params, ctx, eu }) => {
    const r = await buscar(ctx, eu, params.id);
    exigir(r.valor.sessao, 409, "O projeto ainda não tem conversa.");
    await ctx.plataforma.motor.interromper(pastaDe(ctx.plataforma, r.valor), r.valor.sessao);
    return json({ ok: true });
  }),

  rota("GET", "/api/projetos/:id/arquivos", { permissao: "projetos.usar" }, async ({ params, ctx, eu }) => {
    const r = await buscar(ctx, eu, params.id);
    return json(await arquivosAlterados(pastaDe(ctx.plataforma, r.valor)));
  }),

  rota("GET", "/api/projetos/:id/log", { permissao: "projetos.usar" }, async ({ params, ctx, eu }) => {
    const r = await buscar(ctx, eu, params.id);
    const log = await ctx.db.obter<LogProjeto>(chaveLog(r.valor.id));
    return json(log?.valor ?? { em: "", texto: "" });
  }),

  rota("GET", "/api/projetos/:id/acesso", { permissao: "projetos.usar" }, async ({ params, ctx, eu }) => {
    const r = await buscar(ctx, eu, params.id);
    const acesso = await lerAcesso(ctx.plataforma.pastas, r.valor.slug);
    exigir(acesso, 409, "O acesso ao app ainda não foi criado. Espere o projeto subir.");
    await registrar(ctx, eu, "ver acesso do app", r.valor);
    return json({ ...acesso, url: urlDe(ctx.plataforma, r.valor) } satisfies AcessoApp);
  }),

  rota("POST", "/api/projetos/:id/parar", { permissao: "projetos.usar" }, async p => {
    const r = await exigirAcao(p, "parar", "O projeto não está rodando.");
    await agendarParar(r.valor.id);
    await registrar(p.ctx, p.eu, "parar projeto", r.valor);
    return json({ ok: true }, 202);
  }),

  rota("POST", "/api/projetos/:id/iniciar", { permissao: "projetos.usar" }, async p => {
    const r = await exigirAcao(p, "iniciar", "O projeto já está rodando ou subindo.");
    await agendarIniciar(r.valor.id);
    await registrar(p.ctx, p.eu, "iniciar projeto", r.valor);
    return json({ ok: true }, 202);
  }),

  rota("POST", "/api/projetos/:id/reconstruir", { permissao: "projetos.usar" }, async p => {
    const r = await exigirAcao(p, "reconstruir", "Espere a operação atual terminar.");
    exigir(await pedirPublicacao(r.valor.id), 409, "Não foi possível pedir a reconstrução agora.");
    await registrar(p.ctx, p.eu, "reconstruir projeto", r.valor);
    return json({ ok: true }, 202);
  }),

  rota("GET", "/api/projetos/:id/eventos", { permissao: "projetos.usar" }, async ({ req, params, ctx, eu }) =>
    eventos(req, ctx, (await buscar(ctx, eu, params.id)).valor)),
];
