# MTG Deck Builder

Plataforma para catalogar coleções pessoais de Magic: The Gathering, identificar cartas por câmera e apoiar a construção de decks.

## Objetivos

- Manter coleções digitais vinculadas a perfis de usuário.
- Consultar dados de cartas e impressões na API pública da Scryfall.
- Reconhecer cartas por meio de captura contínua de vídeo.
- Construir e validar decks, inicialmente com foco em Commander.
- Evoluir para recomendações baseadas na coleção e em dados externos.

## Arquitetura inicial

Monorepo com npm workspaces. O backend principal é um monólito modular em NestJS; o reconhecimento visual é um serviço Python independente, com API e ciclo de execução próprios.

| Projeto | Tecnologia | Responsabilidade |
| --- | --- | --- |
| `apps/web` | Next.js, React, TypeScript e SCSS | Interface web e captura de câmera |
| `apps/api` | NestJS e TypeScript | API, usuários, coleções, decks e integrações |
| `services/card-recognition` | Python e FastAPI | Detecção e identificação de cartas |
| PostgreSQL | Banco relacional | Persistência |
| Redis | BullMQ e rate limiter distribuído | Filas de processamento e coordenação de requisições à Scryfall |

## Estrutura

```text
apps/
  api/                    # API NestJS
  web/                    # Aplicação Next.js
services/
  card-recognition/       # Serviço Python independente
packages/
  shared-types/           # Contratos compartilháveis
  mtg-domain/             # Tipos e regras do domínio MTG
docs/
  architecture/
  decisions/
infrastructure/
  docker/
```

## Pré-requisitos

- Node.js LTS e npm
- Python 3.11+
- Docker e Docker Compose

## Desenvolvimento

Instale as dependências JavaScript na raiz:

```bash
npm install
```

Configure as variáveis de ambiente e inicie a infraestrutura:

```bash
cp .env.example .env
docker compose up -d postgres redis
```

Gere o Prisma Client e aplique as migrations. Execute os comandos na raiz do repositório:

```bash
npm run db:generate --workspace=@mtg-deck-builder/api
npm run db:migrate --workspace=@mtg-deck-builder/api
```

Inicie a API:

```bash
npm run dev:api
```

O schema separa `Card` (identidade lógica da carta, identificada pelo `oracle_id` da Scryfall) de `CardPrinting` (uma impressão específica, identificada pelo `id` da Scryfall). A camada de coleção utiliza `User` e `CollectionItem`: cada item pertence a um usuário e referencia uma impressão específica, mantendo quantidade, estado de conservação e acabamento.

### Importação e sincronização de impressões

A importação por nome consulta a Scryfall, persiste a carta canônica e sua impressão principal e agenda a sincronização das demais impressões em uma fila BullMQ. A importação não espera a sincronização completa: o processamento ocorre em background por um worker NestJS.

A fila `scryfall-printings` utiliza Redis e está configurada com até cinco tentativas, backoff exponencial com atraso inicial de 2 segundos e retenção dos jobs que falharam para inspeção. Os jobs concluídos são removidos após 24 horas ou quando a fila ultrapassa o limite de 1.000 jobs retidos.

As chamadas à Scryfall passam por um rate limiter distribuído implementado com script Lua no Redis. O script usa o relógio do próprio Redis e reserva slots atomicamente, com intervalo configurado de 100 ms entre requisições, inclusive quando há múltiplos processos ou workers. O TTL da chave é calculado dinamicamente para permanecer válido até pelo menos 1 segundo após o último slot reservado, mantendo também um TTL mínimo de 2 segundos. Isso evita que a chave expire enquanto ainda há requisições aguardando seus horários reservados.

Se a sincronização de impressões terminar em estado `failed`, um usuário autenticado pode solicitar uma nova tentativa:

```bash
curl -X POST \
  http://localhost:3001/api/cards/CARD_ID/printings-sync/retry \
  -H "Authorization: Bearer TOKEN"
```

O endpoint retorna HTTP 202 quando a solicitação de retry é aceita. Ele só permite reprocessar jobs retidos em estado `failed`; jobs em outros estados retornam conflito. O retry manual reinicia o contador de tentativas e reaplica a política automática configurada para a fila.

### Decks

Cada deck pertence a um usuário e possui um formato. Os formatos aceitos atualmente são `COMMANDER`, `STANDARD`, `PIONEER`, `MODERN`, `LEGACY`, `VINTAGE`, `PAUPER`, `BRAWL`, `OATHBREAKER`, `HISTORIC`, `EXPLORER`, `TIMELESS` e `CUSTOM`.

Uma carta pode possuir um registro por seção do deck (`MAINBOARD`, `SIDEBOARD` ou `COMMANDER`). Adicionar novamente a mesma carta na mesma seção incrementa a quantidade; adicioná-la em outra seção cria um registro separado. As regras de legalidade, tamanho e composição específicas de cada formato ainda serão implementadas.

Para remover a impressão selecionada de um registro sem remover a carta do deck, envie explicitamente `null` em `printingId` no PATCH. O endpoint de estatísticas considera `MAINBOARD` e `COMMANDER` na curva de mana, identidade de cor e distribuição por tipo; `SIDEBOARD` é contado separadamente. A distribuição por tipo não é mutuamente exclusiva (por exemplo, uma criatura artefato entra nas duas categorias). Cartas importadas antes do armazenamento da identidade de cor podem apresentar dados incompletos até serem reimportadas pela Scryfall.

### Endpoints disponíveis

| Método | Endpoint | Descrição |
| --- | --- | --- |
| GET | `/api/health` | Verifica a saúde da API |
| GET | `/api/cards` | Lista cartas com paginação |
| GET | `/api/cards?search=dragon&page=1&limit=20` | Busca por nome ou linha de tipo |
| GET | `/api/cards/:id` | Consulta uma carta e suas impressões |
| POST | `/api/cards/import` | Busca uma carta pelo nome na Scryfall e importa sua impressão principal; agenda sincronização assíncrona das demais impressões |
| POST | `/api/cards/:id/printings-sync/retry` | Solicita retry de uma sincronização de impressões em estado `failed` (JWT) |
| POST | `/api/auth/register` | Cria uma conta e retorna um token JWT |
| POST | `/api/auth/login` | Autentica e retorna um token JWT |
| GET | `/api/auth/me` | Retorna o perfil associado ao token Bearer |
| GET | `/api/collection` | Lista itens com paginação e filtros `search`, `condition` e `finish` |
| GET | `/api/collection/stats` | Retorna estatísticas agregadas da coleção |
| POST | `/api/collection/items` | Adiciona uma impressão à coleção |
| PATCH | `/api/collection/items/:id` | Atualiza quantidade, condição ou acabamento |
| DELETE | `/api/collection/items/:id` | Remove um item da coleção |
| GET | `/api/decks` | Lista os decks do usuário autenticado |
| POST | `/api/decks` | Cria um deck (formato padrão: `COMMANDER`) |
| GET | `/api/decks/:id` | Consulta um deck e suas cartas |
| GET | `/api/decks/:id/stats` | Retorna contagem por seção, identidade de cor, curva de mana e distribuição por tipo |
| PATCH | `/api/decks/:id` | Atualiza nome, descrição ou formato |
| DELETE | `/api/decks/:id` | Remove um deck e suas associações de cartas |
| POST | `/api/decks/:deckId/cards` | Adiciona uma carta ao deck |
| PATCH | `/api/decks/:deckId/cards/:deckCardId` | Atualiza quantidade, seção ou impressão da carta |
| DELETE | `/api/decks/:deckId/cards/:deckCardId` | Remove uma carta do deck |

A listagem de cartas retorna `data` e metadados em `pagination`. A busca é feita somente nas cartas já persistidas no banco. Para importar uma carta da Scryfall, envie um JSON com o campo `name` para `POST /api/cards/import`, por exemplo `{ "name": "Sol Ring" }`. A operação salva ou atualiza a carta e a impressão retornada pela Scryfall, e agenda a sincronização das demais impressões em background.

Inicie o frontend:

```bash
npm run dev:web
```

O serviço Python possui ambiente e dependências próprios. Consulte [services/card-recognition/README.md](services/card-recognition/README.md).

## Serviços locais

| Serviço | URL |
| --- | --- |
| Web | http://localhost:3000 |
| API | http://localhost:3001/api |
| API docs | http://localhost:3001/api/docs |
| Recognition | http://localhost:8000 |
| Recognition docs | http://localhost:8000/docs |
| PostgreSQL | localhost:5432 |
| Redis | localhost:6379 |

### Autenticação

Configure `JWT_SECRET` no arquivo `.env` com um valor aleatório e secreto (pelo menos 32 caracteres). `JWT_EXPIRES_IN` define a validade do token e, por padrão, é `1h`.

Cadastro:

```bash
curl -X POST http://localhost:3001/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"player@example.com","password":"a-strong-password-123","displayName":"Player"}'
```

Login:

```bash
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"player@example.com","password":"a-strong-password-123"}'
```

Perfil autenticado (substitua `TOKEN` pelo `accessToken` retornado):

```bash
curl http://localhost:3001/api/auth/me \
  -H "Authorization: Bearer TOKEN"
```

Senhas são armazenadas com Argon2id. O endpoint `/api/auth/me` exige um JWT válido. Todos os endpoints `/api/collection` e `/api/decks` também exigem `Authorization: Bearer TOKEN`. O identificador do usuário é obtido exclusivamente do token; não envie `userId` no corpo da requisição. A listagem da coleção aceita `page`, `limit` (máximo 100), `search` (nome da carta), `condition` e `finish`. O endpoint `/api/collection/stats` retorna total de cartas físicas, registros únicos e agrupamentos por condição e acabamento.

## Testes

Na raiz do monorepo, os comandos da API são:

```bash
npm run build --workspace=@mtg-deck-builder/api
npm run test:unit --workspace=@mtg-deck-builder/api
npm run test:e2e --workspace=@mtg-deck-builder/api
```

Os testes E2E que exercitam filas e rate limiter precisam de Redis disponível. Os testes E2E de persistência também precisam de um banco de dados de teste configurado em `TEST_DATABASE_URL`; não aponte essa variável para o banco de desenvolvimento ou produção.

## Princípios de arquitetura

- Começar com um monólito modular para regras de negócio.
- Manter reconhecimento visual isolado no serviço Python.
- Usar contratos HTTP explícitos entre serviços.
- Não enviar cada frame de vídeo para uma fila: a captura será contínua, com amostragem e controle de frequência.
- Exigir confirmação do usuário antes de adicionar uma identificação à coleção.
- Tratar a Scryfall como fonte externa de dados, respeitando suas políticas de uso e limites.

## Status

A API possui persistência PostgreSQL/Prisma, autenticação JWT, operações de coleção e gerenciamento inicial de decks. A importação de cartas consulta a Scryfall e sincroniza suas impressões adicionais de forma assíncrona com BullMQ e Redis. Há retry automático e um endpoint autenticado para solicitar retry manual de jobs falhos. O rate limiter distribuído usa Redis/Lua com intervalo configurado de 100 ms; os testes de concorrência e de validade do TTL estão em andamento. O reconhecimento visual real e as regras completas de legalidade dos formatos serão implementados incrementalmente.
