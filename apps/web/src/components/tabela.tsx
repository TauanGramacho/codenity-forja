import { useState, type ReactNode } from "react";
import { flexRender, getCoreRowModel, getFilteredRowModel, getPaginationRowModel, getSortedRowModel, useReactTable,
  type ColumnDef, type SortingState } from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Search, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Vazio } from "@/components/comum";
import { cn } from "@/lib/utils";

type Props<T> = {
  dados: T[];
  colunas: ColumnDef<T, any>[];
  busca?: string;
  vazio?: string;
  textoVazio?: string;
  iconeVazio?: LucideIcon;
  ferramentas?: ReactNode;
  aoClicar?: (item: T) => void;
  semMoldura?: boolean;
  porPagina?: number;
};

export function Tabela<T>({ dados, colunas, busca, vazio = "Nada por aqui ainda.", textoVazio, iconeVazio, ferramentas, aoClicar, semMoldura, porPagina = 20 }: Props<T>) {
  const [ordem, setOrdem] = useState<SortingState>([]);
  const [filtro, setFiltro] = useState("");
  const tabela = useReactTable({
    data: dados, columns: colunas, state: { sorting: ordem, globalFilter: filtro },
    onSortingChange: setOrdem, onGlobalFilterChange: setFiltro,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(), getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: porPagina } },
  });
  const total = tabela.getFilteredRowModel().rows.length;
  const { pageIndex, pageSize } = tabela.getState().pagination;
  const temBarra = Boolean(busca || ferramentas);

  return <div className={cn("entrar-sobe overflow-hidden", !semMoldura && "rounded-2xl border bg-card shadow-cartao")}>
    {temBarra && <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
      {busca && <label className="relative w-full sm:w-72">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input className="pl-9" placeholder={busca} aria-label={busca} value={filtro} onChange={e => setFiltro(e.target.value)} />
      </label>}
      {ferramentas}
      {!ferramentas && <span className="ml-auto hidden text-xs font-medium text-muted-foreground sm:block">{total} {total === 1 ? "registro" : "registros"}</span>}
    </div>}
    <Table>
      <TableHeader>{tabela.getHeaderGroups().map(g => <TableRow key={g.id}>{g.headers.map(h => {
        const sentido = h.column.getIsSorted();
        return <TableHead key={h.id}>
          {h.isPlaceholder ? null : h.column.getCanSort()
            ? <button type="button" className="-mx-1 inline-flex cursor-pointer items-center gap-1 rounded-md px-1 py-0.5 uppercase hover:text-foreground" onClick={h.column.getToggleSortingHandler()}>
              {flexRender(h.column.columnDef.header, h.getContext())}
              {sentido === "asc" ? <ArrowUp className="size-3.5 text-marca-escura" /> : sentido === "desc" ? <ArrowDown className="size-3.5 text-marca-escura" /> : <ChevronsUpDown className="size-3.5 opacity-50" />}
            </button>
            : flexRender(h.column.columnDef.header, h.getContext())}
        </TableHead>;
      })}</TableRow>)}</TableHeader>
      <TableBody>
        {tabela.getRowModel().rows.length ? tabela.getRowModel().rows.map(r => <TableRow key={r.id}
          className={cn(aoClicar && "cursor-pointer")} onClick={aoClicar ? e => { if (!(e.target as HTMLElement).closest("a,button,input,select")) aoClicar(r.original); } : undefined}>
          {r.getVisibleCells().map(c => <TableCell key={c.id}>{flexRender(c.column.columnDef.cell, c.getContext())}</TableCell>)}
        </TableRow>) : <TableRow className="hover:bg-transparent"><TableCell colSpan={colunas.length}>
          <Vazio compacto icone={iconeVazio} titulo={filtro ? "Nada encontrado" : vazio} texto={filtro ? "Tente buscar com outras palavras." : textoVazio} />
        </TableCell></TableRow>}
      </TableBody>
    </Table>
    {tabela.getPageCount() > 1 && <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground">
      <span>Mostrando <b className="text-foreground">{pageIndex * pageSize + 1}–{Math.min(total, (pageIndex + 1) * pageSize)}</b> de <b className="text-foreground">{total}</b></span>
      <div className="flex items-center gap-1.5">
        <Button variant="outline" size="icon-sm" aria-label="Página anterior" onClick={() => tabela.previousPage()} disabled={!tabela.getCanPreviousPage()}><ChevronLeft /></Button>
        <span className="px-2 font-medium text-foreground">{pageIndex + 1} / {tabela.getPageCount()}</span>
        <Button variant="outline" size="icon-sm" aria-label="Próxima página" onClick={() => tabela.nextPage()} disabled={!tabela.getCanNextPage()}><ChevronRight /></Button>
      </div>
    </div>}
  </div>;
}
