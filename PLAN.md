# NilAway Preview — план работ

Расширение VS Code, которое показывает диагностику NilAway прямо в редакторе: подчёркивание
места разыменования, путь nil (flow) в hover и отдельной панели, подавление в один клик.

## Чек-лист

Отмечаю по мере выполнения; пункт считается закрытым, когда есть тест или ручная проверка.

### M0. Каркас
- [x] git init, ветка `main`
- [x] `.gitignore`, `README.md`, `PLAN.md`
- [ ] лицензия MIT и NOTICE для NilAway (перед M6)

### M1. Движок: анализ
- [ ] `engine/go.mod`: пин `nilaway v0.0.0-20261202182446-ebc0be1f5d12`, `x/tools`
- [ ] `cmd/nilawayd`: подкоманды `analyze`, `serve`, `version`
- [ ] `internal/driver`: `packages.Load(LoadAllSyntax)` + `checker.Analyze`
- [ ] флаги `config.Analyzer`: `include-pkgs`, `group-error-messages=false`, `print-full-file-path=true`
- [ ] `internal/convert`: DTO и range из AST (fallback — точка)
- [ ] `internal/convert`: парсер flow (шаги `file:line:col`) + fallback на сырой текст
- [ ] `testdata/`: модуль с 6–7 кейсами (простой nil, межпакетный, FP-пример, подавленный, поле структуры, интерфейс)
- [ ] golden JSON и `go test`
- [ ] замер latency: фикстура и реальный репозиторий, цифры записаны

### M2. Движок: сервер
- [ ] NDJSON-цикл: один запрос в работе, новый отменяет предыдущий
- [ ] таймаут 120 с, логи в stderr
- [ ] `version`: версии движка, NilAway, протокола
- [ ] `go test ./internal/proto`

### M3. Расширение MVP
- [ ] манифест `package.json`, сборка esbuild
- [ ] `client`: spawn, запрос/ответ, отмена, рестарт
- [ ] запуск по сохранению (debounce 500 мс) и по команде
- [ ] `DiagnosticCollection` и `relatedInformation`
- [ ] статус-бар и output channel
- [ ] настройки: путь к движку, `includePkgs`, запуск по сохранению
- [ ] проверка на фикстуре: подчёркивание, hover с flow, переход по related

### M4. Flow UX
- [ ] TreeView «Nil flow»
- [ ] команда `nilaway.explain`
- [ ] CodeAction «Suppress with //nilaway:ignore»
- [ ] фильтрация подавленных в движке

### M5. Надёжность
- [ ] handshake версии протокола при старте
- [ ] рестарт движка при падении
- [ ] отмена устаревших запросов
- [ ] multi-root: анализ по папке воркспейса
- [ ] понятные сообщения при ошибках загрузки пакетов
- [ ] ручной чек-лист сценариев пройден

### M6. Упаковка
- [ ] `vsce package`
- [ ] сборка движка под win32-x64 / darwin-arm64 / linux-x64
- [ ] README пользователя (установка, настройки, ограничения)
- [ ] CI: сборка + тесты + VSIX
- [ ] установка на чистой машине проверена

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
| Диапазон | из AST: наименьший узел, содержащий `Pos`; fallback — точка |
| Flow | терпимый парсер строк `file:line:col: текст`; при неудаче — сырой текст в hover |
| Подавление | комментарий `//nilaway:ignore` на строке; фильтрация в движке |
| Запуск | по сохранению (debounce 500 мс) и по команде; не на каждый символ |
| Область анализа | пакеты открытых файлов / весь модуль по команде |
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
│  └─ testdata/             # фикстуры + golden JSON
└─ extension/               # TS-расширение
   ├─ src/extension.ts      # активация, команды, настройки
   ├─ src/engine/client.ts  # запуск процесса, запросы, отмена
   ├─ src/diagnostics.ts    # DiagnosticCollection, relatedInformation
   ├─ src/flow.ts           # парсер flow, TreeView
   └─ package.json
```

## Протокол v1

```jsonc
// запрос
{"id":1,"op":"analyze","root":"C:/proj","dirs":["./pkg/foo"],"includePkgs":["example.com/proj"]}
// ответ
{"id":1,"ok":true,
 "meta":{"engine":"0.1.0","nilaway":"v0.0.0-...","durationMs":1234},
 "diagnostics":[{"file":"C:/proj/a.go",
                 "range":{"sl":10,"sc":4,"el":10,"ec":12},
                 "severity":"warning",
                 "message":"Potential nil panic detected...",
                 "flow":[{"file":"C:/proj/a.go","line":3,"col":7,"text":"unassigned variable `p`"}],
                 "raw":"полный текст сообщения"}]}
// ошибка
{"id":1,"ok":false,"error":{"code":"load","message":"..."}}
```

Служебные команды: `nilawayd version --json`, `nilawayd analyze --dir <dir> --json`
(отладка без расширения).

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

esbuild-сборка, активация по `go`-файлам, спавн движка (путь из настройки, иначе из `bin/`),
запуск по сохранению с debounce, `DiagnosticCollection`, `relatedInformation` из flow,
статус-бар (idle/scanning/error), output channel с логом движка.

**DoD:** на фикстуре подчёркивания появляются после сохранения; hover показывает шаги;
переход по related работает.

### M4. Flow UX

Дерево «Nil flow» для текущего файла, команда `nilaway.explain` (выбор диагностики → панель
с шагами), CodeAction «Suppress with //nilaway:ignore», фильтрация подавленных в движке.

**DoD:** подавление убирает диагностику после пересчёта; панель воспроизводит путь.

### M5. Надёжность

Проверка совместимости протокола при старте, авто-рестарт движка при падении, отмена
устаревших запросов, multi-root (анализ по папке воркспейса), понятные сообщения при ошибках
загрузки пакетов.

**DoD:** чеклист ручных сценариев (нет Go, битый движок, ошибки компиляции, две папки).

### M6. Упаковка

`vsce package`, скрипт сборки движка под win32-x64/darwin-arm64/linux-x64, README
пользователя, GitHub Actions: сборка + тесты + VSIX.

**DoD:** VSIX ставится и работает на чистой машине.

## Тесты

- Движок: golden JSON на фикстурах, юнит-тесты конвертации и парсера flow.
- Расширение: vitest на маппинг диагностик и парсер flow.
- Ручной чеклист на реальном Go-проекте.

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
