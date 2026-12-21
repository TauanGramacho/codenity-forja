import { pode } from "./perfis";
import type { EstadoProjeto, Pessoa, Projeto } from "./tipos";

export const nomesEstados: Record<EstadoProjeto, string> = {
  preparando: "Preparando",
  subindo: "Subindo",
  no_ar: "No ar",
  parado: "Parado",
  erro: "Erro",
};

export function criarSlug(nome: string) {
  const base = nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/, "");
  return /^[a-z]/.test(base) ? base : ("projeto-" + base).replace(/-+$/, "").slice(0, 30);
}

export function slugLivre(base: string, usados: ReadonlySet<string>) {
  if (!usados.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidato = base.slice(0, 30 - String(n).length - 1) + "-" + n;
    if (!usados.has(candidato)) return candidato;
  }
}

export type FaixaPortas = { inicio: number; fim: number };

export function lerFaixaPortas(texto: string | undefined, padrao = "4101-4199"): FaixaPortas {
  const m = /^(\d{4,5})-(\d{4,5})$/.exec((texto || padrao).trim());
  const inicio = Number(m?.[1]), fim = Number(m?.[2]);
  if (!m || inicio < 1024 || fim > 65535 || inicio > fim) throw new Error("Faixa de portas inválida: " + texto + ". Use, por exemplo, 4101-4199.");
  return { inicio, fim };
}

export function portaLivre(usadas: Iterable<number>, faixa: FaixaPortas) {
  const ocupadas = new Set(usadas);
  for (let p = faixa.inicio; p <= faixa.fim; p++) if (!ocupadas.has(p)) return p;
  return undefined;
}

export const urlDoProjeto = (modelo: string, slug: string, porta: number) =>
  modelo.replaceAll("{slug}", slug).replaceAll("{porta}", String(porta));

export const podeAbrirProjeto = (eu: Pick<Pessoa, "email" | "perfil">, projeto: Pick<Projeto, "dono">) =>
  projeto.dono === eu.email || pode(eu.perfil, "projetos.todos");

export function acoesDoProjeto(p: Pick<Projeto, "estado" | "arquivado" | "sessao">) {
  const ativo = !p.arquivado;
  return {
    iniciar: ativo && (p.estado === "parado" || p.estado === "erro"),
    parar: ativo && (p.estado === "no_ar" || p.estado === "erro"),
    reconstruir: ativo && (p.estado === "no_ar" || p.estado === "parado" || p.estado === "erro"),
    conversar: ativo && Boolean(p.sessao) && p.estado !== "preparando",
    abrir: ativo && p.estado === "no_ar",
  };
}

export function ultimasLinhas(texto: string, maximo = 30_000) {
  if (texto.length <= maximo) return texto;
  const corte = texto.slice(-maximo);
  const quebra = corte.indexOf("\n");
  return "…\n" + (quebra >= 0 && quebra < 2000 ? corte.slice(quebra + 1) : corte);
}
