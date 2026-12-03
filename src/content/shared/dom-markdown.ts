export interface ExtractedNodeContent {
  markdown: string;
  codeBlocks: Array<{ language: string; code: string }>;
  links: Array<{ text: string; url: string }>;
  formulas: string[];
}

function detectCodeLanguageFromPre(preEl: Element): string {
  const codeEl = preEl.querySelector('code');
  const classes = [codeEl?.className || '', preEl.className || ''].join(' ');
  const langMatch = classes.match(/language-([a-zA-Z0-9+#_-]+)/i);
  if (langMatch) return langMatch[1].toLowerCase();

  // ChatGPT often places a header bar inside <pre> with the language name (e.g., "python", "Copy code")
  const headerSpan = preEl.querySelector('div span, .code-block-header span, [class*="header"] span');
  const headerText = (headerSpan?.textContent || '').trim().toLowerCase();
  if (
    headerText &&
    headerText.length <= 20 &&
    !headerText.includes('copy') &&
    /^[a-z0-9+#._-]+$/.test(headerText)
  ) {
    return headerText;
  }

  // Gemini <code-block> sometimes has a header label sibling or child
  const parentCodeBlock = preEl.closest('code-block, .code-block');
  if (parentCodeBlock) {
    const label = parentCodeBlock.querySelector('.code-block-decoration span, [class*="language"]');
    const labelText = (label?.textContent || '').trim().toLowerCase();
    if (labelText && labelText.length <= 20 && !labelText.includes('copy')) {
      return labelText;
    }
  }

  return 'text';
}

function extractPureCodeFromPre(preEl: Element): string {
  const codeEl = preEl.querySelector('code');
  if (codeEl) {
    return (codeEl.textContent || '').replace(/\u00a0/g, ' ').replace(/\r\n/g, '\n').trimEnd();
  }
  // Clone and strip non-code UI buttons like "Copy code"
  const clone = preEl.cloneNode(true) as Element;
  clone.querySelectorAll('button, .code-block-decoration').forEach((n) => n.remove());
  return (clone.textContent || '').replace(/\u00a0/g, ' ').replace(/\r\n/g, '\n').trimEnd();
}

function serializeTable(tableEl: Element): string {
  const rows = Array.from(tableEl.querySelectorAll('tr'));
  if (rows.length === 0) return '';

  const matrix = rows.map((tr) =>
    Array.from(tr.querySelectorAll('th, td')).map((cell) =>
      (cell.textContent || '').replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim()
    )
  );

  if (matrix.length === 0 || matrix[0].length === 0) return '';
  const colCount = Math.max(...matrix.map((r) => r.length));
  const normalizeRow = (r: string[]) =>
    `| ${Array.from({ length: colCount }, (_, i) => r[i] || '').join(' | ')} |`;

  const header = normalizeRow(matrix[0]);
  const sep = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
  const body = matrix.slice(1).map(normalizeRow);
  return `\n${[header, sep, ...body].join('\n')}\n`;
}

export function serializeDomElementToMarkdown(root: Element): ExtractedNodeContent {
  const codeBlocks: Array<{ language: string; code: string }> = [];
  const links: Array<{ text: string; url: string }> = [];
  const formulas: string[] = [];

  function walk(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent || '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }

    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    // Ignore hidden/sr-only or UI buttons like "Copy code"
    if (
      tag === 'button' ||
      tag === 'svg' ||
      tag === 'style' ||
      tag === 'script' ||
      el.getAttribute('aria-hidden') === 'true'
    ) {
      // Exception: KaTeX keeps accessible MathML inside aria-hidden=false or annotation inside katex
      const texAnnotation = el.querySelector('annotation[encoding="application/x-tex"]');
      if (texAnnotation && el.classList.contains('katex')) {
        const tex = (texAnnotation.textContent || '').trim();
        if (tex) {
          formulas.push(tex);
          return el.classList.contains('katex-display') ? `\n$$\n${tex}\n$$\n` : `$${tex}$`;
        }
      }
      return '';
    }

    // KaTeX math container
    if (el.classList.contains('katex') || el.classList.contains('math-inline') || el.classList.contains('math-block')) {
      const tex =
        el.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim() ||
        el.getAttribute('data-math')?.trim();
      if (tex) {
        formulas.push(tex);
        const isDisplay = el.classList.contains('katex-display') || el.classList.contains('math-block');
        return isDisplay ? `\n$$\n${tex}\n$$\n` : `$${tex}$`;
      }
    }

    // Code block (<pre>)
    if (tag === 'pre') {
      const language = detectCodeLanguageFromPre(el);
      const code = extractPureCodeFromPre(el);
      if (code.trim()) {
        codeBlocks.push({ language, code });
        return `\n\`\`\`${language}\n${code}\n\`\`\`\n`;
      }
      return '';
    }

    // Inline code
    if (tag === 'code') {
      const text = (el.textContent || '').trim();
      return text ? `\`${text}\`` : '';
    }

    // Headings
    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag[1]);
      const inner = Array.from(el.childNodes).map(walk).join('').replace(/\s+/g, ' ').trim();
      return inner ? `\n${'#'.repeat(level)} ${inner}\n` : '';
    }

    // Links
    if (tag === 'a') {
      const href = (el as HTMLAnchorElement).href || el.getAttribute('href') || '';
      const text = Array.from(el.childNodes).map(walk).join('').replace(/\s+/g, ' ').trim();
      if (href && /^https?:\/\//i.test(href)) {
        links.push({ text: text || href, url: href });
        return `[${text || href}](${href})`;
      }
      return text;
    }

    // Bold / Italic
    if (tag === 'strong' || tag === 'b') {
      const inner = Array.from(el.childNodes).map(walk).join('').trim();
      return inner ? `**${inner}**` : '';
    }
    if (tag === 'em' || tag === 'i') {
      const inner = Array.from(el.childNodes).map(walk).join('').trim();
      return inner ? `*${inner}*` : '';
    }

    // Lists
    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .map((li, idx) => {
          const prefix = tag === 'ol' ? `${idx + 1}. ` : '- ';
          const content = Array.from(li.childNodes).map(walk).join('').trim();
          return `${prefix}${content.replace(/\n+/g, '\n  ')}`;
        });
      return items.length ? `\n${items.join('\n')}\n` : '';
    }

    if (tag === 'blockquote') {
      const inner = Array.from(el.childNodes).map(walk).join('').trim();
      if (!inner) return '';
      return `\n${inner
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n')}\n`;
    }

    if (tag === 'table') {
      return serializeTable(el);
    }

    if (tag === 'br') return '\n';
    if (tag === 'hr') return '\n---\n';

    const inner = Array.from(el.childNodes).map(walk).join('');
    if (tag === 'p' || tag === 'div' || tag === 'section') {
      const trimmed = inner.trim();
      return trimmed ? `\n${trimmed}\n` : '';
    }

    return inner;
  }

  const rawMarkdown = walk(root);
  const markdown = rawMarkdown
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();

  return {
    markdown,
    codeBlocks,
    links,
    formulas
  };
}
