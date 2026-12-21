import type { EventoProjeto, FaixaPortas, Projeto } from "@codenity/shared";
import { urlDoProjeto } from "@codenity/shared";
import type { Avisos } from "./avisos";
import type { AlvoDocker, Docker } from "./docker";
import type { Motor } from "./motor";
import { pastaDeExecucao, pastaDoProjeto, type Pastas } from "./pastas";

export type Plataforma = {
  motor: Motor;
  docker: Docker;
  pastas: Pastas;
  urlModelo: string;
  portas: FaixaPortas;
  avisos: Avisos<EventoProjeto>;
  esperaSaude: number;
};

export const urlDe = (pl: Plataforma, p: Pick<Projeto, "slug" | "porta">) => urlDoProjeto(pl.urlModelo, p.slug, p.porta);
export const pastaDe = (pl: Plataforma, p: Pick<Projeto, "slug">) => pastaDoProjeto(pl.pastas, p.slug);
export const alvoDe = (pl: Plataforma, p: Pick<Projeto, "slug" | "porta">): AlvoDocker => ({ slug: p.slug, porta: p.porta, execucao: pastaDeExecucao(pl.pastas, p.slug) });
