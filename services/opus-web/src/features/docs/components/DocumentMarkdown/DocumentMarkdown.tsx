import type { ReactNode } from 'react';
import Markdown from 'react-markdown';
import { createDocsUrlTransform } from '../../utils/docsUrlTransform';
import { stripFrontmatter } from '../../utils/frontmatter';
import { mermaidSource } from '../../utils/mermaidBlock';
import { MermaidDiagram } from '../MermaidDiagram';
import styles from './DocumentMarkdown.module.scss';

interface DocumentMarkdownProps {
  content: string;
  documentId: string;
}

type Children = { children?: ReactNode };

/**
 * Visor markdown de solo lectura. Sin `rehype-raw` ni plugins: el HTML crudo se descarta
 * (`skipHtml`) y `urlTransform` deja pasar solo http(s), mailto y adjuntos. Los títulos se
 * desplazan un nivel para no competir con el h1 de la pantalla. Un enlace sin destino (enlace a
 * otro documento o URL vaciada por el filtro) se renderiza como texto, sin `<a>` (REQ-019 DD-7).
 * Un bloque de código marcado como `mermaid` se dibuja como diagrama (DOC-23); el portal tiene un
 * solo tema, el claro.
 */
export function DocumentMarkdown({ content, documentId }: DocumentMarkdownProps) {
  return (
    <div className={styles.markdown} data-testid="document-content">
      <Markdown
        skipHtml
        urlTransform={createDocsUrlTransform(documentId)}
        components={{
          h1: ({ children }: Children) => <h2>{children}</h2>,
          h2: ({ children }: Children) => <h3>{children}</h3>,
          h3: ({ children }: Children) => <h4>{children}</h4>,
          h4: ({ children }: Children) => <h5>{children}</h5>,
          h5: ({ children }: Children) => <h6>{children}</h6>,
          h6: ({ children }: Children) => <h6>{children}</h6>,
          pre: ({ children }: Children) => {
            const code = mermaidSource(children);
            return code === null ? <pre>{children}</pre> : <MermaidDiagram code={code} />;
          },
          a: ({ href, children }: { href?: string; children?: ReactNode }) =>
            href ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ) : (
              <>{children}</>
            ),
          img: ({ src, alt }: { src?: string | Blob; alt?: string }) =>
            typeof src === 'string' && src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt={alt ?? ''} loading="lazy" className={styles.image} />
            ) : (
              <></>
            ),
        }}
      >
        {stripFrontmatter(content)}
      </Markdown>
    </div>
  );
}
