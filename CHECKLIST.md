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

- [ ] манифест `package.json`, сборка esbuild
- [ ] `client`: spawn, запрос/ответ, отмена, рестарт
- [ ] запуск по сохранению (debounce 500 мс) и по команде
- [ ] `DiagnosticCollection` и `relatedInformation`
- [ ] статус-бар и output channel
- [ ] настройки: путь к движку, `includePkgs`, запуск по сохранению
- [ ] установка движка через `go install` (поиск `go`, GOBIN/GOPATH, прогресс)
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

- [ ] `vsce package` без бинарника внутри
- [ ] тег `engine/vX.Y.Z` и проверка `go install ...engine/cmd/nilawayd@engine/vX.Y.Z`
- [ ] README пользователя (установка, настройки, ограничения)
- [ ] CI: сборка + тесты + VSIX
- [ ] установка на чистой машине проверена
