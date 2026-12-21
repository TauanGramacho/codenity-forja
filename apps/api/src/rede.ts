import { isIP } from "node:net";

export function lerProxiesConfiaveis(valor: string | undefined) {
  const lista = (valor ?? "").split(",").map(v => v.trim()).filter(Boolean);
  for (const ip of lista) if (!isIP(ip)) throw new Error("PROXY_ORIGEM deve ter endereços IP separados por vírgula.");
  return lista;
}

export function enderecoCliente(conexao: string | undefined, encaminhado: string | null, proxy: boolean, confiaveis: string[] = []) {
  const direto = conexao?.replace(/^::ffff:/, "") ?? "local";
  if (!proxy || (direto !== "127.0.0.1" && direto !== "::1" && !confiaveis.includes(direto))) return direto;
  const informado = encaminhado?.split(",").at(-1)?.trim() ?? "";
  return isIP(informado) ? informado : direto;
}
