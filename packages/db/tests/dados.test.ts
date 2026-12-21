import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Conflito, conectarImmudb, iniciarMigracoes, migrar, MigracaoRecusada, situacao, type Conexao, type Passo } from "../src";

const disponivel = Boolean(process.env.IMMUDB_EXE || process.env.IMMUDB_URL);
let conexao: Conexao;
let pasta = "";
const prefixo = "teste/" + crypto.randomUUID() + "/";

describe.skipIf(!disponivel)("immudb", () => {
  beforeAll(async () => {
    pasta = await mkdtemp(join(tmpdir(), "forja-db-"));
    conexao = await conectarImmudb({ ...process.env, IMMUDB_PORTA_WEB: "8341", IMMUDB_PORTA_RPC: "3341" }, pasta);
  }, 30_000);

  afterAll(async () => {
    await conexao?.parar();
    if (pasta) await rm(pasta, { recursive: true, force: true }).catch(() => {});
  });

  test("grava, lê e impede sobrescrever sem conferir a versão", async () => {
    const { db } = conexao;
    const chave = prefixo + "a";
    await db.gravar({ chave, valor: { n: 1 }, tx: null });
    expect(db.gravar({ chave, valor: { n: 2 }, tx: null })).rejects.toBeInstanceOf(Conflito);
    const r = await db.obter<{ n: number }>(chave);
    expect(r?.valor.n).toBe(1);
    await db.gravar({ chave, valor: { n: 2 }, tx: r!.tx });
    expect(db.gravar({ chave, valor: { n: 3 }, tx: r!.tx })).rejects.toBeInstanceOf(Conflito);
    expect((await db.obter<{ n: number }>(chave))?.valor.n).toBe(2);
  });

  test("remover esconde a chave mas o histórico guarda tudo", async () => {
    const { db } = conexao;
    const chave = prefixo + "b";
    await db.gravar({ chave, valor: { nome: "primeiro" } });
    await db.gravar({ chave, valor: { nome: "segundo" } });
    await db.gravar({ chave, valor: null, remover: true });
    expect(await db.obter(chave)).toBeUndefined();
    const versoes = await db.historico<{ nome: string }>(chave);
    expect(versoes.map(v => v.removido)).toEqual([true, false, false]);
    expect(versoes.slice(1).map(v => v.valor?.nome)).toEqual(["segundo", "primeiro"]);
    expect(await db.historico(prefixo + "inexistente")).toEqual([]);
  });

  test("lista por prefixo com paginação", async () => {
    const { db } = conexao;
    const base = prefixo + "lista/";
    await db.gravar(...Array.from({ length: 205 }, (_, i) => ({ chave: base + String(i).padStart(3, "0"), valor: i })));
    const todos = await db.listar<number>(base);
    expect(todos.length).toBe(205);
    expect((await db.listar<number>(base, 10)).length).toBe(10);
  });

  test("migrações: instalação, aplicar, desfazer e refazer uma versão por vez", async () => {
    const { db } = conexao;
    const chave = prefixo + "config";
    const passos: Passo[] = [
      { versao: 2, nome: "acrescenta b", muda: "", desfaz: "", preserva: "",
        aplicar: async () => { const r = (await db.obter<string[]>(chave))!; return [{ chave, valor: [...r.valor, "b"], tx: r.tx }]; },
        desfazer: async () => { const r = (await db.obter<string[]>(chave))!; return [{ chave, valor: r.valor.filter(x => x !== "b"), tx: r.tx }]; } },
      { versao: 3, nome: "recusa desfazer", muda: "", desfaz: "", preserva: "",
        aplicar: async () => [], desfazer: async () => { throw new MigracaoRecusada("Não dá."); } },
    ];
    const inicio = await iniciarMigracoes(db, passos, [{ chave, valor: ["a"], tx: null }]);
    expect(inicio.versao).toBe(1);
    expect((await iniciarMigracoes(db, passos)).versao).toBe(1);
    expect(situacao(inicio, passos).pode).toEqual({ up: true, undo: false, redo: false });

    expect((await migrar(db, passos, "up", "teste"))?.versao).toBe(2);
    expect((await db.obter<string[]>(chave))?.valor).toEqual(["a", "b"]);
    expect((await migrar(db, passos, "undo", "teste"))?.versao).toBe(1);
    expect((await db.obter<string[]>(chave))?.valor).toEqual(["a"]);
    expect(await migrar(db, passos, "up", "teste")).toBeNull();
    const refeito = await migrar(db, passos, "redo", "teste");
    expect(refeito?.versao).toBe(2);
    expect(refeito?.pode).toEqual({ up: true, undo: true, redo: false });
    expect((await migrar(db, passos, "up", "teste"))?.versao).toBe(3);
    await expect(migrar(db, passos, "undo", "teste")).rejects.toThrow(MigracaoRecusada);
    await expect(iniciarMigracoes(db, passos.slice(0, 1))).rejects.toThrow("mais nova");
    await expect(iniciarMigracoes(db, [{ ...passos[0]!, versao: 3 }])).rejects.toThrow("sem buracos");
  });
});
