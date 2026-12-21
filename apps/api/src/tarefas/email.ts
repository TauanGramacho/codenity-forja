import { DBOS } from "@dbos-inc/dbos-sdk";
import { codigoErro, Correio, erroDefinitivo, mensagens, type Mensagem } from "@codenity/email";
import type { Contexto } from "../contexto";

export const filaEmails = "emails";

let correio: Correio | undefined;
let ctx: Contexto | undefined;

export function configurarEmails(c: Correio | undefined, contexto: Contexto) {
  correio = c;
  ctx = contexto;
}

const tentarDeNovo = {
  retriesAllowed: true, intervalSeconds: 10, backoffRate: 3, maxAttempts: 6, timeoutMS: 60_000,
  shouldRetry: (erro: unknown) => !erroDefinitivo(erro),
};

async function enviarAgora(m: Mensagem) {
  if (!correio) return;
  try {
    await correio.enviar(m, DBOS.workflowID);
  } catch (erro) {
    console.error("E-mail para " + m.para.replace(/^(.{2}).*@/, "$1•••@") + " falhou: " + codigoErro(erro));
    throw erro;
  }
}

const fluxoEmail = DBOS.registerWorkflow(async (m: Mensagem) => {
  await DBOS.runStep(() => enviarAgora(m), { name: "smtp", ...tentarDeNovo });
}, { name: "enviar-email" });

const fluxoLinkSenha = DBOS.registerWorkflow(async (email: string, convite: boolean) => {
  await DBOS.runStep(async () => {
    if (!correio || !ctx?.origem) return;
    const token = await ctx.contas.pedirSenha(email, convite ? 72 : 1);
    const link = ctx.origem + "/redefinir#" + token;
    await enviarAgora(convite ? mensagens.convite(email, link, ctx.sistema) : mensagens.redefinicao(email, link, ctx.sistema));
  }, { name: "link-senha", ...tentarDeNovo });
}, { name: "enviar-link-senha" });

export async function agendarEmail(m: Mensagem) {
  if (!correio) return false;
  await DBOS.startWorkflow(fluxoEmail, { queueName: filaEmails })(m);
  return true;
}

export async function agendarLinkSenha(email: string, convite: boolean) {
  if (!correio || !ctx?.origem) return false;
  await DBOS.startWorkflow(fluxoLinkSenha, { queueName: filaEmails })(email, convite);
  return true;
}
