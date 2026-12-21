import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Dados } from "./dados";

type Ambiente = Record<string, string | undefined>;

export type Conexao = { db: Dados; parar: () => Promise<void>; processo?: ReturnType<typeof Bun.spawn> };

async function senhaLocal(pasta: string) {
  const arquivo = join(pasta, "senha-immudb");
  await writeFile(arquivo, randomBytes(32).toString("base64url"), { flag: "wx", mode: 0o600 }).catch(erro => {
    if (erro.code !== "EEXIST") throw erro;
  });
  return readFile(arquivo, "utf8");
}

export async function conectarImmudb(env: Ambiente, pasta: string): Promise<Conexao> {
  const usuario = env.IMMUDB_USER || "immudb";
  if (env.IMMUDB_URL) {
    if (!env.IMMUDB_PASSWORD) throw new Error("Defina IMMUDB_PASSWORD para conectar ao immudb externo.");
    const db = new Dados(env.IMMUDB_URL, usuario, env.IMMUDB_PASSWORD, env.IMMUDB_DATABASE || "defaultdb");
    await esperar(db);
    return { db, parar: async () => {} };
  }
  if (!env.IMMUDB_EXE) throw new Error("Defina IMMUDB_URL (servidor externo) ou IMMUDB_EXE (executável local do immudb).");
  await mkdir(pasta, { recursive: true });
  const senha = env.IMMUDB_PASSWORD || await senhaLocal(pasta);
  const portaWeb = Number(env.IMMUDB_PORTA_WEB || 8340);
  const portaRpc = Number(env.IMMUDB_PORTA_RPC || 3340);
  const processo = Bun.spawn([
    resolve(env.IMMUDB_EXE),
    "--dir", join(pasta, "immudb"), "--address", "127.0.0.1",
    "--port", String(portaRpc), "--web-server-port", String(portaWeb),
    "--auth=true", "--web-server=true", "--swaggerui=false", "--pgsql-server=false", "--metrics-server=false",
  ], { cwd: pasta, env: { ...env, IMMUDB_ADMIN_PASSWORD: senha, LOG_LEVEL: "error" }, stdout: "ignore", stderr: "inherit" });
  const db = new Dados("http://127.0.0.1:" + portaWeb, usuario, senha);
  const parar = async () => {
    if (processo.exitCode === null) processo.kill();
    await processo.exited;
  };
  try {
    await esperar(db, () => processo.exitCode !== null);
  } catch (erro) {
    await parar();
    throw erro;
  }
  return { db, parar, processo };
}

async function esperar(db: Dados, morreu = () => false) {
  const limite = Date.now() + 20_000;
  for (;;) {
    try { await db.listar("sistema/", 1); return; }
    catch (erro) {
      if (Date.now() > limite || morreu()) throw new Error("O immudb não respondeu.", { cause: erro });
      await Bun.sleep(300);
    }
  }
}
