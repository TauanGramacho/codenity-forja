import { useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { ArrowRight, Boxes, Eye, EyeOff, LockKeyhole, Mail, MessagesSquare, ShieldCheck } from "lucide-react";
import type { Desafio, Marca, Pessoa } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Erro, Sucesso } from "@/components/comum";
import { useMutation } from "@tanstack/react-query";
import { api, lerFormulario, useConsulta } from "@/lib/api";
import iconeCodenity from "@/assets/codenity-favicon.png";
import logoCodenity from "@/assets/codenity-logo.png";

const useEnvio = <T,>(rota: string) => useMutation({ mutationFn: (dados: unknown) => api<T>(rota, "POST", dados) });

function CampoIcone({ rotulo, icone, children }: { rotulo: string; icone: ReactNode; children: ReactNode }) {
  return <label className="campo-entrada"><span>{rotulo}</span><span className="com-icone">{icone}{children}</span></label>;
}

function Marcar({ marcado, mudar, children }: { marcado: boolean; mudar: (v: boolean) => void; children: ReactNode }) {
  return <label className="flex cursor-pointer items-center gap-2 text-sm">
    <input type="checkbox" className="size-4 accent-marca" checked={marcado} onChange={e => mudar(e.target.checked)} />{children}
  </label>;
}

function Codigo({ inicial, aoEntrar, voltar }: { inicial: Desafio; aoEntrar: (p: Pessoa) => void; voltar: () => void }) {
  const [desafio, setDesafio] = useState(inicial);
  const [confiar, setConfiar] = useState(false);
  const confirmar = useEnvio<Pessoa>("login/codigo");
  const reenviar = useEnvio<Desafio>("login/reenviar");
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    reenviar.reset();
    confirmar.mutate({ desafio: desafio.desafio, codigo: lerFormulario(e.currentTarget).codigo, confiar }, { onSuccess: aoEntrar });
  }
  return <form onSubmit={enviar}>
    <header className="saudacao"><img src={iconeCodenity} alt="" width={192} height={192} /><h1>Confirme que é você</h1>
      <p className="text-muted-foreground">Enviamos um código de 6 dígitos para {desafio.destino}. Ele vale por 10 minutos.</p></header>
    <CampoIcone rotulo="Código de acesso" icone={<ShieldCheck size={17} aria-hidden="true" />}>
      <Input name="codigo" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" required autoFocus />
    </CampoIcone>
    <Marcar marcado={confiar} mudar={setConfiar}>Confiar neste dispositivo por 30 dias</Marcar>
    <Erro erro={confirmar.error || reenviar.error} />
    {reenviar.isSuccess && <Sucesso>Enviamos um novo código.</Sucesso>}
    <Button type="submit" className="botao-entrar" disabled={confirmar.isPending}>{confirmar.isPending ? "Confirmando…" : "Confirmar"}<ArrowRight /></Button>
    <div className="entre-opcoes"><button type="button" className="ligacao" onClick={voltar}>Voltar</button>
      <button type="button" className="ligacao" disabled={reenviar.isPending}
        onClick={() => { confirmar.reset(); reenviar.mutate({ desafio: desafio.desafio }, { onSuccess: setDesafio }); }}>{reenviar.isPending ? "Enviando…" : "Reenviar código"}</button></div>
  </form>;
}

function Esqueci({ voltar }: { voltar: () => void }) {
  const esqueci = useEnvio<{ ok: true }>("senha/esqueci");
  return <form onSubmit={e => { e.preventDefault(); esqueci.mutate({ email: lerFormulario(e.currentTarget).email }); }}>
    <header className="saudacao"><img src={iconeCodenity} alt="" width={192} height={192} /><h1>Esqueceu a senha?</h1>
      <p className="text-muted-foreground">Vamos mandar um link para você criar uma senha nova.</p></header>
    {esqueci.isSuccess ? <Sucesso>Se o e-mail tiver cadastro, o link chega em alguns minutos. Confira também o spam.</Sucesso> : <>
      <CampoIcone rotulo="E-mail" icone={<Mail size={17} aria-hidden="true" />}><Input name="email" type="email" autoComplete="username" placeholder="voce@empresa.com.br" required autoFocus /></CampoIcone>
      <Erro erro={esqueci.error} />
      <Button type="submit" className="botao-entrar" disabled={esqueci.isPending}>{esqueci.isPending ? "Enviando…" : "Enviar link"}<ArrowRight /></Button>
    </>}
    <div className="entre-opcoes"><button type="button" className="ligacao" onClick={voltar}>Voltar para o login</button></div>
  </form>;
}

const guardada = "alicerce_cliente";

function lembrarCliente(id?: string) {
  try {
    if (id) localStorage.setItem(guardada, id);
    return localStorage.getItem(guardada) ?? undefined;
  } catch { return id; }
}

export function Entrada({ aoEntrar, cliente }: { aoEntrar: (p: Pessoa) => void; cliente?: string }) {
  const [codigoCliente] = useState(() => lembrarCliente(cliente));
  const acesso = useConsulta<{ sistema: string; recuperacao: boolean }>("acesso");
  const marca = useConsulta<Marca>("marca/" + codigoCliente, Boolean(codigoCliente)).data;
  const login = useEnvio<Pessoa | Desafio>("login");
  const [esqueci, setEsqueci] = useState(false);
  const [visivel, setVisivel] = useState(false);
  const [lembrar, setLembrar] = useState(false);
  const [desafio, setDesafio] = useState<Desafio>();
  const sistema = acesso.data?.sistema ?? "Forja";

  function entrar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    login.mutate({ ...lerFormulario(e.currentTarget), lembrar }, {
      onSuccess: r => { if ("desafio" in r) setDesafio(r); else aoEntrar(r); },
    });
  }

  return <main className="entrada">
      {marca ? <section className="capa cliente" style={marca.cor ? { "--cor-cliente": marca.cor } as CSSProperties : undefined}>
        <div className="capa-topo">{marca.logo ? <img className="logo-cliente" src={"/api/marca/" + marca.id + "/logo"} alt={marca.nome} /> : <strong className="text-xl font-extrabold">{marca.nome}</strong>}<span className="selo">{sistema}</span></div>
        <div><h2>{marca.titulo || "Bem-vindo ao " + sistema}</h2><p>{marca.frase || "Entre para continuar de onde parou."}</p></div>
      </section> : <section className="capa">
        <div className="capa-topo"><img className="marca-logo" src={logoCodenity} alt="" width={282} height={288} /><span className="marca-nome">{sistema} <span className="marca-dona">· Codenity</span></span><span className="selo">codenity.app.br</span></div>
        <div>
          <h2>Descreva o sistema. <em>A IA constrói.</em></h2>
          <p>Converse com a IA, veja o código nascer na stack da Codenity e abra cada projeto no próprio endereço.</p>
        </div>
        <ul className="capa-lista">
          <li><MessagesSquare aria-hidden="true" /><div><b>Tudo pela conversa</b><span>Você descreve, a IA escreve o banco, a API e as telas.</span></div></li>
          <li><Boxes aria-hidden="true" /><div><b>Um contêiner por projeto</b><span>Cada sistema roda isolado, com endereço próprio.</span></div></li>
          <li><ShieldCheck aria-hidden="true" /><div><b>Base pronta e segura</b><span>Todo projeto nasce do Alicerce, com login, perfis e auditoria.</span></div></li>
        </ul>
        <p className="capa-rodape">© {new Date().getFullYear()} Codenity · Soluções perfeitas para o seu negócio</p>
      </section>}
      <section className="acesso">{esqueci ? <Esqueci voltar={() => setEsqueci(false)} />
        : desafio ? <Codigo inicial={desafio} aoEntrar={aoEntrar} voltar={() => { login.reset(); setDesafio(undefined); }} />
        : <form onSubmit={entrar}>
          <header className="saudacao"><img src={iconeCodenity} alt="" width={192} height={192} /><h1>Que bom ter você aqui!</h1>
            <p className="text-muted-foreground">Entre com seu e-mail e senha para continuar.</p></header>
          <CampoIcone rotulo="E-mail" icone={<Mail size={17} aria-hidden="true" />}><Input name="email" type="email" autoComplete="username" placeholder="voce@empresa.com.br" required /></CampoIcone>
          <CampoIcone rotulo="Senha" icone={<LockKeyhole size={17} aria-hidden="true" />}>
            <Input name="senha" type={visivel ? "text" : "password"} autoComplete="current-password" required />
            <button type="button" className="ver-senha" aria-label={visivel ? "Esconder senha" : "Mostrar senha"} title={visivel ? "Esconder senha" : "Mostrar senha"} onClick={() => setVisivel(!visivel)}>{visivel ? <EyeOff size={17} /> : <Eye size={17} />}</button>
          </CampoIcone>
          <div className="entre-opcoes"><Marcar marcado={lembrar} mudar={setLembrar}>Lembrar de mim</Marcar>
            {acesso.data?.recuperacao && <button type="button" className="ligacao" onClick={() => setEsqueci(true)}>Esqueci minha senha</button>}</div>
          <Erro erro={login.error} />
          <Button type="submit" className="botao-entrar" disabled={login.isPending}>{login.isPending ? "Entrando…" : "Entrar"}<ArrowRight /></Button>
          <p className="rodape-entrada">Ainda não tem acesso? Fale com o administrador do sistema.</p>
        </form>}</section>
  </main>;
}
