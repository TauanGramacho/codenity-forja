import { keepPreviousData, QueryClient, useMutation, useQuery } from "@tanstack/react-query";

export class ErroApi extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

export const cache = new QueryClient({
  defaultOptions: { queries: { retry: (n, e) => n < 1 && (!(e instanceof ErroApi) || e.status >= 500), staleTime: 10_000 } },
});

export async function api<T>(rota: string, metodo = "GET", dados?: unknown): Promise<T> {
  const formulario = dados instanceof FormData;
  const r = await fetch("/api/" + rota, {
    method: metodo, credentials: "same-origin",
    headers: dados !== undefined && !formulario ? { "content-type": "application/json" } : undefined,
    body: dados === undefined ? undefined : formulario ? dados : JSON.stringify(dados),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && rota !== "sessao" && rota !== "login") await cache.invalidateQueries({ queryKey: ["sessao"] });
    throw new ErroApi(r.status, d.erro || "Erro de comunicação.");
  }
  return d as T;
}

export function useConsulta<T>(rota: string, ativa = true, manterAnterior = false) {
  return useQuery({ queryKey: [rota], queryFn: () => api<T>(rota), enabled: ativa, placeholderData: manterAnterior ? keepPreviousData : undefined });
}

export function useAcao<T, E = unknown>(rota: string | ((entrada: E) => string), metodo = "POST") {
  return useMutation({
    mutationFn: (dados: E) => api<T>(typeof rota === "function" ? rota(dados) : rota, metodo, dados),
    onSuccess: () => cache.invalidateQueries(),
  });
}

export function lerFormulario(form: HTMLFormElement) {
  const dados: Record<string, unknown> = {};
  for (const el of Array.from(form.elements) as HTMLInputElement[]) {
    if (!el.name) continue;
    dados[el.name] = el.type === "checkbox" ? el.checked : el.value;
  }
  return dados;
}
