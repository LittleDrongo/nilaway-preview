# Чек-лист

Рабочий трекер по этапам [PLAN.md](PLAN.md). Пункт закрывается только когда есть тест или
ручная проверка — иначе галочка врёт.

## M0. Каркас

- [x] git init, ветка `main`
- [x] `.gitignore`, `README.md`, `PLAN.md`
- [ ] лицензия MIT и NOTICE для NilAway (перед M6)

## M1. Движок: анализ

- [x] `engine/go.mod`: пин `nilaway v0.0.0-20261202182446-ebc0be1f5d12`, `x/tools`
- [x] `cmd/nilawayd`: подкоманды `analyze` и `version` (`serve` — в M2)
- [x] `internal/driver`: `packages.Load(LoadAllSyntax)` + `checker.Analyze`
- [x] флаги `config.Analyzer`: `include-pkgs`, `group-error-messages=false`, `print-full-file-path=true`, `pretty-print=false`
- [x] `internal/convert`: DTO и range из AST (наименьший не-листовой узел, fallback — точка)
- [x] `internal/convert`: парсер flow (шаги `file:line:col`) + fallback на сырой текст
- [x] `testdata/`: модуль с 7 кейсами (простой nil, межпакетный, структура, интерфейс, подавленный, чистый)
- [x] golden JSON и `go test`
- [x] замер latency: фикстура, `x/mod`, `nilaway`, сам движок; цифры в PLAN.md

## M2. Движок: сервер

- [x] NDJSON-цикл: один запрос в работе, новый отменяет предыдущий
- [x] таймаут 120 с, логи в stderr
- [x] `version`: версии движка, NilAway, протокола
- [x] `go test ./internal/server` (версия, анализ, parse-ошибка, отмена, таймаут, неизвестная операция)

## M3. Расширение MVP

- [x] манифест `package.json`, сборка через `tsc` (esbuild недоступен в песочнице)
- [x] `client`: spawn, запрос/ответ по `id`, таймаут, рестарт
- [x] запуск по сохранению (debounce 500 мс) и по команде
- [x] `DiagnosticCollection` и `relatedInformation`
- [x] статус-бар и output channel
- [x] настройки: путь к движку, `includePkgs`, запуск по сохранению, severity
- [x] установка движка через `go install` (поиск `go`, GOBIN/GOPATH, прогресс)
- [x] VSIX собирается (`nilaway-preview-0.1.0.vsix`)
- [ ] проверка в живом VS Code (docs/manual-test.md) — за пользователем

## M4. Flow UX

- [x] TreeView «Nil flow»
- [x] команда `nilaway.explain`
- [x] CodeAction «Suppress with //nolint:nilaway»
- [x] фильтрация подавленных — делает сам NilAway, подтверждено golden-тестом (`suppressed/`)

## M5. Надёжность

- [x] handshake версии протокола при старте
- [x] рестарт движка при падении (до 3 попыток с нарастающей паузой)
- [x] отмена устаревших запросов (сервер отменяет, клиент игнорирует `canceled`)
- [x] multi-root: анализ по папке воркспейса
- [x] понятные сообщения при ошибках загрузки пакетов
- [x] чек-лист сценариев написан: docs/manual-test.md
- [ ] сценарии прогнаны в VS Code

## M6. Упаковка

- [x] `vsce package` без бинарника внутри (`nilaway-preview-0.1.0.vsix`, 13 файлов)
- [x] тег `engine/v0.1.0` и проверка `go install ...engine/cmd/nilawayd@v0.1.0`
- [x] README пользователя (корневой и extension, по-английски)
- [x] CI: движок (`go vet`, `go test`) и расширение (`npm ci`, build, test, VSIX)
- [x] прогон CI зелёный (engine и extension, run 47389031604)
- [ ] установка VSIX в VS Code

## Публикация в Marketplace

- [x] README для страницы расширения (компактный, английский)
- [x] иконка `extension/icon.png` (256×256)
- [x] `repository`, `homepage`, `bugs` в манифесте
- [x] VSIX не хранится в репозитории (`.gitignore`)
- [x] publisher `Drongo` (существующий аккаунт)
- [x] ID `Drongo.nilaway-preview-plugin`, версия 0.4.1
- [ ] `npx vsce publish` (нужен PAT)

## По замечаниям

- [x] находки в зависимостях (`go/pkg/mod`) не показываются: фильтр по корню модуля,
      как `include-errors-in-files` в standalone-чекере (`skippedOutside` в мете)
- [x] движок 0.1.1, расширение 0.4.2
- [x] Ubuntu: снижена пиковая память — на старте только открытый пакет, один движок,
      `GOMEMLIMIT`, `go install -p 2`, CLI ставится после первого анализа (0.4.3)
