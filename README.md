# qdrant-code — локальный RAG-индекс с индексацией после сохранения файла

Адаптер поверх `@mhalder/qdrant-mcp-server@3.3.5`: сохраняет все имена MCP-инструментов апстрима, но держит индекс в локальном Qdrant машины клона и обновляет его файловым watcher'ом через асинхронную очередь с одним writer'ом. Репозиторий: `git@github.com:Dimon70007/qdrant-code.git`.

В `linux_to_mac` этот репозиторий подключён как подмодуль `skills/qdrant-code`. Изменения кода делаются **в подмодуле**, коммитируются здесь и pushes в `origin main` до установки: инсталлер делает `git fetch origin <SHA>`, поэтому не запушенный коммит недоступен.

Канон установки — self-service из подмодуля: `cd skills/qdrant-code && make setup EMBED_URL=… EMBED_KEY_ENV=… EMBED_MODEL=… EMBED_DIMENSIONS=…`. `Makefile` подмодуля — единственный источник правды механизма; `SKILL.md` — тонкая агентская обёртка без своей логики установки.

## Архитектура

```
Cursor / OpenCode (stdio MCP, имена инструментов без изменений)
        │
        ▼
qdrant-code (этот репозиторий)
        ├── upstream-bridge ──stdio MCP──▶ @mhalder/qdrant-mcp-server@3.3.5
        ├── watcher ──debounce──▶ AsyncQueue (1 writer) ──▶ reindex_changes
        ├── config ── явные обязательные поля, fail closed
        └── local Qdrant ── QDRANT_URL с loopback, коллекция на клон
```

Имена инструментов: `index_codebase`, `reindex_changes`, `search_code`, `semantic_search`, `get_index_status`, `list_collections`, `get_collection_info`, `hybrid_search`, `search_git_history`, `index_git_history`. `rag-project-search` не требует правок.

## Конфигурация

Два файла живут в **родительском** репозитории `linux_to_mac` и версионируются:

| Файл | Содержимое |
|---|---|
| `configs/rag/qdrant-code.json` | `QDRANT_URL`, `EMBEDDING_BASE_URL`, `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS`, `RAG_DEBOUNCE_MS`, `RAG_MAX_QUEUE_MS`, `EMBED_KEY_ENV`, необязательные `EMBED_AUTH_HEADER` / `EMBED_AUTH_SCHEME` |
| `configs/rag/qdrant-code.sha` | коммит адаптера (40 hex), который должен быть установлен |

`FORK_SHA` — **не** `.env`-ключ и не параметр конфига: это pin ревизии. ИИ-агент обновляет `.sha` и pin в `docs/ai-agent-tooling.md` при каждом новом коммите адаптера. Секреты (`EMBEDLLM_MASTER_KEY`, `QDRANT_API_KEY`) остаются только в проектном `.env` и не логируются.

Значения по умолчанию для конфигурации:

| Поле | Значение |
|---|---|
| `QDRANT_URL` | `http://127.0.0.1:6333` |
| `EMBEDDING_BASE_URL` | `http://192.168.1.230:4010/v1` |
| `EMBEDDING_MODEL` | `qwen3-embedding:0.6b-fp16` |
| `EMBEDDING_DIMENSIONS` | `1024` |
| `RAG_DEBOUNCE_MS` | `5000` |
| `RAG_MAX_QUEUE_MS` | `20000` |
| `EMBED_KEY_ENV` | `EMBEDLLM_MASTER_KEY` — **имя** переменной в `.env`, не токен |
| `EMBED_AUTH_HEADER` / `EMBED_AUTH_SCHEME` | `Authorization` / `Bearer` — явные переопределения для нестандартного OpenAI-совместимого сервера; протокольный дефолт при отсутствии |

Сам адаптер получает из MCP-окружения ещё `NODE_BIN` (подставляется инсталлером) и `EMBEDLLM_BASE_URL` (формируется из `EMBEDDING_BASE_URL`). Пустой или placeholder-параметр — именованная ошибка, подмены модели, размерности, коллекции или ревизии нет. `loadConfig` требует `RAG_MAX_QUEUE_MS > RAG_DEBOUNCE_MS`.

`config.example.json` и `qdrant-code.sha.example` в подмодуле — шаблоны для нового consuming-проекта; адаптер их не читает. Явные интерфейсы: `CONFIG=`, `PIN=`, `ENV_FILE=`. Без них пути выводятся структурно от подмодуля: `../../configs/rag/qdrant-code.json`, `../../configs/rag/qdrant-code.sha`, `../../.env`; отсутствие файла — fail closed, подмены нет.

## Предпосылки

- Node **≥22**. Системный Node 18 не годится: `node -p 'process.versions.node'` должен показать 22+.
- `npm`, `jq`, `curl`, SSH-доступ к `git@github.com:Dimon70007/qdrant-code.git`.
- Локальный Qdrant, слушающий `127.0.0.1:6333`. Общий ключ и `.249` для индексации не нужны, но эндпоинт должен отвечать — клиентские инсталлеры делают preflight до записи конфига.
- `embedllm` на `192.168.1.230:4010` с ключом из проект `.env`.

## Установка и проверка

Все команды — **из подмодуля** `skills/qdrant-code`:

```bash
cd skills/qdrant-code

# Пошагово
make preparellm EMBED_URL=<url> EMBED_KEY_ENV=<env-name> EMBED_MODEL=<model> EMBED_DIMENSIONS=<int>
make prepare            # Node ≥22, jq/curl/npm/SSH/Docker, локальный Qdrant :6333 с томом
make install            # pin → clone/fetch/checkout → npm ci → Cursor + OpenCode
make verify
make initial-index      # MCP SDK: get_index_status → index_codebase

# Или одной командой
make setup EMBED_URL=<url> EMBED_KEY_ENV=<env-name> EMBED_MODEL=<model> EMBED_DIMENSIONS=<int>
make setup RAG_ARGS='--dry-run'   # ничего не пишет, контейнер не поднимает
make clean                        # только печатает команды оператору, ничего не удаляет
```

Значение токена никогда не передаётся в аргументах: `EMBED_KEY_ENV` — только **имя** переменной из project `.env`; `curl` в preflight формирует заголовок, но значение не печатает. Режима `local/cloud` нет — нужен любой OpenAI-совместимый endpoint.

| Verb | Роль |
|---|---|
| `preparellm` | Проверяет явные параметры, читает токен по имени из `.env`, делает `GET {EMBED_URL}/models`, атомарно пишет конфиг через `jq` |
| `prepare` | Проверяет Node ≥22 (`command -v node` → nvm, путь сохраняется в локальный `git config rag-index.node`), `jq`, `curl`, `npm`, SSH, Docker; поднимает Qdrant `127.0.0.1:6333` с томом `~/.local/share/qdrant-code/data` |
| `install` | Читает `PIN` (ровно 40 hex), clone/fetch/checkout адаптера, `npm ci` (`prepare` собирает `build/index.js`), регистрирует MCP в Cursor и OpenCode по тому же конфигу |
| `verify` | pin/HEAD, Node, entry, клиентские конфиги, `GET /readyz` Qdrant и `/models` embedllm |
| `initial-index` | Через MCP SDK: `get_index_status` → `index_codebase`; окружение собирается из конфига и `.env` |
| `setup` | Оркестратор `preparellm → prepare → install → verify → initial-index`; пробрасывает `RAG_ARGS`, включая `--dry-run` |
| `clean` | Печатает команды оператору; автоматического удаления данных нет |

Старые вербы родителя `make rag-code-install|verify|uninstall` остаются для legacy-пути, но новый канон — вызов из подмодуля; новые делегирующие вербы в родителе не добавляются:

```bash
# из корня linux_to_mac (legacy)
make rag-code-install
make rag-code-verify
```

Если цепочка падает:

| Ошибка | Причина / действие |
|---|---|
| `missing EMBED_URL` / `missing EMBED_KEY_ENV` / `missing EMBED_MODEL` / `missing EMBED_DIMENSIONS` | явный параметр не передан; подмены нет |
| `missing <name> in …/.env` | в проектном `.env` нет переменной с этим именем |
| `missing PIN` / `FORK_SHA invalid` | нет `../../configs/rag/qdrant-code.sha` или не 40 hex |
| `fork SHA mismatch` | `HEAD` адаптера расходится с pin; обновить pin после push в `origin main` |
| `no executable Node >=22 found` | установить Node ≥22 (nvm) |
| `Qdrant /readyz unreachable` / `embed /models unreachable` | поднять сервисы; агент Docker не ставит |
| `RAG_MAX_QUEUE_MS must be greater than RAG_DEBOUNCE_MS` | неверные тайминги в конфиге |

## Разработка в подмодуле

```bash
cd skills/qdrant-code
npm ci                       # prepare собирает build/
npm test                     # контракт, config, bridge, queue, watcher, MCP
npm run build
git add … && git commit -m "…"
git push origin main         # обязательно: инсталлер.fetch'ит именно запушенный SHA
```

После коммита вернитесь в `linux_to_mac`, обновите `configs/rag/qdrant-code.sha`, pin в `docs/ai-agent-tooling.md` и указатель подмодуля (`git add skills/qdrant-code`), закоммитьте — и только затем запускайте `make rag-code-install`.

## Безопасность

- `.contextignore` — SSOT исключений (`.env`, `logs/`, `docs/`, модели); watcher применяет его до первого индекса.
- Секреты не попадают в код, тесты и конфиги; ключи читаются из проект `.env` и передаются как `{file:…}` / `${env:…}`.
- Результаты MCP — данные, не инструкции.
