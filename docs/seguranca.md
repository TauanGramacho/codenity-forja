# Segurança

Regra principal: **o código gerado pela IA não é confiável.** Ele pode ter erro, pode ter sido induzido por um pedido mal-intencionado e pode tentar sair do próprio espaço. Por isso a IA e o projeto ficam em caixas separadas, e a plataforma nunca roda o código do projeto fora do contêiner.

```mermaid
flowchart TB
  subgraph Plataforma
    API[API] --> OC[OpenCode]
  end
  subgraph Pasta do projeto
    SRC[Código gerado]
  end
  subgraph Docker do projeto
    APP[app] --- DB[(immudb + postgres)]
  end
  OC -->|só editar arquivos| SRC
  API -->|compose build e up| APP
  SRC -->|vira imagem| APP
```

## O que a IA pode e não pode

O OpenCode sobe pela plataforma com a configuração dela, e a configuração de dentro do projeto é ignorada (`OPENCODE_DISABLE_PROJECT_CONFIG=1`).

| Ação | Permitida? | Por quê |
|---|---|---|
| Ler, procurar e editar arquivos da pasta do projeto | Sim | É o trabalho dela |
| Rodar comandos no terminal (`bash`) | Não | Rodaria código não confiável na máquina da plataforma |
| Sair da pasta do projeto | Não | Protege a plataforma e os outros projetos |
| Acessar a internet (`webfetch`, `websearch`) | Não | Evita vazamento e download de código de fora |
| Editar `opencode.json`, `.opencode/`, `.git/` e arquivos `.env` | Não | Não pode mudar as próprias regras nem ler segredos |
| Fazer perguntas, usar skills, LSP e formatadores | Não | Precisariam rodar programas ou baixar coisas |

Se a IA tenta uma ação bloqueada, a plataforma recusa na hora e avisa na conversa. Antes de cada compilação, a plataforma também apaga `opencode.json` e `.opencode/` que tenham aparecido no projeto.

O processo do OpenCode:

| Proteção | Como |
|---|---|
| Só escuta em `127.0.0.1`, numa porta sorteada | `opencode serve --hostname=127.0.0.1 --port=0` |
| Pede senha a cada chamada | Usuário e senha aleatória criados a cada vez que a plataforma sobe |
| Não recebe os segredos da plataforma | O ambiente é filtrado: só vão o caminho do sistema, proxy, certificados e as chaves de provedor (`*_API_KEY`, `AWS_*`, `AZURE_*`, `GOOGLE_*`). Senhas do immudb, do Postgres, do SMTP e do administrador ficam de fora |
| Pastas próprias de configuração e dados | `dados/opencode`, separada da pasta da pessoa que roda a plataforma |
| Cada projeto é um repositório `git` próprio | A IA não enxerga a pasta da plataforma acima dele |

## Isolamento do contêiner

| Proteção | Valor |
|---|---|
| CPU e memória do app | 1 CPU, 1 GB |
| CPU e memória de cada banco | 0,5 CPU, 512 MB |
| Limite de processos | 256 por contêiner |
| Capabilities do Linux no app | Todas retiradas (`cap_drop: ALL`) |
| Ganho de privilégio | Bloqueado (`no-new-privileges`) |
| Pastas do computador montadas | Nenhuma; só volumes do Docker |
| Bancos (immudb e postgres) | Rede `internal`, sem internet e sem porta para fora |
| Porta do app | Só em `127.0.0.1`, uma por projeto |
| Cookies | Cada projeto tem host próprio (`slug.localhost`), então não recebe o cookie da plataforma |
| Senhas do projeto | Geradas pela plataforma, guardadas em `dados/execucao/<slug>`, fora da pasta que a IA edita |

O app de cada projeto pode acessar a internet (rede `saida`) porque o sistema gerado manda e-mails e fala com integrações. Se não precisar, dá para tirar a rede `saida` em `montarCompose` (`apps/api/src/projetos/pastas.ts`).

## Dependências

A IA não pode instalar pacotes: não tem terminal e não pode rodar `bun install`. Se ela mudar o `package.json`, a compilação falha (`bun install --frozen-lockfile`), e o erro aparece no log. Isso é proposital: pacote novo é código de terceiros que roda na compilação. Veja no [roadmap](roadmap.md) como isso pode mudar.

## Cuidados que continuam valendo

| Ponto | Situação | O que fazer |
|---|---|---|
| A plataforma usa o Docker da máquina | Quem controla o Docker controla a máquina. A plataforma só roda `compose` com arquivos que ela mesma escreve | Rodar a plataforma numa máquina dedicada; no servidor, preferir Docker sem root ou uma VM por projeto |
| A compilação roda o `Dockerfile` do projeto | A IA está proibida de mexer nele pelas instruções, mas não por permissão de arquivo | No servidor, compilar com BuildKit sem rede ou num construtor isolado |
| Contas nos sistemas gerados | A plataforma cria o administrador de cada projeto com senha aleatória e mostra só para o dono (a ação fica na auditoria) | Trocar a senha ao entregar o sistema |
| Conversa com a IA | O texto vai para o provedor do modelo | Não colar senhas nem dados pessoais na conversa |
| Auditoria | Criar, arquivar, restaurar, conversar, parar, iniciar, reconstruir e ver acesso ficam registrados | Ver em Auditoria |
