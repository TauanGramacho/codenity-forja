# Regras para agentes de IA neste repositório

Este monorepo é a Forja, a plataforma da Codenity que cria sistemas com IA a partir do Alicerce (o boilerplate da Codenity). Um agente vai escrever código aqui a partir de pedidos em linguagem natural. Leia este arquivo inteiro antes de mudar qualquer coisa e siga as regras à risca.

## Stack (não troque sem pedido explícito)

| Parte | Tecnologia |
|---|---|
| Runtime, testes e pacotes | Bun 1.4.5 (`bun install`, `bun test`, `bun run`) |
| Front-end | React 19, Vite, Tailwind 4, shadcn/ui com **Base UI** (estilo `base-nova`) |
| Dados no front | TanStack Query (cache), TanStack Router (rotas), TanStack Table v8 (tabelas) |
| Validação | Zod 4, com os esquemas em `packages/shared` usados nos dois lados |
| Banco de dados | **immudb** (chave-valor imutável): nada é apagado nem sobrescrito |
| Tarefas duráveis | **DBOS** com Postgres próprio (e-mails, integrações, qualquer coisa em segundo plano) |
| E-mail | SMTP via nodemailer, sempre por um workflow do DBOS (a única exceção é o código de acesso da verificação em duas etapas) |
| Deploy | Imagem Docker no `ghcr.io`, levada ao servidor pelo GitHub Actions (`docker compose`, com volta automática se falhar) |

## Mapa do repositório

```
apps/api        servidor HTTP (Bun.serve): rotas em src/rotas, tarefas DBOS em src/tarefas,
                IA e Docker dos projetos em src/projetos, instruções da IA em ia/
apps/web        front-end: páginas em src/paginas, componentes shadcn em src/components/ui
packages/shared perfis, permissões, esquemas Zod e tipos usados pela API e pelo front
packages/db     cliente do immudb, histórico, migrações e auditoria
packages/auth   contas, senhas (argon2id), sessões e limite de tentativas
packages/email  configuração SMTP, layout dos e-mails e envio
docs/           visão, requisitos, arquitetura, segurança, como rodar, roadmap, receitas e deploy
instalacao/     script que sobe uma versão no servidor (chamado pelo deploy)
.github/        CI (checagem, testes, build e imagem) e deploy
```

## Projetos (a parte da plataforma)

- O código gerado pela IA não é confiável. Nunca rode nada da pasta de um projeto fora do contêiner dele e não afrouxe as permissões do OpenCode em `configDoOpencode` nem os limites de `montarCompose` sem pedido explícito. Veja `docs/seguranca.md`.
- Docker e OpenCode só entram por interfaces (`Docker`, `Motor`). Nos testes, use os falsos de `apps/api/tests/falsos.ts`.
- Compilar, subir e parar projetos são workflows da fila `projetos` (`apps/api/src/tarefas/projetos.ts`).

## Regras de ouro

1. **Nunca apague dados.** Para "excluir", marque o registro (`arquivado: true`) e esconda da lista. O immudb guarda tudo no histórico; use `db.historico(chave)` para mostrar versões antigas.
2. **Grave sempre com controle de versão.** Leia o registro, mande `tx: registro.tx` em `db.gravar(...)`. Para criar, `tx: null`. Isso impede duas pessoas de sobrescreverem uma à outra (a API responde 409). Nas telas de edição, envie a `versao` que veio na leitura.
3. **Uma ação, uma gravação.** Junte numa única chamada `db.gravar(a, b, auditar(...))` tudo o que precisa entrar junto. A gravação é atômica.
4. **Toda mudança feita por pessoa gera auditoria** (`auditar(eu.email, "ação", alvo, antes, depois)` de `@codenity/db`), na mesma gravação.
5. **Valide toda entrada com Zod** usando `corpo(req, esquema)`. Coloque o esquema em `packages/shared/src/validacao.ts` para o front usar o mesmo tipo.
6. **Permissões ficam só em `packages/shared/src/perfis.ts`.** Toda rota que não é pública declara `permissao`. O front esconde botões com `<Pode permissao="...">`, mas quem bloqueia de verdade é a API.
7. **Trabalho em segundo plano ou que fala com serviço externo vai para um workflow do DBOS** (`apps/api/src/tarefas`). Use `DBOS.runStep(..., { retriesAllowed: true })` para cada chamada externa. Nunca passe senha, token ou segredo como argumento de workflow: tudo o que entra e sai fica gravado no Postgres do DBOS. Crie o segredo dentro da etapa.
8. **Não crie rotas fora de `/api/`** e não desligue as proteções de `apps/api/src/app.ts` (origem/CSRF, login, troca de senha obrigatória) nem a verificação em duas etapas de `apps/api/src/rotas/auth.ts`.
9. **Componentes de tela:** use os de `apps/web/src/components/ui` (shadcn). Para um novo, rode dentro de `apps/web`: `bun x shadcn@4.24.1 add <nome> --yes`. Depois troque `from "cn"` por `from "@/lib/utils"` nos arquivos criados e tire do `package.json` qualquer pacote novo chamado `cn` (o instalador acrescenta por engano).
10. **Textos para o usuário em português do Brasil**, simples e diretos. Código também em português, seguindo os nomes que já existem.
11. **Segredos só no `.env`** (que não vai para o Git). Nunca escreva senha, chave ou token no código, nos testes ou nos documentos.
12. **Versões exatas** no `package.json` (sem `^`). Não acrescente dependência se o que já existe resolve.
13. **Mudou o formato de dados que já existem? Crie uma migração** em `apps/api/src/migracoes.ts`, com `aplicar` e `desfazer` (veja `docs/receitas.md`). Elas não rodam sozinhas: são aplicadas com `bun run migrar aplicar`, uma versão por vez. Nunca edite uma migração já publicada.
14. **Não escreva comentários no código**, em nenhum arquivo (TypeScript, CSS, YAML, shell, Dockerfile). Nomes claros explicam o código; o porquê vai em `docs/` ou na descrição da PR. Só ficam as linhas com função, como o `#!` de scripts e o `# syntax=` do Dockerfile.

## Como fazer as tarefas mais comuns

Veja `docs/receitas.md`. O resumo para um módulo novo (ex.: "contratos"):

1. Esquema Zod e tipo em `packages/shared` (`validacao.ts` e `tipos.ts`) e permissões em `perfis.ts`.
2. Rotas em `apps/api/src/rotas/contratos.ts`, copiando `clientes.ts`. Acrescente em `rotas` de `apps/api/src/app.ts`.
3. Página em `apps/web/src/paginas/contratos.tsx`, copiando `clientes.tsx`. Acrescente a rota e o item de `menu` em `apps/web/src/main.tsx`.
4. Testes em `apps/api/tests` cobrindo permissão, validação, conflito de versão e histórico.

## Antes de dizer que terminou

Rode e confira que tudo passa:

```
bun run check
bun test
```

Para ver a mudança, use o front local (`bun run dev` e `bun run web`).

Os testes de ponta a ponta precisam de `IMMUDB_EXE` (ou `IMMUDB_URL` e `IMMUDB_PASSWORD`) e de `DBOS_SYSTEM_DATABASE_URL`; sem eles, são pulados. O CI do GitHub roda todos e também compila o front e a imagem Docker a cada envio.

## Entrega (Git, build e pacotes)

1. **Mostre antes de commitar.** Depois de uma mudança visível ou de conteúdo, deixe rodando no front local, diga o que mudou e espere a pessoa aprovar. Só faça commit e push depois do ok.
2. **Não gere build de produção, pacote, imagem Docker nem deploy sem pedido explícito** na mensagem ("builda", "gera o pacote", "publica"). Isso inclui `bun run build`, `bun run verificar` e `docker build`. O CI já compila tudo a cada envio.
3. **Uma issue e uma PR por assunto.** Junte os ajustes do mesmo tema na mesma branch e PR, e atualize a descrição. Só abra outra quando o assunto mudar.
4. **Nunca faça commit de `.env`** (nem de `.env.*` com valores reais). Se estiver no Git, tire do índice com `git rm --cached` e confira o `.gitignore`.
