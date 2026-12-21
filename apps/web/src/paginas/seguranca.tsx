import { useState } from "react";
import { ShieldCheck, ShieldHalf, ShieldOff, UsersRound, type LucideIcon } from "lucide-react";
import { alcances, nomesAlcances, type Alcance } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Cabecalho, Erro, Esqueleto, Sucesso } from "@/components/comum";
import { useAcao, useConsulta } from "@/lib/api";
import { cn } from "@/lib/utils";

type Politica = { duasEtapas: Alcance; email: boolean };

const icones: Record<Alcance, LucideIcon> = { desligada: ShieldOff, equipe: ShieldHalf, todos: UsersRound };
const detalhes: Record<Alcance, string> = {
  desligada: "Ninguém é obrigado. Cada pessoa pode ligar para a própria conta em Minha conta.",
  equipe: "Administradores e gestores precisam do código ao entrar. Recomendado.",
  todos: "Todas as contas precisam do código ao entrar. Mais seguro.",
};

export function Seguranca() {
  const politica = useConsulta<Politica>("seguranca");
  return <>
    <Cabecalho icone={ShieldCheck} titulo="Segurança" descricao="Regras de acesso que valem para todas as contas do sistema." />
    <Erro erro={politica.error} />
    {politica.isPending && <Esqueleto className="h-80 max-w-3xl rounded-2xl" />}
    {politica.data && <FormPolitica key={politica.data.duasEtapas} atual={politica.data} />}
  </>;
}

function FormPolitica({ atual }: { atual: Politica }) {
  const [escolha, setEscolha] = useState(atual.duasEtapas);
  const salvar = useAcao<Politica, { duasEtapas: Alcance }>("seguranca", "PUT");
  return <Card className="entrar-sobe max-w-3xl">
    <CardHeader className="border-b"><CardTitle className="text-lg">Verificação em duas etapas</CardTitle>
      <CardDescription>Depois da senha, a pessoa digita um código de 6 dígitos enviado para o e-mail dela.</CardDescription></CardHeader>
    <CardContent>
      <form className="grid gap-5" onSubmit={e => { e.preventDefault(); salvar.mutate({ duasEtapas: escolha }); }}>
        {!atual.email && <Erro erro={new Error("Configure o envio de e-mail no servidor antes de ligar.")} />}
        <fieldset className="grid gap-3">
          <legend className="mb-3 text-sm font-semibold">Exigir verificação de</legend>
          {alcances.map(a => {
            const Icone = icones[a];
            return <label key={a} className={cn("flex cursor-pointer items-start gap-4 rounded-2xl border bg-card p-4 transition hover:border-input",
              escolha === a && "border-marca bg-accent/40 ring-4 ring-ring/15")}>
              <input type="radio" name="duasEtapas" value={a} className="sr-only" checked={escolha === a} onChange={() => setEscolha(a)} />
              <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", escolha === a ? "gradiente-marca text-white shadow-botao" : "bg-muted text-muted-foreground")}><Icone className="size-5" /></span>
              <span className="grid flex-1 gap-0.5"><b className="font-semibold">{nomesAlcances[a]}</b><span className="text-sm text-muted-foreground">{detalhes[a]}</span></span>
              <span className={cn("mt-1 grid size-5 shrink-0 place-items-center rounded-full border-2", escolha === a ? "border-marca-escura" : "border-input")}>{escolha === a && <span className="size-2.5 rounded-full bg-marca-escura" />}</span>
            </label>;
          })}
        </fieldset>
        <Erro erro={salvar.error} />
        {salvar.isSuccess && <Sucesso>Regra salva.</Sucesso>}
        <div className="flex justify-end border-t pt-5"><Button type="submit" disabled={salvar.isPending || escolha === atual.duasEtapas}>Salvar alterações</Button></div>
      </form>
    </CardContent>
  </Card>;
}
