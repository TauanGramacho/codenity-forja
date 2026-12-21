import { createContext, useContext, type ReactNode } from "react";
import { pode, type Permissao, type Pessoa } from "@codenity/shared";

const Contexto = createContext<Pessoa | null>(null);
export const ProvedorPessoa = Contexto.Provider;

export function usePessoa() {
  const p = useContext(Contexto);
  if (!p) throw new Error("usePessoa fora de uma página com login.");
  return p;
}

export const usePode = (permissao: Permissao) => pode(usePessoa().perfil, permissao);

export function Pode({ permissao, children }: { permissao: Permissao; children: ReactNode }) {
  return usePode(permissao) ? children : null;
}
