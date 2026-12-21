import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

const destino = resolve(process.env.MODELO_DIR || "dados/modelo");
const repositorio = process.env.MODELO_REPO || resolve(import.meta.dir, "..", "..", "codenity-boilerplate");
const ramo = process.env.MODELO_RAMO || "develop";
const atualizar = process.argv.includes("--atualizar");
const remoto = /^[a-z][a-z0-9+.-]*:\/\/|^[^\\/:]+@[^:]+:/i.test(repositorio);

if (!atualizar && await Bun.file(join(destino, "package.json")).exists()) {
  console.log("O modelo já está em " + destino + ". Para copiar de novo: bun run preparar --atualizar");
  process.exit(0);
}

const temporaria = await mkdtemp(join(tmpdir(), "forja-modelo-"));
try {
  console.log("Copiando " + repositorio + " (" + ramo + ")…");
  const opcoes = remoto ? ["--depth", "1"] : [];
  const git = Bun.spawnSync(["git", "clone", "--quiet", ...opcoes, "--branch", ramo, repositorio, temporaria], { stdout: "inherit", stderr: "inherit" });
  if (git.exitCode !== 0) {
    console.error("Não foi possível copiar o modelo de " + repositorio + " (" + ramo + "). Confira se a pasta do Alicerce existe e tem a branch " + ramo + ", ou ajuste MODELO_REPO e MODELO_RAMO no .env.");
    process.exit(1);
  }
  await rm(destino, { recursive: true, force: true });
  await cp(temporaria, destino, { recursive: true, filter: origem => basename(origem) !== ".git" });
  console.log("Modelo pronto em " + destino);
} finally {
  await rm(temporaria, { recursive: true, force: true });
}
