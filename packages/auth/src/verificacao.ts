import { randomBytes, randomInt } from "node:crypto";
import type { Dados } from "@codenity/db";
import { equipeInterna, type Alcance, type Desafio, type Pessoa } from "@codenity/shared";
import { hash, type Usuario } from "./contas";

export const chavePolitica = "auth/politica";
const prefixoDispositivo = "auth/dispositivo/";
const nomeCookie = "dispositivo";
export const vidaConfiavel = 30 * 24 * 60 * 60;

export type Politica = { duasEtapas: Alcance };
type Pendente = { email: string; codigo: string; expira: number; tentativas: number; envios: number; lembrar: boolean };
type Confiavel = { email: string; expira: number; selo: string };

const mascarar = (email: string) => { const [nome = "", dominio] = email.split("@"); return nome.slice(0, 2) + "•••@" + dominio; };

export class Verificacao {
  private pendentes = new Map<string, Pendente>();

  constructor(private db: Dados, private seguro: boolean, private limite = 10_000) {}

  async politica(): Promise<Politica> {
    return (await this.db.obter<Politica>(chavePolitica))?.valor ?? { duasEtapas: "desligada" };
  }

  async exige(u: Pessoa, emailLigado: boolean) {
    if (!emailLigado) return false;
    const { duasEtapas } = await this.politica();
    return Boolean(u.duasEtapas) || duasEtapas === "todos" || (duasEtapas === "equipe" && equipeInterna.includes(u.perfil));
  }

  async exigida(u: Pessoa, emailLigado: boolean) {
    const { duasEtapas } = await this.politica();
    return emailLigado && (duasEtapas === "todos" || (duasEtapas === "equipe" && equipeInterna.includes(u.perfil)));
  }

  private tokenConfiavel(req: Request) {
    return req.headers.get("cookie")?.match(new RegExp("(?:^|;\\s*)" + nomeCookie + "=([a-f0-9]{64})(?:;|$)"))?.[1];
  }

  async confiavel(req: Request, u: Usuario) {
    const token = this.tokenConfiavel(req);
    const r = token && await this.db.obter<Confiavel>(prefixoDispositivo + hash(token));
    return Boolean(r && r.valor.email === u.email && r.valor.expira > Date.now() && r.valor.selo === hash(u.senha));
  }

  async confiar(u: Usuario) {
    const token = randomBytes(32).toString("hex");
    const valor: Confiavel = { email: u.email, expira: Date.now() + vidaConfiavel * 1000, selo: hash(u.senha) };
    await this.db.gravar({ chave: prefixoDispositivo + hash(token), valor });
    return nomeCookie + "=" + token + "; Path=/api/login; HttpOnly; SameSite=Strict; Max-Age=" + vidaConfiavel + (this.seguro ? "; Secure" : "");
  }

  criar(email: string, lembrar: boolean) {
    const agora = Date.now();
    for (const [id, d] of this.pendentes) if (d.expira <= agora) this.pendentes.delete(id);
    if (this.pendentes.size >= this.limite) throw new Error("Limite de desafios atingido.");
    const id = randomBytes(32).toString("hex");
    this.pendentes.set(id, { email, codigo: "", expira: 0, tentativas: 0, envios: 1, lembrar });
    return { id, codigo: this.novoCodigo(id) };
  }

  reenviar(id: string) {
    const d = this.pendentes.get(id);
    if (!d || d.expira <= Date.now()) return undefined;
    if (d.envios >= 3) return false;
    d.envios++;
    return { email: d.email, codigo: this.novoCodigo(id) };
  }

  private novoCodigo(id: string) {
    const d = this.pendentes.get(id)!;
    const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
    d.codigo = hash(codigo);
    d.expira = Date.now() + 10 * 60_000;
    d.tentativas = 0;
    return codigo;
  }

  resposta(id: string): Desafio {
    return { duasEtapas: true, desafio: id, destino: mascarar(this.pendentes.get(id)?.email ?? "") };
  }

  descartar(id: string) {
    this.pendentes.delete(id);
  }

  conferir(id: string, codigo: string): { email: string; lembrar: boolean } | { erro: string } {
    const venceu = { erro: "O código venceu. Entre de novo para receber outro." };
    const d = this.pendentes.get(id);
    if (!d || d.expira <= Date.now() || d.tentativas >= 5) return venceu;
    d.tentativas++;
    if (hash(codigo) !== d.codigo) return d.tentativas < 5 ? { erro: "Código incorreto. Confira e tente de novo." } : venceu;
    this.pendentes.delete(id);
    return { email: d.email, lembrar: d.lembrar };
  }
}
