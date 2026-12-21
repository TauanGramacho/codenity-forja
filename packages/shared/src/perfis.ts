export const perfis = ["administrador", "gestor", "usuario"] as const;
export type Perfil = (typeof perfis)[number];

export const nomesPerfis: Record<Perfil, string> = {
  administrador: "Administrador",
  gestor: "Gestor",
  usuario: "Usuário",
};

export const permissoes = {
  "usuarios.ver": ["administrador", "gestor"],
  "usuarios.editar": ["administrador"],
  "auditoria.ver": ["administrador"],
  "clientes.ver": ["administrador", "gestor", "usuario"],
  "clientes.editar": ["administrador", "gestor"],
  "clientes.arquivar": ["administrador", "gestor"],
  "seguranca.editar": ["administrador"],
  "projetos.usar": ["administrador", "gestor", "usuario"],
  "projetos.todos": ["administrador"],
} as const satisfies Record<string, readonly Perfil[]>;

export type Permissao = keyof typeof permissoes;

export const equipeInterna: readonly Perfil[] = ["administrador", "gestor"];

export const alcances = ["desligada", "equipe", "todos"] as const;
export type Alcance = (typeof alcances)[number];
export const nomesAlcances: Record<Alcance, string> = {
  desligada: "Ninguém (cada pessoa decide)",
  equipe: "Equipe interna (administradores e gestores)",
  todos: "Todas as contas",
};

export const pode = (perfil: Perfil | undefined, permissao: Permissao) =>
  perfil !== undefined && (permissoes[permissao] as readonly Perfil[]).includes(perfil);
