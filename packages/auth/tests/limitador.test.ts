import { expect, test } from "bun:test";
import { Limitador, LimiteExcedido } from "../src/limitador";

test("bloqueia depois do máximo e libera depois da janela", () => {
  const l = new Limitador(1000);
  for (let i = 0; i < 3; i++) l.contar(["ip:1"], 3, 0);
  expect(() => l.contar(["ip:1"], 3, 10)).toThrow(LimiteExcedido);
  expect(() => l.contar(["ip:2"], 3, 10)).not.toThrow();
  expect(() => l.contar(["ip:1"], 3, 2000)).not.toThrow();
});

test("limpar zera a contagem depois de um acerto", () => {
  const l = new Limitador();
  l.contar(["email:a"], 2);
  l.contar(["email:a"], 2);
  l.limpar(["email:a"]);
  expect(() => l.contar(["email:a"], 2)).not.toThrow();
});

test("não cresce sem limite na memória", () => {
  const l = new Limitador(60_000, 2);
  l.contar(["a"], 5, 0);
  l.contar(["b"], 5, 0);
  expect(() => l.contar(["c"], 5, 0)).toThrow(LimiteExcedido);
  expect(() => l.contar(["a"], 5, 0)).not.toThrow();
});
