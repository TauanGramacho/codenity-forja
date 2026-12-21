import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Archive, ArchiveRestore, ArrowLeft, Bot, CircleCheck, CircleX, ExternalLink, FileCode, Hammer, KeyRound, LoaderCircle, Play, Send, Square, User, Wrench } from "lucide-react";
import { acoesDoProjeto, type AcessoApp, type ArquivoAlterado, type MensagemChat, type ParteChat, type ProjetoTela } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Campo, Carregando, dataHora, Erro, Etiqueta, type Tom } from "@/components/comum";
import { Markdown } from "@/components/markdown";
import { SeloEstado, useConversaAoVivo } from "@/components/projeto";
import { api, useAcao, useConsulta } from "@/lib/api";
import { cn } from "@/lib/utils";

export function Projeto() {
  const { id } = useParams({ from: "/projetos/$id" });
  const projeto = useConsulta<ProjetoTela>("projetos/" + id);
  if (projeto.isPending) return <Carregando linhas={4} />;
  if (!projeto.data) return <div className="grid max-w-md gap-3"><Erro erro={projeto.error} /><Button variant="outline" className="w-fit" render={<Link to="/projetos" />} nativeButton={false}><ArrowLeft />Voltar aos projetos</Button></div>;
  return <TelaProjeto projeto={projeto.data} />;
}

function TelaProjeto({ projeto: p }: { projeto: ProjetoTela }) {
  const rota = "projetos/" + p.id;
  const acoes = acoesDoProjeto(p);
  const vivo = useConversaAoVivo(p.id);
  const comando = useAcao<unknown, { acao: string; versao?: string }>(d => rota + "/" + d.acao);
  const [acesso, setAcesso] = useState(false);
  const navegar = useNavigate();
  const executar = (acao: string) => comando.mutate({ acao, versao: p.versao }, {
    onSuccess: () => { if (acao === "arquivar") void navegar({ to: "/projetos" }); },
  });

  return <div className="grid gap-6">
    <header className="entrar-sobe flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 items-center gap-4">
        <Link to="/projetos" aria-label="Voltar aos projetos" className="hidden size-12 shrink-0 place-items-center rounded-2xl border bg-card text-muted-foreground shadow-xs transition hover:text-foreground sm:grid"><ArrowLeft className="size-5" /></Link>
        <div className="grid min-w-0 gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-extrabold tracking-tight md:text-[1.75rem]">{p.nome}</h1>
            <SeloEstado estado={p.estado} />
            {p.arquivado && <Etiqueta>Arquivado</Etiqueta>}
          </div>
          {p.mensagemEstado && <p className="text-sm leading-relaxed text-muted-foreground">{p.mensagemEstado}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {acoes.abrir
          ? <Button render={<a href={p.url} target="_blank" rel="noopener noreferrer" />} nativeButton={false}><ExternalLink />Abrir</Button>
          : <Button disabled><ExternalLink />Abrir</Button>}
        <Button variant="outline" onClick={() => setAcesso(true)} disabled={p.estado === "preparando"}><KeyRound />Acesso</Button>
        {acoes.iniciar && <Button variant="outline" disabled={comando.isPending} onClick={() => executar("iniciar")}><Play />Iniciar</Button>}
        {acoes.parar && <Button variant="outline" disabled={comando.isPending} onClick={() => executar("parar")}><Square />Parar</Button>}
        <Button variant="outline" disabled={!acoes.reconstruir || comando.isPending} onClick={() => executar("reconstruir")}><Hammer />Reconstruir</Button>
        {p.arquivado
          ? <Button variant="ghost" disabled={comando.isPending} onClick={() => executar("restaurar")}><ArchiveRestore />Restaurar</Button>
          : <Button variant="ghost" disabled={comando.isPending || p.estado === "preparando"}
            onClick={() => { if (confirm("Arquivar o projeto? O contêiner será desligado. Nada é apagado e dá para restaurar depois.")) executar("arquivar"); }}><Archive />Arquivar</Button>}
      </div>
    </header>
    <Erro erro={comando.error} />
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
      <Chat projeto={p} vivo={vivo} />
      <div className="grid gap-4">
        <Estado projeto={p} rota={rota} podeCorrigir={acoes.conversar && !vivo.conversa?.ocupado} aoCorrigir={vivo.marcarOcupado} />
        <Arquivos rota={rota} />
      </div>
    </div>
    {acesso && <Acesso rota={rota} fechar={() => setAcesso(false)} />}
  </div>;
}

function Chat({ projeto: p, vivo }: { projeto: ProjetoTela; vivo: ReturnType<typeof useConversaAoVivo> }) {
  const rota = "projetos/" + p.id;
  const [texto, setTexto] = useState("");
  const enviar = useAcao<unknown, { texto: string }>(rota + "/conversa");
  const parar = useAcao<unknown, undefined>(rota + "/interromper");
  const fim = useRef<HTMLDivElement>(null);
  const { conversa } = vivo;
  const ocupado = Boolean(conversa?.ocupado);
  const pode = acoesDoProjeto(p).conversar;
  const ultima = conversa?.mensagens.at(-1);
  const assinatura = (conversa?.mensagens.length ?? 0) + ":" + (ultima?.partes.length ?? 0) + ":" + JSON.stringify(ultima?.partes.at(-1) ?? "").length;

  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [assinatura]);

  function mandar(e?: FormEvent) {
    e?.preventDefault();
    const t = texto.trim();
    if (!t || ocupado || !pode) return;
    enviar.mutate({ texto: t }, { onSuccess: () => { setTexto(""); vivo.marcarOcupado(); } });
  }

  function teclas(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) mandar(e);
  }

  return <Card className="flex h-[calc(100svh-14rem)] min-h-[28rem] flex-col gap-0 py-0">
    <CardHeader className="border-b py-4">
      <CardTitle className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl gradiente-marca text-white shadow-botao"><Bot className="size-[18px]" /></span>Conversa com a IA</CardTitle>
      <CardDescription>Descreva o sistema que você quer. A IA desenha os dados e escreve o back-end e o front-end. Quando ela muda arquivos, o projeto é compilado e sobe de novo.</CardDescription>
    </CardHeader>
    <CardContent className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto bg-muted/30 py-5" aria-live="polite">
      {!conversa ? <p className="text-sm text-muted-foreground">Carregando a conversa…</p>
        : !conversa.mensagens.length ? <Sugestoes ativo={pode} escolher={setTexto} />
        : <ol className="grid gap-4">{conversa.mensagens.map(m => <Mensagem key={m.id} m={m} />)}</ol>}
      {ocupado && <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />A IA está trabalhando…</p>}
      <div ref={fim} />
    </CardContent>
    <form onSubmit={mandar} className="grid gap-2 border-t bg-card p-4">
      <Erro erro={enviar.error ?? parar.error} />
      <Textarea value={texto} onChange={e => setTexto(e.target.value)} onKeyDown={teclas} rows={3} maxLength={8000} className="max-h-48"
        placeholder={pode ? "Ex.: Quero um controle de estoque com produtos, entradas e saídas…" : "A conversa abre quando o projeto terminar de ser preparado."}
        disabled={!pode} aria-label="Mensagem para a IA" />
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{vivo.conectado ? "Enter envia · Shift+Enter quebra a linha" : "Reconectando ao servidor…"}</span>
        {ocupado
          ? <Button type="button" variant="outline" size="sm" disabled={parar.isPending} onClick={() => parar.mutate(undefined)}><Square />Interromper</Button>
          : <Button type="submit" size="sm" disabled={!pode || !texto.trim() || enviar.isPending}><Send />Enviar</Button>}
      </div>
    </form>
  </Card>;
}

const sugestoes = [
  "Quero um controle de estoque: produtos com nome, código e quantidade mínima, e registro de entradas e saídas com quem fez.",
  "Crie uma agenda de atendimentos: clientes, horários, situação (marcado, feito, cancelado) e uma tela do dia.",
  "Faça um cadastro de chamados internos com prioridade, responsável e histórico de comentários.",
];

function Sugestoes({ ativo, escolher }: { ativo: boolean; escolher: (t: string) => void }) {
  return <div className="grid gap-3 text-sm">
    <p className="text-muted-foreground">Nenhuma mensagem ainda. Comece descrevendo o sistema, ou use um exemplo:</p>
    {sugestoes.map(s => <button key={s} type="button" disabled={!ativo} onClick={() => escolher(s)}
      className="cursor-pointer rounded-xl border bg-card p-3.5 text-left shadow-xs transition hover:border-marca/50 hover:bg-accent/40 disabled:cursor-default disabled:opacity-50">{s}</button>)}
  </div>;
}

function Mensagem({ m }: { m: MensagemChat }) {
  const pessoa = m.papel === "pessoa";
  const Icone = pessoa ? User : Bot;
  return <li className={cn("flex gap-3", pessoa && "flex-row-reverse")}>
    <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", pessoa ? "gradiente-marca text-white" : "bg-[#050805] text-marca")}><Icone className="size-4" /></span>
    <div className={cn("grid min-w-0 max-w-[85%] gap-2 rounded-2xl border px-4 py-3 shadow-xs", pessoa ? "rounded-tr-md border-marca/25 bg-accent" : "rounded-tl-md bg-card")}>
      {m.partes.map(parte => <Parte key={parte.id} parte={parte} />)}
      {m.erro && <p className="text-sm text-destructive">{m.erro}</p>}
      <span className="text-[0.7rem] text-muted-foreground">{dataHora(m.criadaEm)}</span>
    </div>
  </li>;
}

function Parte({ parte }: { parte: ParteChat }) {
  if (parte.tipo === "texto") return <Markdown texto={parte.texto} />;
  if (parte.tipo === "raciocinio") return parte.texto.trim()
    ? <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">Raciocínio</summary><p className="mt-1 whitespace-pre-wrap">{parte.texto}</p></details>
    : null;
  const Icone = parte.situacao === "concluida" ? CircleCheck : parte.situacao === "erro" ? CircleX : parte.situacao === "rodando" ? LoaderCircle : Wrench;
  return <p className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
    <Icone className={cn("size-3.5 shrink-0", parte.situacao === "rodando" && "animate-spin", parte.situacao === "erro" && "text-destructive")} />
    <span className="shrink-0">{parte.titulo}</span>
    {parte.arquivo && <code className="truncate font-mono">{parte.arquivo}</code>}
  </p>;
}

function Estado({ projeto: p, rota, podeCorrigir, aoCorrigir }: { projeto: ProjetoTela; rota: string; podeCorrigir: boolean; aoCorrigir: () => void }) {
  const log = useConsulta<{ em: string; texto: string }>(rota + "/log");
  const corrigir = useAcao<unknown, { texto: string }>(rota + "/conversa");
  const pre = useRef<HTMLPreElement>(null);
  useEffect(() => { if (pre.current) pre.current.scrollTop = pre.current.scrollHeight; }, [log.data?.texto]);
  const pedirCorrecao = () => corrigir.mutate({
    texto: "O projeto não compilou ou não subiu. Corrija a causa. Final do log:\n\n```\n" + (log.data?.texto ?? "").slice(-3500) + "\n```",
  }, { onSuccess: aoCorrigir });
  return <Card>
    <CardHeader>
      <CardTitle className="flex items-center justify-between gap-2"><span className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-accent text-marca-escura"><Hammer className="size-[18px]" /></span>Contêiner</span><SeloEstado estado={p.estado} /></CardTitle>
      <CardDescription>
        <a href={p.url} target="_blank" rel="noopener noreferrer" className="break-all font-mono text-xs underline">{p.url}</a>
      </CardDescription>
    </CardHeader>
    <CardContent className="grid gap-3">
      {p.estado === "erro" && <div className="grid gap-2">
        <p className="text-sm text-destructive">{p.mensagemEstado}</p>
        <Button variant="outline" size="sm" disabled={!podeCorrigir || corrigir.isPending || !log.data?.texto} onClick={pedirCorrecao}><Bot />Pedir à IA para corrigir</Button>
        <Erro erro={corrigir.error} />
      </div>}
      {log.data?.texto
        ? <details open={p.estado === "erro"}>
          <summary className="cursor-pointer text-sm font-semibold">Log {log.data.em && <span className="text-xs text-muted-foreground">({dataHora(log.data.em)})</span>}</summary>
          <pre ref={pre} className="mt-2 max-h-80 overflow-auto rounded-xl bg-[#050805] p-3 font-mono text-[0.7rem] leading-snug whitespace-pre-wrap break-all text-[#c9f1cf]">{log.data.texto}</pre>
        </details>
        : <p className="text-xs text-muted-foreground">O log aparece aqui depois da primeira compilação.</p>}
    </CardContent>
  </Card>;
}

function Arquivos({ rota }: { rota: string }) {
  const arquivos = useConsulta<ArquivoAlterado[]>(rota + "/arquivos");
  const tons: Record<ArquivoAlterado["situacao"], Tom> = { novo: "verde", alterado: "ambar", removido: "vermelho" };
  return <Card>
    <CardHeader>
      <CardTitle className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-accent text-marca-escura"><FileCode className="size-[18px]" /></span>Arquivos alterados</CardTitle>
      <CardDescription>Tudo o que a IA mudou nesta conversa.</CardDescription>
    </CardHeader>
    <CardContent>
      <Erro erro={arquivos.error} />
      {!arquivos.data?.length ? <p className="text-xs text-muted-foreground">Nenhum arquivo alterado ainda.</p>
        : <ul className="grid max-h-72 gap-1.5 overflow-y-auto text-xs">
          {arquivos.data.map(a => <li key={a.arquivo} className="flex items-center gap-2">
            <Etiqueta tom={tons[a.situacao]} ponto={false} className="w-20 justify-center">{a.situacao}</Etiqueta>
            <code className="min-w-0 flex-1 truncate font-mono" title={a.arquivo}>{a.arquivo}</code>
            <span className="shrink-0 tabular-nums text-emerald-700 dark:text-emerald-300">+{a.mais}</span>
            <span className="shrink-0 tabular-nums text-red-700 dark:text-red-300">−{a.menos}</span>
          </li>)}
        </ul>}
    </CardContent>
  </Card>;
}

function Acesso({ rota, fechar }: { rota: string; fechar: () => void }) {
  const [dados, setDados] = useState<AcessoApp | null>(null);
  const [erro, setErro] = useState<unknown>(null);
  useEffect(() => { api<AcessoApp>(rota + "/acesso").then(setDados, setErro); }, [rota]);
  return <Dialog open onOpenChange={aberto => { if (!aberto) fechar(); }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Acesso ao app do projeto</DialogTitle>
        <DialogDescription>Conta de administrador criada no primeiro build. Use para entrar no app e testar. Esta consulta fica registrada na auditoria.</DialogDescription>
      </DialogHeader>
      <Erro erro={erro} />
      {dados && <div className="grid gap-3">
        <Campo rotulo="Endereço" id="acesso-url"><Input id="acesso-url" value={dados.url} readOnly onFocus={e => e.currentTarget.select()} /></Campo>
        <Campo rotulo="E-mail" id="acesso-email"><Input id="acesso-email" value={dados.email} readOnly onFocus={e => e.currentTarget.select()} /></Campo>
        <Campo rotulo="Senha" id="acesso-senha"><Input id="acesso-senha" value={dados.senha} readOnly className="font-mono" onFocus={e => e.currentTarget.select()} /></Campo>
      </div>}
      <DialogFooter><Button variant="outline" onClick={fechar}>Fechar</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
