import type { Message, Part } from "@opencode-ai/sdk/v2";
import type { MensagemChat, ParteChat } from "@codenity/shared";

const ferramentasQueEditam = new Set(["edit", "write", "patch", "apply_patch", "multiedit"]);

const nomesFerramentas: Record<string, string> = {
  read: "Lendo",
  edit: "Editando",
  multiedit: "Editando",
  write: "Criando",
  patch: "Alterando",
  apply_patch: "Alterando",
  glob: "Procurando arquivos",
  grep: "Buscando no código",
  list: "Listando a pasta",
  todowrite: "Planejando",
  todoread: "Conferindo o plano",
  task: "Delegando uma parte",
  bash: "Comando (bloqueado)",
  webfetch: "Consulta na web (bloqueada)",
};

export function caminhoRelativo(caminho: string, raiz?: string) {
  const limpo = caminho.replaceAll("\\", "/");
  if (!raiz) return limpo;
  const base = raiz.replaceAll("\\", "/").replace(/\/+$/, "") + "/";
  return limpo.toLowerCase().startsWith(base.toLowerCase()) ? limpo.slice(base.length) : limpo;
}

export function converterParte(p: Part, raiz?: string): ParteChat | undefined {
  if (p.type === "text") return p.synthetic || p.ignored ? undefined : { id: p.id, tipo: "texto", texto: p.text };
  if (p.type === "reasoning") return { id: p.id, tipo: "raciocinio", texto: p.text };
  if (p.type !== "tool") return undefined;
  const entrada = (p.state.input ?? {}) as Record<string, unknown>;
  const bruto = entrada.filePath ?? entrada.file_path ?? entrada.path;
  const situacoes = { pending: "pendente", running: "rodando", completed: "concluida", error: "erro" } as const;
  return {
    id: p.id,
    tipo: "ferramenta",
    ferramenta: p.tool,
    titulo: nomesFerramentas[p.tool] ?? p.tool,
    situacao: situacoes[p.state.status],
    ...(typeof bruto === "string" && bruto && { arquivo: caminhoRelativo(bruto, raiz) }),
  };
}

export const editouArquivo = (p: Part) => p.type === "tool" && ferramentasQueEditam.has(p.tool) && p.state.status === "completed";

export function descreverErro(erro: unknown) {
  if (!erro || typeof erro !== "object") return undefined;
  const e = erro as { name?: string; data?: { message?: string } };
  if (e.name === "MessageAbortedError") return "Interrompido.";
  if (e.name === "ProviderAuthError") return "O provedor de IA recusou a chave. Confira a chave no .env da plataforma.";
  return e.data?.message || e.name || "A IA falhou.";
}

export function converterMensagem(info: Message, partes: Part[], raiz?: string): MensagemChat {
  const erro = info.role === "assistant" ? descreverErro(info.error) : undefined;
  return {
    id: info.id,
    papel: info.role === "user" ? "pessoa" : "ia",
    criadaEm: new Date(info.time.created).toISOString(),
    partes: partes.flatMap(p => converterParte(p, raiz) ?? []),
    ...(erro && { erro }),
  };
}
