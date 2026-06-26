# Whisper Global en macOS — clonar, ejecutar y compilar

Guía para poner en marcha el proyecto **en una Mac**: ejecutarlo en desarrollo y
generar el instalador `.dmg`. El código ya está preparado para macOS (inyección
de texto con AppleScript, detección de la app activa con System Events, cristal
con `vibrancy`, app accesoria que no roba el foco).

---

## 1. Requisitos

- **macOS 11 (Big Sur) o superior.**
- **Node.js 18+** (recomendado 20). Comprueba con `node -v`.
  - Si no lo tienes: instálalo desde https://nodejs.org o con Homebrew: `brew install node`.
- **Git** (viene con las *Command Line Tools*). Si hace falta: `xcode-select --install`.

---

## 2. Clonar el repositorio

```bash
git clone https://github.com/DTGrowthPartners/WhisperGlobal.git
cd WhisperGlobal
```

## 3. Instalar dependencias

```bash
npm install
```

## 4. Ejecutar en desarrollo

```bash
npm start
```

Aparecerá la píldora flotante. La **primera vez, como no hay API key configurada,
se abre sola la ventana de Ajustes (⚙)**: pega tu API key de OpenAI, pulsa
**"Probar key"** para validarla, elige modelo/idioma y **Guardar**.

> La key se guarda solo en este equipo, en
> `~/Library/Application Support/Whisper Global/config.json`.
> (En desarrollo también funciona un archivo `.env` con `openai_apikey=...`.)

---

## 5. Permisos de macOS (¡importante!)

macOS pedirá dos permisos. Sin ellos la app no funciona del todo:

1. **Micrófono** — para grabar. Aparece un aviso la primera vez; acéptalo.
   - Si lo rechazaste: **Ajustes del Sistema → Privacidad y seguridad → Micrófono**.

2. **Accesibilidad** — *imprescindible* para que la app pueda "escribir" (teclear)
   el texto en otras apps.
   - **Ajustes del Sistema → Privacidad y seguridad → Accesibilidad** → activa la app.
   - **En desarrollo** (`npm start`) quien necesita el permiso es el programa que
     lanza la app: normalmente la **Terminal** (o iTerm). Actívala en esa lista.
   - **En la versión instalada** (.app) el permiso es para **"Whisper Global"**.

> Si das el permiso y aun así no escribe, **cierra y vuelve a abrir** la app: macOS
> a veces no aplica el permiso de Accesibilidad hasta reiniciar el proceso.

---

## 6. Compilar el instalador `.dmg`

```bash
npm run dist:mac
```

El instalador queda en `dist/Whisper Global-1.0.0-arm64.dmg` o
`dist/Whisper Global-1.0.0-x64.dmg`, según la arquitectura de la Mac donde lo compiles.

> El `.dmg` se genera **sin firma de código** (no hay certificado de Apple Developer).
> Eso es normal para uso interno; ver cómo abrirlo abajo.

### Compilar para Intel y Apple Silicon

Por defecto compila para la arquitectura de tu Mac. Para una app universal
(Intel + Apple Silicon) en una sola descarga:

```bash
npm run dist:mac:universal
```

El instalador universal queda en `dist/Whisper Global-1.0.0-universal.dmg`.

---

## 7. Abrir la app sin firma (Gatekeeper)

Como el `.dmg` no está firmado/notarizado, al abrir la app por primera vez macOS
puede decir *"no se puede abrir porque proviene de un desarrollador no identificado"*
o *"está dañada"*. Soluciones:

- **Clic derecho sobre la app → Abrir** → en el diálogo, **Abrir**. (Solo la primera vez.)
- Si dice que "está dañada", quita la cuarentena por terminal:
  ```bash
  xattr -cr "/Applications/Whisper Global.app"
  ```

---

## 8. Uso

- **Grabar/parar:** botón de micrófono **o** atajo global `Cmd + Shift + Space`.
- **Recoger/expandir:** botones de acordeón.
- **A dónde se escribe:** el widget muestra el **nombre** de la app en primer plano.
- Pon el cursor donde quieras escribir, habla, y el texto se teclea ahí.

---

## 9. Problemas comunes

| Síntoma | Causa / solución |
|---|---|
| No escribe el texto en ninguna app | Falta el permiso de **Accesibilidad**. Concédelo y reinicia la app. |
| No graba | Falta el permiso de **Micrófono**. |
| El permiso de micrófono aparece una y otra vez | Cierra la app, reinicia el permiso con `tccutil reset Microphone com.dtgrowth.whisperglobal` y vuelve a abrirla. |
| "La app está dañada / no se puede abrir" | Sin firma: `xattr -cr "/Applications/Whisper Global.app"` o clic derecho → Abrir. |
| 401 / Incorrect API key | La key es inválida o no está guardada. Ábrela en Ajustes (⚙) y prueba con "Probar key". |
| `npm start` no abre nada | Asegúrate de Node 18+ (`node -v`) y de haber hecho `npm install`. |

---

## 10. Compilación automática (sin Mac)

Si no quieres compilar a mano, el repo trae un workflow de **GitHub Actions**
(`.github/workflows/build.yml`) que genera los instaladores de Windows **y macOS**
al empujar un tag de versión:

```bash
git tag v1.0.0
git push origin v1.0.0
```

Los instaladores aparecen como *assets* del Release correspondiente.
