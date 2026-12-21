import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Clock, Globe, Plus, Sparkles } from "lucide-react";
import { type ProjetoTela } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alternador, Cabecalho, Campo, Carregando, dataHora, Erro, Vazio } from "@/components/comum";
import { SeloEstado } from "@/components/projeto";
import { lerFormulario, useAcao, useConsulta } from "@/lib/api";

export function Projetos() {
  const [arquivados, setArquivados] = useState(false);
  const [criando, setCriando] = useState(false);
  const lista = useConsulta<ProjetoTela[]>("projetos" + (arquivados ? "?arquivados=true" : ""));
  return <>
    <Cabecalho icone={Sparkles} titulo="Projetos" descricao="Cada projeto é um sistema próprio, feito pela IA a partir da conversa, e roda num contêiner separado."
      acoes={<>
        <Alternador rotulo="Mostrar" valor={arquivados ? "arquivados" : "ativos"} mudar={v => setArquivados(v === "arquivados")}
          opcoes={[{ valor: "ativos", rotulo: "Ativos" }, { valor: "arquivados", rotulo: "Arquivados" }]} />
        <Button onClick={() => setCriando(true)}><Plus />Novo projeto</Button>
      </>} />
    <Erro erro={lista.error} />
    {lista.isPending ? <Carregando linhas={3} />
      : !lista.data?.length ? <Card><Vazio icone={Sparkles} titulo={arquivados ? "Nenhum projeto arquivado" : "Nenhum projeto ainda"}
        texto={arquivados ? undefined : "Crie o primeiro e descreva o sistema no chat."}
        acao={arquivados ? undefined : <Button onClick={() => setCriando(true)}><Plus />Novo projeto</Button>} /></Card>
      : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {lista.data.map(p => <Link key={p.id} to="/projetos/$id" params={{ id: p.id }} className="group rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <Card className="h-full transition hover:-translate-y-0.5 hover:border-marca/40 hover:shadow-elevado">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <CardTitle className="truncate">{p.nome}</CardTitle>
                <SeloEstado estado={p.estado} />
              </div>
              <CardDescription className="line-clamp-2 min-h-10">{p.descricao || "Sem descrição."}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 text-xs text-muted-foreground">
              <span className="flex min-w-0 items-center gap-2"><Globe className="size-3.5 shrink-0" /><span className="truncate font-mono">{p.url}</span></span>
              {p.mensagemEstado && <span className="line-clamp-2">{p.mensagemEstado}</span>}
              <span className="flex items-center gap-2 border-t pt-2"><Clock className="size-3.5 shrink-0" />{dataHora(p.alteradoEm)} · {p.dono}</span>
            </CardContent>
          </Card>
        </Link>)}
      </div>}
    {criando && <NovoProjeto fechar={() => setCriando(false)} />}
  </>;
}

function NovoProjeto({ fechar }: { fechar: () => void }) {
  const criar = useAcao<ProjetoTela, Record<string, unknown>>("projetos");
  const navegar = useNavigate();
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    criar.mutate(lerFormulario(e.currentTarget), { onSuccess: p => void navegar({ to: "/projetos/$id", params: { id: p.id } }) });
  }
  return <Dialog open onOpenChange={aberto => { if (!aberto) fechar(); }}>
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Novo projeto</DialogTitle>
        <DialogDescription>A Forja copia o Alicerce, o modelo da Codenity com login, perfis e auditoria, e abre a conversa com a IA. Depois é só descrever o sistema.</DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" onSubmit={enviar}>
        <Campo rotulo="Nome" id="nome" dica="Vira o endereço do projeto, por exemplo controle-de-estoque.localhost."><Input id="nome" name="nome" required maxLength={60} autoFocus /></Campo>
        <Campo rotulo="Descrição (opcional)" id="descricao"><Textarea id="descricao" name="descricao" maxLength={500} rows={3} /></Campo>
        <Erro erro={criar.error} />
        <DialogFooter><Button type="button" variant="outline" onClick={fechar}>Cancelar</Button><Button type="submit" disabled={criar.isPending}>Criar projeto</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
