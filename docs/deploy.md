# Deploy

O sistema roda em três contêineres (`docker-compose.yml`): a aplicação, o immudb e o Postgres do DBOS. Só a aplicação recebe conexões, e apenas em `127.0.0.1`. O nginx (ou Caddy) e o certificado ficam fora do Docker e são configurados uma vez, à mão.

Quando a `main` passa no CI (checagem, testes, build e imagem publicada no `ghcr.io`), o GitHub Actions (`.github/workflows/deploy.yml`) leva a versão ao servidor por SSH e roda `instalacao/deploy-docker.sh`. Se a versão nova não responder, o servidor volta sozinho para a anterior. Também dá para rodar o deploy na mão em **Actions → Deploy → Run workflow**, escolhendo a `main`.

## No servidor, uma vez

1. Instale o Docker com o plugin compose e dê ao usuário do deploy acesso ao Docker (grupo `docker`).
2. Crie a pasta e o arquivo de configuração a partir do `.env.example`:

   ```
   sudo mkdir -p /opt/forja
   sudo chown usuario-do-deploy /opt/forja
   nano /opt/forja/.env
   chmod 600 /opt/forja/.env
   ```

   Preencha pelo menos:

   ```
   SISTEMA_NOME=Nome do sistema
   ORIGEM=https://endereco.do.sistema
   ADMIN_EMAIL=...
   ADMIN_SENHA=...
   IMMUDB_PASSWORD=...
   POSTGRES_SENHA=...
   SMTP_HOST=...
   ```

   - `ADMIN_SENHA` precisa de 12 caracteres ou mais. Só serve no primeiro deploy, para criar o administrador; depois, apague as linhas `ADMIN_EMAIL` e `ADMIN_SENHA`.
   - `IMMUDB_PASSWORD` e `POSTGRES_SENHA`: senhas fortes, geradas com `openssl rand -base64 32`.
   - Preencha o resto do SMTP também. Sem e-mail, não há convite, link de senha nem verificação em duas etapas.
   - Escreva os comentários em linhas separadas, nunca depois do valor.

3. Se a porta 3200 ou a rede `172.31.31.0/24` já estiverem em uso por outro projeto, acrescente ao arquivo `PORTA_PUBLICA=3201`, `APP_REDE=172.31.32.0/24` e `APP_GATEWAY=172.31.32.1`, por exemplo.
4. Configure o nginx com o certificado apontando para o contêiner:

   ```nginx
   server {
     listen 443 ssl;
     server_name endereco.do.sistema;
     ssl_certificate /etc/letsencrypt/live/endereco.do.sistema/fullchain.pem;
     ssl_certificate_key /etc/letsencrypt/live/endereco.do.sistema/privkey.pem;
     client_max_body_size 2m;
     location / {
       proxy_pass http://127.0.0.1:3200;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $remote_addr;
       proxy_set_header X-Forwarded-Proto https;
     }
   }
   ```

   Atrás do Cloudflare, use o IP real do visitante (`CF-Connecting-IP`) só quando o pedido vier dos IPs do Cloudflare; senão, o limite de tentativas vale para todos juntos.

## No GitHub, uma vez

Em **Settings → Secrets and variables → Actions**, cadastre:

| Nome | Tipo | Valor |
|---|---|---|
| `DEPLOY_HOST` | Secret | Endereço do servidor |
| `DEPLOY_USER` | Secret | Usuário do deploy |
| `DEPLOY_SSH_KEY` | Secret | Chave privada SSH desse usuário, criada só para o deploy |
| `DEPLOY_KNOWN_HOSTS` | Secret | Saída de `ssh-keyscan -p PORTA SERVIDOR`, conferida antes de colar |
| `DEPLOY_PORT` | Variable | Porta SSH, se não for 22 |
| `DEPLOY_DIR` | Variable | Pasta no servidor, se não for `/opt/forja` |

Sem esses segredos, o deploy não roda e só avisa no Actions.

## Depois do primeiro deploy

Uma instalação nova começa na versão 1 dos dados. Se houver migrações, aplique uma por vez até aparecer `Pode aplicar: não`:

```
cd /opt/forja/atual && docker compose exec app bun apps/api/src/migrar.ts aplicar
```

## No dia a dia

- A imagem é construída no GitHub Actions e publicada em `ghcr.io/<organização>/<repositório>`, com a versão e `latest`. O servidor baixa a imagem com um acesso temporário do próprio deploy, sem guardar senha nenhuma. O servidor não compila nada, então um VPS de 1 GB de memória é suficiente.
- Cada versão fica em `/opt/forja/releases/<versão>`, e `atual` aponta para a que está no ar. Ficam as 3 últimas, com as imagens correspondentes.
- Os dados ficam nos volumes `forja_immudb` (dados do sistema), `forja_arquivos` (logos dos clientes) e `forja_postgres` (andamento das tarefas), e são preservados entre as versões.
- Registro do sistema: `cd /opt/forja/atual && docker compose logs -f app`.
- Migrações: `cd /opt/forja/atual && docker compose exec app bun apps/api/src/migrar.ts situacao`, e também `aplicar`, `desfazer` e `refazer`. Faça um backup antes.

## Backup

Os dados do sistema ficam nos volumes `immudb` e `arquivos`; o volume `postgres` só tem o andamento das tarefas. Para uma cópia consistente, pare a aplicação e o immudb por alguns segundos:

```
cd /opt/forja/atual && docker compose stop app immudb
docker run --rm -v forja_immudb:/immudb:ro -v forja_arquivos:/arquivos:ro -v /var/backups/forja:/destino debian:bookworm-slim \
  tar -czf /destino/forja-$(date +%Y%m%d-%H%M).tar.gz /immudb /arquivos
docker compose start immudb app
```

Agende com cron e copie os arquivos para fora do servidor (ex.: S3). Eles contêm dados de clientes: guarde em local restrito.

## Testar no seu computador

Com Docker instalado: copie `.env.example` para `.env`, preencha (com `IMMUDB_PASSWORD` e `POSTGRES_SENHA`) e rode `docker compose up -d --build`. O sistema abre em http://127.0.0.1:3200.
