const escapar = (t: string) => t.replaceAll(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const ehLink = (t: string) => /^https?:\/\/\S+$/.test(t);

function linha(t: string) {
  if (ehLink(t)) {
    const rotulo = t.includes("/redefinir") ? "Definir minha senha" : "Abrir no sistema";
    return `<p style="margin:24px 0 8px"><a href="${escapar(t)}" style="display:inline-block;background:#0a4810;color:#ffffff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:8px">${rotulo} &rarr;</a></p>`;
  }
  if (/^\d{6}$/.test(t)) return `<p style="margin:20px 0;font-size:32px;font-weight:700;letter-spacing:10px;color:#141914;background:#e3f5e5;border:1px dashed #61ce70;border-radius:10px;padding:16px 0;text-align:center">${t}</p>`;
  return `<p style="margin:0 0 12px">${escapar(t)}</p>`;
}

export function html(assunto: string, texto: string, nome = "Forja") {
  const corpo = texto.split("\n").map(l => l.trim()).filter(Boolean).map(linha).join("");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapar(assunto)}</title></head>`
    + `<body style="margin:0;padding:24px 12px;background:#f5f8f2;font-family:Montserrat,Arial,Helvetica,sans-serif;color:#141914;font-size:15px;line-height:1.5">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">`
    + `<tr><td style="background:#050805;padding:18px 28px;color:#ffffff;font-size:18px;font-weight:700">${escapar(nome)}</td></tr>`
    + `<tr><td style="height:4px;background:#61ce70;font-size:0;line-height:0">&nbsp;</td></tr>`
    + `<tr><td style="padding:28px">${corpo}</td></tr>`
    + `</table><p style="margin:14px 0 0;font-size:12px;color:#687166">Mensagem automática. Este endereço não recebe respostas.</p></td></tr></table></body></html>`;
}
