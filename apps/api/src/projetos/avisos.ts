export class Avisos<E> {
  private ouvintes = new Map<string, Set<(e: E) => void>>();

  ouvir(chave: string, ouvinte: (e: E) => void) {
    const lista = this.ouvintes.get(chave) ?? new Set();
    lista.add(ouvinte);
    this.ouvintes.set(chave, lista);
    return () => {
      lista.delete(ouvinte);
      if (!lista.size) this.ouvintes.delete(chave);
    };
  }

  emitir(chave: string, evento: E) {
    for (const ouvinte of this.ouvintes.get(chave) ?? []) {
      try { ouvinte(evento); } catch {}
    }
  }

  quantos(chave: string) {
    return this.ouvintes.get(chave)?.size ?? 0;
  }
}
