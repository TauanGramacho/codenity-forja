import { useEffect, useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Building2, ChevronRight, ChevronsUpDown, History, KeyRound, LayoutDashboard, LogOut, Menu, ShieldCheck, Sparkles, Users, X, type LucideIcon } from "lucide-react";
import { nomesPerfis, pode, type Permissao, type Pessoa } from "@codenity/shared";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar, maiuscula } from "@/components/comum";
import { cn } from "@/lib/utils";
import logoCodenity from "@/assets/codenity-logo.png";

type ItemMenu = { para: string; rotulo: string; icone: LucideIcon; permissao?: Permissao };
type GrupoMenu = { titulo: string; itens: ItemMenu[] };

const grupos: GrupoMenu[] = [
  { titulo: "Visão geral", itens: [
    { para: "/", rotulo: "Início", icone: LayoutDashboard },
    { para: "/projetos", rotulo: "Projetos", icone: Sparkles, permissao: "projetos.usar" },
  ] },
  { titulo: "Cadastros", itens: [
    { para: "/clientes", rotulo: "Clientes", icone: Building2, permissao: "clientes.ver" },
    { para: "/usuarios", rotulo: "Usuários", icone: Users, permissao: "usuarios.ver" },
  ] },
  { titulo: "Administração", itens: [
    { para: "/auditoria", rotulo: "Auditoria", icone: History, permissao: "auditoria.ver" },
    { para: "/seguranca", rotulo: "Segurança", icone: ShieldCheck, permissao: "seguranca.editar" },
  ] },
];

const titulos: [RegExp, string[]][] = [
  [/^\/projetos\/.+/, ["Projetos", "Conversa"]],
  [/^\/projetos/, ["Projetos"]],
  [/^\/clientes/, ["Clientes"]],
  [/^\/usuarios/, ["Usuários"]],
  [/^\/auditoria/, ["Auditoria"]],
  [/^\/seguranca/, ["Segurança"]],
  [/^\/conta/, ["Minha conta"]],
];

function Marca() {
  return <Link to="/" className="flex items-center gap-3 px-2" aria-label="Forja · início">
    <span className="grid size-10 place-items-center rounded-xl bg-white/5 ring-1 ring-white/10"><img src={logoCodenity} alt="" width={282} height={288} className="h-auto w-6" /></span>
    <span className="grid leading-tight"><span className="text-[1.05rem] font-extrabold tracking-tight text-white">Forja</span><span className="text-[0.68rem] font-semibold tracking-[0.14em] text-white/45 uppercase">Codenity</span></span>
  </Link>;
}

function Navegacao({ eu }: { eu: Pessoa }) {
  return <nav aria-label="Menu principal" className="grid gap-6">
    {grupos.map(g => {
      const itens = g.itens.filter(m => !m.permissao || pode(eu.perfil, m.permissao));
      if (!itens.length) return null;
      return <div key={g.titulo} className="grid gap-1">
        <p className="px-3 pb-1 text-[0.66rem] font-bold tracking-[0.14em] text-white/35 uppercase">{g.titulo}</p>
        {itens.map(m => <Link key={m.para} to={m.para} activeOptions={{ exact: m.para === "/" }}
          className="group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[0.86rem] font-medium text-white/60 transition hover:bg-white/[0.04] hover:text-white data-[status=active]:bg-gradient-to-r data-[status=active]:from-[#61ce70]/[0.16] data-[status=active]:to-[#61ce70]/[0.02] data-[status=active]:text-white">
          <span className="absolute top-1/2 -left-3 h-6 w-1 -translate-y-1/2 rounded-r-full bg-marca opacity-0 shadow-[0_0_12px_#61ce70] transition group-data-[status=active]:opacity-100" />
          <m.icone className="size-[18px] text-white/40 transition group-hover:text-white/70 group-data-[status=active]:text-marca" />{m.rotulo}
        </Link>)}
      </div>;
    })}
  </nav>;
}

function CartaoPessoa({ eu, sair }: { eu: Pessoa; sair: () => void }) {
  return <div className="flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.04] p-2.5">
    <Avatar nome={eu.nome} className="bg-marca text-[#050805]" />
    <Link to="/conta" className="grid min-w-0 flex-1 leading-tight"><span className="truncate text-sm font-semibold text-white">{eu.nome}</span><span className="truncate text-xs text-white/45">{nomesPerfis[eu.perfil]}</span></Link>
    <button type="button" aria-label="Sair" title="Sair" onClick={sair} className="grid size-8 cursor-pointer place-items-center rounded-lg text-white/50 transition hover:bg-white/10 hover:text-white"><LogOut className="size-4" /></button>
  </div>;
}

function Lateral({ eu, sair, className }: { eu: Pessoa; sair: () => void; className?: string }) {
  return <aside className={cn("menu-lateral flex h-svh flex-col gap-8 overflow-y-auto px-4 pt-6 pb-4", className)}>
    <Marca />
    <Navegacao eu={eu} />
    <div className="mt-auto grid gap-3"><CartaoPessoa eu={eu} sair={sair} /></div>
  </aside>;
}

function MenuUsuario({ eu, sair }: { eu: Pessoa; sair: () => void }) {
  return <DropdownMenu>
    <DropdownMenuTrigger className="flex cursor-pointer items-center gap-2.5 rounded-xl border bg-card py-1 pr-2 pl-1 shadow-xs transition hover:border-input">
      <Avatar nome={eu.nome} className="size-8" />
      <span className="hidden max-w-36 truncate text-sm font-semibold sm:block">{eu.nome.split(" ")[0]}</span>
      <ChevronsUpDown className="size-3.5 text-muted-foreground" />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-60">
      <DropdownMenuGroup>
        <DropdownMenuLabel className="grid gap-0.5 px-2.5 py-2"><span className="truncate text-sm font-bold text-foreground">{eu.nome}</span><span className="truncate text-xs font-normal text-muted-foreground">{eu.email}</span></DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem render={<Link to="/conta" />}><KeyRound />Minha conta</DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onClick={sair}><LogOut />Sair</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}

const hoje = () => maiuscula(new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }));

export function Casca({ eu, sair, children }: { eu: Pessoa; sair: () => void; children: ReactNode }) {
  const caminho = useRouterState({ select: s => s.location.pathname });
  const [aberto, setAberto] = useState(false);
  useEffect(() => setAberto(false), [caminho]);
  const trilha = titulos.find(([padrao]) => padrao.test(caminho))?.[1] ?? ["Início"];

  return <div className="app-fundo grid min-h-svh md:grid-cols-[272px_minmax(0,1fr)]">
    <Lateral eu={eu} sair={sair} className="sticky top-0 hidden md:flex" />
    {aberto && <div className="fixed inset-0 z-50 md:hidden">
      <button type="button" aria-label="Fechar menu" className="absolute inset-0 bg-[#050805]/60 backdrop-blur-sm" onClick={() => setAberto(false)} />
      <Lateral eu={eu} sair={sair} className="relative w-[280px] animate-in slide-in-from-left duration-200" />
      <button type="button" aria-label="Fechar menu" onClick={() => setAberto(false)} className="absolute top-5 left-[292px] grid size-9 place-items-center rounded-xl bg-white text-foreground shadow-elevado"><X className="size-4" /></button>
    </div>}
    <div className="flex min-w-0 flex-col">
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border/70 bg-background/75 px-4 backdrop-blur-xl md:px-8">
        <button type="button" aria-label="Abrir menu" onClick={() => setAberto(true)} className="grid size-9 cursor-pointer place-items-center rounded-xl border bg-card shadow-xs md:hidden"><Menu className="size-4" /></button>
        <nav aria-label="Você está em" className="flex min-w-0 items-center gap-1.5 text-sm">
          <Link to="/" className="hidden font-medium text-muted-foreground hover:text-foreground sm:block">Forja</Link>
          {trilha.map((t, i) => <span key={t} className="flex min-w-0 items-center gap-1.5">
            <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground/60", i === 0 && "hidden sm:block")} />
            <span className={cn("truncate", i === trilha.length - 1 ? "font-semibold text-foreground" : "text-muted-foreground")}>{t}</span>
          </span>)}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden rounded-full border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-xs lg:block">{hoje()}</span>
          <MenuUsuario eu={eu} sair={sair} />
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
    </div>
  </div>;
}
