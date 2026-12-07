export function MarkdownHelp() {
  return <details className="markdown-help"><summary>Formatos Markdown</summary>
    <p>Para colorear el código, indica el lenguaje después de los tres acentos graves, como <code>python</code>. Puedes usar tablas Markdown y avisos como <code>&gt; [!TIP]</code> seguido de otra línea que empiece con <code>&gt;</code>.</p>
    <p>Para dibujar un gráfico local, usa un bloque <code>chart</code> con JSON. Usa <code>line</code> para una línea o <code>bar</code> para barras.</p>
    <pre>{'```chart\n{"type":"bar","title":"Puntajes","labels":["A","B","C"],"values":[10,15,8]}\n```'}</pre>
  </details>;
}
