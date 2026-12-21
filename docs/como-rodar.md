# Como rodar

Hoje a plataforma roda no computador de quem desenvolve. Cada projeto criado sobe no Docker da mesma máquina.

## O que precisa estar instalado

| Item | Versão | Para quê |
|---|---|---|
| Bun | 1.4.5 | Rodar a plataforma |
| Docker Desktop (ou Docker Engine com compose) | Atual | immudb e Postgres da plataforma, e os projetos |
| Git | Atual | Copiar o modelo e isolar cada projeto |
| Alicerce na pasta vizinha (`../codenity-boilerplate`), com a branch `develop` | | Modelo copiado em cada projeto novo |
| Acesso à internet | | Modelo de IA e imagens base do Docker |

O OpenCode vem junto nas dependências (`opencode-ai`). O immudb e o Postgres sobem no Docker pelo `docker-compose.dev.yml`; não precisa instalar.

## Passo a passo

1. Deixe a Forja (`codenity-builder`) e o Alicerce (`codenity-boilerplate`) lado a lado na mesma pasta e instale as dependências:

   ```
   cd codenity-builder
   bun install
   ```

2. Copie o modelo usado em cada projeto novo (a `develop` do Alicerce vizinho vai para `dados/modelo`):

   ```
   bun run preparar
   ```

   Para pegar a versão mais nova do Alicerce depois: `bun run preparar --atualizar`. Só entra o que tem commit na branch. Para usar outra pasta, outro repositório ou outra branch, preencha `MODELO_REPO` e `MODELO_RAMO` no `.env`.

3. Copie `.env.example` para `.env` e preencha:

   | Variável | Valor para desenvolvimento |
   |---|---|
   | `IMMUDB_PASSWORD` | Uma senha sua |
   | `POSTGRES_SENHA` | Outra senha sua |
   | `IMMUDB_URL` | `http://127.0.0.1:8090` |
   | `IMMUDB_EXE` | Vazio |
   | `DBOS_SYSTEM_DATABASE_URL` | `postgres://codenity:<POSTGRES_SENHA>@127.0.0.1:5433/codenity_dbos` |
   | `ADMIN_EMAIL` e `ADMIN_SENHA` | O administrador da plataforma |

4. Abra o Docker Desktop e suba o immudb e o Postgres:

   ```
   bun run servicos
   ```

5. Suba a API e a tela, cada uma num terminal:

   ```
   bun run dev
   bun run web
   ```

6. Abra http://127.0.0.1:5173, entre com o administrador do `.env` e vá em **Projetos**.

Para desligar o immudb e o Postgres: `bun run servicos:parar` (os dados ficam nos volumes). Se as portas 8090 ou 5433 já estiverem em uso, troque com `IMMUDB_PORTA_DEV` e `POSTGRES_PORTA_DEV` no `.env`.

Quem preferir o immudb e o Postgres instalados na máquina pode usar `IMMUDB_EXE` e o próprio Postgres, como no Alicerce.

Na primeira compilação o Docker baixa as imagens base (`oven/bun`, `codenotary/immudb`, `postgres`). Isso leva alguns minutos; as próximas são bem mais rápidas.

## Variáveis da plataforma

Além das variáveis do Alicerce (`IMMUDB_EXE`, `DBOS_SYSTEM_DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_SENHA` etc.):

| Variável | Padrão | O que é |
|---|---|---|
| `IA_MODELO` | `opencode/big-pickle` | Modelo no formato `provedor/modelo`. Os gratuitos do OpenCode Zen funcionam sem chave |
| `OPENCODE_API_KEY` | vazio | Chave do OpenCode Zen, para modelos pagos de lá. Outro provedor usa a chave dele (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`) |
| `OPENCODE_BIN` | vazio | Caminho do executável do OpenCode; vazio usa o do pacote |
| `MODELO_DIR` | `dados/modelo` | Pasta copiada em cada projeto novo |
| `MODELO_REPO` | `../codenity-boilerplate` | Pasta ou endereço Git de onde `bun run preparar` copia o modelo |
| `MODELO_RAMO` | `develop` | Branch do modelo |
| `PROJETOS_URL` | `http://{slug}.localhost:{porta}` | Endereço de cada projeto |
| `PROJETOS_PORTAS` | `4101-4199` | Faixa de portas dos projetos (um projeto por porta) |
| `DOCKER_EXE` | `docker` | Caminho do executável do Docker, se não estiver no PATH |

## Pastas criadas em `dados/`

| Pasta | Conteúdo | Pode apagar? |
|---|---|---|
| `dados/modelo` | Cópia do Alicerce | Sim, refaça com `bun run preparar` |
| `dados/projetos/<slug>` | Código de cada projeto | Não, é o trabalho da pessoa |
| `dados/execucao/<slug>` | `compose.yml` e senhas de cada projeto | Não, as senhas dos bancos dos projetos estão aqui |
| `dados/opencode` | Sessões e histórico das conversas | Não, as conversas ficam aqui |
| `dados/immudb` | Dados da plataforma | Não |

## Testes

```
bun run check
bun test
```

Os testes da plataforma usam um OpenCode e um Docker falsos (`apps/api/tests/falsos.ts`), então rodam sem IA e sem Docker. Os de ponta a ponta precisam de `IMMUDB_EXE` e `DBOS_SYSTEM_DATABASE_URL`, como no Alicerce.

## Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Aviso "O Docker não respondeu" ao subir | Docker Desktop fechado ou fora do PATH | Abra o Docker Desktop ou preencha `DOCKER_EXE` |
| `docker-credential-desktop: executable file not found` | A pasta do Docker não está no PATH | A plataforma acrescenta sozinha quando `DOCKER_EXE` é um caminho completo |
| Compilação falha em `bun install --frozen-lockfile` | A IA mexeu no `package.json` | Peça à IA para desfazer a mudança de dependências |
| Endereço `*.localhost` não abre | Navegador que não resolve `localhost` com subdomínio | Use Chrome, Edge ou Firefox atuais |
| "Modelo de projeto não encontrado" | O modelo não foi copiado | Rode `bun run preparar` |
| "Não foi possível copiar o modelo" | A pasta `../codenity-boilerplate` não existe ou não tem a branch `develop` | Confira a pasta ou ajuste `MODELO_REPO` e `MODELO_RAMO` |
