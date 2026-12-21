# Visão

A Forja é o nosso "lovable": a pessoa entra, cria um projeto e descreve em uma conversa o sistema que quer. Uma IA desenha os dados e escreve o código com a nossa stack. A cada resposta que muda arquivos, a plataforma compila o projeto e sobe uma versão nova num contêiner próprio, com endereço próprio.

## Para quem

| Quem | O que faz aqui |
|---|---|
| Pessoa da equipe ou cliente com acesso | Cria projetos, conversa com a IA, abre o sistema gerado e testa |
| Administrador | Faz o mesmo e também vê os projetos de todo mundo, os usuários e a auditoria |

## Como funciona, em uma frase por passo

```mermaid
flowchart LR
  A[Criar projeto] --> B[Plataforma copia o Alicerce]
  B --> C[Compila e sobe o contêiner]
  C --> D[Pessoa pede na conversa]
  D --> E[IA altera o código]
  E --> F[Plataforma compila e sobe de novo]
  F --> G[Pessoa abre o endereço e testa]
  G --> D
```

## O que vem pronto em todo projeto gerado

Cada projeto nasce como uma cópia limpa do Alicerce, o boilerplate da Codenity. Já vêm login com verificação em duas etapas, perfis e permissões, usuários, auditoria, dados imutáveis (immudb), tarefas duráveis (DBOS) e o módulo Clientes de exemplo. A IA segue o `AGENTS.md` do projeto, como um desenvolvedor da equipe.

## Fora do escopo por enquanto

| Item | Situação |
|---|---|
| Versões do projeto (voltar para uma resposta anterior) | Fica para depois, veja [roadmap](roadmap.md) |
| Publicar o projeto gerado em produção | Fica para depois |
| A IA instalar pacotes novos | Bloqueado, veja [segurança](seguranca.md) |
| Plataforma no servidor (fora do computador local) | Fica para depois |
