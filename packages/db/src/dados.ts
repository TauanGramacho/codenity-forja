const b64 = (valor: string) => Buffer.from(valor).toString("base64");
const texto = (valor: string) => Buffer.from(valor, "base64").toString("utf8");

type Entrada = { key: string; value: string; tx: string; metadata?: { deleted?: boolean } };
export type Registro<T> = { chave: string; valor: T; tx: string };
export type Escrita = { chave: string; valor: unknown; tx?: string | null; remover?: boolean };
export type VersaoBruta<T> = { tx: string; valor: T | null; removido: boolean };
type Precondicao = { keyMustNotExist: { key: string } } | { keyNotModifiedAfterTX: { key: string; txID: string } };

export class Conflito extends Error {
  constructor() { super("O registro mudou. Atualize e tente de novo."); }
}

export class Dados {
  private token = "";
  private login?: Promise<string>;

  constructor(private url: string, private usuario: string, private senha: string, private banco = "defaultdb") {}

  private async enviar(rota: string, dados: unknown, token?: string) {
    return fetch(this.url + "/api" + rota, {
      method: "POST",
      headers: { "content-type": "application/json", ...(token && { authorization: "Bearer " + token }) },
      body: JSON.stringify(dados),
      signal: AbortSignal.timeout(12_000),
    });
  }

  private async autenticar() {
    if (this.token) return this.token;
    this.login ??= (async () => {
      const r = await this.enviar("/login", { user: b64(this.usuario), password: b64(this.senha) });
      if (!r.ok) throw new Error("Não foi possível autenticar no immudb.");
      let { token } = await r.json() as { token: string };
      if (this.banco !== "defaultdb") {
        const uso = await this.enviar("/db/use/" + encodeURIComponent(this.banco), {}, token);
        if (!uso.ok) throw new Error("Não foi possível abrir o banco " + this.banco + " no immudb.");
        ({ token } = await uso.json() as { token: string });
      }
      return this.token = token;
    })().finally(() => { this.login = undefined; });
    return this.login;
  }

  private async pedido<T>(rota: string, dados: unknown) {
    const token = await this.autenticar();
    let r = await this.enviar(rota, dados, token);
    if (r.status === 401 || (r.status === 403 && /token/i.test(await r.clone().text()))) {
      if (this.token === token) this.token = "";
      r = await this.enviar(rota, dados, await this.autenticar());
    }
    if (!r.ok) {
      const falha = await r.json().catch(() => ({})) as { message?: string };
      if (rota === "/db/set" && /precondition/i.test(falha.message ?? "")) throw new Conflito();
      if (rota === "/db/history" && /key not found/i.test(falha.message ?? "")) return {} as T;
      throw new Error("immudb " + rota + " HTTP " + r.status + " " + (falha.message ?? ""));
    }
    return r.json() as Promise<T>;
  }

  async listar<T>(prefixo: string, maximo = Infinity) {
    const registros: Registro<T>[] = [];
    let seekKey: string | undefined;
    while (registros.length < maximo) {
      const limite = Math.min(200, maximo - registros.length);
      const { entries = [] } = await this.pedido<{ entries?: Entrada[] }>("/db/scan", {
        prefix: b64(prefixo), seekKey, limit: String(limite),
      });
      for (const e of entries) registros.push({ chave: texto(e.key), valor: JSON.parse(texto(e.value)), tx: e.tx });
      if (entries.length < limite) break;
      seekKey = entries.at(-1)?.key;
    }
    return registros;
  }

  async recentes<T>(prefixo: string, maximo = 200) {
    const { entries = [] } = await this.pedido<{ entries?: Entrada[] }>("/db/scan", {
      prefix: b64(prefixo), limit: String(Math.min(maximo, 1000)), desc: true,
    });
    return entries.map((e): Registro<T> => ({ chave: texto(e.key), valor: JSON.parse(texto(e.value)), tx: e.tx }));
  }

  async obter<T>(chave: string) {
    const [r] = await this.listar<T>(chave, 1);
    return r?.chave === chave ? r : undefined;
  }

  async gravar(...escritas: Escrita[]) {
    if (!escritas.length) return;
    const KVs = escritas.map(e => ({ key: b64(e.chave), value: b64(JSON.stringify(e.valor)), ...(e.remover && { metadata: { deleted: true } }) }));
    const preconditions = escritas.flatMap<Precondicao>(e => {
      const key = b64(e.chave);
      if (e.tx === null) return [{ keyMustNotExist: { key } }];
      if (e.tx) return [{ keyNotModifiedAfterTX: { key, txID: e.tx } }];
      return [];
    });
    await this.pedido("/db/set", { KVs, preconditions });
  }

  async historico<T>(chave: string, maximo = 100) {
    const { entries = [] } = await this.pedido<{ entries?: Entrada[] }>("/db/history", {
      key: b64(chave), offset: "0", limit: Math.min(maximo, 1000), desc: true,
    });
    return entries.map((e): VersaoBruta<T> => {
      const removido = Boolean(e.metadata?.deleted);
      const bruto = e.value ? texto(e.value) : "";
      return { tx: e.tx, removido, valor: removido || !bruto ? null : JSON.parse(bruto) as T };
    });
  }
}
