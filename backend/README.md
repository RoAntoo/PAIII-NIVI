# Backend Nivi

Java 21, Spring Boot 3.5.7 y Maven Wrapper. Ver el [estado vigente](../docs/ESTADO_ACTUAL.md).

## Ejecución

Desde backend/, ejecutar ./mvnw verify y ./mvnw spring-boot:run. En Windows usar mvnw.cmd con JAVA_HOME al JDK 21. El build puede aislarse con -Dnivi.build.directory=target-audit.

La API está disponible sin credenciales para los clientes con acceso al servidor. CORS permite únicamente los orígenes configurados y acepta `Content-Type`, `If-Match` y `X-Task-Operation-Id`. Las pruebas usan H2 en memoria.

### Azure App Service

Publicá el JAR de `target/` en App Service con Java 21 SE. Configurá `SPRING_PROFILES_ACTIVE=azure`, `DB_URL`, `DB_USERNAME` y `DB_PASSWORD` en las variables de entorno del App Service. Usá una URL JDBC de PostgreSQL con TLS y guardá la contraseña en Azure. El perfil crea las tablas e índices de una base nueva sin cargar datos. Configurá `CORS_ALLOWED_ORIGINS` con los orígenes de los clientes, incluido `https://localhost` para Android. [Configuración de Java en App Service](https://learn.microsoft.com/azure/app-service/configure-language-java) · [TLS en Azure Database for PostgreSQL](https://learn.microsoft.com/azure/postgresql/security/security-tls-how-to-connect)

Para habilitar los resultados de lugares dentro de NIVI, agregá `GOOGLE_PLACES_API_KEY` a las variables de entorno del App Service con una clave habilitada para **Places API (New)**. Sin esa variable, `/places/nearby` devuelve `503 PLACES_UNCONFIGURED` y la app ofrece buscar directamente en Google Maps. [Configuración de Google Places](../docs/pr04-lugares.md)

## API de proyectos y tareas

- GET y POST /projects
- GET, PUT y DELETE /projects/{projectId}
- GET /projects/recent-tasks
- GET y POST /projects/{projectId}/tasks
- GET y PUT /projects/{projectId}/tasks/{taskId}
- DELETE /projects/{projectId}/tasks/{taskId} (204; PR 01)

GET /projects acepta status, startDate, endDate y limit opcionales. limit admite valores de 1 a 100 y se aplica en SQL; sin él se conserva el listado completo. Se ordena por ID descendente. Las respuestas de proyecto agregan totalTasks y completedTasks a sus campos anteriores. El listado usa una proyección y agregados, sin cargar entidades ni colecciones de tareas. Home solicita limit=3 y la actividad reciente retorna hasta cuatro tareas.

DELETE devuelve 204 y elimina las tareas asociadas dentro de la misma transacción. Recursos inexistentes o tareas ajenas al proyecto devuelven 404. Datos inválidos (incluidas horas fraccionarias y textos de más de 255 caracteres) devuelven 400; duplicados y operaciones sobre tareas de proyectos cerrados, 409. Los errores conservan {error, message} y agregan code para distinguir validación, duplicados y reglas de negocio.

PUT admite cambios parciales y conserva los campos omitidos. En tareas, assignee omitido conserva la asignación y null explícito la elimina. PR 01 agrega edición de status/category: completar fija finishedAt, completar de nuevo lo conserva y reabrir lo elimina. No se permite borrar tareas de proyectos cerrados ni operar sobre tareas de otro proyecto. En proyectos, una descripción vacía permite borrar su contenido; null u omisión conserva el valor. La edición de proyectos no cambia estados.

POST y respuestas de tarea incorporan source (MANUAL/VOZ/OCR/QR), category (GENERAL/COMPRAS/SALUD/ESTUDIO/TRABAJO/OTRA) y clientRequestId (UUID opcional y único). Defaults para clientes/tareas antiguas: MANUAL/GENERAL. Repetir el UUID dentro del mismo proyecto devuelve la tarea actual (201), sin crear otra ni aplicar cambios del replay. Un UUID de otro proyecto devuelve 409. La consulta y el alta con clave se serializan mediante un bloqueo de fila del proyecto; no hay cola durable ni sincronización todavía. Ver [contrato PR 01 y migración](../docs/pr01-base.md).

## Datos y arquitectura

SERVER_PORT (8081), DB_URL (H2 de archivo local), DB_USERNAME, DB_PASSWORD, DDL_AUTO (update) y CORS_ALLOWED_ORIGINS son configurables. La consola H2 está deshabilitada. Antes de usar una base existente, respaldarla y revisar sus nulos obligatorios según REVISION_BACKEND.md.

El script H2 endurece columnas y normaliza el estado histórico COMPLETED a DONE. Conserva finishedAt y, cuando falta, usa createdAt si existe; no inventa una fecha si ambas son desconocidas. Las verificaciones se ejecutan con bases temporales, sin modificar la base persistente del usuario.

El núcleo no depende de Spring, JPA ni Jackson. Los adaptadores convierten entidades a objetos del dominio. La consulta individual de proyecto conserva sus tareas y los listados devuelven ProjectSummary con contadores. Las transacciones abarcan las operaciones HTTP y los adaptadores de persistencia. Las pruebas incluyen contrato HTTP, CORS, cascada, rollback, restricciones de esquema y consultas sin hidratación de entidades.

El SQL de arranque es específico de H2 y no reemplaza un sistema de migraciones versionadas. PR 01 agrega db/pr01-task-metadata.sql, repetible y aditivo, y un rollback manual en db/rollback/. Respaldar antes de actualizar: el rollback conserva tareas pero elimina los nuevos metadatos. No se cambió de motor de datos.
