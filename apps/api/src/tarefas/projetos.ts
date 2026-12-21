import { DBOS } from "@dbos-inc/dbos-sdk";
import { Conflito } from "@codenity/db";
import type { EstadoProjeto, Projeto } from "@codenity/shared";
import type { Contexto } from "../contexto";
import { chaveLog, chaveProjeto, prefixoProjetos, type LogProjeto } from "../projetos/chaves";
import { copiarModelo, isolarProjeto, limparConfigIa, prepararExecucao } from "../projetos/pastas";
import { alvoDe, pastaDe, urlDe } from "../projetos/plataforma";

export const filaProjetos = "projetos";

let ctx: Contexto | undefined;

export function configurarProjetos(contexto: Contexto) {
  ctx = contexto;
  contexto.plataforma.motor.aoTerminar((sessao, mudou) => {
    if (mudou) void reconstruirSessao(sessao).catch(erro => console.error("Falha ao pedir a reconstrução", erro instanceof Error ? erro.message : erro));
  });
}

function contexto() {
  if (!ctx) throw new Error("Tarefas de projetos não configuradas.");
  return ctx;
}

async function lerProjeto(id: string) {
  return (await contexto().db.obter<Projeto>(chaveProjeto(id)))?.valor;
}

export async function atualizarProjeto(id: string, mudar: (p: Projeto) => Projeto | undefined) {
  const c = contexto();
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    const r = await c.db.obter<Projeto>(chaveProjeto(id));
    if (!r) return undefined;
    const novo = mudar(r.valor);
    if (!novo) return r.valor;
    try {
      await c.db.gravar({ chave: r.chave, valor: novo, tx: r.tx });
      c.plataforma.avisos.emitir(id, { tipo: "projeto" });
      return novo;
    } catch (erro) {
      if (!(erro instanceof Conflito)) throw erro;
      await Bun.sleep(50 * (tentativa + 1));
    }
  }
  throw new Error("Não foi possível atualizar o projeto " + id + ".");
}

const passo = { retriesAllowed: true, maxAttempts: 4, intervalSeconds: 2, backoffRate: 2 };

const marcar = (id: string, estado: EstadoProjeto, mensagemEstado: string) =>
  DBOS.runStep(async () => { await atualizarProjeto(id, p => ({ ...p, estado, mensagemEstado, alteradoEm: new Date().toISOString() })); }, { name: "estado", ...passo });

const guardarLog = (id: string, texto: string) =>
  DBOS.runStep(async () => {
    const valor: LogProjeto = { em: new Date().toISOString(), texto };
    await contexto().db.gravar({ chave: chaveLog(id), valor });
    contexto().plataforma.avisos.emitir(id, { tipo: "projeto" });
  }, { name: "log", ...passo });

async function esperarResposta(id: string) {
  const c = contexto();
  const p = await lerProjeto(id);
  if (!p) return false;
  const limite = Date.now() + c.plataforma.esperaSaude;
  while (Date.now() < limite) {
    if (await c.plataforma.docker.responde(alvoDe(c.plataforma, p))) return true;
    await Bun.sleep(2000);
  }
  return false;
}

async function subir(id: string, construir: boolean) {
  const pl = contexto().plataforma;
  const p = await DBOS.runStep(() => lerProjeto(id), { name: "ler" });
  if (!p || p.arquivado) return;
  const alvo = alvoDe(pl, p);
  let log = "";
  if (construir) {
    await DBOS.runStep(async () => {
      await limparConfigIa(pastaDe(pl, p));
      await prepararExecucao(pl.pastas, { slug: p.slug, nome: p.nome, porta: p.porta, dono: p.dono, url: urlDe(pl, p) });
    }, { name: "preparar-execucao", ...passo });
    await marcar(id, "subindo", "Compilando o projeto…");
    const b = await DBOS.runStep(() => pl.docker.construir(alvo), { name: "construir" });
    log = "=== Compilação ===\n" + b.log;
    if (!b.ok) {
      await guardarLog(id, log);
      await marcar(id, "erro", "A compilação falhou. Veja o log.");
      return;
    }
  }
  await marcar(id, "subindo", "Subindo o contêiner…");
  const u = await DBOS.runStep(() => pl.docker.subir(alvo), { name: "subir" });
  log += (log ? "\n\n" : "") + "=== Subida ===\n" + u.log;
  if (!u.ok) {
    await guardarLog(id, log);
    await marcar(id, "erro", "O contêiner não subiu. Veja o log.");
    return;
  }
  await guardarLog(id, log);
  await marcar(id, "subindo", "Esperando o projeto responder…");
  const respondeu = await DBOS.runStep(() => esperarResposta(id), { name: "saude" });
  const registros = await DBOS.runStep(() => pl.docker.logs(alvo), { name: "registros" });
  await guardarLog(id, log + "\n\n=== Registros do app ===\n" + registros);
  await marcar(id, respondeu ? "no_ar" : "erro", respondeu ? "No ar." : "O projeto subiu, mas não respondeu. Veja o log.");
}

async function garantirBase(id: string, p: Projeto) {
  const pl = contexto().plataforma;
  try {
    await DBOS.runStep(async () => { await isolarProjeto(await copiarModelo(pl.pastas, p.slug)); }, { name: "copiar-modelo", ...passo });
    await DBOS.runStep(async () => {
      if ((await lerProjeto(id))?.sessao) return;
      const sessao = await pl.motor.criarSessao(pastaDe(pl, p), p.nome);
      await atualizarProjeto(id, atual => ({ ...atual, sessao }));
    }, { name: "sessao-ia", ...passo });
    return true;
  } catch (erro) {
    await guardarLog(id, "Falha ao preparar o projeto: " + (erro instanceof Error ? erro.message : String(erro)));
    await marcar(id, "erro", "Não foi possível preparar o projeto. Veja o log.");
    return false;
  }
}

const fluxoPreparar = DBOS.registerWorkflow(async (id: string) => {
  const p = await DBOS.runStep(() => lerProjeto(id), { name: "ler" });
  if (p && await garantirBase(id, p)) await subir(id, true);
}, { name: "preparar-projeto" });

const fluxoPublicar = DBOS.registerWorkflow(async (id: string, pedido: number) => {
  const p = await DBOS.runStep(() => lerProjeto(id), { name: "ler-pedido" });
  if (!p || p.arquivado || p.pedidos > pedido) return;
  if (await garantirBase(id, p)) await subir(id, true);
}, { name: "publicar-projeto" });

const fluxoIniciar = DBOS.registerWorkflow(async (id: string) => {
  await subir(id, false);
}, { name: "iniciar-projeto" });

const fluxoParar = DBOS.registerWorkflow(async (id: string, arquivar: boolean) => {
  const pl = contexto().plataforma;
  const p = await DBOS.runStep(() => lerProjeto(id), { name: "ler" });
  if (!p) return;
  await marcar(id, p.estado, arquivar ? "Desligando…" : "Parando…");
  const r = await DBOS.runStep(() => arquivar ? pl.docker.remover(alvoDe(pl, p)) : pl.docker.parar(alvoDe(pl, p)), { name: arquivar ? "remover" : "parar" });
  if (!r.ok) await guardarLog(id, "=== " + (arquivar ? "Desligar" : "Parar") + " ===\n" + r.log);
  await marcar(id, r.ok ? "parado" : "erro", r.ok ? (arquivar ? "Arquivado e desligado." : "Parado.") : "Não foi possível parar. Veja o log.");
}, { name: "parar-projeto" });

const naFila = (id: string, workflowID?: string) => ({ queueName: filaProjetos, ...(workflowID && { workflowID }), enqueueOptions: { queuePartitionKey: id } });

export async function agendarPreparo(id: string) {
  await DBOS.startWorkflow(fluxoPreparar, naFila(id, "preparar-" + id))(id);
}

export async function agendarIniciar(id: string) {
  await atualizarProjeto(id, p => ({ ...p, estado: "subindo", mensagemEstado: "Na fila para iniciar…" }));
  await DBOS.startWorkflow(fluxoIniciar, naFila(id))(id);
}

export async function agendarParar(id: string, arquivar = false) {
  await DBOS.startWorkflow(fluxoParar, naFila(id))(id, arquivar);
}

export async function pedirPublicacao(id: string) {
  const p = await atualizarProjeto(id, atual => atual.arquivado || atual.estado === "preparando" ? undefined
    : { ...atual, pedidos: atual.pedidos + 1, estado: "subindo", mensagemEstado: "Na fila para compilar…", alteradoEm: new Date().toISOString() });
  if (!p || p.arquivado || p.estado === "preparando") return false;
  await DBOS.startWorkflow(fluxoPublicar, naFila(id, "publicar-" + id + "-" + p.pedidos))(id, p.pedidos);
  return true;
}

async function reconstruirSessao(sessao: string) {
  const r = (await contexto().db.listar<Projeto>(prefixoProjetos)).find(x => x.valor.sessao === sessao);
  if (r && !r.valor.arquivado) await pedirPublicacao(r.valor.id);
}

export async function registrarFilaProjetos() {
  await DBOS.registerQueue(filaProjetos, { workerConcurrency: 2, partitionWorkerConcurrency: 1 });
}
