import { randomBytes } from "node:crypto";
import type { Dados, Escrita } from "@codenity/db";
import { hash } from "./contas";

const prefixo = "auth/sessao/";
const nomeCookie = "sessao";
export const vidaCurta = 8 * 60 * 60;
export const vidaLonga = 30 * 24 * 60 * 60;

type Sessao = { email: string; expira: number };

export class Sessoes {
  private ativas = new Map<string, Sessao>();

  constructor(private db: Dados, private seguro: boolean, private limite = 10_000) {}

  async carregar(agora = Date.now()) {
    const vencidas: string[] = [];
    for (const r of await this.db.listar<Sessao>(prefixo)) {
      const id = r.chave.slice(prefixo.length);
      if (r.valor.expira > agora) this.ativas.set(id, r.valor);
      else vencidas.push(id);
    }
    for (let i = 0; i < vencidas.length; i += 200) await this.db.gravar(...this.remover(vencidas.slice(i, i + 200)));
  }

  cookie(token: string, vida?: number) {
    return nomeCookie + "=" + token + "; Path=/; HttpOnly; SameSite=Strict" + (vida === undefined ? "" : "; Max-Age=" + vida) + (this.seguro ? "; Secure" : "");
  }

  token(req: Request) {
    return req.headers.get("cookie")?.match(new RegExp("(?:^|;\\s*)" + nomeCookie + "=([a-f0-9]{64})(?:;|$)"))?.[1];
  }

  dono(req: Request, agora = Date.now()) {
    const t = this.token(req);
    const s = t ? this.ativas.get(hash(t)) : undefined;
    return s && s.expira > agora ? s.email : undefined;
  }

  async abrir(req: Request, email: string, lembrar: boolean, extras: Escrita[] = [], agora = Date.now()) {
    const anterior = this.token(req);
    const antigas = [...this.ativas].filter(([id, s]) => s.expira <= agora || (anterior && id === hash(anterior))).map(([id]) => id);
    if (this.ativas.size - antigas.length >= this.limite) throw new Error("Limite de sessões atingido.");
    const token = randomBytes(32).toString("hex");
    const vida = lembrar ? vidaLonga : vidaCurta;
    const sessao: Sessao = { email, expira: agora + vida * 1000 };
    await this.db.gravar(...extras, ...this.remover(antigas), { chave: prefixo + hash(token), valor: sessao });
    for (const id of antigas) this.ativas.delete(id);
    this.ativas.set(hash(token), sessao);
    return this.cookie(token, lembrar ? vida : undefined);
  }

  async fechar(req: Request) {
    const t = this.token(req);
    if (t && this.ativas.has(hash(t))) {
      await this.db.gravar(...this.remover([hash(t)]));
      this.ativas.delete(hash(t));
    }
    return this.cookie("", 0);
  }

  de(email: string, menos?: Request) {
    const t = menos && this.token(menos);
    return [...this.ativas].filter(([id, s]) => s.email === email && (!t || id !== hash(t))).map(([id]) => id);
  }

  remover(ids: string[]): Escrita[] {
    return ids.map(id => ({ chave: prefixo + id, valor: null, remover: true }));
  }

  esquecer(ids: string[]) {
    for (const id of ids) this.ativas.delete(id);
  }
}
