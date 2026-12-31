# Supabase

Целевой проект crqtewmjmzkxikejvgny. Локальный CLI инициализирован без Docker. Проверен GET /auth/v1/settings с publishable key. Регистрация закрыта. Применён только параметр auth.enable_signup=false. Публичный API подтвердил disable_signup=true.

CLI привязан к crqtewmjmzkxikejvgny. До теста в public таблиц не было. Первая миграция создала todos с RLS и одной записью для чтения. Через клиент src/cloud.ts с публичным ключом получен ожидаемый заголовок. Вторая миграция удалила таблицу после проверки её содержимого. Отсутствие public.todos подтверждено запросом к каталогу PostgreSQL.

Для медиатеки запланированы tracks с UUID, track_external_ids, track_sources, playlists и playlist_tracks. Для личных данных нужны owner_id, проверка auth.uid() и запрет доступа к чужим дочерним строкам. На первом этапе изоляцию проверить двумя пользователями и анонимным клиентом. Два совпадающих ISRC не доказывают идентичность версий.
