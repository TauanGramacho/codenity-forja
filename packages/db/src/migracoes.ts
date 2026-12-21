import { Conflito, type Dados, type Escrita } from "./dados";

export const chaveMigracao = "sistema/migracao";

export class MigracaoRecusada extends Error {}

export type Passo = {
  versao: number;
  nome: string;
  muda: string;
  desfaz: string;
  preserva: string;
  aplicar: (db: Dados) => Promise<Escrita[]>;
  desfazer: (db: Dados) => Promise<Escrita[]>;
};

export type AcaoMigracao = "up" | "undo" | "redo";
export type EventoMigracao = { acao: AcaoMigracao; em: string; por: string; versao: number; nome?: string };
export type EstadoMigracao = { versao: number; eventos: EventoMigracao[] };

export const ultimaVersao = (passos: Passo[]) => passos.at(-1)?.versao ?? 1;

function conferir(passos: Passo[]) {
  passos.forEach((p, i) => {
    if (p.versao !== i + 2) throw new Error("As migrações devem ter versões 2, 3, 4... em ordem e sem buracos (a 1 é a instalação). Confira a versão " + p.versao + ".");
  });
}

export async function iniciarMigracoes(db: Dados, passos: Passo[], instalacao: Escrita[] = []) {
  conferir(passos);
  const atual = await db.obter<EstadoMigracao>(chaveMigracao);
  if (atual) {
    if (atual.valor.versao > ultimaVersao(passos)) throw new Error("O banco está na versão " + atual.valor.versao + ", mais nova que este código (" + ultimaVersao(passos) + ").");
    return atual.valor;
  }
  const valor: EstadoMigracao = { versao: 1, eventos: [{ acao: "up", em: new Date().toISOString(), por: "Sistema", versao: 1 }] };
  try {
    await db.gravar({ chave: chaveMigracao, valor, tx: null }, ...instalacao);
  } catch (erro) {
    if (!(erro instanceof Conflito)) throw erro;
  }
  return (await db.obter<EstadoMigracao>(chaveMigracao))!.valor;
}

function desfeitas(m: EstadoMigracao) {
  let total = 0;
  for (const e of m.eventos) {
    if (e.acao === "undo") total++;
    else if (e.acao === "redo") total--;
    else total = 0;
  }
  return total;
}

export function situacao(m: EstadoMigracao, passos: Passo[]) {
  const refazer = desfeitas(m) > 0;
  const pendente = m.versao < ultimaVersao(passos);
  return {
    ...m,
    passos: passos.map(({ versao, nome, muda, desfaz, preserva }) => {
      const aplicada = versao <= m.versao;
      const evento = aplicada ? m.eventos.findLast(e => e.acao !== "undo" && e.versao === versao) : undefined;
      return { versao, nome, muda, desfaz, preserva, aplicada, em: evento?.em, por: evento?.por };
    }),
    pode: { up: pendente && !refazer, undo: m.versao > 1, redo: pendente && refazer },
  };
}

export async function migrar(db: Dados, passos: Passo[], acao: AcaoMigracao, por: string, ...extras: Escrita[]) {
  conferir(passos);
  const atual = await db.obter<EstadoMigracao>(chaveMigracao);
  if (!atual) throw new Error("Migração inicial ausente. Suba o sistema uma vez antes.");
  if (!situacao(atual.valor, passos).pode[acao]) return null;
  const passo = passos.find(p => p.versao === atual.valor.versao + (acao === "undo" ? 0 : 1));
  if (!passo) throw new Error("Migração não encontrada no código.");
  const escritas = await (acao === "undo" ? passo.desfazer(db) : passo.aplicar(db));
  const versao = acao === "undo" ? passo.versao - 1 : passo.versao;
  const proxima: EstadoMigracao = { versao, eventos: [...atual.valor.eventos, { acao, em: new Date().toISOString(), por, versao, nome: passo.nome }] };
  await db.gravar({ chave: chaveMigracao, valor: proxima, tx: atual.tx }, ...escritas, ...extras);
  return situacao(proxima, passos);
}
