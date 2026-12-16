# Docker Compose

Docker Compose позволяет описать приложение из нескольких контейнеров в файле compose.yaml. Раздел services задаёт сервисы. Для каждого сервиса можно указать готовый образ через image или сборку через build. Сети описывают в networks, а именованные тома — в volumes.

Команда docker compose up -d создаёт и запускает сервисы в фоновом режиме. Команда docker compose ps показывает их состояние. Команда docker compose down останавливает и удаляет контейнеры и сеть проекта. По умолчанию именованные тома при этом сохраняются.

Источники — Docker Docs
https://docs.docker.com/compose/intro/compose-application-model/
https://docs.docker.com/reference/cli/docker/compose/down/
