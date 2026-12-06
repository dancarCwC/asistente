# Asistente — tareas, exámenes y calendario

Le escribes (o le dictas con **Win + H**) frases como:

| Frase | Resultado |
|---|---|
| `examen para este viernes a las 10:30 de inglés 2` | 📝 Examen de Inglés 2 · vie 11 dic · 10:30 |
| `tarea de control 2 para el día 15 sobre lugar de raíces` | 📚 Tarea de Control 2 · 15 dic · nota: "sobre lugar de raíces" |
| `segundo parcial de sistemas de computación el 18 de diciembre a las 8` | 📝 Segundo parcial de Sistemas de Computación |
| `laboratorio 2 de control II mañana a las 14:00` | 🔬 Laboratorio 2 de Control II |
| `exposición de biocombustibles el martes de la próxima semana a las 9 y media importante` | 🎤 … marcada como importante |
| `reunión con el ingeniero pasado mañana al mediodía` | 📅 Evento · 12:00 |
| `proyecto de grado en 2 semanas` | 🛠️ Proyecto |

Mientras escribes, abajo aparece una **vista previa** con lo que entendió. Si la frase no trae fecha, se abre el formulario para elegirla.

**Entiende:** hoy, mañana, pasado mañana, este/el/próximo + día de la semana, "el martes de la próxima semana", "en 3 días", "en 2 semanas", "el 15", "15 de diciembre", "15/12", "a las 3 de la tarde", "a las 9 y media", "14:30", "7pm", "mediodía". Si dices "a las 1" hasta "a las 6" sin "de la mañana", lo toma como hora de la tarde (13:00 a 18:00), que es lo normal en la universidad.

**Más funciones**
- Calendario mensual con colores por materia. Clic en un día muestra sus tareas; doble clic crea una tarea nueva en ese día.
- Pestañas **Día / Próximos / Atrasados**, y casillas para marcar lo que ya hiciste.
- **Notificaciones de Windows:** un aviso 1 día antes y otro 1 hora antes. Si la tarea no tiene hora, avisa la noche anterior a las 20:00 y ese mismo día a las 07:00.
- Si cierras la ventana, la app queda en la **bandeja del sistema** (junto al reloj) y sigue avisando. Para cerrarla del todo: clic derecho en el ícono → *Salir*.
- Atajos: `Ctrl + N` o `/` para escribir una tarea nueva.
- Al borrar algo aparece la opción **Deshacer**.

---

## Por qué está hecho así

| Requisito | Cómo se cumple |
|---|---|
| **Corto y rápido** | Tauri 2 + Rust usa el motor WebView2 que ya trae Windows. El instalador pesa unos 4–6 MB (con Electron serían unos 100 MB) y abre al instante. No usa frameworks: el JavaScript es puro. |
| **Seguro** | La CSP es estricta: no se carga ningún script ni recurso externo y no hay `eval`. Los permisos de Tauri son mínimos (`core:default`): la interfaz no puede tocar archivos, la consola ni la red. Las consultas SQL van parametrizadas y el código Rust valida fechas, horas y largos. La interfaz nunca usa `innerHTML` con tus datos. Las actualizaciones van **firmadas**: si alguien altera una actualización, la app la rechaza. El instalador no pide permisos de administrador. |
| **Actualizar sin desinstalar** | El actualizador de Tauri revisa GitHub Releases al abrir la app y cada 6 horas, y también con el botón *Buscar actualizaciones*. Descarga la nueva versión, verifica la firma, la instala encima de la actual y reinicia. Tus datos se conservan. |
| **Preparado para la APK** | El mismo proyecto compila a Android. La base de datos ya está pensada para sincronizar: ids UUID, marca de tiempo por cambio, borrados "lápida" y la regla de que el último cambio gana. También existen los comandos `cambios_desde` y `aplicar_cambios`, que tienen pruebas. |

Tus datos quedan en `%APPDATA%\com.dancarcwc.asistente\asistente.db` (SQLite).

---

## 1. Preparar Windows (una sola vez)

1. **Node.js 22 LTS:** https://nodejs.org
2. **Rust:** https://rustup.rs (acepta las opciones por defecto).
3. **Visual Studio Build Tools:** https://visualstudio.microsoft.com/visual-cpp-build-tools/ → marca *Desarrollo para el escritorio con C++*.
4. WebView2 ya viene con Windows 10 y 11.

## 2. Probarlo

```powershell
cd asistente
npm install
npm run dev
```

## 3. Crear las claves de firma (una sola vez y **guárdalas bien**)

```powershell
npx tauri signer generate -w "$env:USERPROFILE\.tauri\asistente.key"
```

- Abre `asistente.key.pub`, copia su contenido y pégalo en `src-tauri/tauri.conf.json` → `plugins.updater.pubkey` (en lugar de `PEGA_AQUI_TU_CLAVE_PUBLICA`).
- ⚠️ Si pierdes `asistente.key`, las versiones ya instaladas no podrán actualizarse. Haz una copia de respaldo y **nunca** la subas a GitHub (el `.gitignore` ya la excluye).

## 4. Publicar la primera versión (GitHub hace el instalador)

1. Crea el repositorio **público** `dancarCwC/asistente`. Si eliges otro nombre, cambia la URL en `tauri.conf.json` → `endpoints`. El repositorio tiene que ser público para que la app pueda leer las actualizaciones sin contraseña.
2. En GitHub, ve a *Settings → Secrets and variables → Actions* y crea dos secretos:
   - `TAURI_SIGNING_PRIVATE_KEY` → el contenido completo de `asistente.key`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` → la contraseña que pusiste (o déjalo vacío)
3. Sube el código y la etiqueta:
   ```powershell
   git init; git add .; git commit -m "Asistente v1.0.0"
   git branch -M main
   git remote add origin https://github.com/dancarCwC/asistente.git
   git push -u origin main
   git tag v1.0.0; git push origin v1.0.0
   ```
4. En unos 10 minutos, en *Releases* estará `Asistente_1.0.0_x64-setup.exe`. Ese es el que instalas.

## 5. Sacar una nueva versión (se actualiza sola)

1. Cambia el número de versión (por ejemplo `1.0.1`) en **tres** archivos: `package.json`, `src-tauri/Cargo.toml` y `src-tauri/tauri.conf.json`.
2. Ejecuta:
   ```powershell
   git commit -am "v1.0.1"; git tag v1.0.1; git push; git push origin v1.0.1
   ```
3. Cuando GitHub termine, la app instalada mostrará **"Nueva versión 1.0.1 disponible → Actualizar ahora"**.

Para compilar en tu PC sin GitHub:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content "$env:USERPROFILE\.tauri\asistente.key" -Raw
npm run build
```

El instalador queda en `src-tauri\target\release\bundle\nsis\`.

---

## 6. Hacia la APK (próxima etapa)

Este proyecto ya está estructurado como Tauri móvil (`lib.rs` con `mobile_entry_point`, y la bandeja y el actualizador solo se activan en escritorio):

```powershell
npx tauri android init        # requiere Android Studio + SDK/NDK
npx tauri android build --apk
```

La interfaz y el intérprete de frases son los mismos en el celular. Para dejar **vinculados** el teléfono y la PC solo falta el "transporte" (cómo se envían los datos). La lógica de sincronización ya está hecha y probada:

- `cambios_desde(desde_ms)` → devuelve lo que cambió desde la última sincronización (incluye borrados).
- `aplicar_cambios(lista)` → mezcla lo que llega del otro dispositivo; el cambio más reciente gana.

El transporte puede ser:
- **Red local (Wi-Fi):** vinculas con un QR que contiene una clave, y los datos viajan cifrados.
- **Nube:** un servidor pequeño o Supabase/Firebase.

Cada dispositivo ya tiene su propio id (`info().dispositivo`).

## Estructura

```
src/                 Interfaz (HTML + CSS + JS puro)
  parser.js          Intérprete de frases en español
  app.js             Calendario, lista, recordatorios, actualizaciones
src-tauri/
  src/db.rs          SQLite + sincronización (con pruebas)
  src/lib.rs         Comandos, bandeja, actualizador, notificaciones
  tauri.conf.json    Configuración, CSP, actualizador
  capabilities/      Permisos mínimos
tests/               Pruebas del intérprete (npm test)
.github/workflows/   Compila y publica el instalador al subir una etiqueta v*
```
