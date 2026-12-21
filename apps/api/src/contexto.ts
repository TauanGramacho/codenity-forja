import type { Contas, Limitador, Sessoes, Verificacao } from "@codenity/auth";
import type { Dados } from "@codenity/db";
import type { Correio } from "@codenity/email";
import type { Plataforma } from "./projetos/plataforma";

export type Contexto = {
  db: Dados;
  contas: Contas;
  sessoes: Sessoes;
  limitador: Limitador;
  verificacao: Verificacao;
  origem?: string;
  arquivos: string;
  sistema: string;
  email: boolean;
  correio?: Correio;
  plataforma: Plataforma;
};
