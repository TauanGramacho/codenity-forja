import { useState, type FormEvent, type ReactNode } from "react";
import { KeyRound, Mail, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { nomesPerfis, type DuasEtapas } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Avatar, Cabecalho, Campo, Erro, Esqueleto, Etiqueta, Sucesso, TelaSimples } from "@/components/comum";
import { lerFormulario, useAcao, useConsulta } from "@/lib/api";
import { usePessoa } from "@/lib/sessao";

export function TrocaSenha({ aoTrocar }: { aoTrocar?: () => void }) {
  const trocar = useAcao("senha", "PUT");
  const [diferentes, setDiferentes] = useState(false);
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = lerFormulario(form);
    setDiferentes(d.nova !== d.confirmacao);
    if (d.nova !== d.confirmacao) return;
    trocar.mutate({ atual: d.atual, nova: d.nova }, { onSuccess: () => { form.reset(); aoTrocar?.(); } });
  }
  return <form className="grid gap-4" onSubmit={enviar}>
    <Campo rotulo="Senha atual" id="atual"><Input id="atual" name="atual" type="password" autoComplete="current-password" required /></Campo>
    <Campo rotulo="Nova senha" id="nova" dica="Pelo menos 12 caracteres."><Input id="nova" name="nova" type="password" autoComplete="new-password" minLength={12} required /></Campo>
    <Campo rotulo="Repita a nova senha" id="confirmacao"><Input id="confirmacao" name="confirmacao" type="password" autoComplete="new-password" minLength={12} required /></Campo>
    <Erro erro={diferentes ? new Error("As senhas novas não são iguais.") : trocar.error} />
    {trocar.isSuccess && <Sucesso>Senha trocada.</Sucesso>}
    <Button type="submit" disabled={trocar.isPending}>Trocar senha</Button>
  </form>;
}

function LinkSenha({ email }: { email: string }) {
  const link = useAcao("senha/link");
  return <div className="grid gap-3">
    <p className="text-sm leading-relaxed text-muted-foreground">Para trocar a senha, vamos enviar um link para <b className="text-foreground">{email}</b>. O link vale por 1 hora e só funciona uma vez.</p>
    <Erro erro={link.error} />
    {link.isSuccess && <Sucesso>Link enviado. Confira sua caixa de entrada.</Sucesso>}
    <div><Button disabled={link.isPending} onClick={() => link.mutate(undefined)}><Mail />{link.isPending ? "Enviando…" : "Enviar link para trocar a senha"}</Button></div>
  </div>;
}

function VerificacaoConta() {
  const estado = useConsulta<DuasEtapas>("conta/duas-etapas");
  const mudar = useAcao<DuasEtapas, { ativo: boolean }>("conta/duas-etapas", "PUT");
  const e = estado.data;
  if (!e) return estado.isPending ? <Esqueleto className="h-24" /> : <Erro erro={estado.error} />;
  if (!e.disponivel) return <p className="text-sm text-muted-foreground">Indisponível. O envio de e-mail não está configurado no servidor.</p>;
  return <div className="grid gap-3">
    <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/30 p-4">
      <span className="grid gap-0.5"><b className="text-sm font-semibold">Código por e-mail</b><span className="text-xs text-muted-foreground">Além da senha, um código de 6 dígitos ao entrar.</span></span>
      <Etiqueta tom={e.ativa ? "verde" : "cinza"}>{e.ativa ? "Ligada" : "Desligada"}</Etiqueta>
    </div>
    {e.exigida ? <p className="text-xs text-muted-foreground">A administração exige a verificação para a sua conta.</p>
      : <div><Button variant={e.ativa ? "outline" : "default"} disabled={mudar.isPending} onClick={() => mudar.mutate({ ativo: !e.ativa })}>{e.ativa ? "Desligar verificação" : "Ligar verificação"}</Button></div>}
    <Erro erro={mudar.error} />
  </div>;
}

function Secao({ titulo, descricao, icone: Icone, children }: { titulo: string; descricao: string; icone: LucideIcon; children: ReactNode }) {
  return <Card className="entrar-sobe">
    <CardHeader className="border-b"><CardTitle className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-lg bg-accent text-marca-escura"><Icone className="size-4" /></span>{titulo}</CardTitle>
      <CardDescription>{descricao}</CardDescription></CardHeader>
    <CardContent>{children}</CardContent>
  </Card>;
}

export function Conta() {
  const eu = usePessoa();
  const acesso = useConsulta<{ recuperacao: boolean }>("acesso");
  return <>
    <Cabecalho icone={UserRound} titulo="Minha conta" descricao="Seus dados de acesso e a segurança da sua conta." />
    <div className="grid max-w-5xl gap-6">
      <section className="destaque-escuro entrar-sobe flex flex-wrap items-center gap-5 rounded-3xl p-6 shadow-elevado sm:p-8">
        <Avatar nome={eu.nome} className="size-16 bg-marca text-xl text-[#050805] ring-4 ring-white/10" />
        <div className="grid gap-1"><h2 className="text-2xl font-extrabold tracking-tight">{eu.nome}</h2><span className="text-sm text-white/60">{eu.email}</span></div>
        <span className="ml-auto rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-white/80">{nomesPerfis[eu.perfil]}</span>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Secao titulo="Senha" descricao="Troque sua senha por um link seguro." icone={KeyRound}>
          {acesso.isPending ? <Esqueleto className="h-24" /> : acesso.data?.recuperacao ? <LinkSenha email={eu.email} />
            : <p className="text-sm leading-relaxed text-muted-foreground">A senha é trocada por um link enviado para {eu.email}. O envio de e-mail ainda não está configurado no servidor. Até lá, peça ao administrador.</p>}
        </Secao>
        <Secao titulo="Verificação em duas etapas" descricao="Uma camada extra de proteção ao entrar." icone={ShieldCheck}><VerificacaoConta /></Secao>
      </div>
    </div>
  </>;
}

export function Redefinir() {
  const redefinir = useAcao("senha/redefinir");
  const token = location.hash.slice(1);
  const [diferentes, setDiferentes] = useState(false);
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = lerFormulario(e.currentTarget);
    setDiferentes(d.nova !== d.confirmacao);
    if (d.nova === d.confirmacao) redefinir.mutate({ token, nova: d.nova }, { onSuccess: () => history.replaceState(null, "", "/redefinir") });
  }
  return <TelaSimples>
    <Card className="shadow-elevado">
      <CardHeader><CardTitle className="text-xl">Criar senha</CardTitle><CardDescription>Escolha uma senha com pelo menos 12 caracteres.</CardDescription></CardHeader>
      <CardContent>
        {redefinir.isSuccess ? <div className="grid gap-4"><Sucesso>Senha criada.</Sucesso><Button render={<Link to="/" />}>Entrar</Button></div>
          : !/^[a-f0-9]{64}$/.test(token) ? <Erro erro={new Error("Este link está incompleto. Abra de novo pelo e-mail ou peça outro.")} />
          : <form className="grid gap-4" onSubmit={enviar}>
            <Campo rotulo="Nova senha" id="nova"><Input id="nova" name="nova" type="password" autoComplete="new-password" minLength={12} required autoFocus /></Campo>
            <Campo rotulo="Repita a senha" id="confirmacao"><Input id="confirmacao" name="confirmacao" type="password" autoComplete="new-password" minLength={12} required /></Campo>
            <Erro erro={diferentes ? new Error("As senhas não são iguais.") : redefinir.error} />
            <Button type="submit" disabled={redefinir.isPending}>Salvar senha</Button>
          </form>}
      </CardContent>
    </Card>
  </TelaSimples>;
}
