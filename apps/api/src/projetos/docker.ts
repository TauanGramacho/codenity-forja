import { delimiter, dirname, isAbsolute, join } from "node:path";
import { ultimasLinhas } from "@codenity/shared";

export type AlvoDocker = { slug: string; execucao: string; porta: number };
export type Resultado = { ok: boolean; log: string };

export interface Docker {
  disponivel(): Promise<boolean>;
  construir(a: AlvoDocker): Promise<Resultado>;
  subir(a: AlvoDocker): Promise<Resultado>;
  parar(a: AlvoDocker): Promise<Resultado>;
  remover(a: AlvoDocker): Promise<Resultado>;
  logs(a: AlvoDocker): Promise<string>;
  responde(a: AlvoDocker): Promise<boolean>;
}

const minutos = (n: number) => n * 60_000;

export function ambienteDocker(executavel: string, origem: Record<string, string | undefined> = process.env) {
  const chave = Object.keys(origem).find(k => k.toUpperCase() === "PATH") ?? "PATH";
  const caminho = isAbsolute(executavel) ? dirname(executavel) + delimiter + (origem[chave] ?? "") : origem[chave] ?? "";
  return { ...origem, [chave]: caminho, COMPOSE_ANSI: "never" };
}

export class DockerCompose implements Docker {
  constructor(private executavel = "docker") {}

  private async rodar(args: string[], limite: number): Promise<Resultado> {
    try {
      const proc = Bun.spawn([this.executavel, ...args], { stdout: "pipe", stderr: "pipe", stdin: "ignore", env: ambienteDocker(this.executavel) });
      let esgotou = false;
      const relogio = setTimeout(() => { esgotou = true; proc.kill(); }, limite);
      const [saida, erros, codigo] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
      clearTimeout(relogio);
      const log = ultimasLinhas((saida + (saida && erros ? "\n" : "") + erros).trim());
      return { ok: codigo === 0 && !esgotou, log: esgotou ? log + "\nTempo esgotado." : log };
    } catch (erro) {
      return { ok: false, log: "Não foi possível rodar o Docker: " + (erro instanceof Error ? erro.message : String(erro)) };
    }
  }

  private compose(a: AlvoDocker, args: string[], limite: number) {
    return this.rodar(["compose", "-p", "proj-" + a.slug, "-f", join(a.execucao, "compose.yml"), "--project-directory", a.execucao, ...args], limite);
  }

  async disponivel() {
    return (await this.rodar(["version", "--format", "{{.Server.Version}}"], 15_000)).ok;
  }

  construir(a: AlvoDocker) { return this.compose(a, ["--progress", "plain", "build", "app"], minutos(20)); }
  subir(a: AlvoDocker) { return this.compose(a, ["up", "-d", "--remove-orphans"], minutos(5)); }
  parar(a: AlvoDocker) { return this.compose(a, ["stop"], minutos(2)); }
  remover(a: AlvoDocker) { return this.compose(a, ["down"], minutos(3)); }
  async logs(a: AlvoDocker) { return (await this.compose(a, ["logs", "--no-color", "--tail", "200"], 30_000)).log; }

  async responde(a: AlvoDocker) {
    try {
      const r = await fetch("http://127.0.0.1:" + a.porta + "/api/saude", { signal: AbortSignal.timeout(3000) });
      return r.ok;
    } catch {
      return false;
    }
  }
}
