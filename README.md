# Forja

A plataforma da Codenity para criar sistemas com IA, no estilo "lovable": a pessoa entra, cria um projeto e descreve na conversa o sistema que quer. A IA (OpenCode) desenha os dados e escreve o código com a stack da Codenity, e cada projeto roda no próprio contêiner Docker, com endereço próprio, compilado de novo a cada resposta que muda arquivos.

Comece por [`docs/visao.md`](docs/visao.md) e [`docs/como-rodar.md`](docs/como-rodar.md). Resumo para rodar (precisa de Bun 1.4.5, Docker Desktop e Git):

| Passo | Comando |
|---|---|
| Dependências | `bun install` |
| Copiar o modelo dos projetos (o Alicerce, da pasta `../codenity-boilerplate`) | `bun run preparar` |
| Configurar | copie `.env.example` para `.env` e preencha (veja `docs/como-rodar.md`) |
| immudb e Postgres no Docker | `bun run servicos` |
| API e tela | `bun run dev` e `bun run web`, depois abra http://127.0.0.1:5173 |

A Forja foi feita a partir do Alicerce, o boilerplate da Codenity, descrito abaixo. Cada projeto novo também nasce do Alicerce.

## Base: Alicerce

Base para criar sistemas da Codenity. Já vem com login com verificação em duas etapas, perfis e permissões, gestão de usuários com convite por e-mail, auditoria, marca do cliente na tela de entrada, dados que nunca se perdem (immudb), migrações com desfazer, tarefas em segundo plano que sobrevivem a quedas (DBOS), deploy automático com Docker e um módulo de exemplo (Clientes) para copiar.

Feito para um agente de IA escrever código em cima: as regras estão em [`AGENTS.md`](AGENTS.md) e os passos em [`docs/receitas.md`](docs/receitas.md).

| Parte | Tecnologia |
|---|---|
| Runtime | Bun 1.4.5 |
| Front | React 19, Vite, Tailwind 4, shadcn/ui (Base UI), TanStack Query, Router e Table |
| Dados | immudb (imutável, com histórico de tudo) |
| Tarefas duráveis | DBOS + Postgres |
| Validação | Zod, compartilhado entre API e front |

## Rodar no seu computador

Precisa de: Bun 1.4.5, o executável do [immudb 1.11.2](https://github.com/codenotary/immudb/releases/tag/v1.11.2) e um Postgres (só para o DBOS).

1. Instale as dependências: `bun install`
2. Copie `.env.example` para `.env` e preencha `IMMUDB_EXE`, `DBOS_SYSTEM_DATABASE_URL`, `ADMIN_EMAIL` e `ADMIN_SENHA`. O banco do DBOS é criado sozinho se o usuário do Postgres puder criar bancos.
3. Para ver os e-mails sem mandar de verdade, use o [Mailpit](https://mailpit.axllent.org/) com `SMTP_HOST=127.0.0.1` e `SMTP_PORTA=1025`.
4. Compile o front uma vez: `bun run build`
5. Suba a API: `bun run dev` (abre em http://127.0.0.1:3200)
6. Para mexer no front com recarga automática, rode também `bun run web` e abra http://127.0.0.1:5173

## Comandos

| Comando | O que faz |
|---|---|
| `bun run dev` | Sobe a API (e o front compilado) recarregando ao salvar |
| `bun run web` | Front com recarga automática (Vite), usando a API da porta 3200 |
| `bun run check` | Checagem de tipos (TypeScript) |
| `bun test` | Testes. Os de ponta a ponta rodam se `IMMUDB_EXE` e `DBOS_SYSTEM_DATABASE_URL` estiverem definidos |
| `bun run build` | Compila o front em `apps/web/dist` |
| `bun run verificar` | Os três acima, em sequência |
| `bun run migrar situacao` | Mostra a versão dos dados; também `aplicar`, `desfazer` e `refazer` (com o sistema no ar) |

## Produção (Docker)

Cada push na `main` passa pelo CI (checagem, testes com immudb e Postgres de verdade, build) e publica a imagem em `ghcr.io/<organização>/forja`. Em seguida, o workflow Deploy leva a versão ao servidor por SSH e volta para a anterior se a nova falhar. Ele só roda depois de cadastrar os segredos `DEPLOY_*`. Veja [`docs/deploy.md`](docs/deploy.md).

## Documentação

- [`docs/visao.md`](docs/visao.md): o que é a plataforma e para quem
- [`docs/requisitos.md`](docs/requisitos.md): o que ela faz e as permissões
- [`docs/seguranca.md`](docs/seguranca.md): código gerado não é confiável, isolamento da IA e dos contêineres
- [`docs/como-rodar.md`](docs/como-rodar.md): instalar, configurar e rodar localmente
- [`docs/roadmap.md`](docs/roadmap.md): versões dos projetos e o que vem depois
- [`AGENTS.md`](AGENTS.md): regras para quem escreve código aqui (pessoas e IA)
- [`docs/arquitetura.md`](docs/arquitetura.md): como as peças se encaixam (plataforma e base)
- [`docs/receitas.md`](docs/receitas.md): módulo novo, migração, tarefa durável, e-mail, componente
- [`docs/deploy.md`](docs/deploy.md): colocar no servidor
