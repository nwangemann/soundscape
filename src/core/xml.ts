// A small XML reader for score files. `DOMParser` exists on the main thread only, not in Web
// Workers or Node, and `src/core` runs in all three, so this reads well-formed XML into a plain
// element tree itself (ADR 0021). It keeps elements, attributes and text; it skips the prolog,
// comments, processing instructions and the DOCTYPE (MusicXML's names an external DTD, which is
// never fetched). Namespaces are not resolved: a prefixed name keeps its prefix.

/** An element with its attributes, child elements in order, and its own text joined. */
export interface XmlElement {
  readonly name: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: readonly XmlElement[];
  /** The element's direct text and CDATA, entities decoded, not trimmed. */
  readonly text: string;
}

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** Replace the five predefined entities and numeric character references. */
function decodeEntities(text: string, at: number): string {
  if (!text.includes('&')) return text;
  return text.replaceAll(/&([^;&\s]*);?/g, (match, body: string) => {
    if (!match.endsWith(';')) throw new SyntaxError(`Unterminated entity near offset ${at}`);
    const named = NAMED_ENTITIES[body];
    if (named !== undefined) return named;
    const code = body.startsWith('#x')
      ? Number.parseInt(body.slice(2), 16)
      : body.startsWith('#')
        ? Number.parseInt(body.slice(1), 10)
        : Number.NaN;
    if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) {
      throw new SyntaxError(`Unknown entity &${body}; near offset ${at}`);
    }
    return String.fromCodePoint(code);
  });
}

const NAME = /[^\s/>=]+/y;
const ATTRIBUTE = /\s*([^\s/>=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;

interface Building {
  name: string;
  attributes: Record<string, string>;
  children: XmlElement[];
  text: string;
}

/**
 * Parse an XML document into its root element. Throws a SyntaxError on mismatched or unclosed
 * tags, a missing root, or text outside the root.
 */
export function parseXml(source: string): XmlElement {
  const stack: Building[] = [];
  let root: XmlElement | undefined;
  let i = source.charCodeAt(0) === 0xfeff ? 1 : 0;

  const skipPast = (terminator: string, what: string) => {
    const end = source.indexOf(terminator, i);
    if (end < 0) throw new SyntaxError(`Unclosed ${what} at offset ${i}`);
    i = end + terminator.length;
  };

  while (i < source.length) {
    const lt = source.indexOf('<', i);
    const textEnd = lt < 0 ? source.length : lt;
    if (textEnd > i) {
      const text = source.slice(i, textEnd);
      const top = stack.at(-1);
      if (top) top.text += decodeEntities(text, i);
      else if (text.trim() !== '') throw new SyntaxError(`Text outside the root at offset ${i}`);
      i = textEnd;
    }
    if (lt < 0) break;

    if (source.startsWith('<!--', i)) skipPast('-->', 'comment');
    else if (source.startsWith('<?', i)) skipPast('?>', 'processing instruction');
    else if (source.startsWith('<![CDATA[', i)) {
      const end = source.indexOf(']]>', i);
      if (end < 0) throw new SyntaxError(`Unclosed CDATA at offset ${i}`);
      const top = stack.at(-1);
      if (!top) throw new SyntaxError(`CDATA outside the root at offset ${i}`);
      top.text += source.slice(i + 9, end);
      i = end + 3;
    } else if (source.startsWith('<!DOCTYPE', i)) {
      // An internal subset in brackets may hold '>' characters.
      const bracket = source.indexOf('[', i);
      const close = source.indexOf('>', i);
      if (bracket >= 0 && bracket < close) {
        i = bracket;
        skipPast(']', 'DOCTYPE');
      }
      skipPast('>', 'DOCTYPE');
    } else if (source.startsWith('</', i)) {
      NAME.lastIndex = i + 2;
      const name = NAME.exec(source)?.[0];
      const close = source.indexOf('>', i);
      const top = stack.pop();
      if (!name || close < 0 || !top || top.name !== name) {
        throw new SyntaxError(`Unexpected closing tag </${name ?? ''}> at offset ${i}`);
      }
      i = close + 1;
      const element: XmlElement = top;
      const parent = stack.at(-1);
      if (parent) parent.children.push(element);
      else root = element;
    } else {
      NAME.lastIndex = i + 1;
      const name = NAME.exec(source)?.[0];
      if (!name) throw new SyntaxError(`Malformed tag at offset ${i}`);
      if (root) throw new SyntaxError(`A second root element at offset ${i}`);
      let at = NAME.lastIndex;
      const attributes: Record<string, string> = {};
      for (;;) {
        ATTRIBUTE.lastIndex = at;
        const match = ATTRIBUTE.exec(source);
        if (!match) break;
        const [, key = '', double, single] = match;
        attributes[key] = decodeEntities(double ?? single ?? '', at);
        at = ATTRIBUTE.lastIndex;
      }
      while (at < source.length && /\s/.test(source.charAt(at))) at++;
      const element: Building = { name, attributes, children: [], text: '' };
      if (source.startsWith('/>', at)) {
        i = at + 2;
        const parent = stack.at(-1);
        if (parent) parent.children.push(element);
        else root = element;
      } else if (source.charAt(at) === '>') {
        i = at + 1;
        stack.push(element);
      } else {
        throw new SyntaxError(`Malformed tag <${name}> at offset ${i}`);
      }
    }
  }
  const open = stack.at(-1);
  if (open) throw new SyntaxError(`Unclosed element <${open.name}>`);
  if (!root) throw new SyntaxError('No root element');
  return root;
}

/** The first child element with this name. */
export function child(element: XmlElement, name: string): XmlElement | undefined {
  return element.children.find((c) => c.name === name);
}

/** The trimmed text of the first child with this name. */
export function childText(element: XmlElement, name: string): string | undefined {
  return child(element, name)?.text.trim();
}
