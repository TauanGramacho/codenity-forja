import { useState, type FormEvent } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Mail, Pencil, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { nomesPerfis, perfis, type Pessoa } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Cabecalho, Campo, Carregando, ComAvatar, Erro, Etiqueta, Selecao } from "@/components/comum";
import { Tabela } from "@/components/tabela";
import { lerFormulario, useAcao, useConsulta } from "@/lib/api";
import { Pode, usePode } from "@/lib/sessao";

export function Usuarios() {
  const lista = useConsulta<Pessoa[]>("usuarios");
  const [editando, setEditando] = useState<Pessoa | "novo" | null>(null);
  const podeEditar = usePode("usuarios.editar");
  const convidar = useAcao<{ ok: true }, Pessoa>(p => "usuarios/" + encodeURIComponent(p.email) + "/convite");

  const colunas: ColumnDef<Pessoa>[] = [
    { accessorKey: "nome", header: "Pessoa", cell: ({ row }) => <ComAvatar nome={row.original.nome} detalhe={row.original.email} /> },
    { accessorKey: "perfil", header: "Perfil", cell: ({ row }) => <Etiqueta tom={row.original.perfil === "administrador" ? "roxo" : row.original.perfil === "gestor" ? "azul" : "cinza"} ponto={false}>{nomesPerfis[row.original.perfil]}</Etiqueta> },
    { accessorKey: "ativo", header: "Situação", cell: ({ row }) => row.original.ativo ? <Etiqueta tom="verde">Ativo</Etiqueta> : <Etiqueta>Inativo</Etiqueta> },
    { id: "acoes", header: "", enableSorting: false, cell: ({ row }) => podeEditar && <div className="flex justify-end gap-1">
      <Button variant="ghost" size="icon-sm" aria-label="Reenviar convite" title="Reenviar convite" disabled={!row.original.ativo || convidar.isPending}
        onClick={() => convidar.mutate(row.original, { onSuccess: () => toast.success("Convite enviado para " + row.original.email) })}><Mail /></Button>
      <Button variant="ghost" size="icon-sm" aria-label="Editar" title="Editar" onClick={() => setEditando(row.original)}><Pencil /></Button>
    </div> },
  ];

  return <>
    <Cabecalho icone={Users} titulo="Usuários" descricao="Quem pode entrar no sistema e o que cada perfil pode fazer." acoes={<Pode permissao="usuarios.editar"><Button onClick={() => setEditando("novo")}><UserPlus />Novo usuário</Button></Pode>} />
    <Erro erro={lista.error ?? convidar.error} />
    {lista.isPending ? <Carregando /> : <Tabela dados={lista.data ?? []} colunas={colunas} busca="Buscar por nome ou e-mail" iconeVazio={Users} vazio="Nenhum usuário ainda" />}
    {editando && <FormUsuario pessoa={editando === "novo" ? undefined : editando} fechar={() => setEditando(null)} />}
  </>;
}

function FormUsuario({ pessoa, fechar }: { pessoa?: Pessoa; fechar: () => void }) {
  const salvar = useAcao<Pessoa & { convite?: boolean }, Record<string, unknown>>(pessoa ? "usuarios/" + encodeURIComponent(pessoa.email) : "usuarios", pessoa ? "PUT" : "POST");
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    salvar.mutate(lerFormulario(e.currentTarget), { onSuccess: r => {
      if (r.convite) toast.success("Convite enviado para " + r.email);
      fechar();
    } });
  }
  return <Dialog open onOpenChange={aberto => { if (!aberto) fechar(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>{pessoa ? "Editar usuário" : "Novo usuário"}</DialogTitle>
        <DialogDescription>{pessoa ? "Mudar perfil, desativar ou definir senha derruba as sessões abertas da pessoa." : "Deixe a senha vazia para a pessoa receber um convite por e-mail."}</DialogDescription></DialogHeader>
      <form className="grid gap-4" onSubmit={enviar}>
        <Campo rotulo="Nome" id="nome"><Input id="nome" name="nome" defaultValue={pessoa?.nome} required maxLength={120} autoFocus /></Campo>
        <Campo rotulo="E-mail" id="email"><Input id="email" name="email" type="email" defaultValue={pessoa?.email} readOnly={Boolean(pessoa)} required /></Campo>
        <Campo rotulo="Perfil" id="perfil">
          <Selecao id="perfil" name="perfil" opcoes={perfis} nomes={nomesPerfis} defaultValue={pessoa?.perfil ?? "usuario"} />
        </Campo>
        <Campo rotulo={pessoa ? "Nova senha (opcional)" : "Senha inicial (opcional)"} id="senha" dica="Pelo menos 12 caracteres. A pessoa troca no primeiro acesso.">
          <Input id="senha" name="senha" type="password" autoComplete="new-password" minLength={12} />
        </Campo>
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border bg-muted/30 p-3.5 text-sm"><input type="checkbox" name="ativo" defaultChecked={pessoa?.ativo ?? true} className="size-4 accent-marca" />
          <span className="grid"><b className="font-semibold">Conta ativa</b><span className="text-xs text-muted-foreground">Desmarque para bloquear o acesso sem perder o histórico.</span></span></label>
        <Erro erro={salvar.error} />
        <DialogFooter><Button type="button" variant="outline" onClick={fechar}>Cancelar</Button><Button type="submit" disabled={salvar.isPending}>Salvar</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
