import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { auditar, chaveMigracao, Dados, migrar, MigracaoRecusada, situacao, ultimaVersao, type AcaoMigracao, type EstadoMigracao } from "@codenity/db";
import { passos } from "./migracoes";

const env = process.env;
const acoes: Record<string, AcaoMigracao> = { aplicar: "up", desfazer: "undo", refazer: "redo" };
const pedido = process.argv[2] ?? "situacao";

function mostrar(m: EstadoMigracao) {
  const s = situacao(m, passos);
  console.log("[x] 1 · Instalação");
  for (const p of s.passos) console.log((p.aplicada ? "[x] " : "[ ] ") + p.versao + " · " + p.nome);
  console.log("Versão atual: " + m.versao + " de " + ultimaVersao(passos) + ". Pode aplicar: " + (s.pode.up ? "sim" : "não")
    + " · desfazer: " + (s.pode.undo ? "sim" : "não") + " · refazer: " + (s.pode.redo ? "sim" : "não"));
}

async function executar() {
  if (pedido !== "situacao" && !acoes[pedido]) {
    console.error("Uso: bun run migrar [situacao | aplicar | desfazer | refazer]");
    return 2;
  }
  const raiz = resolve(import.meta.dir, "../../..");
  const senha = env.IMMUDB_URL ? env.IMMUDB_PASSWORD : env.IMMUDB_PASSWORD || await readFile(join(resolve(raiz, env.DADOS || "dados"), "senha-immudb"), "utf8").catch(() => "");
  if (!senha) {
    console.error(env.IMMUDB_URL ? "Defina IMMUDB_PASSWORD." : "Senha do immudb não encontrada. Suba o sistema uma vez e confira DADOS.");
    return 1;
  }
  const db = new Dados(env.IMMUDB_URL || "http://127.0.0.1:" + (env.IMMUDB_PORTA_WEB || 8340), env.IMMUDB_USER || "immudb", senha, env.IMMUDB_DATABASE || "defaultdb");
  try {
    const atual = await db.obter<EstadoMigracao>(chaveMigracao);
    if (!atual) {
      console.error("O banco ainda não foi iniciado. Suba o sistema antes.");
      return 1;
    }
    if (pedido === "situacao") { mostrar(atual.valor); return 0; }
    const acao = acoes[pedido]!;
    const feito = await migrar(db, passos, acao, "Linha de comando", auditar("sistema", "migração pela linha de comando", pedido, undefined, { versao: atual.valor.versao }));
    if (!feito) {
      console.error("A migração não pode ser executada no estado atual.");
      mostrar(atual.valor);
      return 1;
    }
    mostrar(feito);
    return 0;
  } catch (erro) {
    console.error(erro instanceof MigracaoRecusada ? erro.message.replaceAll(/\p{Cc}/gu, " ") : "Não foi possível falar com o immudb. O sistema está rodando?");
    return 1;
  }
}

process.exit(await executar());
