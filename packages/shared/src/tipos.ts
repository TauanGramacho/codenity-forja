import type { Perfil } from "./perfis";

export type Pessoa = {
  id: string;
  email: string;
  nome: string;
  perfil: Perfil;
  ativo: boolean;
  trocarSenha?: boolean;
  duasEtapas?: boolean;
};

export type Cliente = {
  id: string;
  nome: string;
  documento: string;
  email: string;
  telefone: string;
  observacoes: string;
  titulo?: string;
  frase?: string;
  cor?: string;
  logo?: string;
  arquivado: boolean;
  criadoEm: string;
  criadoPor: string;
  alteradoEm: string;
  alteradoPor: string;
};

export type Marca = { id: string; nome: string; titulo: string; frase: string; cor: string; logo: boolean };

export type Desafio = { duasEtapas: true; desafio: string; destino: string };

export type DuasEtapas = { disponivel: boolean; exigida: boolean; ativa: boolean };

export type Versao<T> = { tx: string; valor: T | null; removido: boolean };

export type Auditoria = {
  id: string;
  acao: string;
  alvo: string;
  por: string;
  em: string;
  mudancas: { campo: string; antes: string; depois: string }[];
};

export type EstadoProjeto = "preparando" | "subindo" | "no_ar" | "parado" | "erro";

export type Projeto = {
  id: string;
  slug: string;
  nome: string;
  descricao: string;
  dono: string;
  porta: number;
  sessao?: string;
  estado: EstadoProjeto;
  mensagemEstado: string;
  pedidos: number;
  arquivado: boolean;
  criadoEm: string;
  criadoPor: string;
  alteradoEm: string;
  alteradoPor: string;
};

export type ProjetoTela = Projeto & { versao: string; url: string };

export type ParteChat =
  | { id: string; tipo: "texto"; texto: string }
  | { id: string; tipo: "raciocinio"; texto: string }
  | { id: string; tipo: "ferramenta"; ferramenta: string; titulo: string; situacao: "pendente" | "rodando" | "concluida" | "erro"; arquivo?: string };

export type MensagemChat = {
  id: string;
  papel: "pessoa" | "ia";
  criadaEm: string;
  partes: ParteChat[];
  erro?: string;
};

export type Conversa = { mensagens: MensagemChat[]; ocupado: boolean };

export type ArquivoAlterado = {
  arquivo: string;
  situacao: "novo" | "alterado" | "removido";
  mais: number;
  menos: number;
};

export type AcessoApp = { email: string; senha: string; url: string };

export type EventoProjeto =
  | { tipo: "mensagem"; mensagem: MensagemChat }
  | { tipo: "parte"; mensagem: string; parte: ParteChat }
  | { tipo: "delta"; mensagem: string; parte: string; texto: string }
  | { tipo: "ocupado"; ocupado: boolean; aviso?: string }
  | { tipo: "arquivos" }
  | { tipo: "projeto" }
  | { tipo: "erro"; texto: string };
