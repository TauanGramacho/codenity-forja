export const prefixoProjetos = "app/projeto/";
export const chaveProjeto = (id: string) => prefixoProjetos + id;
export const chaveSlug = (slug: string) => "app/projeto-slug/" + slug;
export const chavePorta = (porta: number) => "app/projeto-porta/" + porta;
export const chaveLog = (id: string) => "app/projeto-log/" + id;

export type LogProjeto = { em: string; texto: string };
