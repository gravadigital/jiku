import { Children, isValidElement, type ReactNode } from 'react';

const MERMAID_LANGUAGE = /(^|\s)language-mermaid(\s|$)/i;

/**
 * The text of a fenced code block marked as `mermaid`, given the children of its `<pre>`; `null`
 * for any other block. Only the explicit mark counts: a block without it is never drawn, whatever
 * its content looks like.
 */
export function mermaidSource(children: ReactNode): string | null {
  const nodes = Children.toArray(children);
  if (nodes.length !== 1) return null;
  const code = nodes[0];
  if (!isValidElement<{ className?: string; children?: ReactNode }>(code)) return null;
  if (!MERMAID_LANGUAGE.test(code.props.className ?? '')) return null;
  return Children.toArray(code.props.children)
    .map((child) => (typeof child === 'string' ? child : ''))
    .join('')
    .replace(/\n$/, '');
}
