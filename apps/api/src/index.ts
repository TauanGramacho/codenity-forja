import { DBOS } from "@dbos-inc/dbos-sdk";
import { lerFaixaPortas } from "@codenity/shared";
import { join, resolve, sep } from "node:path";
import { Contas, Limitador, Sessoes, Verificacao } from "@codenity/auth";
import { conectarImmudb, iniciarMigracoes, ultimaVersao } from "@codenity/db";
import { Correio, lerConfigEmail } from "@codenity/email";
import { criarApp } from "./app";
import type { Contexto } from "./contexto";
import { instalacao, passos } from "./migracoes";
import { enderecoCliente, lerProxiesConfiaveis } from "./rede";
import { Avisos } from "./projetos/avisos";
import { DockerCompose } from "./projetos/docker";
import { iniciarOpencode, localizarOpencode, type Motor } from "./projetos/motor";
import { configurarEmails, filaEmails } from "./tarefas/email";
import { configurarProjetos, registrarFilaProjetos } from "./tarefas/projetos";

const env = process.env;
const raiz = resolve(import.meta.dir, "../../..");

function porta(valor: string | undefined, padrao: number) {
  const n = Number(valor ?? padrao);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error("Porta inválida: " + valor);
  return n;
}

if (env.PROXY && env.PROXY !== "0" && env.PROXY !== "1") throw new Error("PROXY deve ser 0 ou 1.");
if (!env.DBOS_SYSTEM_DATABASE_URL) throw new Error("Defina DBOS_SYSTEM_DATABASE_URL (Postgres usado pelo DBOS para as tarefas duráveis).");
const proxies = lerProxiesConfiaveis(env.PROXY_ORIGEM);
const origem = env.ORIGEM ? new URL(env.ORIGEM).origin : undefined;
const pastaDados = resolve(raiz, env.DADOS || "dados");
const pastaWeb = resolve(raiz, env.WEB_DIR || "apps/web/dist");
const configEmail = lerConfigEmail(env);
const portasProjetos = lerFaixaPortas(env.PROJETOS_PORTAS);
const pastas = {
  modelo: resolve(raiz, env.MODELO_DIR || join(pastaDados, "modelo")),
  projetos: join(pastaDados, "projetos"),
  execucao: join(pastaDados, "execucao"),
};

const conexao = await conectarImmudb(env, pastaDados);
let servidor: ReturnType<typeof Bun.serve> | undefined;
let motor: Motor | undefined;
let parando = false;

async function parar(codigo: number) {
  if (parando) return;
  parando = true;
  await servidor?.stop(true);
  await motor?.parar().catch(() => {});
  if (DBOS.isInitialized()) await DBOS.shutdown({ workflowCompletionTimeoutMS: 10_000 }).catch(() => {});
  await conexao.parar();
  process.exit(codigo);
}

process.on("SIGINT", () => void parar(0));
process.on("SIGTERM", () => void parar(0));
void conexao.processo?.exited.then(() => { if (!parando) { console.error("O immudb parou."); void parar(1); } });

const seguranca: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
  "x-frame-options": "DENY",
  "content-security-policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'",
};

async function arquivo(caminho: string) {
  const recurso = caminho.startsWith("/assets/");
  const alvo = resolve(pastaWeb, "." + (recurso ? caminho : "/index.html"));
  if (!alvo.startsWith(pastaWeb + sep)) return new Response(null, { status: 404 });
  const f = Bun.file(alvo);
  if (!(await f.exists())) return new Response(recurso ? null : "Interface não compilada. Rode bun run build.", { status: 404 });
  return new Response(f, { headers: { ...seguranca, "cache-control": recurso ? "public, max-age=31536000, immutable" : "no-cache" } });
}

try {
  const { db } = conexao;
  const migracao = await iniciarMigracoes(db, passos, instalacao());
  if (migracao.versao < ultimaVersao(passos)) console.warn("Há migrações de dados pendentes. Veja com: bun run migrar situacao");
  const contas = new Contas(db);
  await contas.prepararAdmin(env.ADMIN_EMAIL, env.ADMIN_SENHA);
  if (!await contas.temAdmin()) throw new Error("Defina ADMIN_EMAIL e ADMIN_SENHA para criar o administrador inicial.");
  await contas.limparPedidos();
  const seguro = origem?.startsWith("https:") ?? false;
  const sessoes = new Sessoes(db, seguro);
  await sessoes.carregar();
  const correio = configEmail && new Correio(configEmail);
  motor = await iniciarOpencode({
    binario: localizarOpencode(env.OPENCODE_BIN),
    modelo: env.IA_MODELO || "opencode/big-pickle",
    pastaDados: join(pastaDados, "opencode"),
    instrucoes: [resolve(raiz, "apps/api/ia/instrucoes.md")],
    ambiente: env,
  });
  const docker = new DockerCompose(env.DOCKER_EXE || "docker");
  if (!await docker.disponivel()) console.warn("O Docker não respondeu. Os projetos não vão subir até o Docker estar ligado.");
  const ctx: Contexto = {
    db, contas, sessoes, limitador: new Limitador(), verificacao: new Verificacao(db, seguro), arquivos: join(pastaDados, "arquivos"),
    origem, sistema: env.SISTEMA_NOME || "Forja", email: Boolean(correio), correio,
    plataforma: {
      motor, docker, pastas, portas: portasProjetos, avisos: new Avisos(), esperaSaude: 180_000,
      urlModelo: env.PROJETOS_URL || "http://{slug}.localhost:{porta}",
    },
  };
  if (configEmail && !origem) console.warn("Defina ORIGEM para os e-mails levarem o link do sistema.");
  configurarEmails(correio, ctx);
  configurarProjetos(ctx);

  DBOS.setConfig({ name: env.DBOS_APP || "forja", systemDatabaseUrl: env.DBOS_SYSTEM_DATABASE_URL, logLevel: env.DBOS_LOG || "warn" });
  await DBOS.launch();
  await DBOS.registerQueue(filaEmails, { workerConcurrency: 2 });
  await registrarFilaProjetos();

  const app = criarApp(ctx);
  servidor = Bun.serve({
    hostname: env.HOST || "127.0.0.1",
    port: porta(env.PORTA, 3200),
    maxRequestBodySize: 2 * 1024 * 1024,
    idleTimeout: 60,
    async fetch(req, server) {
      const caminho = new URL(req.url).pathname;
      if (caminho.startsWith("/api/")) {
        const ip = enderecoCliente(server.requestIP(req)?.address, req.headers.get("x-forwarded-for"), env.PROXY === "1", proxies);
        const r = await app(req, ip);
        for (const [k, v] of Object.entries(seguranca)) if (!r.headers.has(k)) r.headers.set(k, v);
        return r;
      }
      if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405 });
      return arquivo(caminho);
    },
  });
  console.log((ctx.sistema) + " disponível em " + servidor.url + (configEmail ? "" : " (e-mail desligado)") + " · IA: " + motor.modelo);
} catch (erro) {
  console.error("Falha ao iniciar.", erro instanceof Error ? erro.message : erro);
  await parar(1);
}
