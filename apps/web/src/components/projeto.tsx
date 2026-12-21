import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { aplicarEvento, nomesEstados, type Conversa, type EstadoProjeto, type EventoProjeto } from "@codenity/shared";
import { Etiqueta, type Tom } from "@/components/comum";
import { api, cache } from "@/lib/api";

const tons: Record<EstadoProjeto, Tom> = { preparando: "azul", subindo: "ambar", no_ar: "verde", parado: "cinza", erro: "vermelho" };

export function SeloEstado({ estado, className }: { estado: EstadoProjeto; className?: string }) {
  const animado = estado === "preparando" || estado === "subindo";
  return <Etiqueta tom={tons[estado]} className={animado ? "[&>i]:animate-pulse " + (className ?? "") : className}>{nomesEstados[estado]}</Etiqueta>;
}

export function useConversaAoVivo(id: string) {
  const rota = "projetos/" + id;
  const [conversa, setConversa] = useState<Conversa | null>(null);
  const [conectado, setConectado] = useState(false);
  const atual = useRef(0);

  useEffect(() => {
    let vivo = true;
    const carregar = async () => {
      const pedido = ++atual.current;
      try {
        const c = await api<Conversa>(rota + "/conversa");
        if (vivo && pedido === atual.current) setConversa(c);
      } catch (erro) {
        if (vivo) toast.error(erro instanceof Error ? erro.message : "Não foi possível carregar a conversa.");
      }
    };
    const fonte = new EventSource("/api/" + rota + "/eventos");
    fonte.onopen = () => { setConectado(true); void carregar(); };
    fonte.onerror = () => setConectado(false);
    fonte.onmessage = m => {
      const e = JSON.parse(m.data) as EventoProjeto;
      if (e.tipo === "projeto") {
        void cache.invalidateQueries({ queryKey: [rota] });
        void cache.invalidateQueries({ queryKey: [rota + "/log"] });
        return;
      }
      if (e.tipo === "arquivos") { void cache.invalidateQueries({ queryKey: [rota + "/arquivos"] }); return; }
      if (e.tipo === "erro") { toast.error(e.texto); return; }
      if (e.tipo === "ocupado" && e.aviso) toast.warning(e.aviso);
      atual.current++;
      setConversa(c => c && aplicarEvento(c, e));
      if (e.tipo === "ocupado" && !e.ocupado) {
        void carregar();
        void cache.invalidateQueries({ queryKey: [rota + "/arquivos"] });
      }
    };
    return () => { vivo = false; fonte.close(); };
  }, [rota]);

  return { conversa, conectado, marcarOcupado: () => setConversa(c => c && { ...c, ocupado: true }) };
}
