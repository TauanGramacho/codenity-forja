# Receitas

Passo a passo para as tarefas mais comuns. Siga também as regras do `AGENTS.md`.

## 1. Criar um módulo novo (cadastro com tela)

Exemplo: "contratos", com número, cliente e valor.

**Validação** (`packages/shared/src/validacao.ts`):

```ts
export const contrato = z.object({
  numero: texto(40),
  cliente: z.uuid(),
  valor: z.number().nonnegative().max(1e12),
});
```

**Tipos** (`packages/shared/src/tipos.ts`):

```ts
export type Contrato = {
  id: string; numero: string; cliente: string; valor: number; arquivado: boolean;
  criadoEm: string; criadoPor: string; alteradoEm: string; alteradoPor: string;
};
```

**Permissões** (`packages/shared/src/perfis.ts`):

```ts
"contratos.ver": ["administrador", "gestor", "usuario"],
"contratos.editar": ["administrador", "gestor"],
```

**Rotas** (`apps/api/src/rotas/contratos.ts`): copie `clientes.ts`, troque o prefixo da chave (`app/contrato/`), os tipos, o esquema e as permissões. Depois acrescente `...rotasContratos` na lista `rotas` de `apps/api/src/app.ts`.

**Tela** (`apps/web/src/paginas/contratos.tsx`): copie `clientes.tsx`. Em `apps/web/src/main.tsx`, acrescente a rota em `rotas` e o item em `menu` com a permissão.

**Testes** (`apps/api/tests`): cubra quem pode e quem não pode, campo inválido, conflito de versão (409) e o histórico.

## 2. Chaves no immudb

Organize por prefixo, com o tipo no meio: `app/<tipo>/<id>`. Use `db.listar(prefixo)` para listas e `db.obter(chave)` para um item.

- `sistema/...` é do sistema (migrações, auditoria). `auth/...` é das contas e sessões. Não grave nesses prefixos fora dos pacotes correspondentes.
- Para relacionar registros, guarde o `id` (ex.: `cliente` no contrato) e busque com `db.obter`.
- Para listas grandes com filtro frequente, crie um índice: uma chave extra (ex.: `app/contrato-por-cliente/<cliente>/<id>`) gravada no mesmo `db.gravar` do registro.

## 3. Mudar dados que já existem (migração)

Quando um campo novo precisa de valor nos registros antigos, ou um dado precisa mudar de formato, crie um passo no fim da lista de `apps/api/src/migracoes.ts`. A versão 1 é a instalação; a primeira migração é a 2. Todo passo sabe se desfazer:

```ts
{
  versao: 2,
  nome: "Contratos ganham moeda",
  muda: "Cada contrato passa a ter moeda. Os existentes começam em BRL.",
  desfaz: "Os contratos deixam de mostrar a moeda. Ela fica guardada e volta ao refazer.",
  preserva: "Número, cliente e valor dos contratos.",
  aplicar: async db => (await db.listar<Contrato>("app/contrato/"))
    .map(r => ({ chave: r.chave, valor: { ...r.valor, moeda: r.valor.moedaGuardada ?? "BRL" }, tx: r.tx })),
  desfazer: async db => (await db.listar<Contrato>("app/contrato/"))
    .map(({ chave, valor: { moeda, ...resto }, tx }) => ({ chave, valor: { ...resto, moedaGuardada: moeda }, tx })),
},
```

As migrações **não** rodam sozinhas. Com o sistema no ar, aplique pela linha de comando, uma versão por vez:

| Comando | O que faz |
|---|---|
| `bun run migrar situacao` | Lista as versões e o que pode ser feito |
| `bun run migrar aplicar` | Sobe uma versão |
| `bun run migrar desfazer` | Volta uma versão |
| `bun run migrar refazer` | Aplica de novo a que foi desfeita |

No servidor: `cd /opt/forja/atual && docker compose exec app bun apps/api/src/migrar.ts aplicar`. Faça um backup antes.

Cada passo roda numa única transação e fica na auditoria. Se o passo não puder ser desfeito no estado atual (ex.: há registros que dependem dele), lance `MigracaoRecusada` com a mensagem do que a pessoa precisa fazer antes. Ao subir, o sistema avisa se há migrações pendentes e recusa um banco mais novo que o código. Nunca edite um passo já publicado.

## 4. Tarefa em segundo plano (DBOS)

Para algo que demora ou fala com serviço externo (integração, relatório, webhook), crie um workflow em `apps/api/src/tarefas`:

```ts
const fluxoIntegrar = DBOS.registerWorkflow(async (contratoId: string) => {
  const dados = await DBOS.runStep(() => buscarNoErp(contratoId), { name: "buscar", retriesAllowed: true, maxAttempts: 5 });
  await DBOS.runStep(() => gravarResultado(contratoId, dados), { name: "gravar" });
}, { name: "integrar-contrato" });

export const agendarIntegracao = (id: string) => DBOS.startWorkflow(fluxoIntegrar, { queueName: "integracoes" })(id);
```

Registre a fila em `apps/api/src/index.ts` depois do `DBOS.launch()`: `await DBOS.registerQueue("integracoes", { workerConcurrency: 2 })`.

Cada etapa concluída fica gravada. Se o servidor cair no meio, o DBOS continua da etapa seguinte quando ele voltar. Uma etapa deve ser segura para rodar mais de uma vez (idempotente), porque pode repetir se cair durante ela.

**Não** passe segredos como argumento nem devolva segredos de uma etapa: eles ficam gravados no Postgres do DBOS.

## 5. Mandar e-mail

```ts
await agendarEmail({ para: "pessoa@empresa.com", assunto: "Contrato aprovado", texto: "Seu contrato 123 foi aprovado.\n\n" + ctx.origem + "/contratos" });
```

Cada linha do texto vira um parágrafo, uma linha que é só um link vira botão, e uma linha com 6 dígitos vira um código em destaque.

A única exceção ao DBOS é o código de acesso da verificação em duas etapas: ele é enviado na hora (`ctx.correio`), porque a pessoa está esperando na tela e o código vence em 10 minutos.

## 6. Componente de tela novo (shadcn)

Dentro de `apps/web`:

```
bun x shadcn@4.24.1 add select --yes
```

Depois, nos arquivos criados em `src/components/ui`, troque `from "cn"` por `from "@/lib/utils"`, e remova do `package.json` qualquer pacote `cn` que o instalador acrescentar. Fixe a versão exata de pacotes novos.

## 7. Começar um sistema novo a partir deste modelo

1. Crie o repositório novo a partir deste (botão **Use this template** no GitHub, ou uma cópia).
2. Troque o nome do projeto do Docker (`name: forja` em `docker-compose.yml`) e o da imagem local (`forja-app`, em `docker-compose.yml`, `instalacao/deploy-docker.sh` e `.github/workflows/deploy.yml`), para não misturar com outro sistema no mesmo servidor.
3. Troque a pasta padrão do servidor (`/opt/forja` em `.github/workflows/deploy.yml` e `docs/deploy.md`), ou defina a variável `DEPLOY_DIR`.
4. Troque o nome do sistema (`SISTEMA_NOME` no `.env`) e, se quiser, as cores em `apps/web/src/styles.css`.
