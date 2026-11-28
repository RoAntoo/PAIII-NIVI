# Frontend NIVI

Angular 21 standalone, Ionic 9 y Capacitor 8. Requiere Node.js 24. Desde este directorio:

```powershell
npm ci
npm start
npm test -- --watch=false
npm run build
```

Se conservan npm run start:ionic y npm run build:ionic. No hay script de lint.

`features/projects` y `features/tasks` reúnen modelos, acceso HTTP y páginas. Inicio compone sus consultas. `shared/ui` mantiene el modal de confirmación accesible. Se usa `RouterOutlet` de Angular y la ejecución funciona sin Zone.js.

La app abre en Inicio y se comunica con el backend sin credenciales. Los ajustes se guardan por dispositivo. [Ejecución del backend](../README.md#1-iniciar-el-backend)

La web y Android usan por defecto Azure. Para cambiar la URL web, definí `window.NIVI_CONFIG.apiUrl` en `public/runtime-config.js`. El alojamiento web requiere fallback a `index.html`.

## Android — PR 01

Capacitor core/CLI/Android 8.6.0 y Preferences 8.0.1 fijados. Proyecto nativo en android/, appId ar.edu.nivi.app, appName NIVI. El build Angular se empaqueta desde dist/frontend-tareas-proyectos/browser.

```powershell
npm run android:sync
npm run android:open
# Con SDK y JDK 21 disponibles:
npm run android:build
npm run android:run
```

Android usa Azure por defecto. Podés cambiar la URL del bundle con `NIVI_API_URL`. Los APK de publicación requieren HTTPS. CORS debe permitir `https://localhost`, el origen del WebView.

La guía completa de SDK, JDK, red local, permisos y checklist está en [android-setup.md](../docs/android-setup.md). El proyecto fue generado/sincronizado y el APK debug se compiló con SDK 36, AGP 9.5.1, Gradle 9.6.0 y JDK 21. Firma verificada; ejecución en dispositivo pendiente.

## Servicios y pruebas

TaskService centraliza CRUD, validación previa a HTTP, timeout y mapeo compatible de DTO antiguos. Se conservan horas, responsable, estados e IDs. PR 01 incorpora categoría, origen, edición de estado y eliminación confirmada.

SettingsService persiste seis flags con Preferences (SharedPreferences nativo, localStorage web). Sugerencias de lugares y offline empiezan desactivados. Los módulos futuros están señalados como pendientes y no tienen acciones simuladas. DeviceCapabilitiesService combina implementación, preferencia y disponibilidad del plugin; los permisos se pedirán al iniciar cada función cuando esté implementada.

Bootstrap y Bootstrap Icons se empaquetan localmente. Al activar el modo sin conexión, las tareas descargadas y los cambios pendientes se guardan en IndexedDB. La paleta usa los tokens NIVI.

Verificación PR 01: 46 tests frontend y build de producción aprobados; detalles y limitaciones en [pr01-base.md](../docs/pr01-base.md). Si Vitest falla con EPERM en temporales, crear .angular/test-temp y configurar TEMP/TMP a esa ruta para repetir. Persisten warnings de tamaño CSS y uno de tamaño inicial por los recursos locales. npm audit reportó 60 alertas; su corrección queda en una revisión de dependencias separada.
