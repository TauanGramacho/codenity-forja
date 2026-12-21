import { expect, test } from "bun:test";
import { Correio, erroDefinitivo, html, lerConfigEmail, mensagens } from "../src";

test("sem SMTP_HOST o envio fica desligado", () => {
  expect(lerConfigEmail({})).toBeUndefined();
});

test("valida a configuração", () => {
  expect(() => lerConfigEmail({ SMTP_HOST: "smtp.x", SMTP_REMETENTE: "nao-e-email" })).toThrow("SMTP_REMETENTE");
  expect(() => lerConfigEmail({ SMTP_HOST: "smtp.x", SMTP_REMETENTE: "a@b.com", SMTP_USUARIO: "u" })).toThrow("juntos");
  expect(lerConfigEmail({ SMTP_HOST: "smtp.x", SMTP_REMETENTE: "A@B.com" })).toMatchObject({ porta: 587, remetente: "a@b.com", nome: "Forja" });
});

test("o HTML escapa o texto e transforma links em botão", () => {
  const h = html("Assunto <b>", "Olá <script>\nhttps://app.exemplo/redefinir#abc");
  expect(h).not.toContain("<script>");
  expect(h).toContain("&lt;script&gt;");
  expect(h).toContain("Definir minha senha");
});

test("envia pelo transporte com remetente e cabeçalho de mensagem automática", async () => {
  const enviados: Record<string, unknown>[] = [];
  const c = new Correio({ host: "x", porta: 587, usuario: "", senha: "", remetente: "nao-responda@exemplo.com", nome: "App" },
    { sendMail: async m => { enviados.push(m as Record<string, unknown>); } });
  await c.enviar(mensagens.convite("pessoa@exemplo.com", "https://app/redefinir#t", "App"), "id-1");
  expect(enviados[0]).toMatchObject({ to: "pessoa@exemplo.com", subject: "App · Crie sua senha", messageId: "<id-1@exemplo.com>" });
});

test("classifica erros que não adianta repetir", () => {
  expect(erroDefinitivo({ code: "EENVELOPE", responseCode: 550 })).toBe(true);
  expect(erroDefinitivo({ code: "ECONNECTION" })).toBe(false);
});
