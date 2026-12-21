import type { Escrita, Passo } from "@codenity/db";

export const instalacao = (): Escrita[] => [{ chave: "sistema/instalacao", valor: { em: new Date().toISOString() }, tx: null }];

export const passos: Passo[] = [];
