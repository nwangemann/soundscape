import { describe, expect, it } from 'vitest';
import { child, childText, parseXml } from './xml';

describe('parseXml', () => {
  it('reads elements, attributes and text, skipping the prolog, comments and DOCTYPE', () => {
    const root = parseXml(`﻿<?xml version="1.0"?>
<!DOCTYPE score [ <!ENTITY x "y"> ]>
<!-- a comment -->
<score version='4.0'><a n="1 &amp; 2">x &lt; y &#65;&#x42;</a><b/><c><![CDATA[<raw>]]></c></score>`);
    expect(root.name).toBe('score');
    expect(root.attributes).toEqual({ version: '4.0' });
    expect(root.children.map((c) => c.name)).toEqual(['a', 'b', 'c']);
    expect(child(root, 'a')?.attributes.n).toBe('1 & 2');
    expect(childText(root, 'a')).toBe('x < y AB');
    expect(childText(root, 'c')).toBe('<raw>');
    expect(child(root, 'b')?.children).toEqual([]);
  });

  it('refuses malformed documents', () => {
    expect(() => parseXml('<a><b></a>')).toThrow(SyntaxError);
    expect(() => parseXml('<a>')).toThrow('Unclosed element');
    expect(() => parseXml('just text')).toThrow(SyntaxError);
    expect(() => parseXml('<a/><b/>')).toThrow('second root');
    expect(() => parseXml('<a>&nbsp;</a>')).toThrow('Unknown entity');
  });
});
