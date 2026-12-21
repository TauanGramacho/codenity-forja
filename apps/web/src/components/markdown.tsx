import type { ReactNode } from "react";

function trechos(texto: string): ReactNode[] {
  return texto.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean).map((t, i) => {
    if (t.startsWith("`") && t.endsWith("`") && t.length > 1) return <code key={i} className="rounded-md bg-accent px-1.5 py-0.5 font-mono text-[0.85em] text-marca-funda">{t.slice(1, -1)}</code>;
    if (t.startsWith("**") && t.endsWith("**") && t.length > 3) return <strong key={i}>{t.slice(2, -2)}</strong>;
    return t;
  });
}

const celulas = (linha: string) => linha.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());

type Bloco =
  | { tipo: "codigo"; texto: string }
  | { tipo: "tabela"; cabecalho: string[]; linhas: string[][] }
  | { tipo: "lista"; ordenada: boolean; itens: string[] }
  | { tipo: "titulo"; nivel: number; texto: string }
  | { tipo: "paragrafo"; texto: string };

export function blocos(markdown: string): Bloco[] {
  const linhas = markdown.replace(/\r\n/g, "\n").split("\n");
  const saida: Bloco[] = [];
  for (let i = 0; i < linhas.length;) {
    const linha = linhas[i]!;
    if (linha.trimStart().startsWith("```")) {
      const corpo: string[] = [];
      for (i++; i < linhas.length && !linhas[i]!.trimStart().startsWith("```"); i++) corpo.push(linhas[i]!);
      i++;
      saida.push({ tipo: "codigo", texto: corpo.join("\n") });
    } else if (linha.trim().startsWith("|") && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(linhas[i + 1] ?? "")) {
      const cabecalho = celulas(linha);
      const corpo: string[][] = [];
      for (i += 2; i < linhas.length && linhas[i]!.trim().startsWith("|"); i++) corpo.push(celulas(linhas[i]!));
      saida.push({ tipo: "tabela", cabecalho, linhas: corpo });
    } else if (/^\s*([-*]|\d+[.)])\s+/.test(linha)) {
      const ordenada = /^\s*\d/.test(linha);
      const itens: string[] = [];
      for (; i < linhas.length && /^\s*([-*]|\d+[.)])\s+/.test(linhas[i]!); i++) itens.push(linhas[i]!.replace(/^\s*([-*]|\d+[.)])\s+/, ""));
      saida.push({ tipo: "lista", ordenada, itens });
    } else if (/^#{1,6}\s/.test(linha)) {
      saida.push({ tipo: "titulo", nivel: linha.indexOf(" "), texto: linha.replace(/^#+\s*/, "") });
      i++;
    } else if (!linha.trim()) {
      i++;
    } else {
      const corpo: string[] = [];
      for (; i < linhas.length && linhas[i]!.trim() && !/^(\s*```|\s*\||#{1,6}\s|\s*([-*]|\d+[.)])\s+)/.test(linhas[i]!); i++) corpo.push(linhas[i]!);
      if (!corpo.length) corpo.push(linhas[i++]!);
      saida.push({ tipo: "paragrafo", texto: corpo.join("\n") });
    }
  }
  return saida;
}

export function Markdown({ texto }: { texto: string }) {
  return <div className="grid gap-2 text-sm leading-relaxed">
    {blocos(texto).map((b, i) => {
      if (b.tipo === "codigo") return <pre key={i} className="overflow-x-auto rounded-xl bg-[#050805] p-3.5 font-mono text-xs text-[#c9f1cf]">{b.texto}</pre>;
      if (b.tipo === "titulo") return <p key={i} className="font-bold">{trechos(b.texto)}</p>;
      if (b.tipo === "lista") {
        const Lista = b.ordenada ? "ol" : "ul";
        return <Lista key={i} className={(b.ordenada ? "list-decimal" : "list-disc") + " grid gap-1 pl-5"}>{b.itens.map((item, j) => <li key={j}>{trechos(item)}</li>)}</Lista>;
      }
      if (b.tipo === "tabela") return <div key={i} className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/50"><tr>{b.cabecalho.map((c, j) => <th key={j} className="px-3 py-2 text-[0.68rem] font-semibold tracking-wider text-muted-foreground uppercase">{trechos(c)}</th>)}</tr></thead>
          <tbody>{b.linhas.map((l, j) => <tr key={j} className="border-t">{l.map((c, k) => <td key={k} className="px-3 py-2 align-top">{trechos(c)}</td>)}</tr>)}</tbody>
        </table>
      </div>;
      return <p key={i} className="whitespace-pre-wrap break-words">{trechos(b.texto)}</p>;
    })}
  </div>;
}
