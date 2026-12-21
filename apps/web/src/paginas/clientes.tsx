import { useState, type FormEvent } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Archive, ArchiveRestore, Building2, History, Palette, Pencil, Plus } from "lucide-react";
import type { Cliente, Versao } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Alternador, Cabecalho, Campo, Carregando, dataHora, Erro, Esqueleto, iniciais, LinhaDoTempo, Sucesso } from "@/components/comum";
import { Tabela } from "@/components/tabela";
import { lerFormulario, useAcao, useConsulta } from "@/lib/api";
import { Pode, usePode } from "@/lib/sessao";

type ClienteVersao = Cliente & { versao: string };

export function Clientes() {
  const [arquivados, setArquivados] = useState(false);
  const lista = useConsulta<ClienteVersao[]>("clientes" + (arquivados ? "?arquivados=true" : ""));
  const [editando, setEditando] = useState<ClienteVersao | "novo" | null>(null);
  const [historico, setHistorico] = useState<ClienteVersao | null>(null);
  const [marca, setMarca] = useState<ClienteVersao | null>(null);
  const podeEditar = usePode("clientes.editar");
  const podeArquivar = usePode("clientes.arquivar");
  const marcar = useAcao<ClienteVersao, Pick<ClienteVersao, "id" | "arquivado" | "versao">>(c => "clientes/" + c.id + (c.arquivado ? "/restaurar" : "/arquivar"));

  const colunas: ColumnDef<ClienteVersao>[] = [
    { accessorKey: "nome", header: "Nome", cell: ({ row }) => <div className="flex min-w-0 items-center gap-3">
      {row.original.logo ? <img src={"/api/marca/" + row.original.id + "/logo"} alt="" className="size-9 shrink-0 rounded-full border bg-white object-contain p-1" />
        : <span className="grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: row.original.cor || "#0a4810" }}>{iniciais(row.original.nome)}</span>}
      <div className="grid min-w-0"><span className="truncate font-semibold">{row.original.nome}</span>{row.original.email && <span className="truncate text-xs text-muted-foreground">{row.original.email}</span>}</div>
    </div> },
    { accessorKey: "documento", header: "Documento", cell: ({ row }) => <span className="tabular-nums text-muted-foreground">{row.original.documento || "—"}</span> },
    { accessorKey: "telefone", header: "Telefone", enableSorting: false, cell: ({ row }) => <span className="tabular-nums text-muted-foreground">{row.original.telefone || "—"}</span> },
    { accessorKey: "alteradoEm", header: "Alterado em", cell: ({ row }) => <span className="text-muted-foreground">{dataHora(row.original.alteradoEm)}</span> },
    { id: "acoes", header: "", enableSorting: false, cell: ({ row }) => <div className="flex justify-end gap-1">
      {podeEditar && !row.original.arquivado && <Button variant="ghost" size="icon-sm" aria-label="Editar" title="Editar" onClick={() => setEditando(row.original)}><Pencil /></Button>}
      {podeEditar && !row.original.arquivado && <Button variant="ghost" size="icon-sm" aria-label="Marca na tela de entrada" title="Marca na tela de entrada" onClick={() => setMarca(row.original)}><Palette /></Button>}
      <Button variant="ghost" size="icon-sm" aria-label="Histórico" title="Histórico" onClick={() => setHistorico(row.original)}><History /></Button>
      {podeArquivar && <Button variant="ghost" size="icon-sm" aria-label={row.original.arquivado ? "Restaurar" : "Arquivar"} title={row.original.arquivado ? "Restaurar" : "Arquivar"}
        disabled={marcar.isPending} onClick={() => marcar.mutate({ id: row.original.id, arquivado: row.original.arquivado, versao: row.original.versao })}>{row.original.arquivado ? <ArchiveRestore /> : <Archive />}</Button>}
    </div> },
  ];

  return <>
    <Cabecalho icone={Building2} titulo="Clientes" descricao="Os clientes e a tela de entrada de cada um. Nada é apagado: arquivar só esconde, e o histórico guarda todas as versões."
      acoes={<>
        <Alternador rotulo="Mostrar" valor={arquivados ? "arquivados" : "ativos"} mudar={v => setArquivados(v === "arquivados")}
          opcoes={[{ valor: "ativos", rotulo: "Ativos" }, { valor: "arquivados", rotulo: "Arquivados" }]} />
        <Pode permissao="clientes.editar"><Button onClick={() => setEditando("novo")}><Plus />Novo cliente</Button></Pode>
      </>} />
    <Erro erro={lista.error ?? marcar.error} />
    {lista.isPending ? <Carregando />
      : <Tabela dados={lista.data ?? []} colunas={colunas} busca="Buscar por nome, documento ou e-mail" iconeVazio={Building2}
        vazio={arquivados ? "Nenhum cliente arquivado" : "Nenhum cliente ainda"} textoVazio={arquivados ? undefined : "Cadastre um cliente para dar a ele uma tela de entrada própria."} />}
    {editando && <FormCliente cliente={editando === "novo" ? undefined : editando} fechar={() => setEditando(null)} />}
    {historico && <HistoricoCliente cliente={historico} fechar={() => setHistorico(null)} />}
    {marca && <MarcaCliente cliente={lista.data?.find(c => c.id === marca.id) ?? marca} fechar={() => setMarca(null)} />}
  </>;
}

function FormCliente({ cliente, fechar }: { cliente?: ClienteVersao; fechar: () => void }) {
  const salvar = useAcao<ClienteVersao, Record<string, unknown>>(cliente ? "clientes/" + cliente.id : "clientes", cliente ? "PUT" : "POST");
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    salvar.mutate({ ...lerFormulario(e.currentTarget), ...(cliente && { versao: cliente.versao }) }, { onSuccess: fechar });
  }
  return <Dialog open onOpenChange={aberto => { if (!aberto) fechar(); }}>
    <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-xl">
      <DialogHeader><DialogTitle>{cliente ? "Editar cliente" : "Novo cliente"}</DialogTitle><DialogDescription>Os dados de contato e a aparência da tela de entrada deste cliente.</DialogDescription></DialogHeader>
      <form className="grid gap-4" onSubmit={enviar}>
        <Campo rotulo="Nome" id="nome"><Input id="nome" name="nome" defaultValue={cliente?.nome} required maxLength={160} autoFocus /></Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="CPF ou CNPJ" id="documento"><Input id="documento" name="documento" defaultValue={cliente?.documento} maxLength={20} /></Campo>
          <Campo rotulo="Telefone" id="telefone"><Input id="telefone" name="telefone" defaultValue={cliente?.telefone} maxLength={30} /></Campo>
        </div>
        <Campo rotulo="E-mail" id="email"><Input id="email" name="email" type="email" defaultValue={cliente?.email} /></Campo>
        <Campo rotulo="Observações" id="observacoes"><Input id="observacoes" name="observacoes" defaultValue={cliente?.observacoes} maxLength={2000} /></Campo>
        <p className="mt-2 flex items-center gap-2 border-t pt-4 text-xs font-bold tracking-wider text-muted-foreground uppercase"><Palette className="size-3.5" />Tela de entrada do cliente</p>
        <Campo rotulo="Título na tela de entrada" id="titulo"><Input id="titulo" name="titulo" defaultValue={cliente?.titulo} maxLength={60} placeholder="Bem-vindo ao sistema" /></Campo>
        <Campo rotulo="Frase na tela de entrada" id="frase"><Input id="frase" name="frase" defaultValue={cliente?.frase} maxLength={140} /></Campo>
        <CampoCor inicial={cliente?.cor || "#0a4810"} />
        <Erro erro={salvar.error} />
        <DialogFooter><Button type="button" variant="outline" onClick={fechar}>Cancelar</Button><Button type="submit" disabled={salvar.isPending}>Salvar</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function CampoCor({ inicial }: { inicial: string }) {
  const [cor, setCor] = useState(inicial);
  return <Campo rotulo="Cor da marca" id="cor">
    <span className="flex items-center gap-3"><input id="cor" type="color" name="cor" value={cor} onChange={e => setCor(e.target.value)}
      className="h-10 w-16 cursor-pointer rounded-lg border bg-card p-1 shadow-xs" /><code className="rounded-md bg-muted px-2 py-1 text-sm">{cor.toUpperCase()}</code>
      <span className="ml-auto flex h-10 items-center gap-2 rounded-lg px-3 text-xs font-semibold text-white" style={{ background: cor }}>Prévia</span></span>
  </Campo>;
}

function MarcaCliente({ cliente, fechar }: { cliente: ClienteVersao; fechar: () => void }) {
  const enviar = useAcao<ClienteVersao, FormData>("clientes/" + cliente.id + "/logo");
  const [versao, setVersao] = useState(0);
  const endereco = location.origin + "/acesso/" + cliente.id;
  const salvar = (dados: FormData) => enviar.mutate(dados, { onSuccess: () => setVersao(versao + 1) });
  return <Dialog open onOpenChange={aberto => { if (!aberto) fechar(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>Marca de {cliente.nome}</DialogTitle>
        <DialogDescription>Quem entra pelo endereço abaixo vê o nome, a cor, o título, a frase e a logo do cliente. O navegador lembra o cliente nas próximas vezes.</DialogDescription></DialogHeader>
      <Campo rotulo="Endereço de acesso" id="endereco"><Input id="endereco" value={endereco} readOnly onFocus={e => e.currentTarget.select()} /></Campo>
      {cliente.logo && <div className="grid place-items-center rounded-xl border bg-muted/40 p-4"><img className="max-h-16 max-w-52 object-contain" src={"/api/marca/" + cliente.id + "/logo?v=" + versao} alt={"Logo de " + cliente.nome} /></div>}
      <form key={versao} className="grid gap-4" onSubmit={e => { e.preventDefault(); salvar(new FormData(e.currentTarget)); }}>
        <Campo rotulo="Logo (PNG, JPG ou WEBP, até 1 MB)" id="logo"><Input id="logo" type="file" name="logo" accept=".png,.jpg,.jpeg,.webp" required /></Campo>
        <Erro erro={enviar.error} />
        {enviar.isSuccess && <Sucesso>Logo salva.</Sucesso>}
        <DialogFooter>
          {cliente.logo && <Button type="button" variant="ghost" disabled={enviar.isPending} onClick={() => salvar(new FormData())}>Remover logo</Button>}
          <Button type="submit" variant="outline" disabled={enviar.isPending}>Salvar logo</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

const campos = ([["nome", "Nome"], ["documento", "CPF ou CNPJ"], ["email", "E-mail"], ["telefone", "Telefone"], ["observacoes", "Observações"],
  ["titulo", "Título na entrada"], ["frase", "Frase na entrada"], ["cor", "Cor da marca"], ["logo", "Logo"]] as const).map(([campo, rotulo]) => [campo, rotulo, (c: Cliente) => {
  const v = c[campo];
  return typeof v === "boolean" ? (v ? "Sim" : "Não") : v ? String(v) : "—";
}] as const);

function HistoricoCliente({ cliente, fechar }: { cliente: ClienteVersao; fechar: () => void }) {
  const versoes = useConsulta<Versao<Cliente>[]>("clientes/" + cliente.id + "/historico");
  return <Dialog open onOpenChange={aberto => { if (!aberto) fechar(); }}>
    <DialogContent className="max-h-[88svh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>Histórico de {cliente.nome}</DialogTitle><DialogDescription>Todas as versões gravadas, da mais nova para a mais antiga.</DialogDescription></DialogHeader>
      <Erro erro={versoes.error} />
      {versoes.isPending && <Esqueleto className="h-40 rounded-xl" />}
      <LinhaDoTempo versoes={versoes.data ?? []} campos={campos} />
    </DialogContent>
  </Dialog>;
}
