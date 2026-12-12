# qdrant-code — локальный RAG-индекс с индексацией после сохранения файла

Адаптер поверх `@mhalder/qdrant-mcp-server@3.3.5`: сохраняет все имена MCP-инструментов апстрима, но держит индекс в локальном Qdrant машины клона и обновляет его файловым watcher'ом через асинхронную очередь с одним writer'ом. Репозиторий: `git@github.com:Dimon70007/qdrant-code.git`.

В `linux_to_mac` этот репозиторий подключён как подмодуль `skills/qdrant-code`. Изменения кода делаются **в подмодуле**, коммитируются здесь и pushes в `origin main` до установки: инсталлер делает `git fetch origin <SHA>`, поэтому не запушенный коммит недоступен.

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
| `configs/rag/qdrant-code.json` | `QDRANT_URL`, `EMBEDDING_BASE_URL`, `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS`, `RAG_DEBOUNCE_MS`, `RAG_MAX_QUEUE_MS` |
| `configs/rag/qdrant-code.sha` | коммит адаптера (40 hex), который должен быть установлен |

`FORK_SHA` — **не** `.env`-ключ и не параметр конфига: это pin ревизии. ИИ-агент обновляет `.sha` и pin в `docs/ai-agent-tooling.md` при каждом новом коммите адаптера. Секреты (`EMBEDLLM_MASTER_KEY`, `QDRANT_API_KEY`) остаются только в проектном `.env` и не логируются.

Значения по умолчанию для конфигурации:

| Поле | Значение |
|---|---|
| `QDRANT_URL` | `http://127.0.0.1:6333` |
| `EMBEDDING_BASE_URL` | `http://192.168.1.230:4010/v1` |
| `EMBEDDING_MODEL` | `qwen3-embedding:0.6b-fp16` |
| `EMBEDDING_DIMENSIONS` | `1024` |
| `RAG_DEBOUNCE_MS` | `400` |
| `RAG_MAX_QUEUE_MS` | `2500` |

Сам адаптер получает из MCP-окружения ещё `NODE_BIN` (подставляется инсталлером) и `EMBEDLLM_BASE_URL` (формируется из `EMBEDDING_BASE_URL`). Пустой или placeholder-параметр — именованная ошибка, подмены модели, размерности, коллекции или ревизии нет.

## Предпосылки

- Node **≥22**. Системный Node 18 не годится: `node -p 'process.versions.node'` должен показать 22+.
- `npm`, `jq`, `curl`, SSH-доступ к `git@github.com:Dimon70007/qdrant-code.git`.
- Локальный Qdrant, слушающий `127.0.0.1:6333`. Общий ключ и `.249` для индексации не нужны, но эндпоинт должен отвечать — клиентские инсталлеры делают preflight до записи конфига.
- `embedllm` на `192.168.1.230:4010` с ключом из проект `.env`.

## Установка и проверка

Все команды — из корня `linux_to_mac`:

```bash
# 1) Linux: Node ≥22 находится автоматически (which node → nvm) и сохраняется
#    как локальный git config rag-index.node (в .git/config, не в версионируемых файлах).
make rag-code-install

# 2) Проверка: pin, Node, каталог установки и HEAD адаптера
make rag-code-verify

# 3) Клиенты получают entry адаптера и конфигурацию
make rag-client-install              # Cursor
make rag-client-opencode-install     # OpenCode V2

# 4) Симметричная проверка на macOS — те же три веба
make rag-code-verify
```

`make rag-code-install`:

1. читает и проверяет `configs/rag/qdrant-code.sha` (ровно 40 hex);
2. ищет Node ≥22: сначала `command -v node`, затем nvm; найденный путь сохраняется в `git config --local rag-index.node` (только при `--install`, только на этой машине);
3. клонирует репозиторий в `~/.local/share/l2m-rag-mcp/qdrant-code` (переопределяется `L2M_RAG_CODE_DIR`);
4. `git fetch origin <SHA>` и `git checkout --detach <SHA>`;
5. `npm ci` — lifecycle-скрипт `prepare` собирает `build/index.js`;
6. проверяет, что entry появился.

На macOS используется тот же контракт, но Node ищется функцией `detect_node()` (nvm → `command -v node`), `rag-index.node` не требуется.

`make rag-code-uninstall` намеренно отказывается удалять каталог автоматически: удаление machine-local данных — решение оператора.

Если `make rag-code-verify` падает:

| Ошибка | Причина / действие |
|---|---|
| `rag-code: ERROR: no executable Node >=22 found` | `which node` указывает на старый Node; установить Node ≥22 (nvm) или задать `git config --local rag-index.node <path>` |
| `rag-code: ERROR: adapter not installed at …` | сначала `make rag-code-install` |
| `rag-code: ERROR: fork SHA mismatch` | `HEAD` расходится с `configs/rag/qdrant-code.sha` — переустановить или обновить pin после коммита адаптера |
| `ERROR: ... missing/empty in configs/rag/qdrant-code.json` | отсутствует обязательный параметр |
| preflight client-инсталлера | локальный Qdrant или embedllm недоступен; конфиг не записан |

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
