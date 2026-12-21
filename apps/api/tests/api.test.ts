import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DBOS } from "@dbos-inc/dbos-sdk";
import { Contas, Limitador, Sessoes, Verificacao } from "@codenity/auth";
import { conectarImmudb, iniciarMigracoes, type Conexao } from "@codenity/db";
import { Correio } from "@codenity/email";
import { criarApp } from "../src/app";
import type { Contexto } from "../src/contexto";
import { instalacao, passos } from "../src/migracoes";
import { Avisos } from "../src/projetos/avisos";
import { configurarEmails, filaEmails } from "../src/tarefas/email";
import { configurarProjetos, registrarFilaProjetos } from "../src/tarefas/projetos";
import { DockerFalso, MotorFalso } from "./falsos";

const env = process.env;
const disponivel = Boolean((env.IMMUDB_EXE || env.IMMUDB_URL) && env.DBOS_SYSTEM_DATABASE_URL);
const origem = "http://teste.local";
const enviados: { to: string; subject: string; text: string }[] = [];
let conexao: Conexao;
let pasta = "";
let app: ReturnType<typeof criarApp>;
const motor = new MotorFalso();
const docker = new DockerFalso();

function bancoDeTeste(url: string) {
  const u = new URL(url);
  u.pathname = "/" + (u.pathname.slice(1) || "dbos") + "_teste";
  return u.toString();
}

function navegador(ip = "10.0.0." + Math.floor(Math.random() * 200 + 1)) {
  const cookies = new Map<string, string>();
  return async (metodo: string, rota: string, dados?: unknown, extras: Record<string, string> = {}) => {
    const headers: Record<string, string> = { origin: origem, ...extras };
    if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => k + "=" + v).join("; ");
    const formulario = dados instanceof FormData;
    if (dados !== undefined && !formulario) headers["content-type"] = "application/json";
    const body = dados === undefined ? undefined : formulario ? dados : JSON.stringify(dados);
    const r = await app(new Request(origem + "/api/" + rota, { method: metodo, headers, body }), ip);
    for (const c of r.headers.getSetCookie()) {
      const [nome = "", valor = ""] = c.split(";")[0]!.split("=");
      if (valor) cookies.set(nome, valor); else cookies.delete(nome);
    }
    const tipo = r.headers.get("content-type") ?? "";
    if (tipo.includes("event-stream")) return { status: r.status, tipo, corpo: r as any };
    return { status: r.status, tipo, corpo: tipo.includes("json") ? await r.json().catch(() => null) as any : await r.arrayBuffer() as any };
  };
}

async function esperarEmail(para: string, assunto: string) {
  for (let i = 0; i < 100; i++) {
    const e = enviados.find(m => m.to === para && m.subject.includes(assunto));
    if (e) return e;
    await Bun.sleep(100);
  }
  throw new Error("E-mail não chegou: " + para + " " + assunto);
}

async function criarModelo(destino: string) {
  for (const [arquivo, conteudo] of Object.entries({
    "package.json": "{}", "Dockerfile": "FROM oven/bun", "AGENTS.md": "regras", ".env.example": "A=1", ".env": "SEGREDO=1",
    "opencode.json": "{}", ".opencode/plugin/x.ts": "x", "node_modules/x/index.js": "x", "apps/api/src/index.ts": "x", "dados/immudb/x": "x",
  })) await Bun.write(join(destino, arquivo), conteudo);
}

async function esperar<T>(ler: () => Promise<T>, pronto: (v: T) => boolean, limite = 15_000) {
  const fim = Date.now() + limite;
  let ultimo = await ler();
  while (!pronto(ultimo)) {
    if (Date.now() > fim) throw new Error("Tempo esgotado. Último valor: " + JSON.stringify(ultimo).slice(0, 500));
    await Bun.sleep(100);
    ultimo = await ler();
  }
  return ultimo;
}

async function lerEventos(resposta: Response, ate: (texto: string) => boolean) {
  const leitor = resposta.body!.getReader();
  const decodificar = new TextDecoder();
  let texto = "";
  const fim = Date.now() + 5000;
  while (!ate(texto) && Date.now() < fim) {
    const { value, done } = await Promise.race([leitor.read(), Bun.sleep(5000).then(() => ({ value: undefined, done: true }))]);
    if (done) break;
    texto += decodificar.decode(value);
  }
  await leitor.cancel().catch(() => {});
  return texto;
}

describe.skipIf(!disponivel)("API de ponta a ponta", () => {
  beforeAll(async () => {
    pasta = await mkdtemp(join(tmpdir(), "forja-api-"));
    conexao = await conectarImmudb({ ...env, IMMUDB_PORTA_WEB: "8342", IMMUDB_PORTA_RPC: "3342" }, pasta);
    const { db } = conexao;
    await iniciarMigracoes(db, passos, instalacao());
    const contas = new Contas(db);
    await contas.prepararAdmin("admin@teste.local", "Senha-Admin-123!");
    const correio = new Correio({ host: "x", porta: 587, usuario: "", senha: "", remetente: "nao-responda@teste.local", nome: "Teste" },
      { sendMail: async (m: any) => { enviados.push(m); } });
    const ctx: Contexto = {
      db, contas, sessoes: new Sessoes(db, false), limitador: new Limitador(), verificacao: new Verificacao(db, false),
      arquivos: join(pasta, "arquivos"), origem, sistema: "Teste", email: true, correio,
      plataforma: {
        motor, docker, avisos: new Avisos(), esperaSaude: 5000, urlModelo: "http://{slug}.localhost:{porta}", portas: { inicio: 4101, fim: 4103 },
        pastas: { modelo: join(pasta, "modelo"), projetos: join(pasta, "projetos"), execucao: join(pasta, "execucao") },
      },
    };
    await criarModelo(join(pasta, "modelo"));
    configurarEmails(correio, ctx);
    configurarProjetos(ctx);
    DBOS.setConfig({ name: "forja-teste", systemDatabaseUrl: bancoDeTeste(env.DBOS_SYSTEM_DATABASE_URL!), logLevel: "error" });
    await DBOS.launch();
    await DBOS.registerQueue(filaEmails, { workerConcurrency: 2 });
    await registrarFilaProjetos();
    app = criarApp(ctx);
  }, 60_000);

  afterAll(async () => {
    if (DBOS.isInitialized()) await DBOS.shutdown();
    await conexao?.parar();
    if (pasta) await rm(pasta, { recursive: true, force: true }).catch(() => {});
  });

  test("saúde e rotas desconhecidas", async () => {
    const n = navegador();
    expect((await n("GET", "saude")).status).toBe(200);
    expect((await n("GET", "nao-existe")).status).toBe(404);
    expect((await n("DELETE", "saude")).status).toBe(405);
  });

  test("login, sessão e logout", async () => {
    const n = navegador();
    expect((await n("GET", "sessao")).status).toBe(401);
    expect((await n("POST", "login", { email: "admin@teste.local", senha: "errada" })).status).toBe(401);
    const ok = await n("POST", "login", { email: "ADMIN@teste.local", senha: "Senha-Admin-123!" });
    expect(ok.status).toBe(200);
    expect(ok.corpo.senha).toBeUndefined();
    expect((await n("GET", "sessao")).corpo.perfil).toBe("administrador");
    await n("POST", "logout");
    expect((await n("GET", "sessao")).status).toBe(401);
  });

  test("bloqueia depois de muitas tentativas de senha", async () => {
    const n = navegador("10.9.9.9");
    for (let i = 0; i < 10; i++) await n("POST", "login", { email: "ninguem@teste.local", senha: "x" });
    expect((await n("POST", "login", { email: "ninguem@teste.local", senha: "x" })).status).toBe(429);
  });

  test("recusa escrita vinda de outro site (CSRF)", async () => {
    const n = navegador();
    expect((await n("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" }, { origin: "https://malicioso.example" })).status).toBe(403);
    expect((await n("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
  });

  test("valida a entrada e responde qual campo está errado", async () => {
    const n = navegador();
    expect((await n("POST", "login", { email: "nao-e-email", senha: "x" })).corpo.erro).toContain("email");
  });

  test("convite por e-mail (DBOS), criação da senha e perfis", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    const criado = await admin("POST", "usuarios", { email: "gestor@teste.local", nome: "Gestora", perfil: "gestor" });
    expect(criado.status).toBe(201);
    expect(criado.corpo.convite).toBe(true);
    expect((await admin("POST", "usuarios", { email: "gestor@teste.local", nome: "De novo", perfil: "gestor" })).status).toBe(409);

    const email = await esperarEmail("gestor@teste.local", "Crie sua senha");
    const token = email.text.match(/redefinir#([a-f0-9]{64})/)?.[1];
    expect(token).toBeDefined();
    const g = navegador();
    expect((await g("POST", "senha/redefinir", { token, nova: "curta" })).status).toBe(400);
    expect((await g("POST", "senha/redefinir", { token, nova: "Senha-Gestor-123!" })).status).toBe(200);
    expect((await g("POST", "senha/redefinir", { token, nova: "Senha-Gestor-456!" })).status).toBe(400);
    expect((await g("POST", "login", { email: "gestor@teste.local", senha: "Senha-Gestor-123!" })).status).toBe(200);

    expect((await g("GET", "usuarios")).status).toBe(200);
    expect((await g("POST", "usuarios", { email: "x@teste.local", nome: "X", perfil: "administrador", senha: "Senha-Qualquer-123" })).status).toBe(403);
    expect((await g("GET", "auditoria")).status).toBe(403);

    expect((await admin("PUT", "usuarios/gestor@teste.local", { email: "gestor@teste.local", nome: "Gestora", perfil: "gestor", ativo: false })).status).toBe(200);
    expect((await g("GET", "sessao")).status).toBe(401);

    expect((await admin("PUT", "usuarios/admin@teste.local", { email: "admin@teste.local", nome: "Admin", perfil: "usuario" })).status).toBe(409);
  }, 30_000);

  test("senha definida pelo admin obriga a pessoa a trocar", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    await admin("POST", "usuarios", { email: "usuario@teste.local", nome: "Usuário", perfil: "usuario", senha: "Senha-Inicial-123" });
    const u = navegador();
    const entrou = await u("POST", "login", { email: "usuario@teste.local", senha: "Senha-Inicial-123" });
    expect(entrou.corpo.trocarSenha).toBe(true);
    expect((await u("GET", "clientes")).status).toBe(403);
    expect((await u("PUT", "senha", { atual: "Senha-Inicial-123", nova: "Senha-Minha-1234" })).status).toBe(200);
    expect((await u("GET", "clientes")).status).toBe(200);
    expect((await u("POST", "clientes", { nome: "Não pode" })).status).toBe(403);
  });

  test("clientes: versão, conflito, arquivar e histórico", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    const novo = await admin("POST", "clientes", { nome: "Prefeitura Modelo", email: "contato@pm.gov.br" });
    expect(novo.status).toBe(201);
    const { id, versao } = novo.corpo;

    const editado = await admin("PUT", "clientes/" + id, { nome: "Prefeitura Modelo 2", versao });
    expect(editado.status).toBe(200);
    expect((await admin("PUT", "clientes/" + id, { nome: "Sobrescrevendo", versao })).status).toBe(409);

    expect((await admin("POST", "clientes/" + id + "/arquivar", { versao: editado.corpo.versao })).status).toBe(200);
    expect((await admin("GET", "clientes")).corpo.some((c: any) => c.id === id)).toBe(false);
    expect((await admin("GET", "clientes?arquivados=true")).corpo.some((c: any) => c.id === id)).toBe(true);

    const historico = await admin("GET", "clientes/" + id + "/historico");
    expect(historico.corpo.map((v: any) => v.valor.nome)).toEqual(["Prefeitura Modelo 2", "Prefeitura Modelo 2", "Prefeitura Modelo"]);
    expect((await admin("GET", "clientes/nao-e-uuid")).status).toBe(404);

    const auditoria = await admin("GET", "auditoria");
    expect(auditoria.corpo.slice(0, 3).map((a: any) => a.acao)).toEqual(["arquivar cliente", "alterar cliente", "criar cliente"]);
  });

  test("verificação em duas etapas: política, código por e-mail e dispositivo confiável", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    expect((await admin("POST", "usuarios", { email: "gestora@teste.local", nome: "Gestora", perfil: "gestor", senha: "Senha-Gestora-123" })).status).toBe(201);
    expect((await admin("POST", "usuarios", { email: "comum@teste.local", nome: "Comum", perfil: "usuario", senha: "Senha-Comum-1234" })).status).toBe(201);
    expect((await admin("PUT", "seguranca", { duasEtapas: "equipe" })).status).toBe(200);

    expect((await navegador()("POST", "login", { email: "comum@teste.local", senha: "Senha-Comum-1234" })).corpo.email).toBe("comum@teste.local");

    const g = navegador();
    const desafio = await g("POST", "login", { email: "gestora@teste.local", senha: "Senha-Gestora-123" });
    expect(desafio.corpo).toMatchObject({ duasEtapas: true, destino: "ge•••@teste.local" });
    expect((await g("GET", "sessao")).status).toBe(401);
    const email = await esperarEmail("gestora@teste.local", "Código de acesso");
    const codigo = email.subject.match(/(\d{6})$/)![1]!;
    expect(email.text).toContain(codigo);
    const errado = codigo === "000000" ? "111111" : "000000";
    expect((await g("POST", "login/codigo", { desafio: desafio.corpo.desafio, codigo: errado })).corpo.erro).toContain("incorreto");
    const certo = await g("POST", "login/codigo", { desafio: desafio.corpo.desafio, codigo, confiar: true });
    expect(certo.status).toBe(200);
    expect((await g("GET", "sessao")).corpo.email).toBe("gestora@teste.local");
    expect((await g("POST", "login/codigo", { desafio: desafio.corpo.desafio, codigo })).status).toBe(400);

    await g("POST", "logout");
    expect((await g("POST", "login", { email: "gestora@teste.local", senha: "Senha-Gestora-123" })).corpo.email).toBe("gestora@teste.local");
    expect((await g("PUT", "senha", { atual: "Senha-Gestora-123", nova: "Senha-Gestora-456" })).status).toBe(200);
    await g("POST", "logout");
    expect((await g("POST", "login", { email: "gestora@teste.local", senha: "Senha-Gestora-456" })).corpo.duasEtapas).toBe(true);

    const conta = await admin("GET", "conta/duas-etapas");
    expect(conta.corpo).toEqual({ disponivel: true, exigida: true, ativa: true });

    expect((await admin("PUT", "seguranca", { duasEtapas: "desligada" })).status).toBe(200);
    const c = navegador();
    await c("POST", "login", { email: "comum@teste.local", senha: "Senha-Comum-1234" });
    expect((await c("PUT", "senha", { atual: "Senha-Comum-1234", nova: "Senha-Comum-5678" })).status).toBe(200);
    expect((await c("PUT", "conta/duas-etapas", { ativo: true })).corpo).toEqual({ disponivel: true, exigida: false, ativa: true });
    await c("POST", "logout");
    expect((await c("POST", "login", { email: "comum@teste.local", senha: "Senha-Comum-5678" })).corpo.duasEtapas).toBe(true);
    const d2 = (await c("POST", "login", { email: "comum@teste.local", senha: "Senha-Comum-5678" })).corpo.desafio;
    expect((await c("POST", "login/reenviar", { desafio: d2 })).status).toBe(200);
    expect((await c("POST", "login/reenviar", { desafio: d2 })).status).toBe(200);
    expect((await c("POST", "login/reenviar", { desafio: d2 })).status).toBe(429);

    expect((await c("GET", "seguranca")).status).toBe(401);
    const auditoria = await admin("GET", "auditoria");
    expect(auditoria.corpo.some((a: any) => a.acao === "verificação em duas etapas")).toBe(true);
    expect(auditoria.corpo.some((a: any) => a.acao === "duas etapas" && a.por === "comum@teste.local")).toBe(true);
  });

  test("marca do cliente: título, cor, logo e tela de entrada pública", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    const novo = await admin("POST", "clientes", { nome: "Cliente Marca", titulo: "Suporte da Marca", frase: "Tudo num lugar só.", cor: "#123456" });
    expect(novo.status).toBe(201);
    const { id } = novo.corpo;
    expect((await admin("POST", "clientes", { nome: "Cor errada", cor: "azul" })).status).toBe(400);

    const anonimo = navegador();
    expect((await anonimo("GET", "marca/" + id)).corpo).toEqual({ id, nome: "Cliente Marca", titulo: "Suporte da Marca", frase: "Tudo num lugar só.", cor: "#123456", logo: false });
    expect((await anonimo("GET", "marca/" + id + "/logo")).status).toBe(404);

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const falso = new FormData();
    falso.set("logo", new File([new TextEncoder().encode("<svg/>")], "logo.png", { type: "image/png" }));
    expect((await admin("POST", "clientes/" + id + "/logo", falso)).status).toBe(400);
    const certo = new FormData();
    certo.set("logo", new File([png], "logo.png", { type: "image/png" }));
    expect((await admin("POST", "clientes/" + id + "/logo", certo)).corpo.logo).toBe("png");
    expect((await anonimo("GET", "marca/" + id)).corpo.logo).toBe(true);
    const imagem = await anonimo("GET", "marca/" + id + "/logo");
    expect(imagem.tipo).toBe("image/png");
    expect(new Uint8Array(imagem.corpo)).toEqual(png);

    const atual = (await admin("GET", "clientes/" + id)).corpo;
    expect((await admin("PUT", "clientes/" + id, { nome: "Cliente Marca 2", versao: atual.versao })).corpo.logo).toBe("png");
    expect((await admin("POST", "clientes/" + id + "/logo", new FormData())).corpo.logo).toBeUndefined();
    expect((await anonimo("GET", "marca/" + id)).corpo.logo).toBe(false);

    const versao = (await admin("GET", "clientes/" + id)).corpo.versao;
    await admin("POST", "clientes/" + id + "/arquivar", { versao });
    expect((await anonimo("GET", "marca/" + id)).status).toBe(404);
  });

  test("minha conta: link para trocar a senha por e-mail", async () => {
    const u = navegador();
    await u("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    expect((await u("POST", "senha/link")).status).toBe(200);
    const email = await esperarEmail("admin@teste.local", "Redefinir senha");
    expect(email.text).toContain(origem + "/redefinir#");
  });

  async function contaPropria(email: string) {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    await admin("POST", "usuarios", { email, nome: email.split("@")[0], perfil: "usuario", senha: "Senha-Inicial-123" });
    const n = navegador();
    await n("POST", "login", { email, senha: "Senha-Inicial-123" });
    expect((await n("PUT", "senha", { atual: "Senha-Inicial-123", nova: "Senha-Propria-1234" })).status).toBe(200);
    return { admin, n };
  }

  const estadoDe = (n: ReturnType<typeof navegador>, id: string, estado: string) =>
    esperar(() => n("GET", "projetos/" + id), r => r.corpo.estado === estado);

  let projeto: any;
  let dono: ReturnType<typeof navegador>;

  test("projetos: criar, preparar a pasta pelo DBOS e subir no Docker", async () => {
    const { admin, n } = await contaPropria("dona@teste.local");
    dono = n;
    expect((await n("POST", "projetos", { nome: " " })).status).toBe(400);
    const criado = await n("POST", "projetos", { nome: "Loja da Ana", descricao: "Vendas da loja" });
    expect(criado.status).toBe(201);
    expect(criado.corpo).toMatchObject({ slug: "loja-da-ana", porta: 4101, estado: "preparando", dono: "dona@teste.local", url: "http://loja-da-ana.localhost:4101" });
    projeto = (await estadoDe(n, criado.corpo.id, "no_ar")).corpo;
    expect(projeto.sessao).toStartWith("ses_");
    expect(docker.chamadas).toEqual(["construir:loja-da-ana", "subir:loja-da-ana"]);

    const pastaProjeto = join(pasta, "projetos", "loja-da-ana");
    expect(await Bun.file(join(pastaProjeto, "AGENTS.md")).exists()).toBe(true);
    expect(await Bun.file(join(pastaProjeto, "apps/api/src/index.ts")).exists()).toBe(true);
    expect(await Bun.file(join(pastaProjeto, ".env.example")).exists()).toBe(true);
    for (const proibido of [".env", "opencode.json", ".opencode/plugin/x.ts", "node_modules/x/index.js", "dados/immudb/x"])
      expect(await Bun.file(join(pastaProjeto, proibido)).exists()).toBe(false);

    const compose = await Bun.file(join(pasta, "execucao", "loja-da-ana", "compose.yml")).json();
    expect(compose.services.app.ports).toEqual(["127.0.0.1:4101:3200"]);
    expect(compose.services.app.cap_drop).toEqual(["ALL"]);
    const volumes = Object.values(compose.services).flatMap((s: any) => s.volumes ?? []) as string[];
    expect(volumes.every(v => /^[a-z]+:\/[a-z/]+$/.test(v))).toBe(true);
    expect(compose.networks.interna.internal).toBe(true);
    const appEnv = await Bun.file(join(pasta, "execucao", "loja-da-ana", "app.env")).text();
    expect(appEnv).toContain("ORIGEM=http://loja-da-ana.localhost:4101");
    expect(appEnv).toContain("ADMIN_EMAIL=dona@teste.local");

    const log = await n("GET", "projetos/" + projeto.id + "/log");
    expect(log.corpo.texto).toContain("=== Compilação ===");
    expect(log.corpo.texto).toContain("app pronto");

    const outro = await n("POST", "projetos", { nome: "Loja da Ana" });
    expect(outro.corpo).toMatchObject({ slug: "loja-da-ana-2", porta: 4102 });
    await estadoDe(n, outro.corpo.id, "no_ar");

    const { n: estranho } = await contaPropria("estranho@teste.local");
    expect((await estranho("GET", "projetos/" + projeto.id)).status).toBe(404);
    expect((await estranho("GET", "projetos/" + projeto.id + "/acesso")).status).toBe(404);
    expect((await estranho("POST", "projetos/" + projeto.id + "/conversa", { texto: "oi" })).status).toBe(404);
    expect((await estranho("GET", "projetos")).corpo).toEqual([]);
    expect((await admin("GET", "projetos")).corpo.map((p: any) => p.slug).sort()).toEqual(["loja-da-ana", "loja-da-ana-2"]);

    const acesso = await n("GET", "projetos/" + projeto.id + "/acesso");
    expect(acesso.corpo.email).toBe("dona@teste.local");
    expect(acesso.corpo.senha.length).toBeGreaterThan(20);
    expect(acesso.corpo.url).toBe("http://loja-da-ana.localhost:4101");

    await n("POST", "projetos", { nome: "Terceiro" });
    expect((await n("POST", "projetos", { nome: "Quarto" })).corpo.erro).toContain("portas livres");
    const auditoria = (await admin("GET", "auditoria")).corpo.map((a: any) => a.acao);
    expect(auditoria).toContain("criar projeto");
    expect(auditoria).toContain("ver acesso do app");
  }, 60_000);

  test("projetos: conversa em tempo real e reconstrução depois que a IA muda arquivos", async () => {
    const n = dono;
    const eventos = (await n("GET", "projetos/" + projeto.id + "/eventos")).corpo as Response;
    expect(eventos.headers.get("content-type")).toContain("text/event-stream");

    expect((await n("POST", "projetos/" + projeto.id + "/conversa", { texto: "" })).status).toBe(400);
    expect((await n("POST", "projetos/" + projeto.id + "/conversa", { texto: "Crie um cadastro de produtos" })).status).toBe(202);
    expect((await n("POST", "projetos/" + projeto.id + "/conversa", { texto: "Mais uma" })).corpo.erro).toContain("ainda está trabalhando");
    const conversa = await n("GET", "projetos/" + projeto.id + "/conversa");
    expect(conversa.corpo.ocupado).toBe(true);
    expect(conversa.corpo.mensagens[0].partes[0].texto).toBe("Crie um cadastro de produtos");

    const construcoes = docker.quantas("construir", "loja-da-ana");
    await motor.responder(projeto.sessao, "Pronto: criei o cadastro.", "apps/api/src/rotas/produtos.ts");
    const recebido = await lerEventos(eventos, t => t.includes('"ocupado":false'));
    expect(recebido).toContain('"tipo":"ocupado","ocupado":true');
    expect(recebido).toContain('"arquivo":"apps/api/src/rotas/produtos.ts"');
    expect(recebido).toContain("Pronto: criei o cadastro.");

    await esperar(async () => docker.quantas("construir", "loja-da-ana"), q => q === construcoes + 1);
    const depois = (await estadoDe(n, projeto.id, "no_ar")).corpo;
    expect(depois.pedidos).toBe(projeto.pedidos + 1);
    expect((await n("GET", "projetos/" + projeto.id + "/arquivos")).corpo).toEqual([{ arquivo: "apps/api/src/rotas/produtos.ts", situacao: "novo", mais: 1, menos: 0 }]);

    await n("POST", "projetos/" + projeto.id + "/conversa", { texto: "Só uma pergunta" });
    await motor.responder(projeto.sessao, "Resposta sem mudar arquivos.");
    await Bun.sleep(500);
    expect(docker.quantas("construir", "loja-da-ana")).toBe(construcoes + 1);
    expect((await n("GET", "projetos/" + projeto.id + "/conversa")).corpo.mensagens).toHaveLength(4);
  }, 30_000);

  test("projetos: parar, iniciar, falha de compilação, reconstruir e arquivar", async () => {
    const n = dono;
    const id = projeto.id;
    expect((await n("POST", "projetos/" + id + "/iniciar")).status).toBe(409);
    expect((await n("POST", "projetos/" + id + "/parar")).status).toBe(202);
    await estadoDe(n, id, "parado");
    expect(docker.rodando.has("loja-da-ana")).toBe(false);
    expect((await n("POST", "projetos/" + id + "/parar")).status).toBe(409);
    expect((await n("POST", "projetos/" + id + "/iniciar")).status).toBe(202);
    await estadoDe(n, id, "no_ar");

    docker.falharConstrucao = true;
    expect((await n("POST", "projetos/" + id + "/reconstruir")).status).toBe(202);
    const erro = (await estadoDe(n, id, "erro")).corpo;
    expect(erro.mensagemEstado).toContain("compilação falhou");
    expect((await n("GET", "projetos/" + id + "/log")).corpo.texto).toContain("TS2304");
    docker.falharConstrucao = false;
    expect((await n("POST", "projetos/" + id + "/reconstruir")).status).toBe(202);
    const atual = (await estadoDe(n, id, "no_ar")).corpo;

    expect((await n("POST", "projetos/" + id + "/arquivar", { versao: "1" })).status).toBe(409);
    expect((await n("POST", "projetos/" + id + "/arquivar", { versao: atual.versao })).status).toBe(200);
    await esperar(() => n("GET", "projetos/" + id), r => r.corpo.estado === "parado" && r.corpo.arquivado);
    expect(docker.chamadas.at(-1)).toBe("remover:loja-da-ana");
    expect((await n("GET", "projetos")).corpo.some((p: any) => p.id === id)).toBe(false);
    expect((await n("GET", "projetos?arquivados=true")).corpo.some((p: any) => p.id === id)).toBe(true);
    expect((await n("POST", "projetos/" + id + "/conversa", { texto: "oi" })).status).toBe(409);
    expect((await n("POST", "projetos/" + id + "/reconstruir")).status).toBe(409);
    await motor.responder(projeto.sessao, "atrasada", "x.ts");
    await Bun.sleep(300);
    expect(docker.chamadas.at(-1)).toBe("remover:loja-da-ana");

    const arquivado = (await n("GET", "projetos/" + id)).corpo;
    const restaurado = await n("POST", "projetos/" + id + "/restaurar", { versao: arquivado.versao });
    expect(restaurado.corpo).toMatchObject({ arquivado: false, estado: "parado" });
    expect((await n("POST", "projetos/" + id + "/iniciar")).status).toBe(202);
    await estadoDe(n, id, "no_ar");
  }, 60_000);
});
