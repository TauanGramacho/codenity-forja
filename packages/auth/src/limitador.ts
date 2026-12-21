export class LimiteExcedido extends Error {
  constructor() { super("Muitas tentativas. Tente novamente em alguns minutos."); }
}

export class Limitador {
  private tentativas = new Map<string, { quantidade: number; ate: number }>();

  constructor(private janelaMs = 5 * 60_000, private capacidade = 20_000) {}

  contar(chaves: string[], maximo = 10, agora = Date.now()) {
    for (const [k, t] of this.tentativas) if (t.ate <= agora) this.tentativas.delete(k);
    for (const k of chaves) {
      const t = this.tentativas.get(k) ?? { quantidade: 0, ate: agora + this.janelaMs };
      if (t.quantidade >= maximo) throw new LimiteExcedido();
      if (this.tentativas.size >= this.capacidade && !this.tentativas.has(k)) throw new LimiteExcedido();
      t.quantidade++;
      this.tentativas.set(k, t);
    }
  }

  limpar(chaves: string[]) {
    for (const k of chaves) this.tentativas.delete(k);
  }
}
