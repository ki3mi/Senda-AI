# MCP de Espacio de estudio

MCP conecta Espacio de estudio con el cliente de IA que ejecutas en el mismo equipo. Puedes consultar materiales, repasar y registrar lo que completaste. La aplicación educativa sirve el contenido y guarda los cambios. Tu cliente se ocupa de la conversación y aplica sus propios límites de uso.

## Conectar un cliente

1. Abre **Ajustes → MCP** en Espacio de estudio y pulsa **Iniciar servidor**.
2. Elige el cliente que usas en Windows y pulsa **Configurar**. Este paso añade la entrada de Espacio de estudio a su configuración local. Si la aplicación indica un ajuste manual, abre **Configuración manual**, copia la configuración y combina la entrada con las que ya tengas.
3. Vuelve a abrir el cliente o inicia una sesión nueva. Cuando admita herramientas MCP, escribe «Comprueba la conexión con Espacio de estudio usando `diagnostico`».
4. Habilita uno o más cursos en **Cursos habilitados** y pide «Enumera los cursos que compartí con Espacio de estudio».

**Configurado** indica que la entrada del cliente coincide con el servidor. **Consulta recibida** indica que el servidor respondió a una herramienta desde que arrancó. Este segundo indicador es común a todos los clientes conectados.

| Cliente | Cómo comprobar la conexión |
| --- | --- |
| Codex | Recarga Codex en ChatGPT para Windows y pide el diagnóstico desde un chat local. |
| OpenCode | Vuelve a abrir OpenCode o usa `opencode mcp list` en la terminal. |
| Claude Code | Inicia otra sesión de Claude Code y consulta `/mcp` o `claude mcp list`. |
| Claude Desktop | Cierra y vuelve a abrir Claude Desktop. Busca el servidor local en la sección de conectores y prueba una consulta. |
| Gemini CLI | Vuelve a abrir Gemini CLI. Usa `/mcp` en una sesión o `gemini mcp list` en la terminal. |

Claude Desktop utiliza un puente local para comunicarse con Espacio de estudio. En Claude Code, OpenCode, Gemini CLI y Codex, la conexión usa Streamable HTTP a `127.0.0.1`. Elige **Gemini CLI** para la versión que se ejecuta en la terminal. Los conectores web suelen ejecutarse en la nube y requieren un servidor accesible desde ese entorno.

## Estudiar y registrar el avance

- «Muéstrame las clases y el avance de Robótica desde cero».
- «Explícame el resumen de Electricidad básica y hazme tres preguntas de repaso».
- «Registra que terminé esta clase y el subtema Unidad de medida de Sensores».
- «Corrige el registro anterior. Marca Unidad de medida como pendiente».

Los títulos y descripciones de clases, las tarjetas, las notas y otros materiales en Markdown se pueden consultar desde MCP. Los adjuntos como PDF, audio o vídeo se abren en Espacio de estudio. Un curso recién creado queda en la biblioteca y puedes habilitarlo para el chat desde Ajustes.

## Permisos y herramientas

La selección de cursos y el permiso adicional se aplican a todos los clientes conectados. Si deshabilitas un curso, las siguientes consultas sobre él se rechazan. Usa **Detener servidor** para desconectar los clientes.

| Alcance | Herramientas |
| --- | --- |
| Diagnóstico de conexión | `diagnostico` |
| Leer cursos habilitados y Markdown | `listar_cursos`, `consultar_curso`, `listar_materiales`, `leer_markdown` |
| Guardar o corregir el avance en un curso habilitado | `registrar_avance` |
| Crear y editar con permiso adicional | `crear_curso`, `agregar_clase`, `editar_clase`, `agregar_subtema`, `guardar_material` |

El permiso adicional empieza desactivado y, si lo activas, se mantiene hasta que lo desactives. Por ejemplo, puedes decir «Crea una tarjeta de repaso sobre la ley de Ohm y guárdala en Electricidad básica».

## Si el cliente no conecta

- Comprueba que Espacio de estudio está abierto y el servidor aparece como activo. Después, vuelve a abrir el cliente.
- Si cambió el puerto local o aparece un error de autenticación, pulsa **Configurar** otra vez. Si lo configuraste manualmente, reemplaza la entrada anterior de Espacio de estudio con la nueva.
- Si el cliente ve el servidor pero no encuentra un curso, verifica que el curso está habilitado. Para crear o editar, revisa también el permiso adicional y las confirmaciones del propio cliente.
- La configuración que copias incluye una credencial local. Guárdala en el cliente que elegiste y evita compartirla en chats, capturas o repositorios.

Documentación de los clientes. [Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=desktop) · [OpenCode](https://opencode.ai/docs/mcp-servers/) · [Claude Code](https://code.claude.com/docs/en/mcp) · [Claude Desktop](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop) · [Gemini CLI](https://geminicli.com/docs/tools/mcp-server/)
