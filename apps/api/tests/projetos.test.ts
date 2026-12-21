import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import type { Message, Part } from "@opencode-ai/sdk/v2";
import { Avisos } from "../src/projetos/avisos";
import { caminhoRelativo, converterMensagem, converterParte, descreverErro, editouArquivo } from "../src/projetos/conversa";
import { ambienteDocker } from "../src/projetos/docker";
import { ambienteDoOpencode, configDoOpencode, MotorOpencode, separarModelo } from "../src/projetos/motor";
import type { EventoProjeto } from "@codenity/shared";
import type { GlobalEvent, OpencodeClient } from "@opencode-ai/sdk/v2";
import { arquivosAlterados, copiar, isolarProjeto, lerAlteracoes, lerAcesso, limparConfigIa, montarCompose, prepararExecucao } from "../src/projetos/pastas";

const ferramenta = (tool: string, status: "pending" | "running" | "completed" | "error", input: Record<string, unknown> = {}) =>
  ({ id: "p", sessionID: "s", messageID: "m", type: "tool", callID: "c", tool, state: { status, input, raw: "", output: "", title: "", metadata: {}, error: "", time: { start: 1, end: 2 } } }) as unknown as Part;

describe("conversão das mensagens do OpenCode", () => {
  test("texto, raciocínio e partes ignoradas", () => {
    expect(converterParte({ id: "a", sessionID: "s", messageID: "m", type: "text", text: "Olá" } as Part)).toEqual({ id: "a", tipo: "texto", texto: "Olá" });
    expect(converterParte({ id: "a", sessionID: "s", messageID: "m", type: "text", text: "x", synthetic: true } as Part)).toBeUndefined();
    expect(converterParte({ id: "b", sessionID: "s", messageID: "m", type: "reasoning", text: "pensando", time: { start: 1 } } as Part)).toEqual({ id: "b", tipo: "raciocinio", texto: "pensando" });
    expect(converterParte({ id: "c", sessionID: "s", messageID: "m", type: "step-start" } as Part)).toBeUndefined();
  });

  test("ferramentas mostram o arquivo relativo à pasta do projeto", () => {
    expect(converterParte(ferramenta("edit", "running", { filePath: "C:\\dados\\projetos\\loja\\apps\\web\\src\\main.tsx" }), "C:\\dados\\projetos\\loja"))
      .toEqual({ id: "p", tipo: "ferramenta", ferramenta: "edit", titulo: "Editando", situacao: "rodando", arquivo: "apps/web/src/main.tsx" });
    expect(converterParte(ferramenta("bash", "error"))).toMatchObject({ titulo: "Comando (bloqueado)", situacao: "erro" });
    expect(converterParte(ferramenta("novidade", "pending"))).toMatchObject({ titulo: "novidade", situacao: "pendente" });
    expect(caminhoRelativo("/srv/dados/projetos/loja/a.ts", "/srv/dados/projetos/loja/")).toBe("a.ts");
    expect(caminhoRelativo("/outro/a.ts", "/srv/loja")).toBe("/outro/a.ts");
  });

  test("só edição concluída conta como mudança", () => {
    expect(editouArquivo(ferramenta("write", "completed"))).toBe(true);
    expect(editouArquivo(ferramenta("edit", "running"))).toBe(false);
    expect(editouArquivo(ferramenta("read", "completed"))).toBe(false);
  });

  test("mensagem e erros", () => {
    const info = { id: "m1", sessionID: "s", role: "assistant", time: { created: 0 }, error: { name: "MessageAbortedError", data: { message: "x" } } } as unknown as Message;
    expect(converterMensagem(info, [{ id: "a", sessionID: "s", messageID: "m1", type: "text", text: "oi" } as Part]))
      .toEqual({ id: "m1", papel: "ia", criadaEm: "1970-01-01T00:00:00.000Z", partes: [{ id: "a", tipo: "texto", texto: "oi" }], erro: "Interrompido." });
    expect(descreverErro({ name: "APIError", data: { message: "limite" } })).toBe("limite");
    expect(descreverErro({ name: "ProviderAuthError", data: {} })).toContain("chave");
    expect(descreverErro(undefined)).toBeUndefined();
  });

  test("status do git vira lista de arquivos alterados", () => {
    const status = " M b.ts\n?? novo/a.ts\n D velho.ts\nR  x.ts -> y.ts\n";
    const numstat = "2\t1\tb.ts\n0\t7\tvelho.ts\n-\t-\ty.ts\n";
    expect(lerAlteracoes(status, numstat, { "novo/a.ts": 5 })).toEqual([
      { arquivo: "b.ts", situacao: "alterado", mais: 2, menos: 1 },
      { arquivo: "novo/a.ts", situacao: "novo", mais: 5, menos: 0 },
      { arquivo: "velho.ts", situacao: "removido", mais: 0, menos: 7 },
      { arquivo: "y.ts", situacao: "alterado", mais: 0, menos: 0 },
    ]);
  });
});

describe("eventos do OpenCode", () => {
  const evento = (type: string, properties: object) => ({ directory: "/p", payload: { id: "e", type, properties } }) as unknown as GlobalEvent;

  test("trabalho de subtarefa aparece no projeto e conta como mudança", () => {
    const motor = new MotorOpencode({} as OpencodeClient, undefined, "x/y");
    const recebidos: EventoProjeto[] = [];
    const terminou: [string, boolean][] = [];
    motor.ouvir("raiz", e => recebidos.push(e));
    motor.aoTerminar((s, m) => terminou.push([s, m]));
    motor.tratar(evento("session.status", { sessionID: "raiz", status: { type: "busy" } }));
    motor.tratar(evento("session.created", { sessionID: "filha", info: { id: "filha", parentID: "raiz" } }));
    motor.tratar(evento("message.updated", { info: { id: "mf", sessionID: "filha", role: "user", time: { created: 0 } } }));
    motor.tratar(evento("message.part.updated", { sessionID: "filha", part: { id: "pp", sessionID: "filha", messageID: "mf", type: "text", text: "pedido interno" } }));
    motor.tratar(evento("message.part.updated", { sessionID: "filha", part: { id: "pw", sessionID: "filha", messageID: "ma", type: "tool", tool: "write", state: { status: "completed", input: { filePath: "/p/a.ts" } } } }));
    motor.tratar(evento("session.idle", { sessionID: "filha" }));
    expect(terminou).toEqual([]);
    motor.tratar(evento("session.idle", { sessionID: "raiz" }));
    expect(terminou).toEqual([["raiz", true]]);
    expect(recebidos.map(e => e.tipo)).toEqual(["ocupado", "parte", "arquivos", "ocupado", "arquivos"]);
    expect(recebidos[1]).toMatchObject({ tipo: "parte", mensagem: "ma", parte: { arquivo: "a.ts", situacao: "concluida" } });
    expect(JSON.stringify(recebidos)).not.toContain("pedido interno");
    motor.tratar(evento("session.idle", { sessionID: "raiz" }));
    expect(terminou).toHaveLength(1);
  });

  test("resposta sem edição não pede reconstrução", () => {
    const motor = new MotorOpencode({} as OpencodeClient, undefined, "x/y");
    const terminou: [string, boolean][] = [];
    motor.aoTerminar((s, m) => terminou.push([s, m]));
    motor.tratar(evento("session.status", { sessionID: "s", status: { type: "busy" } }));
    motor.tratar(evento("message.part.updated", { sessionID: "s", part: { id: "r", sessionID: "s", messageID: "m", type: "tool", tool: "read", state: { status: "completed", input: {} } } }));
    motor.tratar(evento("session.status", { sessionID: "s", status: { type: "idle" } }));
    expect(terminou).toEqual([["s", false]]);
  });
});

describe("configuração do OpenCode", () => {
  test("bloqueia comandos, internet e arquivos fora da pasta", () => {
    const c = configDoOpencode("opencode/big-pickle", ["/ia/instrucoes.md"]);
    expect(c.permission).toMatchObject({ bash: "deny", external_directory: "deny", webfetch: "deny", websearch: "deny", question: "deny" });
    expect(c.permission.edit).toMatchObject({ "*": "allow", "opencode.json": "deny", ".opencode/*": "deny", ".git/*": "deny" });
    expect(c).toMatchObject({ lsp: false, formatter: false, share: "disabled", model: "opencode/big-pickle", instructions: ["/ia/instrucoes.md"] });
  });

  test("passa só as variáveis necessárias e isola a pasta do OpenCode", () => {
    const env = ambienteDoOpencode({ PATH: "/bin", ANTHROPIC_API_KEY: "k", ADMIN_SENHA: "s", IMMUDB_PASSWORD: "s", DBOS_SYSTEM_DATABASE_URL: "s", SMTP_SENHA: "s" }, "/d", "senha", { a: 1 });
    expect(env.PATH).toBe("/bin");
    expect(env.ANTHROPIC_API_KEY).toBe("k");
    for (const segredo of ["ADMIN_SENHA", "IMMUDB_PASSWORD", "DBOS_SYSTEM_DATABASE_URL", "SMTP_SENHA"]) expect(Object.keys(env)).not.toContain(segredo);
    expect(env).toMatchObject({ OPENCODE_SERVER_PASSWORD: "senha", OPENCODE_DISABLE_PROJECT_CONFIG: "1", OPENCODE_CONFIG_CONTENT: '{"a":1}' });
    expect(env.XDG_CONFIG_HOME).toBe(join("/d", "config"));
  });

  test("modelo no formato provedor/modelo", () => {
    expect(separarModelo("opencode/big-pickle")).toEqual({ providerID: "opencode", modelID: "big-pickle" });
    expect(separarModelo("openrouter/anthropic/claude")).toEqual({ providerID: "openrouter", modelID: "anthropic/claude" });
    expect(() => separarModelo("semBarra")).toThrow();
    expect(() => separarModelo("x/")).toThrow();
  });
});

describe("pastas e contêiner do projeto", () => {
  test("o Docker acha os auxiliares que ficam na mesma pasta do executável", () => {
    const pasta = join(tmpdir(), "docker", "bin");
    const sistema = join(tmpdir(), "sistema");
    const env = ambienteDocker(join(pasta, "docker.exe"), { Path: sistema });
    expect(env.Path).toBe(pasta + delimiter + sistema);
    expect(env.COMPOSE_ANSI).toBe("never");
    expect(ambienteDocker("docker", { PATH: "/usr/bin" }).PATH).toBe("/usr/bin");
  });

  test("o que não vai para a cópia do modelo", () => {
    for (const nome of ["node_modules", ".git", ".env", ".env.local", "dados", "dist", "opencode.json", ".opencode"]) expect(copiar(nome)).toBe(false);
    for (const nome of [".env.example", "AGENTS.md", "apps", "Dockerfile", "bun.lock"]) expect(copiar(nome)).toBe(true);
  });

  test("compose com limites, rede interna e sem pastas do servidor", () => {
    const c = montarCompose("C:\\dados\\projetos\\loja", { slug: "loja", porta: 4101 });
    expect(c.name).toBe("proj-loja");
    expect(c.services.app.build.context).toBe("C:\\dados\\projetos\\loja");
    expect(c.services.app.ports).toEqual(["127.0.0.1:4101:3200"]);
    expect(c.services.app).toMatchObject({ cpus: 1, mem_limit: "1g", pids_limit: 256, cap_drop: ["ALL"], security_opt: ["no-new-privileges:true"] });
    for (const s of Object.values(c.services)) {
      expect(s.mem_limit).toBeDefined();
      for (const v of s.volumes) expect(v).toMatch(/^[a-z]+:\//);
    }
    expect(c.services.immudb.networks).toEqual(["interna"]);
    expect(c.services.postgres.networks).toEqual(["interna"]);
    expect(c.networks.interna.internal).toBe(true);
  });

  test("segredos do app ficam fora da pasta do projeto e se mantêm", async () => {
    const raiz = await mkdtemp(join(tmpdir(), "plataforma-"));
    try {
      const pastas = { modelo: join(raiz, "modelo"), projetos: join(raiz, "projetos"), execucao: join(raiz, "execucao") };
      const dados = { slug: "loja", nome: "Loja\nNova", porta: 4101, dono: "ana@x.com", url: "http://loja.localhost:4101" };
      await prepararExecucao(pastas, dados);
      const primeiro = await lerAcesso(pastas, "loja");
      expect(primeiro?.email).toBe("ana@x.com");
      const app = await Bun.file(join(raiz, "execucao", "loja", "app.env")).text();
      const banco = await Bun.file(join(raiz, "execucao", "loja", "banco.env")).text();
      expect(app).toContain("SISTEMA_NOME=Loja Nova\n");
      const senha = /IMMUDB_PASSWORD=(.+)/.exec(app)![1]!;
      expect(banco).toContain("IMMUDB_ADMIN_PASSWORD=" + senha);
      expect(banco).toContain("POSTGRES_PASSWORD=" + /codenity:([^@]+)@/.exec(app)![1]);
      await prepararExecucao(pastas, { ...dados, url: "http://outra" });
      expect(await lerAcesso(pastas, "loja")).toEqual(primeiro);
      expect(await Bun.file(join(raiz, "execucao", "loja", "app.env")).text()).toContain("IMMUDB_PASSWORD=" + senha);
      expect(await lerAcesso(pastas, "nao-existe")).toBeUndefined();

      const projeto = join(raiz, "projetos", "loja");
      await Bun.write(join(projeto, "opencode.json"), "{}");
      await Bun.write(join(projeto, ".opencode", "plugin", "x.ts"), "x");
      await Bun.write(join(projeto, "manter.ts"), "x");
      await limparConfigIa(projeto);
      expect(await Bun.file(join(projeto, "opencode.json")).exists()).toBe(false);
      expect(await Bun.file(join(projeto, ".opencode", "plugin", "x.ts")).exists()).toBe(false);
      expect(await Bun.file(join(projeto, "manter.ts")).exists()).toBe(true);
    } finally {
      await rm(raiz, { recursive: true, force: true });
    }
  });

  test("cada projeto vira a própria raiz para o OpenCode não enxergar a pasta de cima", async () => {
    const raiz = await mkdtemp(join(tmpdir(), "plataforma-git-"));
    try {
      const projeto = join(raiz, "loja");
      await Bun.write(join(projeto, "package.json"), "{}");
      await isolarProjeto(projeto);
      await isolarProjeto(projeto);
      const raizGit = Bun.spawnSync(["git", "rev-parse", "--show-toplevel"], { cwd: projeto }).stdout.toString().trim();
      expect(raizGit.replaceAll("\\", "/").toLowerCase()).toEndWith("/loja");
      expect(Bun.spawnSync(["git", "log", "--oneline"], { cwd: projeto }).stdout.toString().trim().split("\n")).toHaveLength(1);
      expect(await arquivosAlterados(projeto)).toEqual([]);
      await Bun.write(join(projeto, "package.json"), "{\n  \"name\": \"loja\"\n}\n");
      await Bun.write(join(projeto, "src", "produtos.ts"), "export const a = 1;\nexport const b = 2;\n");
      expect(await arquivosAlterados(projeto)).toEqual([
        { arquivo: "package.json", situacao: "alterado", mais: 3, menos: 1 },
        { arquivo: "src/produtos.ts", situacao: "novo", mais: 2, menos: 0 },
      ]);
      expect(await arquivosAlterados(join(raiz, "sem-git"))).toEqual([]);
    } finally {
      await rm(raiz, { recursive: true, force: true });
    }
  });

  test("avisos entregam só para quem ouve a chave", () => {
    const avisos = new Avisos<number>();
    const recebidos: number[] = [];
    const sair = avisos.ouvir("a", n => recebidos.push(n));
    avisos.ouvir("a", () => { throw new Error("quebrado"); });
    avisos.emitir("a", 1);
    avisos.emitir("b", 2);
    sair();
    avisos.emitir("a", 3);
    expect(recebidos).toEqual([1]);
    expect(avisos.quantos("a")).toBe(1);
  });
});
