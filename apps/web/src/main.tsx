import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Link, Navigate, Outlet, RouterProvider, useRouterState } from "@tanstack/react-router";
import { ArrowRight, Boxes, Compass, MessagesSquare, Rocket, Sparkles } from "lucide-react";
import type { Pessoa } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Casca } from "@/components/casca";
import { Cabecalho, Erro, TelaSimples, Vazio } from "@/components/comum";
import { cache, ErroApi, useAcao, useConsulta } from "@/lib/api";
import { ProvedorPessoa, usePessoa } from "@/lib/sessao";
import { Auditoria } from "@/paginas/auditoria";
import { Clientes } from "@/paginas/clientes";
import { Conta, Redefinir, TrocaSenha } from "@/paginas/conta";
import { Entrada } from "@/paginas/entrada";
import { Projeto } from "@/paginas/projeto";
import { Projetos } from "@/paginas/projetos";
import { Seguranca } from "@/paginas/seguranca";
import { Usuarios } from "@/paginas/usuarios";
import logoCodenity from "@/assets/codenity-logo.png";
import "./styles.css";

function Abrindo() {
  return <main className="menu-lateral grid min-h-svh place-items-center">
    <div className="grid justify-items-center gap-5" aria-busy="true" aria-label="Carregando">
      <img src={logoCodenity} alt="" width={282} height={288} className="h-auto w-14 animate-pulse" />
      <div className="h-1 w-32 overflow-hidden rounded-full bg-white/10"><div className="h-full w-1/2 animate-[carrega_1.1s_ease-in-out_infinite] rounded-full bg-marca" /></div>
    </div>
  </main>;
}

function Layout() {
  const caminho = useRouterState({ select: s => s.location.pathname });
  const sessao = useConsulta<Pessoa>("sessao", caminho !== "/redefinir");
  const sair = useAcao("logout");
  if (caminho === "/redefinir") return <Outlet />;
  if (sessao.isPending) return <Abrindo />;
  if (sessao.error instanceof ErroApi && sessao.error.status === 401) return <Entrada cliente={caminho.startsWith("/acesso/") ? caminho.split("/")[2] : undefined}
    aoEntrar={p => { cache.setQueryData(["sessao"], p); if (caminho.startsWith("/acesso/")) void router.navigate({ to: "/" }); }} />;
  if (!sessao.data) return <TelaSimples><Card><CardContent className="grid gap-4"><Erro erro={sessao.error} /><Button onClick={() => void sessao.refetch()}>Tentar de novo</Button></CardContent></Card></TelaSimples>;
  const eu = sessao.data;
  const sairAgora = () => sair.mutate(undefined, { onSuccess: () => cache.clear() });
  if (eu.trocarSenha) return <TelaSimples>
    <Card className="shadow-elevado"><CardHeader><CardTitle className="text-xl">Crie sua senha</CardTitle><CardDescription>Sua senha foi definida por outra pessoa. Escolha uma só sua para continuar.</CardDescription></CardHeader>
      <CardContent className="grid gap-2"><ProvedorPessoa value={eu}><TrocaSenha aoTrocar={() => void sessao.refetch()} /></ProvedorPessoa><Button variant="ghost" onClick={sairAgora}>Sair</Button></CardContent></Card>
  </TelaSimples>;
  return <ProvedorPessoa value={eu}><Casca eu={eu} sair={sairAgora}><Outlet /></Casca></ProvedorPessoa>;
}

const passos = [
  { icone: Sparkles, titulo: "Crie um projeto", texto: "Em Projetos, clique em Novo projeto e dê um nome a ele." },
  { icone: MessagesSquare, titulo: "Descreva o sistema", texto: "A IA mostra o que está fazendo e os arquivos que mudou." },
  { icone: Rocket, titulo: "Abra o resultado", texto: "Quando ela termina, o projeto é compilado e sobe sozinho no próprio endereço." },
];

function Inicio() {
  const eu = usePessoa();
  return <div className="grid gap-6">
    <Cabecalho icone={Boxes} titulo={"Olá, " + eu.nome.split(" ")[0] + "!"} descricao="Descreva no chat o sistema que você precisa e a IA monta o banco, o back-end e as telas com a stack da Codenity, a partir do Alicerce. Cada projeto roda no próprio contêiner, com endereço próprio."
      acoes={<Button render={<Link to="/projetos" />} nativeButton={false}>Ver projetos<ArrowRight /></Button>} />
    <ol className="grid gap-4 md:grid-cols-3">
      {passos.map((p, i) => <li key={p.titulo}><Card className="h-full"><CardHeader className="grid gap-3">
        <span className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-accent text-marca-escura"><p.icone className="size-5" /></span><span className="text-xs font-bold tracking-wider text-muted-foreground uppercase">Passo {i + 1}</span></span>
        <CardTitle>{p.titulo}</CardTitle><CardDescription>{p.texto}</CardDescription>
      </CardHeader></Card></li>)}
    </ol>
  </div>;
}

function NaoEncontrada() {
  return <div className="rounded-2xl border bg-card shadow-cartao"><Vazio icone={Compass} titulo="Página não encontrada" texto="O endereço pode ter mudado ou não existe mais."
    acao={<Button render={<Link to="/" />}>Voltar ao início</Button>} /></div>;
}

const raiz = createRootRoute({ component: Layout, notFoundComponent: NaoEncontrada });
const rotas = [
  createRoute({ getParentRoute: () => raiz, path: "/", component: Inicio }),
  createRoute({ getParentRoute: () => raiz, path: "/projetos", component: Projetos }),
  createRoute({ getParentRoute: () => raiz, path: "/projetos/$id", component: Projeto }),
  createRoute({ getParentRoute: () => raiz, path: "/clientes", component: Clientes }),
  createRoute({ getParentRoute: () => raiz, path: "/usuarios", component: Usuarios }),
  createRoute({ getParentRoute: () => raiz, path: "/auditoria", component: Auditoria }),
  createRoute({ getParentRoute: () => raiz, path: "/conta", component: Conta }),
  createRoute({ getParentRoute: () => raiz, path: "/seguranca", component: Seguranca }),
  createRoute({ getParentRoute: () => raiz, path: "/acesso/$cliente", component: () => <Navigate to="/" /> }),
  createRoute({ getParentRoute: () => raiz, path: "/redefinir", component: Redefinir }),
];
const router = createRouter({ routeTree: raiz.addChildren(rotas) });
declare module "@tanstack/react-router" { interface Register { router: typeof router } }

createRoot(document.getElementById("root")!).render(<QueryClientProvider client={cache}>
  <TooltipProvider><RouterProvider router={router} /><Toaster position="top-right" richColors={false} /></TooltipProvider>
</QueryClientProvider>);
