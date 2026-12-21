import { z } from "zod";
import { alcances, perfis } from "./perfis";

export const texto = (maximo: number) => z.string().trim().min(1).max(maximo);
export const opcional = (maximo: number) => z.string().trim().max(maximo);
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const senhaNova = z.string().min(12, "Use pelo menos 12 caracteres.").max(128);
export const id = z.uuid();

export const login = z.object({ email, senha: z.string().min(1).max(128), lembrar: z.boolean().default(false) });
export const trocaSenha = z.object({ atual: z.string().min(1).max(128), nova: senhaNova });
export const pedidoSenha = z.object({ email });
export const redefinicao = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), nova: senhaNova });

export const desafio = z.object({ desafio: z.string().regex(/^[a-f0-9]{64}$/) });
export const codigoAcesso = desafio.extend({ codigo: z.string().trim().regex(/^\d{6}$/), confiar: z.boolean().default(false) });
export const seguranca = z.object({ duasEtapas: z.enum(alcances) });
export const ativar = z.object({ ativo: z.boolean() });

export const usuario = z.object({
  email,
  nome: texto(120),
  perfil: z.enum(perfis),
  ativo: z.boolean().default(true),
  senha: z.union([z.literal(""), senhaNova]).default(""),
});

export const cliente = z.object({
  nome: texto(160),
  documento: opcional(20).default(""),
  email: z.union([z.literal(""), email]).default(""),
  telefone: opcional(30).default(""),
  observacoes: opcional(2000).default(""),
  titulo: opcional(60).default(""),
  frase: opcional(140).default(""),
  cor: z.union([z.literal(""), z.string().regex(/^#[0-9a-fA-F]{6}$/)]).default(""),
});

export const novoProjeto = z.object({
  nome: texto(60),
  descricao: opcional(500).default(""),
});

export const mensagemProjeto = z.object({ texto: texto(8000) });

export type EntradaUsuario = z.input<typeof usuario>;
export type EntradaCliente = z.input<typeof cliente>;
export type EntradaProjeto = z.input<typeof novoProjeto>;
