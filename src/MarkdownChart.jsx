const number = new Intl.NumberFormat('es', { maximumFractionDigits: 3 });
const axisNumber = new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 });

function readChart(source) {
  try {
    const chart = JSON.parse(source);
    if (!chart || !['bar', 'line'].includes(chart.type)
      || !Array.isArray(chart.labels) || !Array.isArray(chart.values)
      || !chart.labels.length || chart.labels.length > 40 || chart.values.length !== chart.labels.length
      || !chart.labels.every((label) => typeof label === 'string' && label.trim() && label.length <= 120)
      || !chart.values.every(Number.isFinite)) return null;
    return chart;
  } catch {
    return null;
  }
}

export function MarkdownChart({ source }) {
  const chart = readChart(source);
  if (!chart) return <div className="markdown-chart-error">
    <p>Revisa el gráfico. Usa JSON con tipo <code>bar</code> o <code>line</code>, de 1 a 40 etiquetas y un valor numérico por etiqueta.</p>
    <pre><code>{source}</code></pre>
  </div>;

  const { labels, values, type } = chart;
  const title = typeof chart.title === 'string' && chart.title.trim() ? chart.title : 'Gráfico';
  const width = 480;
  const left = 54;
  const top = 16;
  const height = 140;
  const step = (width - left - 14) / values.length;
  const scale = Math.max(...values.map(Math.abs)) || 1;
  const minimum = Math.min(0, ...values.map((value) => value / scale));
  const maximum = Math.max(0, ...values.map((value) => value / scale)) || (minimum === 0 ? 1 : 0);
  const extent = maximum - minimum;
  const y = (value) => top + (maximum - value) / extent * height;
  const zero = y(0);
  const points = values.map((value, index) => ({ x: left + step * (index + 0.5), y: y(value / scale) }));
  const labelStep = Math.ceil(labels.length / 5);
  return <figure className="markdown-chart">
    <figcaption>{title}</figcaption>
    <div className="markdown-chart-plot" tabIndex={0} aria-label="Vista del gráfico">
      <svg viewBox={`0 0 ${width} 185`} role="img" aria-label={`${title}, gráfico de ${type === 'bar' ? 'barras' : 'línea'}`}>
        {[minimum, minimum + extent / 2, maximum].map((tick) => <g key={tick}>
          <line className="chart-gridline" x1={left} x2={width - 14} y1={y(tick)} y2={y(tick)} />
          <text x={left - 7} y={y(tick)} textAnchor="end" dominantBaseline="middle">{axisNumber.format(tick * scale)}</text>
        </g>)}
        <line className="chart-axis" x1={left} x2={width - 14} y1={zero} y2={zero} />
        {type === 'line' && <polyline className="chart-line" points={points.map(({ x, y }) => `${x},${y}`).join(' ')} />}
        {points.map(({ x, y }, index) => {
          const tooltip = <title>{`${labels[index]}: ${number.format(values[index])}`}</title>;
          const barWidth = Math.min(45, step * 0.64);
          return type === 'bar'
            ? <rect key={index} className="chart-bar" x={x - barWidth / 2} y={Math.min(zero, y)} width={barWidth} height={Math.max(1, Math.abs(zero - y))} rx={1}>{tooltip}</rect>
            : <circle key={index} className="chart-point" cx={x} cy={y} r={3}>{tooltip}</circle>;
        })}
        {labels.map((label, index) => index % labelStep === 0 && <text key={index} x={points[index].x} y={height + top + 20} textAnchor="middle">{label.length > 12 ? `${label.slice(0, 11)}…` : label}</text>)}
      </svg>
    </div>
    <details><summary>Ver datos</summary><div className="markdown-scroll"><table>
      <thead><tr><th scope="col">Etiqueta</th><th scope="col">Valor</th></tr></thead>
      <tbody>{labels.map((label, index) => <tr key={index}><th scope="row">{label}</th><td>{number.format(values[index])}</td></tr>)}</tbody>
    </table></div></details>
  </figure>;
}
