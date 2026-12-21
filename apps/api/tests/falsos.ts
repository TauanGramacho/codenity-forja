import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Conversa, EventoProjeto, MensagemChat } from "@codenity/shared";
import { Avisos } from "../src/projetos/avisos";
import type { AlvoDocker, Docker, Resultado } from "../src/projetos/docker";
import type { Motor } from "../src/projetos/motor";

export class MotorFalso implements Motor {
  readonly modelo = "teste/modelo";
  readonly sessoes = new Map<string, { pasta: string; mensagens: MensagemChat[] }>();
  private ocupadas = new Set<string>();
  private avisos = new Avisos<EventoProjeto>();
  private terminou: ((sessao: string, mudou: boolean) => void)[] = [];

  private sessao(id: string) {
    const s = this.sessoes.get(id);
    if (!s) throw new Error("Sessão inexistente: " + id);
    return s;
  }

  async criarSessao(pasta: string) {
    const id = "ses_" + crypto.randomUUID().slice(0, 8);
    this.sessoes.set(id, { pasta, mensagens: [] });
    return id;
  }

  async enviar(_pasta: string, sessao: string, texto: string) {
    this.sessao(sessao).mensagens.push({ id: "msg_" + crypto.randomUUID().slice(0, 8), papel: "pessoa", criadaEm: new Date().toISOString(), partes: [{ id: "p1", tipo: "texto", texto }] });
    this.ocupadas.add(sessao);
    this.avisos.emitir(sessao, { tipo: "ocupado", ocupado: true });
  }

  async responder(sessao: string, texto: string, arquivo?: string) {
    const s = this.sessao(sessao);
    const id = "msg_" + crypto.randomUUID().slice(0, 8);
    const mensagem: MensagemChat = { id, papel: "ia", criadaEm: new Date().toISOString(), partes: [] };
    s.mensagens.push(mensagem);
    this.avisos.emitir(sessao, { tipo: "mensagem", mensagem });
    if (arquivo) {
      await mkdir(join(s.pasta, arquivo, ".."), { recursive: true });
      await Bun.write(join(s.pasta, arquivo), "export const feito = true;\n");
      const parte = { id: "pf", tipo: "ferramenta", ferramenta: "write", titulo: "Criando", situacao: "concluida", arquivo } as const;
      mensagem.partes.push(parte);
      this.avisos.emitir(sessao, { tipo: "parte", mensagem: id, parte });
    }
    mensagem.partes.push({ id: "pt", tipo: "texto", texto });
    this.avisos.emitir(sessao, { tipo: "parte", mensagem: id, parte: { id: "pt", tipo: "texto", texto } });
    this.ocupadas.delete(sessao);
    this.avisos.emitir(sessao, { tipo: "ocupado", ocupado: false });
    for (const f of this.terminou) f(sessao, Boolean(arquivo));
  }

  async interromper(_pasta: string, sessao: string) {
    this.ocupadas.delete(sessao);
  }

  async ocupado(_pasta: string, sessao: string) {
    return this.ocupadas.has(sessao);
  }

  async conversa(_pasta: string, sessao: string): Promise<Conversa> {
    return { mensagens: this.sessao(sessao).mensagens, ocupado: this.ocupadas.has(sessao) };
  }

  ouvir(sessao: string, ouvinte: (e: EventoProjeto) => void) {
    return this.avisos.ouvir(sessao, ouvinte);
  }

  aoTerminar(f: (sessao: string, mudou: boolean) => void) {
    this.terminou.push(f);
  }

  async parar() {}
}

export class DockerFalso implements Docker {
  readonly chamadas: string[] = [];
  readonly rodando = new Set<string>();
  falharConstrucao = false;

  private registrar(acao: string, a: AlvoDocker) {
    this.chamadas.push(acao + ":" + a.slug);
  }

  async disponivel() { return true; }

  async construir(a: AlvoDocker): Promise<Resultado> {
    this.registrar("construir", a);
    return this.falharConstrucao ? { ok: false, log: "error TS2304: Cannot find name 'x'." } : { ok: true, log: "Imagem pronta." };
  }

  async subir(a: AlvoDocker): Promise<Resultado> {
    this.registrar("subir", a);
    this.rodando.add(a.slug);
    return { ok: true, log: "Contêineres no ar." };
  }

  async parar(a: AlvoDocker): Promise<Resultado> {
    this.registrar("parar", a);
    this.rodando.delete(a.slug);
    return { ok: true, log: "" };
  }

  async remover(a: AlvoDocker): Promise<Resultado> {
    this.registrar("remover", a);
    this.rodando.delete(a.slug);
    return { ok: true, log: "" };
  }

  async logs() { return "app pronto"; }

  async responde(a: AlvoDocker) { return this.rodando.has(a.slug); }

  quantas(acao: string, slug: string) {
    return this.chamadas.filter(c => c === acao + ":" + slug).length;
  }
}
