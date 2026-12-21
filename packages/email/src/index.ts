import { createTransport } from "nodemailer";
import { email as validarEmail } from "@codenity/shared";
import { html } from "./modelo";

export { html } from "./modelo";

type Ambiente = Record<string, string | undefined>;
export type ConfigEmail = { host: string; porta: number; usuario: string; senha: string; remetente: string; nome: string };
export type Mensagem = { para: string; assunto: string; texto: string };
type Transporte = { sendMail: (m: object) => Promise<unknown> };

export function lerConfigEmail(env: Ambiente): ConfigEmail | undefined {
  const host = env.SMTP_HOST?.trim();
  if (!host) return undefined;
  const porta = Number(env.SMTP_PORTA || 587);
  const usuario = env.SMTP_USUARIO || "", senha = env.SMTP_SENHA || "";
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error("SMTP_PORTA inválida.");
  if (Boolean(usuario) !== Boolean(senha)) throw new Error("Defina SMTP_USUARIO e SMTP_SENHA juntos.");
  const remetente = validarEmail.safeParse(env.SMTP_REMETENTE);
  if (!remetente.success) throw new Error("SMTP_REMETENTE deve ser um e-mail.");
  return { host, porta, usuario, senha, remetente: remetente.data, nome: env.SMTP_NOME?.trim() || "Forja" };
}

export const erroDefinitivo = (erro: unknown) => {
  const e = erro as { code?: string; responseCode?: number };
  return (e.code === "EENVELOPE" || e.code === "EMESSAGE") && (e.responseCode ?? 0) >= 500;
};

export const codigoErro = (erro: unknown) => {
  const e = erro as { code?: string; responseCode?: number };
  return [e.code, e.responseCode].filter(Boolean).join(" ") || "Falha no envio";
};

export class Correio {
  constructor(readonly config: ConfigEmail, private transporte: Transporte = transporteDe(config)) {}

  async enviar(m: Mensagem, id?: string) {
    const { remetente, nome } = this.config;
    await this.transporte.sendMail({
      from: { name: nome, address: remetente }, to: m.para, subject: m.assunto, text: m.texto, html: html(m.assunto, m.texto, nome),
      ...(id && { messageId: "<" + id + "@" + remetente.split("@")[1] + ">" }),
      headers: { "Auto-Submitted": "auto-generated" },
    });
  }
}

function transporteDe(c: ConfigEmail): Transporte {
  const local = c.host === "127.0.0.1" || c.host === "localhost";
  return createTransport({
    host: c.host, port: c.porta, secure: c.porta === 465, requireTLS: !local, ignoreTLS: local,
    auth: c.usuario ? { user: c.usuario, pass: c.senha } : undefined,
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
  });
}

export const mensagens = {
  codigo: (para: string, codigo: string, sistema: string): Mensagem => ({
    para, assunto: sistema + " · Código de acesso " + codigo,
    texto: ["Seu código de acesso:", codigo, "", "Ele vale por 10 minutos e só funciona uma vez.", "",
      "Se não foi você que tentou entrar, troque sua senha."].join("\n"),
  }),
  convite: (para: string, link: string, sistema: string): Mensagem => ({
    para, assunto: sistema + " · Crie sua senha",
    texto: ["Sua conta foi criada. Use o link para criar sua senha. Ele vale por 3 dias e só funciona uma vez.", "", link, "",
      "Se você não esperava este convite, ignore esta mensagem."].join("\n"),
  }),
  redefinicao: (para: string, link: string, sistema: string): Mensagem => ({
    para, assunto: sistema + " · Redefinir senha",
    texto: ["Recebemos um pedido para redefinir sua senha. O link vale por 1 hora e só funciona uma vez.", "", link, "",
      "Se não foi você, ignore esta mensagem."].join("\n"),
  }),
};
