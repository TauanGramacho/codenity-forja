import { describe, expect, test } from "bun:test";
import { acoesDoProjeto, aplicarEvento, criarSlug, lerFaixaPortas, novoProjeto, podeAbrirProjeto, portaLivre, slugLivre, ultimasLinhas, urlDoProjeto, type Conversa } from "../src";

describe("regras dos projetos", () => {
  test("slug a partir do nome", () => {
    expect(criarSlug("Controle de Estoque")).toBe("controle-de-estoque");
    expect(criarSlug("  Gestão de Ação!! ")).toBe("gestao-de-acao");
    expect(criarSlug("123 vendas")).toBe("projeto-123-vendas");
    expect(criarSlug("***")).toBe("projeto");
    expect(criarSlug("um nome muito comprido que passa do limite de trinta").length).toBeLessThanOrEqual(30);
    expect(criarSlug("um nome muito comprido que passa")).not.toEndWith("-");
  });

  test("slug repetido ganha número", () => {
    expect(slugLivre("loja", new Set())).toBe("loja");
    expect(slugLivre("loja", new Set(["loja"]))).toBe("loja-2");
    expect(slugLivre("loja", new Set(["loja", "loja-2"]))).toBe("loja-3");
    expect(slugLivre("a".repeat(30), new Set(["a".repeat(30)])).length).toBe(30);
  });

  test("faixa e escolha de porta", () => {
    expect(lerFaixaPortas(undefined)).toEqual({ inicio: 4101, fim: 4199 });
    expect(lerFaixaPortas("5000-5002")).toEqual({ inicio: 5000, fim: 5002 });
    expect(() => lerFaixaPortas("80-90")).toThrow();
    expect(() => lerFaixaPortas("5002-5000")).toThrow();
    expect(() => lerFaixaPortas("abc")).toThrow();
    const faixa = { inicio: 5000, fim: 5002 };
    expect(portaLivre([], faixa)).toBe(5000);
    expect(portaLivre([5000, 5002], faixa)).toBe(5001);
    expect(portaLivre([5000, 5001, 5002], faixa)).toBeUndefined();
  });

  test("endereço do projeto", () => {
    expect(urlDoProjeto("http://{slug}.localhost:{porta}", "loja", 4101)).toBe("http://loja.localhost:4101");
    expect(urlDoProjeto("https://{slug}.apps.exemplo.com", "loja", 4101)).toBe("https://loja.apps.exemplo.com");
  });

  test("quem pode abrir um projeto", () => {
    const projeto = { dono: "ana@x.com" };
    expect(podeAbrirProjeto({ email: "ana@x.com", perfil: "usuario" }, projeto)).toBe(true);
    expect(podeAbrirProjeto({ email: "bia@x.com", perfil: "gestor" }, projeto)).toBe(false);
    expect(podeAbrirProjeto({ email: "chefe@x.com", perfil: "administrador" }, projeto)).toBe(true);
  });

  test("ações liberadas em cada estado", () => {
    const base = { arquivado: false, sessao: "s1" };
    expect(acoesDoProjeto({ ...base, estado: "preparando" })).toEqual({ iniciar: false, parar: false, reconstruir: false, conversar: false, abrir: false });
    expect(acoesDoProjeto({ ...base, estado: "subindo" })).toEqual({ iniciar: false, parar: false, reconstruir: false, conversar: true, abrir: false });
    expect(acoesDoProjeto({ ...base, estado: "no_ar" })).toEqual({ iniciar: false, parar: true, reconstruir: true, conversar: true, abrir: true });
    expect(acoesDoProjeto({ ...base, estado: "parado" })).toEqual({ iniciar: true, parar: false, reconstruir: true, conversar: true, abrir: false });
    expect(acoesDoProjeto({ ...base, estado: "erro" })).toEqual({ iniciar: true, parar: true, reconstruir: true, conversar: true, abrir: false });
    expect(Object.values(acoesDoProjeto({ ...base, estado: "no_ar", arquivado: true })).some(Boolean)).toBe(false);
    expect(acoesDoProjeto({ arquivado: false, estado: "no_ar" }).conversar).toBe(false);
  });

  test("log guarda só o final", () => {
    expect(ultimasLinhas("curto")).toBe("curto");
    const longo = Array.from({ length: 1000 }, (_, i) => "linha " + i).join("\n");
    const r = ultimasLinhas(longo, 100);
    expect(r.startsWith("…\n")).toBe(true);
    expect(r.endsWith("linha 999")).toBe(true);
    expect(r.length).toBeLessThanOrEqual(102);
  });

  test("validação do novo projeto", () => {
    expect(novoProjeto.safeParse({ nome: "  " }).success).toBe(false);
    expect(novoProjeto.safeParse({ nome: "x".repeat(61) }).success).toBe(false);
    expect(novoProjeto.parse({ nome: " Loja " })).toEqual({ nome: "Loja", descricao: "" });
  });
});

describe("conversa no navegador", () => {
  const vazia: Conversa = { mensagens: [], ocupado: false };

  test("monta a resposta da IA a partir dos eventos", () => {
    let c = aplicarEvento(vazia, { tipo: "ocupado", ocupado: true });
    c = aplicarEvento(c, { tipo: "mensagem", mensagem: { id: "m1", papel: "ia", criadaEm: "2026-01-01T00:00:00.000Z", partes: [] } });
    c = aplicarEvento(c, { tipo: "parte", mensagem: "m1", parte: { id: "f", tipo: "ferramenta", ferramenta: "edit", titulo: "Editando", situacao: "rodando", arquivo: "a.ts" } });
    c = aplicarEvento(c, { tipo: "parte", mensagem: "m1", parte: { id: "f", tipo: "ferramenta", ferramenta: "edit", titulo: "Editando", situacao: "concluida", arquivo: "a.ts" } });
    c = aplicarEvento(c, { tipo: "delta", mensagem: "m1", parte: "t", texto: "Pron" });
    c = aplicarEvento(c, { tipo: "delta", mensagem: "m1", parte: "t", texto: "to." });
    c = aplicarEvento(c, { tipo: "delta", mensagem: "m1", parte: "f", texto: "ignorado" });
    c = aplicarEvento(c, { tipo: "ocupado", ocupado: false });
    expect(c.ocupado).toBe(false);
    expect(c.mensagens).toHaveLength(1);
    expect(c.mensagens[0]!.partes).toEqual([
      { id: "f", tipo: "ferramenta", ferramenta: "edit", titulo: "Editando", situacao: "concluida", arquivo: "a.ts" },
      { id: "t", tipo: "texto", texto: "Pronto." },
    ]);
  });

  test("parte que chega antes da mensagem e erro da IA", () => {
    let c = aplicarEvento(vazia, { tipo: "parte", mensagem: "m2", parte: { id: "t", tipo: "texto", texto: "Oi" } });
    c = aplicarEvento(c, { tipo: "mensagem", mensagem: { id: "m2", papel: "pessoa", criadaEm: "2026-01-01T00:00:00.000Z", partes: [] } });
    expect(c.mensagens[0]).toMatchObject({ papel: "pessoa", partes: [{ texto: "Oi" }] });
    c = aplicarEvento(c, { tipo: "mensagem", mensagem: { id: "m3", papel: "ia", criadaEm: "2026-01-01T00:00:00.000Z", partes: [], erro: "Interrompido." } });
    expect(c.mensagens[1]!.erro).toBe("Interrompido.");
    expect(aplicarEvento(c, { tipo: "arquivos" })).toBe(c);
  });
});
