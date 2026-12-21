import { createHash, randomBytes } from "node:crypto";
import { auditar, Conflito, type Dados, type Escrita, type Registro } from "@codenity/db";
import { email as validarEmail, type Perfil, type Pessoa } from "@codenity/shared";

export const hash = (valor: string) => createHash("sha256").update(valor).digest("hex");
export const prefixoUsuario = "auth/usuario/";
const prefixoPedido = "auth/senha-pedido/";

export type Usuario = Pessoa & { senha: string };

export const chaveUsuario = (email: string) => prefixoUsuario + hash(email);
export const pessoa = ({ senha: _, ...p }: Usuario): Pessoa => p;

export class Contas {
  private falsa = Bun.password.hash(randomBytes(16).toString("hex"));

  constructor(private db: Dados) {}

  porEmail(email: string) {
    return this.db.obter<Usuario>(chaveUsuario(email));
  }

  async listar() {
    return (await this.db.listar<Usuario>(prefixoUsuario)).map(r => pessoa(r.valor));
  }

  async conferir(email: string, senha: string) {
    const u = (await this.porEmail(email))?.valor;
    const ok = await Bun.password.verify(senha, u?.senha ?? await this.falsa);
    return u?.ativo && ok ? u : undefined;
  }

  async prepararAdmin(email: string | undefined, senha: string | undefined) {
    if (!email && !senha) return;
    const e = validarEmail.parse(email);
    if (await this.porEmail(e)) return;
    if (!senha || senha.length < 12 || senha.length > 128) throw new Error("Defina uma senha inicial de 12 a 128 caracteres para o administrador.");
    const u: Usuario = { id: e, email: e, nome: "Administrador", perfil: "administrador", ativo: true, senha: await Bun.password.hash(senha) };
    try {
      await this.db.gravar({ chave: chaveUsuario(e), valor: u, tx: null }, auditar("sistema", "criar conta", e, undefined, pessoa(u)));
    } catch (erro) {
      if (!(erro instanceof Conflito)) throw erro;
    }
  }

  async temAdmin() {
    return (await this.db.listar<Usuario>(prefixoUsuario)).some(r => r.valor.ativo && r.valor.perfil === "administrador");
  }

  async salvar(por: string, dados: { email: string; nome: string; perfil: Perfil; ativo: boolean; senha: string }, atual?: Registro<Usuario>) {
    const novo = !atual;
    const senha = dados.senha ? await Bun.password.hash(dados.senha) : atual?.valor.senha ?? await Bun.password.hash(randomBytes(32).toString("hex"));
    const valor: Usuario = {
      id: dados.email, email: dados.email, nome: dados.nome, perfil: dados.perfil, ativo: dados.ativo, senha,
      trocarSenha: dados.senha ? dados.email !== por : atual?.valor.trocarSenha,
      ...(atual?.valor.duasEtapas && { duasEtapas: true }),
    };
    const escritas: Escrita[] = [
      { chave: chaveUsuario(dados.email), valor, tx: atual?.tx ?? null },
      auditar(por, novo ? "criar conta" : "alterar conta", dados.email, atual && { ...pessoa(atual.valor), senha: atual.valor.senha },
        { ...pessoa(valor), senha: valor.senha }),
    ];
    return { valor, escritas };
  }

  async trocarSenha(r: Registro<Usuario>, nova: string): Promise<Escrita[]> {
    const valor: Usuario = { ...r.valor, senha: await Bun.password.hash(nova), trocarSenha: false };
    return [{ chave: r.chave, valor, tx: r.tx }, auditar(r.valor.email, "trocar senha", r.valor.email, { senha: r.valor.senha }, { senha: valor.senha })];
  }

  async pedirSenha(email: string, horas: number) {
    const token = randomBytes(32).toString("hex");
    await this.db.gravar({ chave: prefixoPedido + hash(token), valor: { email, expira: Date.now() + horas * 60 * 60_000 }, tx: null });
    return token;
  }

  async redefinir(token: string, nova: string) {
    const pedido = await this.db.obter<{ email: string; expira: number }>(prefixoPedido + hash(token));
    if (!pedido || pedido.valor.expira <= Date.now()) return undefined;
    const r = await this.porEmail(pedido.valor.email);
    if (!r?.valor.ativo) return undefined;
    const escritas = await this.trocarSenha(r, nova);
    await this.db.gravar(...escritas, { chave: pedido.chave, valor: null, tx: pedido.tx, remover: true });
    return r.valor;
  }

  async limparPedidos() {
    const vencidos = (await this.db.listar<{ expira: number }>(prefixoPedido)).filter(r => r.valor.expira <= Date.now());
    for (let i = 0; i < vencidos.length; i += 200) {
      await this.db.gravar(...vencidos.slice(i, i + 200).map(r => ({ chave: r.chave, valor: null, remover: true })));
    }
  }
}
