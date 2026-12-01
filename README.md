# App Traductor (Móvil / Android)

Aplicación de traducción móvil para el trabajo desarrollada con **Rust** y orientada a **Android**.

## Idiomas principales soportados
- 🇪🇸 Español (es)
- 🇨🇳 Chino (zh) (aun en proceso de pulirse)
- 🇬🇧 / 🇺🇸 Inglés (en)

## Arquitectura seleccionada
- **Core / Backend**: Rust con [Tauri v2](https://v2.tauri.app/) (soporte nativo para Android).
- **Traducción**: Modo Online mediante integración de API (DeepL / Google / LibreTranslate / Gemini).
- **Frontend / UI**: HTML/CSS/JS (React, Svelte o Vanilla moderno) optimizado para pantallas táctiles móviles.
- **Plataforma destino**: Android APK / Bundle.

## Estructura del Proyecto
- `src-tauri/`: Backend nativo en **Rust**.
  - `src/lib.rs`: Inicialización de Tauri y registro del comando `translate`.
  - `src/translator.rs`: Lógica de traducción asíncrona en Rust (`reqwest` + `tokio`).
  - `Cargo.toml`: Dependencias del motor en Rust.
- `src/`: Frontend en **React + Tailwind CSS**.
  - `src/App.tsx`: Interfaz táctil móvil para traducción bidireccional (ES, EN, ZH), síntesis de voz (`SpeechSynthesis`) y portapapeles.
  - `src/index.css`: Estilos de Tailwind CSS.
- `package.json`: Configuración de dependencias web y Vite.

## Instrucciones para ejecutar en modo Desarrollo

### 1. Instalar dependencias de frontend
```bash
npm install
```

### 2. Probar en modo escritorio (Vista previa rápida de la app móvil)
```bash
npm run tauri dev
```

### 3. Inicializar y compilar para Android
```bash
# Inicializar el proyecto Android con Tauri v2 (solo la primera vez)
npm run tauri android init

# Ejecutar en emulador o dispositivo Android conectado por USB
npm run tauri android dev
```


hice esta app porque mi papá la necesitaba pa la pega uwu
