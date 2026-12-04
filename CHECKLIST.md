# Чек-лист

Рабочий трекер по этапам [PLAN.md](PLAN.md). Пункт закрывается только когда есть тест или
ручная проверка — иначе галочка врёт.

## M0. Каркас

- [x] git init, ветка `main`
- [x] `.gitignore`, `README.md`, `PLAN.md`
- [ ] лицензия MIT и NOTICE для NilAway (перед M6)

## M1. Движок: анализ

- [ ] `engine/go.mod`: пин `nilaway v0.0.0-20261202182446-ebc0be1f5d12`, `x/tools`
- [ ] `cmd/nilawayd`: подкоманды `analyze`, `serve`, `version`
- [ ] `internal/driver`: `packages.Load(LoadAllSyntax)` + `checker.Analyze`
- [ ] флаги `config.Analyzer`: `include-pkgs`, `group-error-messages=false`, `print-full-file-path=true`
- [ ] `internal/convert`: DTO и range из AST (fallback — точка)
- [ ] `internal/convert`: парсер flow (шаги `file:line:col`) + fallback на сырой текст
- [ ] `testdata/`: модуль с 6–7 кейсами (простой nil, межпакетный, FP-пример, подавленный, поле структуры, интерфейс)
- [ ] golden JSON и `go test`
- [ ] замер latency: фикстура и реальный репозиторий, цифры записаны

## M2. Движок: сервер

- [ ] NDJSON-цикл: один запрос в работе, новый отменяет предыдущий
- [ ] таймаут 120 с, логи в stderr
- [ ] `version`: версии движка, NilAway, протокола
- [ ] `go test ./internal/proto`

## M3. Расширение MVP

- [ ] манифест `package.json`, сборка esbuild
- [ ] `client`: spawn, запрос/ответ, отмена, рестарт
- [ ] запуск по сохранению (debounce 500 мс) и по команде
- [ ] `DiagnosticCollection` и `relatedInformation`
- [ ] статус-бар и output channel
- [ ] настройки: путь к движку, `includePkgs`, запуск по сохранению
- [ ] проверка на фикстуре: подчёркивание, hover с flow, переход по related

## M4. Flow UX

- [ ] TreeView «Nil flow»
- [ ] команда `nilaway.explain`
- [ ] CodeAction «Suppress with //nilaway:ignore»
- [ ] фильтрация подавленных в движке

## M5. Надёжность

- [ ] handshake версии протокола при старте
- [ ] рестарт движка при падении
- [ ] отмена устаревших запросов
- [ ] multi-root: анализ по папке воркспейса
- [ ] понятные сообщения при ошибках загрузки пакетов
- [ ] ручной чек-лист сценариев пройден

## M6. Упаковка

- [ ] `vsce package`
- [ ] сборка движка под win32-x64 / darwin-arm64 / linux-x64
- [ ] README пользователя (установка, настройки, ограничения)
- [ ] CI: сборка + тесты + VSIX
- [ ] установка на чистой машине проверена
