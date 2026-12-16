# Bind mounts и volumes

Bind mount подключает конкретный файл или каталог хоста к пути внутри контейнера. Путь на хосте выбирает пользователь. Для именованного тома (volume) место хранения выбирает Docker. Bind mount удобен для разработки, когда контейнеру нужен доступ к исходному коду на компьютере.

По умолчанию процесс в контейнере может менять файлы хоста через bind mount. Чтобы открыть каталог только для чтения, добавьте readonly. Например, параметр --mount type=bind,src=/srv/docs,dst=/docs,readonly даёт доступ к /srv/docs по пути /docs без права записи.

Источник — Docker Docs, Bind mounts
https://docs.docker.com/engine/storage/bind-mounts/
