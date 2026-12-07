import { useId } from 'react';
import Markdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import { MarkdownChart } from './MarkdownChart.jsx';

const alertLabels = { NOTE: 'Nota', TIP: 'Consejo', IMPORTANT: 'Importante', WARNING: 'Advertencia', CAUTION: 'Precaución' };

function formatMarkdown({ prefix }) {
  return (tree) => {
    function visit(node) {
      if (node.properties?.id === 'footnote-label') node.properties.id = `${prefix}footnote-label`;
      if (node.properties?.dataFootnoteRef) node.properties.ariaDescribedBy = [`${prefix}footnote-label`];
      if (node.tagName === 'blockquote') {
        const paragraph = node.children.find((child) => child.tagName === 'p');
        const first = paragraph?.children[0];
        const match = first?.type === 'text' && /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]*\r?\n|$)/.exec(first.value);
        if (match) {
          const [, kind] = match;
          first.value = first.value.slice(match[0].length);
          if (!first.value) {
            paragraph.children.shift();
            if (paragraph.children[0]?.tagName === 'br') paragraph.children.shift();
          }
          if (!paragraph.children.length) node.children.splice(node.children.indexOf(paragraph), 1);
          node.properties = { ...node.properties, className: ['markdown-alert', `markdown-alert-${kind.toLowerCase()}`] };
          node.children.unshift({ type: 'element', tagName: 'p', properties: { className: ['markdown-alert-title'] }, children: [{ type: 'text', value: alertLabels[kind] }] });
        }
      }
      node.children?.forEach(visit);
    }
    visit(tree);
  };
}

const remarkPlugins = [[remarkGfm, { singleTilde: false }]];
const highlightOptions = {
  detect: true,
  subset: ['python', 'javascript', 'typescript', 'json', 'bash', 'xml', 'css', 'sql', 'java', 'cpp'],
  plainText: ['chart', 'text', 'txt', 'plain', 'plaintext', 'output'],
};

export default function RichText({ children, openLink }) {
  const prefix = `markdown-${useId().replace(/[^a-z0-9_-]/gi, '')}-`;
  return <div className="resource-text markdown"><Markdown skipHtml remarkPlugins={remarkPlugins} rehypePlugins={[[formatMarkdown, { prefix }], [rehypeHighlight, highlightOptions]]}
    remarkRehypeOptions={{ clobberPrefix: prefix, footnoteLabel: 'Notas al pie', footnoteBackLabel: 'Volver a la referencia' }} components={{
    a({ node, href, children: label, ...props }) {
      if (href?.startsWith('#')) return <a {...props} href={href} onClick={(event) => {
        event.preventDefault();
        const id = href.slice(1);
        const target = Array.from(event.currentTarget.closest('.markdown').querySelectorAll('[id]')).find((element) => element.id === id);
        if (target) {
          target.tabIndex = -1;
          target.scrollIntoView({ block: 'nearest' });
          target.focus({ preventScroll: true });
        }
      }}>{label}</a>;
      return openLink && /^https?:\/\//i.test(href ?? '')
        ? <button type="button" className="text-link" onClick={() => openLink(href)}>{label}</button>
        : <span>{label}</span>;
    },
    img: ({ alt }) => alt ? <span>{alt}</span> : null,
    table: ({ node, ...props }) => <div className="markdown-scroll" tabIndex={0} role="region" aria-label="Tabla"><table {...props} /></div>,
    pre({ node, children: code }) {
      const block = node.children.find((child) => child.tagName === 'code');
      const classes = block?.properties?.className ?? [];
      const language = classes.find((name) => name.startsWith('language-'))?.slice(9);
      if (language === 'chart') return <MarkdownChart source={block.children.map((child) => child.value ?? '').join('')} />;
      return <div className="markdown-code-block">
        {language && <div className="markdown-code-language">{language}</div>}
        <pre tabIndex={0}>{code}</pre>
      </div>;
    },
  }}>{children}</Markdown></div>;
}
