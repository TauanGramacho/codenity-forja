import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createOpencodeClient, type Event, type GlobalEvent, type OpencodeClient } from "@opencode-ai/sdk/v2";
import type { Conversa, EventoProjeto } from "@codenity/shared";
import { Falha } from "../http";
import { Avisos } from "./avisos";
import { isolarProjeto } from "./pastas";
import { converterMensagem, converterParte, descreverErro, editouArquivo } from "./conversa";

export interface Motor {
  readonly modelo: string;
  criarSessao(pasta: string, titulo: string): Promise<string>;
  enviar(pasta: string, sessao: string, texto: string): Promise<void>;
  interromper(pasta: string, sessao: string): Promise<void>;
  ocupado(pasta: string, sessao: string): Promise<boolean>;
  conversa(pasta: string, sessao: string): Promise<Conversa>;
  ouvir(sessao: string, ouvinte: (e: EventoProjeto) => void): () => void;
  aoTerminar(f: (sessao: string, mudou: boolean) => void): void;
  parar(): Promise<void>;
}

export type OpcoesOpencode = {
  binario: string;
  modelo: string;
  pastaDados: string;
  instrucoes: string[];
  ambiente: Record<string, string | undefined>;
};

const variaveisLiberadas = /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|LANG|LC_ALL|TZ|HTTPS?_PROXY|NO_PROXY|SSL_CERT_FILE|NODE_EXTRA_CA_CERTS|[A-Z0-9_]+_API_KEY|[A-Z0-9_]+_BASE_URL|AWS_[A-Z_]+|AZURE_[A-Z_]+|GOOGLE_[A-Z_]+)$/i;

export function ambienteDoOpencode(origem: Record<string, string | undefined>, pastaDados: string, senha: string, config: object): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(origem)) if (v !== undefined && variaveisLiberadas.test(k)) env[k] = v;
  const casa = join(pastaDados, "casa");
  return {
    ...env,
    HOME: casa,
    USERPROFILE: casa,
    XDG_CONFIG_HOME: join(pastaDados, "config"),
    XDG_DATA_HOME: join(pastaDados, "dados"),
    XDG_CACHE_HOME: join(pastaDados, "cache"),
    XDG_STATE_HOME: join(pastaDados, "estado"),
    OPENCODE_SERVER_USERNAME: "plataforma",
    OPENCODE_SERVER_PASSWORD: senha,
    OPENCODE_CONFIG_CONTENT: JSON.stringify(config),
    OPENCODE_DISABLE_PROJECT_CONFIG: "1",
    OPENCODE_DISABLE_AUTOUPDATE: "1",
    OPENCODE_DISABLE_CLAUDE_CODE: "1",
    OPENCODE_DISABLE_EXTERNAL_SKILLS: "1",
    OPENCODE_DISABLE_LSP_DOWNLOAD: "1",
    OPENCODE_DISABLE_EMBEDDED_WEB_UI: "1",
  };
}

export function configDoOpencode(modelo: string, instrucoes: string[]) {
  const proibido = "deny" as const;
  return {
    $schema: "https://opencode.ai/config.json",
    model: modelo,
    small_model: modelo,
    autoupdate: false,
    share: "disabled",
    instructions: instrucoes,
    lsp: false,
    formatter: false,
    mcp: {},
    plugin: [],
    permission: {
      read: { "*": "allow", "*.env": proibido },
      edit: { "*": "allow", "opencode.json": proibido, "opencode.jsonc": proibido, ".opencode/*": proibido, ".git/*": proibido, "*.env": proibido },
      glob: "allow",
      grep: "allow",
      list: "allow",
      todowrite: "allow",
      task: "allow",
      bash: proibido,
      external_directory: proibido,
      webfetch: proibido,
      websearch: proibido,
      question: proibido,
      skill: proibido,
      doom_loop: proibido,
    },
  };
}

export function separarModelo(modelo: string) {
  const i = modelo.indexOf("/");
  if (i <= 0 || i === modelo.length - 1) throw new Error("IA_MODELO deve ser provedor/modelo, por exemplo opencode/big-pickle.");
  return { providerID: modelo.slice(0, i), modelID: modelo.slice(i + 1) };
}

export function localizarOpencode(configurado?: string) {
  if (configurado) return configurado;
  const so = process.platform === "win32" ? "windows" : process.platform;
  const nomes = [`opencode-${so}-${process.arch}-baseline`, `opencode-${so}-${process.arch}`, `opencode-${so}-${process.arch}-musl`, `opencode-${so}-${process.arch}-baseline-musl`];
  try {
    const base = dirname(Bun.resolveSync("opencode-ai/package.json", import.meta.dir));
    for (const nome of nomes) {
      try {
        return join(dirname(Bun.resolveSync(nome + "/package.json", base)), "bin", process.platform === "win32" ? "opencode.exe" : "opencode");
      } catch {}
    }
  } catch {}
  return "opencode";
}

async function esperarEndereco(proc: Bun.Subprocess<"ignore", "pipe", "pipe">, limite: number) {
  const leitor = proc.stdout.getReader();
  const decodificador = new TextDecoder();
  let texto = "";
  const tempo = setTimeout(() => proc.kill(), limite);
  try {
    while (true) {
      const { value, done } = await leitor.read();
      if (done) break;
      texto += decodificador.decode(value, { stream: true });
      const m = /opencode server listening on\s+(https?:\/\/\S+)/.exec(texto);
      if (m) {
        void (async () => { try { while (!(await leitor.read()).done) {} } catch {} })();
        return m[1]!;
      }
    }
  } finally {
    clearTimeout(tempo);
  }
  const erros = await new Response(proc.stderr).text().catch(() => "");
  throw new Error("O OpenCode não iniciou. " + (texto + erros).trim().slice(-2000));
}

export async function iniciarOpencode(o: OpcoesOpencode) {
  for (const p of ["casa", "config", "dados", "cache", "estado", "inicio"]) await mkdir(join(o.pastaDados, p), { recursive: true });
  const inicio = join(o.pastaDados, "inicio");
  await isolarProjeto(inicio);
  const senha = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64url");
  const env = ambienteDoOpencode(o.ambiente, o.pastaDados, senha, configDoOpencode(o.modelo, o.instrucoes));
  const proc = Bun.spawn([o.binario, "serve", "--hostname=127.0.0.1", "--port=0"], { env, cwd: inicio, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  void (async () => { try { for await (const _ of proc.stderr) {} } catch {} })();
  const url = await esperarEndereco(proc, 60_000);
  const cliente = createOpencodeClient({ baseUrl: url, headers: { authorization: "Basic " + btoa("plataforma:" + senha) } });
  return new MotorOpencode(cliente, proc, o.modelo);
}

export class MotorOpencode implements Motor {
  private avisos = new Avisos<EventoProjeto>();
  private terminou: ((sessao: string, mudou: boolean) => void)[] = [];
  private editadas = new Set<string>();
  private ocupadas = new Set<string>();
  private pastas = new Map<string, string>();
  private pais = new Map<string, string>();
  private daPessoa = new Set<string>();
  private fim = new AbortController();
  private parando = false;

  constructor(private cliente: OpencodeClient, private proc: Bun.Subprocess | undefined, readonly modelo: string) {
    void proc?.exited.then(codigo => { if (!this.parando) console.error("O OpenCode parou (código " + codigo + ")."); });
    if (proc) void this.escutar();
  }

  private async chamar<T>(f: () => Promise<{ data?: T; error?: unknown }>) {
    let r: { data?: T; error?: unknown };
    try { r = await f(); } catch { throw new Falha(503, "A IA não está respondendo. Tente de novo em instantes."); }
    if (r.error !== undefined || r.data === undefined) {
      console.error("OpenCode respondeu com erro", JSON.stringify(r.error).slice(0, 500));
      throw new Falha(502, "A IA recusou o pedido. Tente de novo.");
    }
    return r.data;
  }

  private async escutar() {
    while (!this.parando) {
      try {
        const r = await this.cliente.global.event({ signal: this.fim.signal, sseMaxRetryAttempts: 1 });
        for await (const e of r.stream) this.tratar(e as GlobalEvent);
      } catch {}
      if (!this.parando) await Bun.sleep(1000);
    }
  }

  raiz(sessao: string) {
    let atual = sessao;
    for (let i = 0; i < 20 && this.pais.has(atual); i++) atual = this.pais.get(atual)!;
    return atual;
  }

  private emitir(sessao: string, e: EventoProjeto) {
    this.avisos.emitir(this.raiz(sessao), e);
  }

  tratar({ directory, payload }: GlobalEvent) {
    const e = payload as Event;
    switch (e.type) {
      case "session.created":
      case "session.updated":
        if (e.properties.info.parentID) this.pais.set(e.properties.info.id, e.properties.info.parentID);
        break;
      case "message.updated": {
        const info = e.properties.info;
        if (info.role === "user") this.daPessoa.add(info.id);
        if (this.pais.has(info.sessionID)) break;
        this.emitir(info.sessionID, { tipo: "mensagem", mensagem: converterMensagem(info, [], this.pastas.get(info.sessionID) ?? directory) });
        break;
      }
      case "message.part.updated": {
        const parte = e.properties.part;
        const raiz = this.raiz(parte.sessionID);
        if (raiz !== parte.sessionID && this.daPessoa.has(parte.messageID)) break;
        if (editouArquivo(parte)) this.editadas.add(raiz);
        const convertida = converterParte(parte, this.pastas.get(raiz) ?? directory);
        if (convertida) this.emitir(raiz, { tipo: "parte", mensagem: parte.messageID, parte: convertida });
        if (editouArquivo(parte)) this.emitir(raiz, { tipo: "arquivos" });
        break;
      }
      case "message.part.delta":
        if (e.properties.field !== "text" || (this.pais.has(e.properties.sessionID) && this.daPessoa.has(e.properties.messageID))) break;
        this.emitir(e.properties.sessionID, { tipo: "delta", mensagem: e.properties.messageID, parte: e.properties.partID, texto: e.properties.delta });
        break;
      case "session.status": {
        if (this.pais.has(e.properties.sessionID)) break;
        const s = e.properties.status;
        if (s.type === "idle") this.finalizar(e.properties.sessionID);
        else {
          this.ocupadas.add(e.properties.sessionID);
          this.emitir(e.properties.sessionID, { tipo: "ocupado", ocupado: true, ...(s.type === "retry" && { aviso: "O provedor pediu para esperar: " + s.message }) });
        }
        break;
      }
      case "session.idle":
        if (!this.pais.has(e.properties.sessionID)) this.finalizar(e.properties.sessionID);
        break;
      case "session.error":
        if (e.properties.sessionID) this.emitir(e.properties.sessionID, { tipo: "erro", texto: descreverErro(e.properties.error) ?? "A IA falhou." });
        break;
      case "permission.asked":
        void this.cliente.permission.reply({ requestID: e.properties.id, directory, reply: "reject", message: "A plataforma não libera esta ação." }).catch(() => {});
        this.emitir(e.properties.sessionID, { tipo: "erro", texto: "A IA tentou uma ação bloqueada (" + e.properties.permission + ") e foi recusada." });
        break;
      case "question.asked":
        void this.cliente.question.reject({ requestID: e.properties.id, directory }).catch(() => {});
        break;
    }
  }

  private finalizar(sessao: string) {
    if (!this.ocupadas.delete(sessao)) return;
    const mudou = this.editadas.delete(sessao);
    this.emitir(sessao, { tipo: "ocupado", ocupado: false });
    if (mudou) this.emitir(sessao, { tipo: "arquivos" });
    for (const f of this.terminou) {
      try { f(sessao, mudou); } catch {}
    }
  }

  async criarSessao(pasta: string, titulo: string) {
    const s = await this.chamar(() => this.cliente.session.create({ directory: pasta, title: titulo }));
    this.pastas.set(s.id, pasta);
    return s.id;
  }

  async enviar(pasta: string, sessao: string, texto: string) {
    this.pastas.set(sessao, pasta);
    this.ocupadas.add(sessao);
    try {
      await this.chamar(() => this.cliente.session.promptAsync({ sessionID: sessao, directory: pasta, model: separarModelo(this.modelo), parts: [{ type: "text", text: texto }] }).then(r => ({ ...r, data: r.data ?? true })));
    } catch (erro) {
      this.ocupadas.delete(sessao);
      throw erro;
    }
    this.emitir(sessao, { tipo: "ocupado", ocupado: true });
  }

  async interromper(pasta: string, sessao: string) {
    await this.chamar(() => this.cliente.session.abort({ sessionID: sessao, directory: pasta }));
  }

  async ocupado(pasta: string, sessao: string) {
    const estados = await this.chamar(() => this.cliente.session.status({ directory: pasta }));
    const s = estados[sessao];
    return (s !== undefined && s.type !== "idle") || this.ocupadas.has(sessao);
  }

  async conversa(pasta: string, sessao: string): Promise<Conversa> {
    this.pastas.set(sessao, pasta);
    const [lista, ocupado] = await Promise.all([this.chamar(() => this.cliente.session.messages({ sessionID: sessao, directory: pasta })), this.ocupado(pasta, sessao)]);
    return { mensagens: lista.map(m => converterMensagem(m.info, m.parts, pasta)), ocupado };
  }

  ouvir(sessao: string, ouvinte: (e: EventoProjeto) => void) {
    return this.avisos.ouvir(sessao, ouvinte);
  }

  aoTerminar(f: (sessao: string, mudou: boolean) => void) {
    this.terminou.push(f);
  }

  async parar() {
    this.parando = true;
    try { this.fim.abort(); } catch {}
    this.proc?.kill();
    if (this.proc) await Promise.race([this.proc.exited, Bun.sleep(5000)]);
  }
}
