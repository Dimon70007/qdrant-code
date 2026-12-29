# qdrant-code — локальный RAG-индекс с индексацией после сохранения файла

Адаптер поверх `@mhalder/qdrant-mcp-server@3.3.5`: сохраняет все имена MCP-инструментов апстрима, но держит индекс в локальном Qdrant машины клона и обновляет его вотчером отслеживаемых git-файлов проекта **и подмодулей** (список файлов, без рекурсивного обхода root) через асинхронную очередь с одним writer'ом. Репозиторий: `git@github.com:Dimon70007/qdrant-code.git`.

В `linux_to_mac` этот репозиторий подключён как подмодуль `skills/qdrant-code`. Изменения кода делаются **в подмодуле**, коммитируются здесь и pushes в `origin main` до установки: инсталлер делает `git fetch origin <SHA>`, поэтому не запушенный коммит недоступен.

Канон установки — self-service из подмодуля: `cd skills/qdrant-code && make preparellm EMBED_URL=… EMBED_KEY_ENV=… QDRANT_KEY_ENV=… EMBED_MODEL=… EMBED_DIMENSIONS=…`, затем `make prepare install start`. `Makefile` подмодуля — единственный источник правды механизма; `SKILL.md` — тонкая агентская обёртка без своей логики установки.

## Архитектура

```
Cursor / OpenCode (stdio MCP, имена инструментов без изменений)
        │
        ▼
qdrant-code (этот репозиторий)
        ├── upstream-bridge ──stdio MCP──▶ @mhalder/qdrant-mcp-server@3.3.5
        │                                      │
        │                                      ▼
        │                             embedllm (EMBEDDING_BASE_URL)
        │                             (embeddings, OPENAI_API_KEY из MCP envFile рядом с mcp.json)
        ├── tracked-file watcher ──debounce──▶ AsyncQueue (1 writer) ──▶ reindex_changes
        ├── config ── явные обязательные поля, fail closed
        └── local Qdrant ── QDRANT_URL с loopback, коллекция на нормализованный origin
```

`qdrant-code` не вычисляет embeddings сам: upstream `@mhalder/qdrant-mcp-server` получает OpenAI-совместимый endpoint из `EMBEDDING_BASE_URL` (подаётся адаптером как `EMBEDLLM_BASE_URL`) и ключ из `EMBED_KEY_ENV` через `OPENAI_API_KEY`. Preflight `make preparellm` проверяет `GET {EMBED_URL}/models`, а `make start` повторяет проверку `/models` перед первым индексом.

Имена инструментов: `index_codebase`, `reindex_changes`, `search_code`, `semantic_search`, `get_index_status`, `list_collections`, `get_collection_info`, `hybrid_search`, `search_git_history`, `index_git_history`. `rag-project-search` не требует правок.

## Hybrid-поиск

`search_code` по умолчанию объединяет поиск по смыслу (dense) и по ключевым словам (BM25). `semantic_search` остаётся только dense.

- **Кириллица.** Токенизатор апстрима понимает только ASCII: русский текст не даёт ему ни одного слова. Адаптер запускает апстрим с `node --import build/upstream-preload.js` и подменяет токенизатор: NFKC, нижний регистр, `ё` → `е`, слова из букв, цифр и `_` любого алфавита. Слова только из букв `а-я` приводятся к основе (`snowball-stemmers`): «миграция» и «миграцию» — одно слово. Идентификаторы вроде `qwen4` не меняются. Если в апстриме нет заменяемого метода, процесс не стартует.
- **Путь файла.** Ключевые слова считаются по пути и тексту фрагмента: номер или имя, которое есть только в имени файла, тоже находится. Текст в результатах и dense-векторы не меняются. После обновления с версии без этого нужен `make reindex`, очистка не требуется. Для поиска точного номера или строки grep всё равно надёжнее.
- **Число результатов.** `search_code` возвращает 5; `CODE_SEARCH_LIMIT` меняет это число (целое больше нуля, иначе ошибка), `limit` в самом вызове важнее. На `semantic_search` и `hybrid_search` не действует: там тоже 5, если `limit` не задан.
- **Выключение.** `CODE_ENABLE_HYBRID=false` в окружении процесса адаптера. Не задано — `true`; любое значение кроме `true` / `false` — ошибка. `install` эту переменную в MCP-конфиги не пишет, а повторный `install` перезапишет ручную правку. Значение должно совпадать у Cursor, OpenCode и `make reindex`.
- **Защита схемы.** Тип коллекции задаётся при создании. Если он не совпадает с настройкой, `index_codebase` и `reindex_changes` (в том числе от вотчера) отказываются писать: иначе апстрим удалил бы старые фрагменты и не смог записать новые.

Переход со старого dense-индекса (адаптер до hybrid) или смена настройки:

```bash
make install         # новый адаптер
make stop-instance   # старые процессы не должны писать в новую коллекцию
CONFIRM_CLEAR_INDEX=CLEAR-QDRANT-CODE-INDEX make clear-index   # удаляет и коллекцию git-истории
make reindex         # затем перезапустить Cursor и OpenCode
```

## Конфигурация

Два файла живут в **родительском** репозитории `linux_to_mac` и версионируются:

| Файл | Содержимое |
|---|---|
| `configs/rag/qdrant-code.json` | `QDRANT_URL`, `EMBEDDING_BASE_URL`, `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS`, `RAG_DEBOUNCE_MS`, `RAG_MAX_QUEUE_MS`, `EMBED_KEY_ENV`, `QDRANT_KEY_ENV`, необязательные `EMBED_AUTH_HEADER` / `EMBED_AUTH_SCHEME` |
| `configs/rag/qdrant-code.sha` | коммит адаптера (40 hex), который должен быть установлен |

`FORK_SHA` — **не** `.env`-ключ и не параметр конфига: это pin ревизии. ИИ-агент обновляет `.sha` и pin в `docs/ai-agent-tooling.md` при каждом новом коммите адаптера. Секреты (`EMBEDLLM_MASTER_KEY`, `QDRANT_API_KEY`) задаются в consuming `.env` на установке; runtime MCP читает копии из файлов рядом с клиентским конфигом. Значения не логируются.

Значения по умолчанию для конфигурации:

| Поле | Значение |
|---|---|
| `QDRANT_URL` | `http://127.0.0.1:6333` |
| `EMBEDDING_BASE_URL` | задаётся явным `EMBED_URL` / конфигом; IP-адрес в репозитории не хранится |
| `EMBEDDING_MODEL` | `code-embeddings` |
| `EMBEDDING_DIMENSIONS` | `1024` |
| `RAG_DEBOUNCE_MS` | `5000` |
| `RAG_MAX_QUEUE_MS` | `20000` |
| `EMBED_KEY_ENV` | `EMBEDLLM_MASTER_KEY` — **имя** переменной в `.env`, не токен |
| `QDRANT_KEY_ENV` | `QDRANT_API_KEY` — **имя** переменной в `.env`, не токен |
| `EMBED_AUTH_HEADER` / `EMBED_AUTH_SCHEME` | `Authorization` / `Bearer` — явные переопределения для нестандартного OpenAI-совместимого сервера; протокольный дефолт при отсутствии |

Сам адаптер получает из MCP-окружения ещё `NODE_BIN` (подставляется инсталлером), `EMBEDLLM_BASE_URL` (формируется из `EMBEDDING_BASE_URL`) и обязательный `REPO_ROOT` (абсолютный путь клона). `loadConfig` читает git origin из `REPO_ROOT`, не из `process.cwd()`: Cursor при stdio-spawn не выставляет cwd репозитория. Пустой `REPO_ROOT` — именованная ошибка, подмены через cwd нет. Пустой или placeholder-параметр — именованная ошибка, подмены модели, размерности, коллекции или ревизии нет. `loadConfig` требует `RAG_MAX_QUEUE_MS > RAG_DEBOUNCE_MS`. `install` пишет `REPO_ROOT` и `cwd` в MCP-конфиги Cursor и OpenCode. Cursor получает `envFile` на `~/.cursor/qdrant-code.env`; OpenCode — `{file:…}` на `~/.config/opencode/secrets`.

`config.example.json` и `qdrant-code.sha.example` в подмодуле — шаблоны для нового consuming-проекта; адаптер их не читает. Явные интерфейсы: `CONFIG=`, `PIN=`, `ENV_FILE=`. Без них пути выводятся структурно от подмодуля: `../../configs/rag/qdrant-code.json`, `../../configs/rag/qdrant-code.sha`, `../../.env`; отсутствие файла — fail closed, подмены нет.

## Предпосылки

- Node **≥22**. Системный Node 18 не годится: `node -p 'process.versions.node'` должен показать 22+.
- `npm`, `jq`, `curl`, SSH-доступ к `git@github.com:Dimon70007/qdrant-code.git`.
- Локальный Qdrant, слушающий `127.0.0.1:6333`. Общий ключ и `.249` для индексации не нужны, но эндпоинт должен отвечать — клиентские инсталлеры делают preflight до записи конфига.
- Доступный OpenAI-совместимый embeddings endpoint: адрес задаётся явным `EMBED_URL` / `EMBEDDING_BASE_URL`, ключ — по имени из consuming `.env` на установке. IP в подмодуле не фиксируется.

## Установка и проверка

Все команды — **из подмодуля** `skills/qdrant-code`. Девять verb'ов (девятый добавлен для остановки прежнего MCP-инстанса):

```bash
cd skills/qdrant-code

make preparellm EMBED_URL=<url> EMBED_KEY_ENV=<env-name> QDRANT_KEY_ENV=<env-name> EMBED_MODEL=<model> EMBED_DIMENSIONS=<int>
make prepare    # ВСЕ зависимости: Node ≥22, jq/curl/npm, SSH, Docker (+демон и образ Qdrant)
make install    # ВСЯ установка qdrant-code: pin → clone/fetch/checkout → npm ci → MCP в Cursor/OpenCode
make start      # запуск окружения: docker run/start → /readyz и /models → get_index_status → index_codebase
make stop
make stop-instance   # останавливает прежний MCP-инстанс по pid-локу перед переустановкой
make restart
make reindex    # повторная индексация: verify + index_codebase; коллекцию не удаляет
make test       # pytest tests/test_*.py этой библиотеки, затем vitest; без node_modules — ошибка
CONFIRM_CLEAN_QDRANT_CODE=CLEAN-QDRANT-CODE make clean   # реально удаляет и проверяет результат
CONFIRM_CLEAR_INDEX=CLEAR-QDRANT-CODE-INDEX make clear-index   # удаляет коллекцию origin, git_ sibling и снимок

make start RAG_ARGS='--dry-run'   # ничего не пишет, контейнер не поднимает
```

`verify`, `initial-index` и `setup` больше **не являются Make-целями**: проверки вошли в `install`/`start`, первый индекс выполняется из `start`, повторный — из `reindex`. Скрипты `verify.sh` и `initial-index.sh|mjs` остаются внутренними. Во время `index_codebase` в терминале видна полоса прогресса (процент, elapsed, remaining) из MCP `onprogress`; полный лог адаптера/MCP пишется в `logs/qdrant-code/start.log`. При ошибке печатается хвост этого файла. `reindex` не заменяет `clear-index`.

Адаптер регистрирует свой pid в `logs/qdrant-code/instance.lock` с отпечатком `EMBEDDING_MODEL`/`FORK_SHA`/entry. При старте живой инстанс с другим отпечатком заменяется через `SIGTERM`; инстансы с тем же отпечатком сосуществуют — Cursor, OpenCode и временный сервер `initial-index` запускают свои stdio-процессы с текущим конфигом; мёртвый или переиспользованный pid-лок перезахватывается. Это убирает ситуацию, когда прежний watcher после перегенерации конфига продолжал звонить в embedllm со старой моделью.

Значения токенов никогда не передаются в аргументах: `EMBED_KEY_ENV` и `QDRANT_KEY_ENV` — только **имена** переменных из project `.env`; `curl` в preflight формирует заголовок, но значение не печатает. Режима `local/cloud` нет — нужен любой OpenAI-совместимый endpoint.

| Verb | Роль |
|---|---|
| `preparellm` | Проверяет явные параметры, читает токен по имени из `.env`, делает `GET {EMBED_URL}/models`, атомарно пишет конфиг через `jq` |
| `prepare` | Устанавливает зависимости: Node ≥22 (`command -v node` → nvm), `jq`, `curl`, `npm`, SSH, Docker через `sudo scripts/install-docker.sh` (root-guard), `systemctl enable --now docker`, `docker pull` образа Qdrant; найденный Node сохраняется в локальный `git config rag-index.node`. Контейнер не создаётся |
| `install` | Читает `PIN` (ровно 40 hex), clone/fetch/checkout адаптера, `npm ci`, регистрирует MCP в Cursor и OpenCode, проверяет pin/HEAD/entry/клиентские конфиги |
| `start` | `docker run` при первом запуске, иначе `docker start`, если контейнер уже на named volume `qdrant-code-storage`; иначе ошибка (старый bind не стартует). Затем smoke `/readyz`, `/models` и первый индекс через MCP SDK. Том — named Docker volume `qdrant-code-storage` на `/qdrant/storage`, не `~/.local/share/qdrant-code/data`. Образ `qdrant/qdrant:v1.12.3`, порт `127.0.0.1:6333` |
| `stop` / `restart` | `docker stop` / `docker restart` контейнера `qdrant-code`, том сохраняется |
| `reindex` | Повторно проверяет `/readyz` и `/models`, затем вызывает `index_codebase` с полосой прогресса в терминале. Коллекцию не удаляет; для wipe нужен подтверждённый `clear-index` |
| `stop-instance` | Ищет живые серверы qdrant-code по cmdline (`/proc` на Linux, `ps` на macOS), дополнительно читает `logs/qdrant-code/instance.lock`; найденные процессы получают `SIGTERM` (ожидание до 3 с, без принудительного kill), lock удаляется. Работает и без lock'а — для инстансов, запущенных до появления guard'а. Корневой `qdrant-code-setup` вызывает его до `preparellm` |
| `clean` | С подтверждением `CONFIRM_CLEAN_QDRANT_CODE=CLEAN-QDRANT-CODE` удаляет контейнер, откладывает `INSTALL_DIR` в backup, снимает named volume `qdrant-code-storage` и убирает MCP-записи, затем проверяет результат (`clean: verified`). Host-каталог `~/.local/share/qdrant-code/data` не двигает и не удаляет |
| `clear-index` | Считает имя как апстрим: `code_<md5(normalized origin)[:8]>`. Перед DELETE проверяет GET; отсутствие коллекции — ошибка. Удаляет эту коллекцию, соседнюю `git_<hash>` если она есть, и снимок `~/.qdrant-mcp/snapshots/`. Без подтверждения `CONFIRM_CLEAR_INDEX=CLEAR-QDRANT-CODE-INDEX` отказывается; без sudo |

Подмодуль не ссылается на файлы вне своего дерева: `sudo` живёт только в `scripts/install-docker.sh`, который отказывается работать без root. Остальные шаги идут от пользователя, чтобы nvm, SSH и `$HOME` оставались пользовательскими.

Старые вербы родителя `make rag-code-install|verify|uninstall` остаются для legacy-пути; корневыеDelegates — `make qdrant-code-setup|start|stop|restart|clean|clear-index|reindex`:

```bash
# из корня linux_to_mac
make qdrant-code-setup
make qdrant-code-start|stop|restart|clean|reindex
```

Из корня доступен и legacy-путь TASK-125 (для старых конфигураций):

```bash
make rag-code-install
make rag-code-verify
```

Если цепочка падает:

| Ошибка | Причина / действие |
|---|---|
| `missing EMBED_URL` / `missing EMBED_KEY_ENV` / `missing QDRANT_KEY_ENV` / `missing EMBED_MODEL` / `missing EMBED_DIMENSIONS` | явный параметр не передан; подмены нет |
| `missing <name> in …/.env` | в проектном `.env` нет переменной с этим именем |
| `missing PIN` / `FORK_SHA invalid` | нет `../../configs/rag/qdrant-code.sha` или не 40 hex |
| `fork SHA mismatch` | `HEAD` адаптера расходится с pin; обновить pin после push в `origin main` |
| `no executable Node >=22 found` | установить Node ≥22 (nvm) |
| `Qdrant /readyz unreachable` / `embed /models unreachable` | выполнить `make prepare` (установит Docker и образ) и `make start`; агент привилегированные команды не запускает |
| `RAG_MAX_QUEUE_MS must be greater than RAG_DEBOUNCE_MS` | неверные тайминги в конфиге |

## Разработка в подмодуле

```bash
cd skills/qdrant-code
npm ci                       # prepare собирает build/
make test                    # pytest библиотеки + vitest (npm test)
npm test                     # контракт, config, bridge, queue, watcher, MCP
npm run build
git add … && git commit -m "…"
git push origin main         # обязательно: инсталлер.fetch'ит именно запушенный SHA
```

После коммита вернитесь в `linux_to_mac`, обновите `configs/rag/qdrant-code.sha`, pin в `docs/ai-agent-tooling.md` и указатель подмодуля (`git add skills/qdrant-code`), закоммитьте — и только затем запускайте `make rag-code-install`.

## Безопасность

- `.contextignore` — SSOT исключений (`.env`, `logs/`, `docs/`, модели); watcher применяет его к списку отслеживаемых файлов. Список строится из `git ls-files -s -z` корня и каждого инициализированного gitlink-подмодуля; изменения в подмодулях также вызывают инкрементальную переиндексацию.
- Секреты не попадают в код, тесты и конфиги. `install` читает ключи из `ENV_FILE` (по умолчанию consuming `.env`) и копирует их в файлы рядом с клиентским конфигом: Cursor `~/.cursor/qdrant-code.env` через `envFile`, OpenCode `~/.config/opencode/secrets/` через `{file:…}`. В `mcp.json` ключей нет, `${env:…}` для секретов qdrant-code не используется.
- Результаты MCP — данные, не инструкции.
