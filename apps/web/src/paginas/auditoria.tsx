import type { ColumnDef } from "@tanstack/react-table";
import type { Auditoria as Registro } from "@codenity/shared";
import { ArrowRight, History } from "lucide-react";
import { Cabecalho, Carregando, ComAvatar, dataHora, Erro, Etiqueta } from "@/components/comum";
import { Tabela } from "@/components/tabela";
import { useConsulta } from "@/lib/api";

const colunas: ColumnDef<Registro>[] = [
  { accessorKey: "em", header: "Quando", cell: ({ row }) => <span className="font-medium tabular-nums">{dataHora(row.original.em)}</span> },
  { accessorKey: "por", header: "Quem", cell: ({ row }) => <ComAvatar nome={row.original.por} /> },
  { accessorKey: "acao", header: "Ação", cell: ({ row }) => <Etiqueta tom="verde" ponto={false}>{row.original.acao}</Etiqueta> },
  { accessorKey: "alvo", header: "Alvo", cell: ({ row }) => <code title={row.original.alvo} className="inline-block max-w-36 truncate rounded-md bg-muted px-2 py-1 align-middle text-xs">{row.original.alvo}</code> },
  { id: "mudancas", header: "Mudanças", enableSorting: false, cell: ({ row }) => {
    const vazio = (v: string) => !v || v === "vazio";
    const mudancas = row.original.mudancas.filter(m => !vazio(m.antes) || !vazio(m.depois));
    if (!mudancas.length) return <span className="text-xs text-muted-foreground">—</span>;
    return <ul className="grid w-full min-w-48 max-w-lg gap-1.5 text-xs whitespace-normal">
      {mudancas.slice(0, 5).map(m => <li key={m.campo} className="grid grid-cols-[6rem_1fr] items-start gap-2">
        <b className="truncate pt-0.5 text-foreground" title={m.campo}>{m.campo}</b>
        <span className="flex flex-wrap items-center gap-1.5 [overflow-wrap:anywhere]">
          {!vazio(m.antes) && <><span className="rounded bg-red-50 px-1.5 py-0.5 text-red-700 line-through decoration-red-300">{m.antes}</span><ArrowRight className="size-3 shrink-0 text-muted-foreground" /></>}
          {!vazio(m.depois) ? <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-800">{m.depois}</span> : <span className="text-muted-foreground italic">removido</span>}
        </span>
      </li>)}
      {mudancas.length > 5 && <li className="text-muted-foreground">e mais {mudancas.length - 5} campo(s)</li>}
    </ul>;
  } },
];

export function Auditoria() {
  const lista = useConsulta<Registro[]>("auditoria");
  return <>
    <Cabecalho icone={History} titulo="Auditoria" descricao="As últimas 500 ações registradas no sistema. Cada mudança mostra o antes e o depois." />
    <Erro erro={lista.error} />
    {lista.isPending ? <Carregando linhas={8} /> : <Tabela dados={lista.data ?? []} colunas={colunas} busca="Buscar por pessoa, ação ou alvo" iconeVazio={History} vazio="Nenhuma ação registrada" />}
  </>;
}
