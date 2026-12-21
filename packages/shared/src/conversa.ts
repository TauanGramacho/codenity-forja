import type { Conversa, EventoProjeto, MensagemChat, ParteChat } from "./tipos";

function comMensagem(c: Conversa, id: string, mudar: (m: MensagemChat) => MensagemChat): Conversa {
  const existe = c.mensagens.some(m => m.id === id);
  const base: MensagemChat = { id, papel: "ia", criadaEm: new Date().toISOString(), partes: [] };
  return { ...c, mensagens: existe ? c.mensagens.map(m => m.id === id ? mudar(m) : m) : [...c.mensagens, mudar(base)] };
}

function comParte(m: MensagemChat, parte: ParteChat): MensagemChat {
  const existe = m.partes.some(p => p.id === parte.id);
  return { ...m, partes: existe ? m.partes.map(p => p.id === parte.id ? parte : p) : [...m.partes, parte] };
}

export function aplicarEvento(c: Conversa, e: EventoProjeto): Conversa {
  switch (e.tipo) {
    case "mensagem":
      return comMensagem(c, e.mensagem.id, m => ({ ...m, papel: e.mensagem.papel, criadaEm: e.mensagem.criadaEm, ...(e.mensagem.erro ? { erro: e.mensagem.erro } : {}) }));
    case "parte":
      return comMensagem(c, e.mensagem, m => comParte(m, e.parte));
    case "delta":
      return comMensagem(c, e.mensagem, m => {
        const parte = m.partes.find(p => p.id === e.parte);
        if (parte && parte.tipo !== "ferramenta") return comParte(m, { ...parte, texto: parte.texto + e.texto });
        return parte ? m : comParte(m, { id: e.parte, tipo: "texto", texto: e.texto });
      });
    case "ocupado":
      return { ...c, ocupado: e.ocupado };
    default:
      return c;
  }
}
