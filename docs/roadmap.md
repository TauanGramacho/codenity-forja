# Roadmap

```mermaid
flowchart LR
  A[Agora: local, um Docker] --> B[Versões do projeto]
  B --> C[Plataforma no servidor]
  C --> D[Publicar projetos em produção]
  A --> E[Dependências com aprovação]
```

## Próximos passos

| Ordem | Item | Ideia | Pontos de atenção |
|---|---|---|---|
| 1 | **Versões do projeto** | Cada resposta da IA vira um commit no `git` do projeto (ele já existe). A tela mostra a lista e permite voltar para uma versão e reconstruir | Voltar o código não volta os dados do immudb do projeto; deixar isso claro na tela |
| 2 | Ver o código | Árvore de arquivos e diff de cada resposta na própria tela | Só leitura no começo |
| 3 | Plataforma no servidor | Imagem da plataforma com o OpenCode, acesso ao Docker e um proxy (Caddy ou Traefik) com subdomínio e HTTPS para cada projeto | Docker sem root ou uma VM leve por projeto; compilação sem rede; cotas por pessoa |
| 4 | Publicar em produção | Botão que gera a imagem do projeto e leva para o servidor do cliente, usando o deploy do Alicerce | Repositório próprio no GitHub para cada projeto entregue |
| 5 | Dependências com aprovação | A IA pede um pacote, a plataforma instala num contêiner isolado e atualiza o `bun.lock`, com aprovação de uma pessoa | Lista de pacotes permitidos e verificação de vulnerabilidades |
| 6 | Escolher o modelo por projeto | Lista de modelos liberados e custo por conversa | Limite de gasto por pessoa |
| 7 | Compartilhar projeto | Mais de uma pessoa no mesmo projeto | Conversa compartilhada e quem pode mandar mensagem |
| 8 | Limpeza | Apagar de vez imagens e volumes de projetos arquivados há muito tempo | Pedir confirmação; o immudb da plataforma continua com o histórico |

## Limitações conhecidas hoje

| Limitação | Motivo |
|---|---|
| Sem versões: não dá para desfazer uma resposta da IA pela tela | Fora do escopo desta primeira entrega |
| No máximo 99 projetos ligados ao mesmo tempo | Faixa de portas 4101–4199; ajustável em `PROJETOS_PORTAS` |
| A IA não instala pacotes | Segurança (veja [segurança](seguranca.md)) |
| Só roda localmente | A imagem Docker da plataforma ainda não tem o Docker nem o OpenCode configurados para o servidor |
| Uma conversa por projeto | Simplicidade; o OpenCode já suporta várias sessões |
