# Развёртывание

## GitHub Pages

Корень репозитория — Project. Не инициализировать второй репозиторий уровнем выше. Удалённый репозиторий — veryDeepWell/Tounlist. До публикации проверить список файлов и целевой адрес.

Адрес сайта — https://verydeepwell.github.io/Tounlist/. Источник Pages — GitHub Actions. При каждом push в main запускаются тесты, сборка и публикация. Ручной запуск Run workflow также доступен для main. В Actions Variables заданы VITE_SUPABASE_URL и VITE_SUPABASE_PUBLISHABLE_KEY. При отсутствии этих параметров публикация останавливается. В Pages уходит только dist. Относительные пути рассчитаны на размещение в подкаталоге. [Vite](https://vite.dev/guide/static-deploy) · [deploy-pages](https://github.com/actions/deploy-pages).

## Supabase

CLI уже привязан к отдельному облачному проекту. Далее описана настройка с нуля. Docker не нужен. В Project пользователь выполняет `npx.cmd supabase login` в собственном терминале. После успешного входа выполнить `npx.cmd supabase link --project-ref crqtewmjmzkxikejvgny`. Не вводить секреты в чат.

Для изменений использовать `npx.cmd supabase migration new имя`. До отправки изучить `npx.cmd supabase db push --dry-run --remote`, изложить эффект и согласовать. После разрешения применять `npx.cmd supabase db push --yes --remote`. Изменения конфигурации и функций согласовывать отдельно. Не отправлять сгенерированный config.jsonc целиком без сверки с облаком. Перед включением авторизации с перенаправлением уточнить site_url и разрешённые редиректы по реальному адресу Pages.

После перезапуска Codex проверить, что плагин доступен и выбран правильный проект. Первый вызов MCP может открыть вход в браузере.
