import { parse, parseFragment, type DefaultTreeAdapterTypes as T } from 'parse5';

export type Element = T.Element;
type Node = T.Node;

export const childrenOf = (node: Node): Node[] => ('childNodes' in node ? node.childNodes : []);

/** Every element under a node in document order. Iterative, so deep pages can't overflow the stack. */
export function* walk(root: Node): Generator<Element> {
  const stack = [...childrenOf(root)].reverse();
  while (stack.length) {
    const node = stack.pop()!;
    if ('tagName' in node) yield node;
    const below = childrenOf(node);
    for (let i = below.length - 1; i >= 0; i -= 1) stack.push(below[i]);
  }
}

export const attr = (el: Element, name: string) => el.attrs.find((a) => a.name === name)?.value ?? '';

export const BREAKS = /^(p|br|li|div|h[1-6]|tr|section|article|ul|ol)$/;
export const HIDDEN = /^(script|style|noscript|template|svg)$/;

/** A node's text, with block elements on their own lines. */
export function textOf(root: Node): string {
  let out = '';
  const stack: (Node | string)[] = [root];
  while (stack.length) {
    const node = stack.pop()!;
    if (typeof node === 'string') {
      out += node;
      continue;
    }
    if (node.nodeName === '#text') out += (node as T.TextNode).value.replace(/\s+/g, ' ');
    if (HIDDEN.test(node.nodeName)) continue;
    const block = BREAKS.test(node.nodeName);
    if (block) stack.push('\n');
    const below = childrenOf(node);
    for (let i = below.length - 1; i >= 0; i -= 1) stack.push(below[i]);
    if (block) stack.push('\n');
  }
  return out.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

export const parsePage = (html: string) => parse(html);

/** Plain text from a string that may hold markup or entities, sometimes encoded twice. */
export function plain(value: unknown): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  let text = String(value);
  for (let i = 0; i < 2 && /[<&]/.test(text); i += 1) text = textOf(parseFragment(text.replace(/\n/g, '<br>')));
  return text.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}
