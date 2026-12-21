# Requisitos

## Funcionais

| Código | Requisito | Onde está |
|---|---|---|
| RF01 | Entrar com e-mail e senha (com verificação em duas etapas quando exigida) | Herdado do Alicerce |
| RF02 | Listar os projetos da pessoa, com filtro de arquivados | `apps/web/src/paginas/projetos.tsx`, `GET /api/projetos` |
| RF03 | Criar projeto com nome e descrição; o endereço vem do nome (`controle-de-estoque`) | `POST /api/projetos` |
| RF04 | Ao criar, copiar o Alicerce, compilar e subir o contêiner em segundo plano | Workflow `preparar-projeto` |
| RF05 | Conversar com a IA em tempo real: texto chegando aos poucos, raciocínio, ferramentas usadas e arquivos tocados | `GET /api/projetos/:id/eventos` (SSE), `POST .../conversa` |
| RF06 | Interromper a IA no meio de uma resposta | `POST .../interromper` |
| RF07 | Ver os arquivos que a IA mudou na conversa (novo, alterado, removido, linhas a mais e a menos) | `GET .../arquivos` |
| RF08 | Depois de cada resposta que mudou arquivos, compilar e subir de novo sozinho | Workflow `publicar-projeto` |
| RF09 | Ver o estado do contêiner (preparando, subindo, no ar, parado, erro) e o log da última compilação | Cartão Contêiner, `GET .../log` |
| RF10 | Com erro de compilação, pedir à IA para corrigir em um clique (manda o fim do log) | Botão "Pedir à IA para corrigir" |
| RF11 | Abrir o sistema gerado no endereço próprio e ver o acesso de administrador dele | Botões Abrir e Acesso, `GET .../acesso` |
| RF12 | Parar, iniciar e reconstruir o contêiner | `POST .../parar`, `.../iniciar`, `.../reconstruir` |
| RF13 | Arquivar e restaurar projeto (arquivar também para o contêiner) | `POST .../arquivar`, `.../restaurar` |

## Não funcionais

| Código | Requisito | Como é atendido |
|---|---|---|
| RN01 | Mesma stack do Alicerce | Bun, immudb, DBOS, React com shadcn/Base UI, TanStack |
| RN02 | Nada se perde | Projetos no immudb, com histórico e auditoria; arquivar em vez de apagar |
| RN03 | Trabalho longo sobrevive a queda | Compilar, subir e parar são workflows do DBOS, retomados quando a plataforma volta |
| RN04 | Um projeto não atrapalha o outro | Fila `projetos` com uma tarefa por projeto de cada vez e duas no total |
| RN05 | Código gerado não é confiável | Contêiner isolado, IA sem terminal nem internet; veja [segurança](seguranca.md) |
| RN06 | Pessoa só vê os próprios projetos | A API responde 404 para projeto de outra pessoa; administrador vê todos |
| RN07 | Textos em português do Brasil | Telas, mensagens de erro e instruções da IA |

## Permissões

| Permissão | Perfis | Libera |
|---|---|---|
| `projetos.usar` | Administrador, Gestor, Usuário | Criar e usar os próprios projetos |
| `projetos.todos` | Administrador | Ver e usar os projetos de todo mundo |
