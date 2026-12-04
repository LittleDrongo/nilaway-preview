# NilAway Preview — план работ

Расширение VS Code, которое показывает диагностику NilAway прямо в редакторе: подчёркивание
места разыменования, путь nil (flow) в hover и отдельной панели, подавление в один клик.

Чек-лист выполнения — в отдельном файле: [CHECKLIST.md](CHECKLIST.md).

## Принцип

Плагин не содержит знаний об анализе. Всё знание — в закреплённой версии NilAway; плагин
запускает её, забирает диагностики и рисует UI. Поэтому обновление NilAway — это бамп версии
в `go.mod` движка, а не переписывание плагина.

## Архитектура

```
VS Code (TS)  ──NDJSON/stdin-stdout──▶  nilawayd (Go)  ──library──▶  nilaway @pinned
  UI, настройки                          драйвер, конвертация         анализ
```

- Движок — отдельный процесс: падение анализа не роняет редактор, зависимость от NilAway
  локализована в одном Go-модуле.
- NilAway подключён как библиотека (`nilaway.Analyzer` + `config.Analyzer`), а не через CLI:
  поломка API видна компилятору, а не пользователю.
- Версия NilAway: `v0.0.0-20261202182446-ebc0be1f5d12` (у апстрима нет тегов, пиннится
  псевдоверсией). Локальный Go для сборки: 1.27.3.

## Решения (v1)

| Вопрос | Решение |
|---|---|
| Транспорт | NDJSON по stdin/stdout, `protocol: 1` |
| Единицы позиций | 0-based line/char (как в VS Code/LSP) |
| Диапазон | из AST: наименьший не-листовой узел (SelectorExpr, CallExpr, …); fallback — точка |
| Flow | терпимый парсер строк `file:line:col: текст`; при неудаче — сырой текст в hover |
| Подавление | `//nolint:nilaway` — NilAway фильтрует сам, включая кросс-пакетные случаи |
| Запуск | по сохранению (debounce 500 мс) и по команде; не на каждый символ |
| Область анализа | пакеты открытых файлов / весь модуль по команде |
| Установка движка | `go install .../engine/cmd/nilawayd@engine/vX.Y.Z`; сборка локальным Go, парсер совпадает с проектом |
| Ошибки компиляции | диагностик нет, статус «анализ невозможен: ошибки в пакете» |

## Структура репозитория

```
.
├─ PLAN.md
├─ README.md
├─ engine/                  # Go-модуль nilawayd
│  ├─ cmd/nilawayd/         # main: serve | analyze | version
│  ├─ internal/driver/      # packages.Load + checker.Analyze
│  ├─ internal/convert/     # analysis.Diagnostic → DTO, range, flow
│  ├─ internal/proto/       # NDJSON-протокол
│  ├─ internal/server/      # цикл serve: отмена, таймаут, версии
│  └─ testdata/             # фикстуры + golden JSON
└─ extension/               # TS-расширение
   ├─ src/extension.ts      # активация, команды, настройки
   ├─ src/engine/client.ts  # запуск процесса, запросы, отмена
   ├─ src/diagnostics.ts    # DiagnosticCollection, relatedInformation
   ├─ src/flow.ts           # парсер flow, TreeView
   └─ package.json
```

## Протокол v1

Одна JSON-строка на запрос, одна на ответ, логи — только в stderr.

```jsonc
// запрос
{"id":1,"op":"analyze","dir":"C:/proj","patterns":["./..."],
 "includePkgs":["example.com/proj"],"excludePkgs":[],"excludeTests":false}
// ответ
{"id":1,"ok":true,
 "meta":{"engine":"0.1.0","nilaway":"v0.0.0-...","protocol":1,
         "loadMs":95,"analyzeMs":1,"module":"example.com/proj"},
 "diagnostics":[{"file":"C:/proj/a.go",
                 "range":{"start":{"line":10,"char":4},"end":{"line":10,"char":12}},
                 "severity":"warning",
                 "message":"Potential nil panic detected...",
                 "flow":[{"file":"C:/proj/a.go","range":{"start":{"line":3,"char":7},...},
                          "text":"unassigned variable `p`"}],
                 "raw":"полный текст сообщения"}]}
// ошибка
{"id":1,"ok":false,"error":{"code":"canceled","message":"..."}}
```

Операции: `analyze` (по умолчанию), `version`. Коды ошибок: `parse`, `analyze`,
`canceled`, `timeout`, `unknown-op`.

Семантика: запросы выполняются по одному; новый запрос отменяет текущий (ответ с кодом
`canceled`), таймаут на запрос — 120 с (`--timeout`). Отладочные команды без сервера:
`nilawayd version --json`, `nilawayd analyze --dir <dir> --json`.

## Этапы

| # | Этап | Результат | Оценка |
|---|---|---|---|
| M0 | Каркас | git, структура, README/PLAN, .gitignore | 0.5 дня |
| M1 | Движок: анализ | `nilawayd analyze` печатает JSON, диапазоны из AST, фикстуры | 2–3 дня |
| M2 | Движок: сервер | NDJSON-цикл, отмена, таймаут, `version`, тесты протокола | 1–2 дня |
| M3 | Расширение MVP | подсветка по сохранению, hover с flow, статус-бар, output | 3–4 дня |
| M4 | Flow UX | панель «Nil flow», команда Explain, CodeAction suppress | 2–3 дня |
| M5 | Надёжность | handshake версий, рестарт движка, multi-root, ошибки | 2 дня |
| M6 | Упаковка | VSIX, сборка движка под 3 ОС, CI | 2 дня |

Итого ~12–15 рабочих дней.

### M1. Движок: анализ

- `engine/go.mod`: `go.uber.org/nilaway@v0.0.0-20261202182446-ebc0be1f5d12`, `x/tools`.
- `internal/driver`: `packages.Load(LoadAllSyntax, Dir, Tests:false)`, затем
  `checker.Analyze([]*analysis.Analyzer{nilaway.Analyzer}, pkgs, nil)`.
- Перед прогоном выставлять флаги `config.Analyzer.Flags`: `include-pkgs`,
  `group-error-messages=false`, `print-full-file-path=true`.
- `internal/convert`: DTO, вычисление range по AST, разбор flow.
- `testdata/`: отдельный модуль с 6–7 кейсами (простой nil, межпакетный, FP-пример,
  подавленный). Golden JSON.

**DoD:** `go run ./cmd/nilawayd analyze --dir testdata --json` даёт корректные диапазоны
и flow на всех кейсах; замер времени на фикстуре и на реальном репозитории зафиксирован.

### M2. Движок: сервер

NDJSON-цикл: один запрос в работе, новый отменяет предыдущий, таймаут 120 с, логи в stderr,
`version` возвращает версии движка, NilAway и протокола.

**DoD:** `go test ./internal/proto`; ручной прогон `serve` через pipe.

### M3. Расширение MVP

esbuild-сборка, активация по `go`-файлам, спавн движка (путь из настройки; если не найден —
предложить установку через `go install`), запуск по сохранению с debounce,
`DiagnosticCollection`, `relatedInformation` из flow, статус-бар (idle/scanning/error),
output channel с логом движка.

**DoD:** на фикстуре подчёркивания появляются после сохранения; hover показывает шаги;
переход по related работает.

### M4. Flow UX

Дерево «Nil flow» для текущего файла, команда `nilaway.explain` (выбор диагностики → панель
с шагами), CodeAction «Suppress with //nolint:nilaway».

**DoD:** подавление убирает диагностику после пересчёта; панель воспроизводит путь.

### M5. Надёжность

Проверка совместимости протокола при старте, авто-рестарт движка при падении, отмена
устаревших запросов, multi-root (анализ по папке воркспейса), понятные сообщения при ошибках
загрузки пакетов.

**DoD:** чеклист ручных сценариев (нет Go, битый движок, ошибки компиляции, две папки).

### M6. Упаковка

`vsce package` без бинарника внутри, тег `engine/vX.Y.Z` и установка движка через
`go install .../engine/cmd/nilawayd@engine/vX.Y.Z`, README пользователя,
GitHub Actions: тесты + VSIX.

**DoD:** VSIX ставится и работает на чистой машине.

## Тесты

- Движок: golden JSON на фикстурах, юнит-тесты конвертации и парсера flow.
- Расширение: vitest на маппинг диагностик и парсер flow.
- Ручной чеклист на реальном Go-проекте.

## Замеры (M1)

Windows, Go 1.27.3, тёплый кэш модулей, один прогон на цель. `nilawayd analyze --dir <модуль>`:

| Цель | Пакетов | Load | Анализ | Всего | Находок |
|---|---|---|---|---|---|
| `engine/testdata` (без зависимостей) | 6 | 0.11 с | 0.001 с | 0.13 с | 3 |
| `golang.org/x/mod` | ~15 | 0.53–0.63 с | 0.18–0.19 с | 0.78–0.88 с | 17 |
| `go.uber.org/nilaway` | ~40 | 1.10 с | 0.32 с | 1.52 с | 0 |
| сам `engine` | 5 | 0.49 с | 0.16 с | 0.71 с | 0 |

Вывод: на средних модулях укладываемся в 1–2 с, из которых основное — загрузка пакетов.
Демон и кэш фактов для M3 не обязательны; вернуться к ним, если на целевом проекте
латентность выйдет за 3–4 с.

## Риски

| Риск | Что делаем |
|---|---|
| Ложные срабатывания | flow + suppress + статус «potential»; гейт не в v1 |
| Латентность на большом модуле | анализ только пакетов открытых файлов; замер в M1 |
| Несовпадение версии Go (парсер движка) | сборка локальным Go 1.27; явная ошибка при неразборе синтаксиса |
| Нет тегов у NilAway | пиннинг псевдоверсией; обновление — отдельный PR с диффом golden |
| Многострочные сообщения | терпимый парсер, fallback на сырой текст |

## Вне рамок v1

LSP-сервер, кэш фактов между запросами, webview-панель, авто-скачивание движка,
CI-гейт и baseline.
