# Arquitetura

A Forja é o Alicerce (o boilerplate da Codenity) com um módulo a mais, **Projetos**. Esta página mostra primeiro as peças da plataforma e depois a base que veio do Alicerce.

## Visão geral

```mermaid
flowchart LR
  N[Navegador] -->|HTTP + SSE| API[API da plataforma - Bun]
  API --> I[(immudb: projetos, logs, auditoria)]
  API --> D[DBOS + Postgres: fila projetos]
  API -->|SDK, só 127.0.0.1, senha| OC[OpenCode serve]
  OC -->|lê e escreve| P[dados/projetos/slug]
  OC -->|modelo| Z[Provedor de IA]
  D -->|docker compose| C1[Contêineres do projeto]
  P -->|build| C1
  N -->|slug.localhost:porta| C1
```

| Peça | Papel | Arquivos |
|---|---|---|
| Rotas de projetos | Lista, cria, conversa, ações e eventos em tempo real | `apps/api/src/rotas/projetos.ts` |
| Motor (OpenCode) | Sobe o `opencode serve`, cria sessões, manda mensagens e traduz os eventos | `apps/api/src/projetos/motor.ts`, `conversa.ts` |
| Docker | Compila, sobe, para, remove e lê log com `docker compose` | `apps/api/src/projetos/docker.ts` |
| Pastas | Copia o modelo, prepara `compose.yml` e segredos de cada projeto | `apps/api/src/projetos/pastas.ts` |
| Workflows | Preparar, publicar, iniciar e parar, na fila `projetos` | `apps/api/src/tarefas/projetos.ts` |
| Tipos e regras puras | Estados, endereço, portas, ações permitidas, conversa | `packages/shared/src/projetos.ts`, `conversa.ts` |
| Telas | Lista de projetos e tela do projeto (conversa, contêiner, arquivos) | `apps/web/src/paginas/projetos.tsx`, `projeto.tsx` |
| Instruções da IA | Regras extras para a IA, além do `AGENTS.md` do projeto | `apps/api/ia/instrucoes.md` |

## Uma mensagem, do envio ao contêiner novo

```mermaid
sequenceDiagram
  participant P as Pessoa
  participant A as API
  participant O as OpenCode
  participant F as Fila DBOS
  participant K as Docker
  P->>A: POST /conversa
  A->>O: promptAsync (sessão do projeto)
  O-->>A: eventos (texto, ferramentas, arquivos)
  A-->>P: SSE /eventos
  O-->>A: sessão ociosa
  A->>F: publicar-projeto (se mudou arquivo)
  F->>K: compose build app
  F->>K: compose up -d
  F->>K: espera /api/saude responder
  A-->>P: estado "No ar" ou "Erro" com log
```

Quando a IA delega parte do trabalho para uma subtarefa, os eventos da subtarefa aparecem na mesma conversa, e as edições dela também disparam a compilação.

## Estados do projeto

```mermaid
stateDiagram-v2
  [*] --> preparando
  preparando --> subindo
  subindo --> no_ar
  subindo --> erro
  no_ar --> subindo: IA mudou arquivos ou Reconstruir
  erro --> subindo: IA mudou arquivos ou Reconstruir
  no_ar --> parado: Parar ou Arquivar
  erro --> parado: Parar ou Arquivar
  parado --> subindo: Iniciar
```

## Fila e workflows

| Workflow | Quando roda | O que faz |
|---|---|---|
| `preparar-projeto` | Ao criar | Copia o modelo, isola a pasta com um `git` próprio, cria a sessão da IA, compila e sobe |
| `publicar-projeto` | Depois de resposta que mudou arquivos, ou Reconstruir | Compila e sobe; se já houver um pedido mais novo na fila, pula |
| `iniciar-projeto` | Botão Iniciar | Sobe a imagem que já existe, sem compilar de novo |
| `parar-projeto` | Botão Parar ou Arquivar | Parar: `compose stop`. Arquivar: `compose down` (tira os contêineres). Nos dois casos os volumes com os dados ficam |

A fila `projetos` roda no máximo duas tarefas ao mesmo tempo e uma por projeto (partição pelo id). O log de cada compilação vai para o immudb (`app/projeto-log/<id>`).

## Onde ficam as coisas

| Item | Lugar |
|---|---|
| Registro do projeto | immudb `app/projeto/<id>`, com índices únicos `app/projeto-slug/<slug>` e `app/projeto-porta/<porta>` |
| Código do projeto | `dados/projetos/<slug>` (repositório `git` próprio) |
| Compose e segredos do projeto | `dados/execucao/<slug>` (`compose.yml`, `app.env`, `banco.env`), fora do alcance da IA |
| Dados do OpenCode (sessões, histórico) | `dados/opencode` |
| Modelo copiado nos projetos novos | `dados/modelo` ou `MODELO_DIR` |
| Conversa | No OpenCode; a API lê de lá e repassa |

## Contêineres de cada projeto

| Serviço | Imagem | Limites | Rede |
|---|---|---|---|
| app | Compilada do `Dockerfile` do projeto | 1 CPU, 1 GB, 256 processos, sem capabilities | `interna` e `saida`; porta só em `127.0.0.1` |
| immudb | `codenotary/immudb:1.11.2` | 0,5 CPU, 512 MB | Só `interna` (sem internet) |
| postgres | `postgres:18` | 0,5 CPU, 512 MB | Só `interna` (sem internet) |

O endereço é `http://<slug>.localhost:<porta>`, com portas de 4101 a 4199. Cada projeto tem um nome de host próprio, então o navegador não manda para ele o cookie de sessão da plataforma.

# Base do Alicerce

```
Navegador ──HTTPS──> nginx/Caddy ──> app (Bun)
                                      ├── /api/*  rotas (apps/api)
                                      ├── resto   front compilado (apps/web/dist)
                                      ├──> immudb   dados do sistema (imutável)
                                      └──> Postgres estado das tarefas do DBOS
                                             └── DBOS ──> SMTP, integrações...
```

## Por que immudb

O immudb não apaga nem sobrescreve. Cada gravação vira uma versão nova, e as antigas continuam disponíveis no histórico. Se alguém estragar um dado pela tela, dá para ver e recuperar o que estava antes (veja o histórico em Clientes). A auditoria registra quem fez cada mudança.

O immudb é chave-valor: não tem SQL nem JOIN. Os registros ficam em chaves com prefixo (`app/cliente/<id>`) e são lidos por prefixo. Para buscas frequentes, crie chaves de índice (veja `docs/receitas.md`).

## Por que DBOS (e o Postgres)

O DBOS guarda no Postgres o andamento de cada tarefa (workflow) e de cada etapa. Se o servidor cair no meio de um envio de e-mail ou de uma integração, a tarefa continua de onde parou quando ele voltar, e as etapas que falham são repetidas com espera crescente. O Postgres é **só** do DBOS: os dados do sistema ficam no immudb.

## Segurança que já vem pronta

| Proteção | Onde |
|---|---|
| Senhas com argon2id; mesmo tempo de resposta com ou sem conta | `packages/auth/src/contas.ts` |
| Sessão em cookie HttpOnly + SameSite=Strict (+ Secure com HTTPS); banco guarda só o hash do token | `packages/auth/src/sessoes.ts` |
| Limite de tentativas por IP e por e-mail | `packages/auth/src/limitador.ts` |
| Bloqueio de escrita vinda de outro site (Origin e Sec-Fetch-Site) | `apps/api/src/app.ts` |
| IP real atrás de proxy só de proxies confiáveis | `apps/api/src/rede.ts` |
| Cabeçalhos CSP, nosniff, frame DENY | `apps/api/src/index.ts` |
| Trocar senha, mudar perfil ou desativar derruba as sessões da pessoa | `apps/api/src/rotas/usuarios.ts` |
| Links de senha de uso único, com validade, e token fora do banco do DBOS | `packages/auth/src/contas.ts`, `apps/api/src/tarefas/email.ts` |
| Senha definida por outra pessoa obriga troca no primeiro acesso | `apps/api/src/app.ts` |
| Verificação em duas etapas: código de 6 dígitos por e-mail (10 minutos, 5 tentativas), dispositivo confiável por 30 dias até a senha mudar, exigida pela administração para a equipe ou para todos | `packages/auth/src/verificacao.ts`, `apps/api/src/rotas/auth.ts` |
| Troca de senha em Minha conta só por link no e-mail da própria pessoa | `apps/api/src/rotas/auth.ts` |
| Logo do cliente conferida pelo conteúdo do arquivo (não só pela extensão), até 1 MB | `apps/api/src/rotas/clientes.ts` |

## Marca do cliente

Cada cliente pode ter cor, título, frase e logo na tela de entrada. O endereço é `/acesso/<id do cliente>` (aparece em Clientes → Marca), e o navegador lembra o cliente nas próximas vezes. A logo fica no volume `arquivos`; o registro do cliente guarda só a extensão.

## Deploy

O CI publica a imagem no `ghcr.io`, e o workflow Deploy leva a versão ao servidor por SSH, sobe com `docker compose` e volta para a anterior se a nova não responder. Veja `docs/deploy.md`.

## Perfis

| Perfil | Pode |
|---|---|
| Administrador | Tudo, inclusive usuários, auditoria e segurança (verificação em duas etapas) |
| Gestor | Ver usuários; cadastrar, editar e arquivar clientes, inclusive a marca deles |
| Usuário | Ver clientes |

Mude em `packages/shared/src/perfis.ts`.
