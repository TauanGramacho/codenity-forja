import type { ComponentProps, ReactNode } from "react";
import { CheckCircle2, CircleAlert, Inbox, type LucideIcon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import logoCodenity from "@/assets/codenity-logo.png";

export function Erro({ erro }: { erro: unknown }) {
  if (!erro) return null;
  return <Alert variant="destructive"><CircleAlert /><AlertDescription>{erro instanceof Error ? erro.message : "Algo deu errado."}</AlertDescription></Alert>;
}

export function Sucesso({ children }: { children: ReactNode }) {
  return <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
    <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />{children}
  </p>;
}

export function Campo({ rotulo, id, children, dica }: { rotulo: string; id: string; children: ReactNode; dica?: string }) {
  return <div className="grid content-start gap-2">
    <Label htmlFor={id}>{rotulo}</Label>
    {children}
    {dica && <p className="text-xs leading-relaxed text-muted-foreground">{dica}</p>}
  </div>;
}

export function Cabecalho({ titulo, descricao, acoes, icone: Icone }: { titulo: string; descricao?: string; acoes?: ReactNode; icone?: LucideIcon }) {
  return <header className="entrar-sobe mb-8 flex flex-wrap items-end justify-between gap-4">
    <div className="flex min-w-0 items-center gap-4">
      {Icone && <span className="hidden size-12 shrink-0 place-items-center rounded-2xl gradiente-marca text-white shadow-botao sm:grid"><Icone className="size-[22px]" /></span>}
      <div className="grid min-w-0 gap-1">
        <h1 className="text-2xl font-extrabold tracking-tight md:text-[1.75rem]">{titulo}</h1>
        {descricao && <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{descricao}</p>}
      </div>
    </div>
    {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
  </header>;
}

const fundosAvatar = ["bg-emerald-100 text-emerald-800", "bg-lime-100 text-lime-800", "bg-teal-100 text-teal-800", "bg-green-100 text-green-800", "bg-cyan-100 text-cyan-800", "bg-sky-100 text-sky-800"];

export const iniciais = (nome: string) => nome.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]!.toUpperCase()).join("") || "?";

export function Avatar({ nome, className }: { nome: string; className?: string }) {
  const indice = [...nome].reduce((soma, letra) => soma + letra.charCodeAt(0), 0) % fundosAvatar.length;
  return <span aria-hidden="true" className={cn("grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold", fundosAvatar[indice], className)}>{iniciais(nome)}</span>;
}

export function ComAvatar({ nome, detalhe }: { nome: string; detalhe?: ReactNode }) {
  return <div className="flex items-center gap-3 whitespace-nowrap">
    <Avatar nome={nome} />
    <div className="grid"><span className="font-semibold">{nome}</span>{detalhe && <span className="text-xs text-muted-foreground">{detalhe}</span>}</div>
  </div>;
}

export type Tom = "verde" | "ambar" | "vermelho" | "azul" | "cinza" | "roxo";

const tons: Record<Tom, string> = {
  verde: "bg-emerald-50 text-emerald-700 ring-emerald-600/15 [&>i]:bg-emerald-500",
  ambar: "bg-amber-50 text-amber-800 ring-amber-600/20 [&>i]:bg-amber-500",
  vermelho: "bg-red-50 text-red-700 ring-red-600/15 [&>i]:bg-red-500",
  azul: "bg-sky-50 text-sky-700 ring-sky-600/15 [&>i]:bg-sky-500",
  roxo: "bg-violet-50 text-violet-700 ring-violet-600/15 [&>i]:bg-violet-500",
  cinza: "bg-muted text-muted-foreground ring-foreground/10 [&>i]:bg-muted-foreground/60",
};

export function Etiqueta({ tom = "cinza", ponto = true, children, className }: { tom?: Tom; ponto?: boolean; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex h-6 w-fit shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset", tons[tom], className)}>
    {ponto && <i className="size-1.5 rounded-full" />}{children}
  </span>;
}

export function Esqueleto({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-[color-mix(in_oklab,var(--muted),var(--foreground)_4%)]", className)} />;
}

export function Carregando({ linhas = 6 }: { linhas?: number }) {
  return <div aria-busy="true" aria-label="Carregando" className="overflow-hidden rounded-2xl border bg-card shadow-cartao">
    <div className="flex items-center gap-3 border-b p-4"><Esqueleto className="h-10 w-72" /><Esqueleto className="ml-auto h-5 w-24" /></div>
    <div className="grid gap-0">
      {Array.from({ length: linhas }, (_, i) => <div key={i} className="flex items-center gap-4 border-b border-border/60 px-4 py-4 last:border-0">
        <Esqueleto className="size-9 rounded-full" /><Esqueleto className="h-4 w-1/4" /><Esqueleto className="h-4 w-1/5" /><Esqueleto className="ml-auto h-6 w-20 rounded-full" />
      </div>)}
    </div>
  </div>;
}

export function Vazio({ icone: Icone = Inbox, titulo, texto, acao, compacto }: { icone?: LucideIcon; titulo: string; texto?: string; acao?: ReactNode; compacto?: boolean }) {
  return <div className={cn("grid justify-items-center gap-3 text-center", compacto ? "py-8" : "py-14")}>
    <span className="relative grid size-14 place-items-center rounded-2xl bg-accent text-marca-escura ring-8 ring-accent/40"><Icone className="size-6" /></span>
    <div className="grid gap-1"><p className="font-bold">{titulo}</p>{texto && <p className="max-w-sm text-sm text-muted-foreground">{texto}</p>}</div>
    {acao}
  </div>;
}

export function Alternador<T extends string>({ opcoes, valor, mudar, rotulo }: { opcoes: { valor: T; rotulo: string }[]; valor: T; mudar: (v: T) => void; rotulo: string }) {
  return <div role="radiogroup" aria-label={rotulo} className="inline-flex h-9 items-center gap-1 rounded-xl border bg-muted/70 p-1">
    {opcoes.map(o => <button key={o.valor} type="button" role="radio" aria-checked={valor === o.valor} onClick={() => mudar(o.valor)}
      className="h-7 cursor-pointer rounded-lg px-3 text-[0.8rem] font-semibold text-muted-foreground transition hover:text-foreground aria-checked:bg-card aria-checked:text-foreground aria-checked:shadow-sm">{o.rotulo}</button>)}
  </div>;
}

export function Dados({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn("grid divide-y divide-border/70 text-sm", className)}>{children}</dl>;
}

export function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return <div className="grid grid-cols-[minmax(7.5rem,38%)_1fr] gap-4 py-2.5 first:pt-0 last:pb-0">
    <dt className="text-muted-foreground">{rotulo}</dt><dd className="font-medium break-words">{children}</dd>
  </div>;
}

export function Selecao({ opcoes, nomes, className, ...props }: { opcoes: readonly string[]; nomes?: Record<string, string> } & Omit<ComponentProps<"select">, "size">) {
  return <NativeSelect className={cn("w-full", className)} {...props}>
    {opcoes.map(o => <NativeSelectOption key={o} value={o}>{nomes?.[o] ?? o}</NativeSelectOption>)}
  </NativeSelect>;
}

export function TelaSimples({ children }: { children: ReactNode }) {
  return <main className="menu-lateral grid min-h-svh place-items-center p-4">
    <div className="grid w-full max-w-md gap-6">
      <div className="flex items-center justify-center gap-3 text-white"><img src={logoCodenity} alt="" width={282} height={288} className="h-auto w-9" /><span className="text-lg font-extrabold">Forja <span className="font-semibold text-white/50">· Codenity</span></span></div>
      {children}
    </div>
  </main>;
}

export const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

export const moeda = (valor: number) => valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const dataCurta = (data: string | undefined) => data ? data.slice(0, 10).split("-").reverse().join("/") : "—";
export const quando = (dias: number) => dias === 0 ? "hoje" : dias === 1 ? "amanhã" : dias === -1 ? "ontem" : dias > 0 ? "em " + dias + " dias" : "há " + -dias + " dias";

type Registro = { alteradoEm: string; alteradoPor: string; arquivado?: boolean };

export function LinhaDoTempo<T extends Registro>({ versoes, campos }: { versoes: { tx: string; valor: T | null }[]; campos: readonly (readonly [string, string, (v: T) => ReactNode])[] }) {
  return <ol className="relative ml-3 grid gap-4 border-l-2 border-dashed border-border pl-7">
    {versoes.map((v, i) => <li key={v.tx} className="relative">
      <span className={cn("absolute top-4 -left-[37px] size-4 rounded-full border-4 border-popover ring-1", i === 0 ? "bg-marca ring-marca/40" : "bg-muted-foreground/30 ring-border")} />
      <div className={cn("grid gap-3 rounded-xl border p-4", i === 0 && "border-marca/30 bg-accent/30")}>
        <div className="flex flex-wrap items-center gap-2">
          <Etiqueta tom={i === 0 ? "verde" : "cinza"} ponto={false}>{i === 0 ? "Atual" : "Versão " + (versoes.length - i)}</Etiqueta>
          {v.valor && <span className="text-xs text-muted-foreground">{dataHora(v.valor.alteradoEm)} · {v.valor.alteradoPor}</span>}
          {v.valor?.arquivado && <Etiqueta>Arquivado</Etiqueta>}
        </div>
        {v.valor && <Dados>{campos.map(([chave, rotulo, ver]) => <Dado key={chave} rotulo={rotulo}>{ver(v.valor!) || "—"}</Dado>)}</Dados>}
      </div>
    </li>)}
  </ol>;
}

export const maiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);
