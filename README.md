# Espacio de estudio

**Espacio de estudio** es un proyecto open source: una aplicación de escritorio local para Windows donde puedes organizar tus cursos, materiales, repaso y avance en un solo lugar. Todo vive en tu equipo, sin dependencia de la nube, y la interfaz está en español.

Versión: `1.0.0`

## Características

- **Biblioteca de cursos** con clases y subtemas, e importación y exportación de cursos completos.
- **Espacio de trabajo por clase** con paneles combinables: apuntes, archivos adjuntos, materiales Markdown y tarjetas de repaso.
- **Inicio para retomar** la clase en curso con su avance por delante, más un calendario de actividad.
- **Temas de color** inspirados en temas de Visual Studio Code (One Dark Pro, Dracula, Tokyo Night, GitHub y Catppuccin) con modos claro, oscuro y automático.
- **Servidor MCP local** para consultar el material y registrar avance desde clientes de IA en el mismo equipo: Codex, OpenCode, Claude Code, Claude Desktop y Gemini CLI.

## Requisitos

- Windows x64
- [Node.js](https://nodejs.org/) con npm

## Instalación y uso

```bash
npm install
```

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Arranca la interfaz React en modo desarrollo (Vite). |
| `npm run build` | Compila la interfaz en `dist/`. |
| `npm start` | Compila y abre la aplicación en Electron. |
| `npm test` | Ejecuta las pruebas con `node:test`. |
| `npm run dist:win` | Genera el instalador NSIS de Windows (x64) en `release/`. |

## MCP

Espacio de estudio incluye un servidor MCP local que permite a tu cliente de IA consultar cursos y materiales habilitados, repasar y registrar el avance. El servidor se activa desde **Ajustes → MCP**, donde también puedes configurar cada cliente, habilitar cursos concretos y conceder el permiso adicional para crear o editar contenido. La documentación completa está en [`docs/mcp.md`](docs/mcp.md).

## Estructura del proyecto

```
Education/
├── src/                  # Interfaz React (componentes, estilos, lógica de cursos)
├── electron/             # Proceso principal de Electron: base de datos SQLite,
│   │                     # acciones de la app, servidor MCP y configuración de clientes
│   ├── main.cjs          # Punto de entrada de Electron
│   ├── store.cjs         # Persistencia en SQLite y instantánea de datos
│   ├── study-mcp.cjs     # Servidor MCP (Streamable HTTP y puente local)
│   └── mcp-*.cjs         # Autoconfiguración de clientes MCP
├── test/                 # Pruebas con node:test
├── docs/                 # Documentación (MCP)
├── public/seed/          # Material de ejemplo incluido en la app
├── build/                # Icono de la aplicación
├── release/              # Instaladores y builds generados (no versionar)
├── index.html            # Documento HTML de Vite
├── vite.config.js        # Configuración de Vite
├── PRODUCT.md            # Definición de producto
├── DESIGN.md             # Sistema de diseño y paletas
└── package.json          # Dependencias, scripts y configuración de electron-builder
```

## Documentación

- [`PRODUCT.md`](PRODUCT.md) — Definición del producto y sus compromisos de marca.
- [`DESIGN.md`](DESIGN.md) — Diseño de la interfaz, color y superficies.
- [`docs/mcp.md`](docs/mcp.md) — Guía de conexión y uso del servidor MCP.

## Licencia

Este proyecto está bajo la licencia [MIT](LICENSE).
