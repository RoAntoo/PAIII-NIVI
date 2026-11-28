# NIVI

NIVI es una aplicación web y Android para organizar proyectos y tareas. Permite cargar tareas a mano, dictar varias de una vez o importarlas desde una foto o una plantilla QR. También permite programar recordatorios en el celular y seguir trabajando con las tareas de un proyecto aunque se corte la conexión.

## Qué podés hacer

| Función | Cómo se usa |
| --- | --- |
| **Proyectos y tareas** | Creá, editá y eliminá proyectos y tareas. Consultá el progreso y la actividad reciente desde Inicio. Cada tarea puede tener categoría, responsable, horas estimadas y estado pendiente, en curso o completada. |
| **Dictado en Android** | Dictá una tarea o una lista enumerada en español. Revisá los títulos antes de guardar. |
| **Fotos y QR en Android** | Extraé tareas de una lista fotografiada o elegí una imagen de la galería. También podés importar una plantilla con el lector QR. Revisá y seleccioná qué tareas guardar. |
| **Lugares cercanos en Android** | Activá **Sugerencias de lugares** para buscar ferreterías, laboratorios o farmacias según la tarea. Podés asociar un resultado a la tarea y abrirlo en Maps. La búsqueda requiere ubicación y un backend configurado con Google Places. |
| **Recordatorios en Android** | Elegí fecha y hora al crear o editar una tarea. La notificación local abre la tarea y se cancela al completarla o borrarla. |
| **Tareas sin conexión** | Activá el modo en **Ajustes** y abrí la lista del proyecto con conexión. Después podés crear, editar, completar o borrar sus tareas sin red. Los cambios se guardan en el dispositivo y se sincronizan cuando el servidor vuelve a estar disponible. Podés revisar los conflictos desde la app. |

NIVI abre directamente en **Inicio** sin pedir usuario ni contraseña. La app guarda las preferencias por dispositivo. Cualquier cliente con acceso al servidor puede consultar y modificar los proyectos y las tareas.

## Ejecutar en desarrollo

Usá **Node.js 24** y **JDK 21**. Los ejemplos son para PowerShell y parten de la raíz del repositorio. El proyecto incluye el Maven Wrapper.

### 1. Iniciar el backend

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21' # Ajustá la ruta a tu instalación.
$env:CORS_ALLOWED_ORIGINS = 'http://localhost:4200,http://127.0.0.1:4200,https://localhost'
Set-Location backend
.\mvnw.cmd spring-boot:run
```

El backend escucha en el puerto `8081` por defecto y usa H2 de archivo. Los archivos `.env.example` son referencias para configurar el entorno del proceso. Para probar lugares, definí también `GOOGLE_PLACES_API_KEY` en el backend. [Configuración de Google Places](docs/pr04-lugares.md)

### 2. Abrir la versión web

En otra terminal, desde la raíz del repositorio, instalá las dependencias e iniciá Angular.

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend start
```

Abrí `http://localhost:4200`. La web usa por defecto el backend de Azure, tanto en desarrollo como en producción. Para publicar la web, serví `frontend/dist/frontend-tareas-proyectos/browser/` con fallback a `index.html`. Podés definir otra URL con `window.NIVI_CONFIG.apiUrl` en el `runtime-config.js` publicado. Si el frontend y la API están en orígenes distintos, agregá el origen del frontend a `CORS_ALLOWED_ORIGINS`. Guardá la clave de Google Places en el backend.

## Generar el APK y probarlo en un celular

Instalá Android SDK Platform 36, Build Tools y Platform Tools. El APK funciona desde **Android 7 (API 24)**. El APK se conecta por HTTPS al backend de Azure. El origen de Capacitor es `https://localhost`.

Ejecutá el build desde la raíz después de instalar las dependencias del frontend.

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
npm.cmd --prefix frontend run android:build
```

Copiá `frontend/android/app/build/outputs/apk/debug/app-debug.apk` al celular, instalalo y abrí NIVI. Android puede pedir permiso para instalar desde la app con la que abriste el archivo. La URL de Azure queda incorporada al APK. Para pruebas locales, podés definir `NIVI_API_URL` explícitamente. [Guía Android](docs/android-setup.md)

Para probar dictado, OCR y QR, abrí un proyecto y entrá a su lista de tareas. Para probar la sincronización, activá **Tareas sin conexión**, abrí la lista con conexión, activá el modo avión y editá una tarea. Al recuperar conexión, comprobá que el cambio llegue al servidor. [Guía Android](docs/android-setup.md) · [Guion de pruebas y demostración](docs/defensa.md) · [QR de ejemplo](docs/fixtures/nivi-task-v1.png)

## Estructura y verificación

| Directorio | Contenido |
| --- | --- |
| `frontend/` | Angular 21, Ionic 9 y Capacitor 8. Incluye las pantallas, la cola local en IndexedDB y el proyecto nativo en `android/`. |
| `backend/` | API REST en Java 21 y Spring Boot 3.5.7, con persistencia JPA/H2 y un núcleo de dominio independiente del framework. |
| `docs/` | Guías de Android, demostración, módulos y especificaciones. |

Desde la raíz, ejecutá las pruebas y los builds web y de servidor.

```powershell
npm.cmd --prefix frontend test -- --watch=false
npm.cmd --prefix frontend run build
Push-Location backend
.\mvnw.cmd verify
Pop-Location
```

Las pruebas del backend usan H2 en memoria. GitHub Actions ejecuta ambas suites y genera el build web en cada pull request y en los pushes a `main` y `develop`.
