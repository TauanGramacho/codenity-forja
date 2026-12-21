import type { ArquivoAlterado } from "@codenity/shared";
import { cp, mkdir, rm } from "node:fs/promises";
import { basename, join } from "node:path";

export type Pastas = { modelo: string; projetos: string; execucao: string };

export const pastaDoProjeto = (p: Pastas, slug: string) => join(p.projetos, slug);
export const pastaDeExecucao = (p: Pastas, slug: string) => join(p.execucao, slug);

const ignorados = new Set(["node_modules", ".git", "dados", "dist", "coverage", "opencode.json", "opencode.jsonc", ".opencode"]);

export const copiar = (nome: string) => !ignorados.has(nome) && !(/^\.env(\..+)?$/.test(nome) && nome !== ".env.example");

export const modeloPronto = (p: Pastas) => Bun.file(join(p.modelo, "package.json")).exists();

export async function copiarModelo(p: Pastas, slug: string) {
  const destino = pastaDoProjeto(p, slug);
  if (await Bun.file(join(destino, "package.json")).exists()) return destino;
  if (!await modeloPronto(p)) throw new Error("Modelo de projeto não encontrado em " + p.modelo);
  await mkdir(p.projetos, { recursive: true });
  await cp(p.modelo, destino, { recursive: true, filter: origem => origem === p.modelo || copiar(basename(origem)) });
  return destino;
}

async function git(pasta: string, args: string[]) {
  const proc = Bun.spawn(["git", "-c", "user.name=Plataforma", "-c", "user.email=plataforma@localhost", "-c", "commit.gpgsign=false",
    "-c", "core.autocrlf=false", "-c", "core.quotepath=false", ...args],
    { cwd: pasta, stdin: "ignore", stdout: "pipe", stderr: "pipe", env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" } });
  const [saida, erros, codigo] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  if (codigo !== 0) throw new Error("git " + args[0] + " falhou: " + erros.trim().slice(-500));
  return saida;
}

export function lerAlteracoes(status: string, numstat: string, linhasNovos: Record<string, number>): ArquivoAlterado[] {
  const contagem = new Map<string, [number, number]>();
  for (const linha of numstat.split("\n")) {
    const [mais, menos, arquivo] = linha.split("\t");
    if (arquivo) contagem.set(arquivo, [Number(mais) || 0, Number(menos) || 0]);
  }
  const lista: ArquivoAlterado[] = [];
  for (const linha of status.split("\n")) {
    if (linha.length < 4) continue;
    const codigo = linha.slice(0, 2);
    const arquivo = linha.slice(3).split(" -> ").at(-1)!;
    if (codigo === "??") lista.push({ arquivo, situacao: "novo", mais: linhasNovos[arquivo] ?? 0, menos: 0 });
    else {
      const [mais, menos] = contagem.get(arquivo) ?? [0, 0];
      lista.push({ arquivo, situacao: codigo.includes("D") ? "removido" : codigo.includes("A") ? "novo" : "alterado", mais, menos });
    }
  }
  return lista.sort((a, b) => a.arquivo.localeCompare(b.arquivo));
}

async function contarLinhas(arquivo: string) {
  const f = Bun.file(arquivo);
  if (f.size > 2_000_000) return 0;
  const texto = await f.text();
  if (!texto) return 0;
  return texto.split("\n").length - (texto.endsWith("\n") ? 1 : 0);
}

export async function arquivosAlterados(pasta: string) {
  if (!await Bun.file(join(pasta, ".git", "HEAD")).exists()) return [];
  const [status, numstat] = await Promise.all([
    git(pasta, ["status", "--porcelain=v1", "--untracked-files=all"]),
    git(pasta, ["diff", "--numstat", "HEAD"]),
  ]);
  const novos = status.split("\n").filter(l => l.startsWith("?? ")).map(l => l.slice(3)).slice(0, 500);
  const linhas = Object.fromEntries(await Promise.all(novos.map(async a => [a, await contarLinhas(join(pasta, a)).catch(() => 0)] as const)));
  return lerAlteracoes(status, numstat, linhas);
}

export async function isolarProjeto(pasta: string) {
  if (await Bun.file(join(pasta, ".git", "HEAD")).exists()) return;
  await git(pasta, ["init", "-q", "-b", "principal"]);
  await git(pasta, ["add", "-A"]);
  await git(pasta, ["commit", "-q", "--no-verify", "--allow-empty", "-m", "Modelo inicial"]);
}

export async function limparConfigIa(pasta: string) {
  for (const nome of ["opencode.json", "opencode.jsonc", ".opencode"]) await rm(join(pasta, nome), { recursive: true, force: true });
}

const segredo = () => Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64url");

export type DadosExecucao = { slug: string; nome: string; porta: number; dono: string; url: string };

export function montarCompose(pasta: string, d: Pick<DadosExecucao, "slug" | "porta">) {
  const protecao = { security_opt: ["no-new-privileges:true"], pids_limit: 256, restart: "unless-stopped" };
  return {
    name: "proj-" + d.slug,
    services: {
      app: {
        build: { context: pasta, dockerfile: "Dockerfile" },
        image: "forja-projeto-" + d.slug + ":atual",
        pull_policy: "never",
        env_file: ["app.env"],
        environment: { HOST: "0.0.0.0", PORTA: "3200", PROXY: "0", IMMUDB_URL: "http://immudb:8080", IMMUDB_EXE: "", DADOS: "/dados" },
        ports: ["127.0.0.1:" + d.porta + ":3200"],
        volumes: ["arquivos:/dados"],
        depends_on: { immudb: { condition: "service_healthy" }, postgres: { condition: "service_healthy" } },
        networks: ["interna", "saida"],
        cpus: 1,
        mem_limit: "1g",
        cap_drop: ["ALL"],
        stop_grace_period: "20s",
        ...protecao,
      },
      immudb: {
        image: "codenotary/immudb:1.11.2",
        env_file: ["banco.env"],
        environment: { IMMUDB_WEB_SERVER: "true", IMMUDB_WEB_SERVER_PORT: "8080", IMMUDB_PGSQL_SERVER: "false", IMMUDB_METRICS_SERVER: "false", IMMUDB_SWAGGERUI: "false" },
        volumes: ["immudb:/var/lib/immudb"],
        healthcheck: { test: ["CMD", "immuadmin", "status"], interval: "10s", timeout: "5s", retries: 10 },
        networks: ["interna"],
        cpus: 0.5,
        mem_limit: "512m",
        ...protecao,
      },
      postgres: {
        image: "postgres:18",
        env_file: ["banco.env"],
        volumes: ["postgres:/var/lib/postgresql"],
        healthcheck: { test: ["CMD-SHELL", "pg_isready -U codenity -d codenity_dbos"], interval: "10s", timeout: "5s", retries: 10 },
        networks: ["interna"],
        cpus: 0.5,
        mem_limit: "512m",
        ...protecao,
      },
    },
    volumes: { immudb: {}, postgres: {}, arquivos: {} },
    networks: { interna: { internal: true }, saida: {} },
  };
}

const linhas = (valores: Record<string, string>) => Object.entries(valores).map(([k, v]) => k + "=" + v).join("\n") + "\n";

async function lerEnv(arquivo: string) {
  const f = Bun.file(arquivo);
  if (!await f.exists()) return undefined;
  return Object.fromEntries((await f.text()).split(/\r?\n/).filter(l => l.includes("=")).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
}

export async function prepararExecucao(p: Pastas, d: DadosExecucao) {
  const pasta = pastaDeExecucao(p, d.slug);
  await mkdir(pasta, { recursive: true });
  const antigo = await lerEnv(join(pasta, "app.env"));
  const senhaBanco = antigo?.IMMUDB_PASSWORD ?? segredo();
  const senhaPostgres = antigo?.DBOS_SYSTEM_DATABASE_URL?.match(/^postgres:\/\/codenity:([^@]+)@/)?.[1] ?? segredo();
  await Bun.write(join(pasta, "app.env"), linhas({
    SISTEMA_NOME: d.nome.replace(/[\r\n]/g, " "),
    ORIGEM: d.url,
    ADMIN_EMAIL: antigo?.ADMIN_EMAIL ?? d.dono,
    ADMIN_SENHA: antigo?.ADMIN_SENHA ?? segredo(),
    IMMUDB_USER: "immudb",
    IMMUDB_PASSWORD: senhaBanco,
    DBOS_SYSTEM_DATABASE_URL: "postgres://codenity:" + senhaPostgres + "@postgres:5432/codenity_dbos",
  }));
  await Bun.write(join(pasta, "banco.env"), linhas({
    IMMUDB_ADMIN_PASSWORD: senhaBanco,
    POSTGRES_USER: "codenity",
    POSTGRES_PASSWORD: senhaPostgres,
    POSTGRES_DB: "codenity_dbos",
  }));
  await Bun.write(join(pasta, "compose.yml"), JSON.stringify(montarCompose(pastaDoProjeto(p, d.slug), d), null, 2) + "\n");
  return pasta;
}

export async function lerAcesso(p: Pastas, slug: string) {
  const env = await lerEnv(join(pastaDeExecucao(p, slug), "app.env"));
  return env?.ADMIN_EMAIL && env.ADMIN_SENHA ? { email: env.ADMIN_EMAIL, senha: env.ADMIN_SENHA } : undefined;
}
