import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyTextSafely } from '../core/copyText.ts';

interface MarkdownMathViewProps {
  content: string;
  isAr?: boolean;
  className?: string;
}

const LATEX_SYMBOLS: Array<[RegExp, string]> = [
  [/\\alpha\b/g, 'α'],
  [/\\beta\b/g, 'β'],
  [/\\gamma\b/g, 'γ'],
  [/\\Gamma\b/g, 'Γ'],
  [/\\delta\b/g, 'δ'],
  [/\\Delta\b/g, 'Δ'],
  [/\\epsilon\b/g, 'ε'],
  [/\\varepsilon\b/g, 'ε'],
  [/\\zeta\b/g, 'ζ'],
  [/\\eta\b/g, 'η'],
  [/\\theta\b/g, 'θ'],
  [/\\Theta\b/g, 'Θ'],
  [/\\iota\b/g, 'ι'],
  [/\\kappa\b/g, 'κ'],
  [/\\lambda\b/g, 'λ'],
  [/\\Lambda\b/g, 'Λ'],
  [/\\mu\b/g, 'μ'],
  [/\\nu\b/g, 'ν'],
  [/\\xi\b/g, 'ξ'],
  [/\\pi\b/g, 'π'],
  [/\\Pi\b/g, 'Π'],
  [/\\rho\b/g, 'ρ'],
  [/\\sigma\b/g, 'σ'],
  [/\\Sigma\b/g, 'Σ'],
  [/\\tau\b/g, 'τ'],
  [/\\upsilon\b/g, 'υ'],
  [/\\phi\b/g, 'φ'],
  [/\\varphi\b/g, 'φ'],
  [/\\Phi\b/g, 'Φ'],
  [/\\chi\b/g, 'χ'],
  [/\\psi\b/g, 'ψ'],
  [/\\Psi\b/g, 'Ψ'],
  [/\\omega\b/g, 'ω'],
  [/\\Omega\b/g, 'Ω'],
  [/\\times\b/g, '×'],
  [/\\cdot\b/g, '·'],
  [/\\div\b/g, '÷'],
  [/\\pm\b/g, '±'],
  [/\\mp\b/g, '∓'],
  [/\\leq\b/g, '≤'],
  [/\\le\b/g, '≤'],
  [/\\geq\b/g, '≥'],
  [/\\ge\b/g, '≥'],
  [/\\neq\b/g, '≠'],
  [/\\ne\b/g, '≠'],
  [/\\approx\b/g, '≈'],
  [/\\equiv\b/g, '≡'],
  [/\\propto\b/g, '∝'],
  [/\\infty\b/g, '∞'],
  [/\\partial\b/g, '∂'],
  [/\\nabla\b/g, '∇'],
  [/\\int\b/g, '∫'],
  [/\\sum\b/g, '∑'],
  [/\\prod\b/g, '∏'],
  [/\\forall\b/g, '∀'],
  [/\\exists\b/g, '∃'],
  [/\\in\b/g, '∈'],
  [/\\notin\b/g, '∉'],
  [/\\subset\b/g, '⊂'],
  [/\\subseteq\b/g, '⊆'],
  [/\\cup\b/g, '∪'],
  [/\\cap\b/g, '∩'],
  [/\\rightarrow\b|\\to\b/g, '→'],
  [/\\leftarrow\b/g, '←'],
  [/\\leftrightarrow\b/g, '↔'],
  [/\\Rightarrow\b/g, '⇒'],
  [/\\Leftrightarrow\b/g, '⇔'],
  [/\\therefore\b/g, '∴'],
  [/\\because\b/g, '∵'],
  [/\\degree\b|\\circ\b/g, '°'],
  [/\\sin\b/g, 'sin'],
  [/\\cos\b/g, 'cos'],
  [/\\tan\b/g, 'tan'],
  [/\\log\b/g, 'log'],
  [/\\ln\b/g, 'ln'],
  [/\\lim\b/g, 'lim'],
  [/\\max\b/g, 'max'],
  [/\\min\b/g, 'min'],
  [/\\left\s*/g, ''],
  [/\\right\s*/g, ''],
  [/\\ldots\b|\\dots\b/g, '…'],
  [/\\%/g, '%'],
  [/\\,|\\;|\\:|\\quad\b|\\qquad\b/g, ' '],
];

function replaceLatexTextCommands(raw: string): string {
  let out = raw;
  for (const [re, sym] of LATEX_SYMBOLS) {
    out = out.replace(re, sym);
  }
  out = out.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^{}]*)\}/g, '$1');
  out = out.replace(/\\vec\{([^{}]*)\}/g, '$1⃗');
  out = out.replace(/\\bar\{([^{}]*)\}/g, '$1̄');
  out = out.replace(/\\hat\{([^{}]*)\}/g, '$1̂');
  return out;
}

function readBalancedGroup(str: string, startIndex: number): { content: string; endIndex: number } | null {
  if (str[startIndex] !== '{') return null;
  let depth = 0;
  for (let i = startIndex; i < str.length; i++) {
    if (str[i] === '{') depth++;
    else if (str[i] === '}') {
      depth--;
      if (depth === 0) {
        return { content: str.slice(startIndex + 1, i), endIndex: i + 1 };
      }
    }
  }
  return null;
}

function renderMathNodes(expr: string, keyPrefix = 'm'): React.ReactNode[] {
  const clean = replaceLatexTextCommands(expr.trim());
  const nodes: React.ReactNode[] = [];
  let buffer = '';
  let i = 0;
  let k = 0;

  const flushBuffer = () => {
    if (buffer) {
      nodes.push(<React.Fragment key={`${keyPrefix}-t-${k++}`}>{buffer}</React.Fragment>);
      buffer = '';
    }
  };

  while (i < clean.length) {
    if (clean.startsWith('\\frac', i)) {
      let cursor = i + 5;
      while (cursor < clean.length && clean[cursor] === ' ') cursor++;
      const numGroup = readBalancedGroup(clean, cursor);
      if (numGroup) {
        let denCursor = numGroup.endIndex;
        while (denCursor < clean.length && clean[denCursor] === ' ') denCursor++;
        const denGroup = readBalancedGroup(clean, denCursor);
        if (denGroup) {
          flushBuffer();
          nodes.push(
            <span
              key={`${keyPrefix}-f-${k++}`}
              className="inline-flex flex-col items-center justify-center align-middle mx-1 leading-tight"
            >
              <span className="px-1 border-b border-current text-[0.88em]">
                {renderMathNodes(numGroup.content, `${keyPrefix}-n-${k}`)}
              </span>
              <span className="px-1 text-[0.88em] pt-0.5">
                {renderMathNodes(denGroup.content, `${keyPrefix}-d-${k}`)}
              </span>
            </span>
          );
          i = denGroup.endIndex;
          continue;
        }
      }
    }

    if (clean.startsWith('\\sqrt', i)) {
      let cursor = i + 5;
      while (cursor < clean.length && clean[cursor] === ' ') cursor++;
      const radGroup = readBalancedGroup(clean, cursor);
      if (radGroup) {
        flushBuffer();
        nodes.push(
          <span key={`${keyPrefix}-s-${k++}`} className="inline-flex items-baseline mx-0.5">
            <span aria-hidden="true">√</span>
            <span className="border-t border-current px-0.5">
              {renderMathNodes(radGroup.content, `${keyPrefix}-sr-${k}`)}
            </span>
          </span>
        );
        i = radGroup.endIndex;
        continue;
      }
    }

    if (clean[i] === '^' || clean[i] === '_') {
      const isSup = clean[i] === '^';
      let cursor = i + 1;
      if (clean[cursor] === '{') {
        const grp = readBalancedGroup(clean, cursor);
        if (grp) {
          flushBuffer();
          const Tag = isSup ? 'sup' : 'sub';
          nodes.push(
            <Tag key={`${keyPrefix}-sc-${k++}`} className="text-[0.75em] mx-px">
              {renderMathNodes(grp.content, `${keyPrefix}-sg-${k}`)}
            </Tag>
          );
          i = grp.endIndex;
          continue;
        }
      } else if (cursor < clean.length && /[a-zA-Z0-9+\-°*]/.test(clean[cursor])) {
        flushBuffer();
        const Tag = isSup ? 'sup' : 'sub';
        nodes.push(
          <Tag key={`${keyPrefix}-sc-${k++}`} className="text-[0.75em]">
            {clean[cursor]}
          </Tag>
        );
        i = cursor + 1;
        continue;
      }
    }

    buffer += clean[i];
    i++;
  }

  flushBuffer();
  return nodes;
}

function renderInlineMarkdownAndMath(text: string, keyPrefix = 'in'): React.ReactNode[] {
  // Split inline code, block/inline math ($...$, \(...\)), bold (**...**), italic (*...*), links
  const tokenRegex =
    /(`[^`\n]+`|\$\$[\s\S]+?\$\$|\\\([\s\S]+?\\\)|\$[^\n$]+?\$|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\([^)\s]+\))/g;
  const parts: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let k = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];

    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`${keyPrefix}-c-${k++}`}
          dir="ltr"
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-sky-700 dark:text-sky-300 font-mono text-[0.86em]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (
      (token.startsWith('$$') && token.endsWith('$$')) ||
      (token.startsWith('\\(') && token.endsWith('\\)')) ||
      (token.startsWith('$') && token.endsWith('$'))
    ) {
      const inner = token.startsWith('$$')
        ? token.slice(2, -2)
        : token.startsWith('\\(')
          ? token.slice(2, -2)
          : token.slice(1, -1);
      parts.push(
        <span
          key={`${keyPrefix}-m-${k++}`}
          dir="ltr"
          className="inline-block px-1.5 py-0.5 mx-0.5 rounded-md bg-sky-50/70 dark:bg-sky-950/50 text-slate-900 dark:text-sky-100 font-serif text-[0.95em] tracking-wide"
        >
          {renderMathNodes(inner, `${keyPrefix}-im-${k}`)}
        </span>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-b-${k++}`} className="font-bold text-slate-950 dark:text-white">
          {renderInlineMarkdownAndMath(token.slice(2, -2), `${keyPrefix}-bi-${k}`)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={`${keyPrefix}-i-${k++}`} className="italic">
          {renderInlineMarkdownAndMath(token.slice(1, -1), `${keyPrefix}-ii-${k}`)}
        </em>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]\n]+)\]\(([^)\s]+)\)$/);
      if (linkMatch) {
        const [, label, href] = linkMatch;
        const safeHref = /^https?:\/\//i.test(href) ? href : '#';
        parts.push(
          <a
            key={`${keyPrefix}-a-${k++}`}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-600 dark:text-sky-400 underline underline-offset-2 hover:text-sky-700"
          >
            {label}
          </a>
        );
      } else {
        parts.push(token);
      }
    }

    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }

  return parts;
}

function CodeBlockCard({ code, lang, isAr }: { code: string; lang: string; isAr: boolean }) {
  const [copied, setCopied] = useState(false);

  return (
    <div dir="ltr" className="my-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-950 text-slate-100 overflow-hidden text-xs">
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-[11px] text-slate-400">
        <span className="font-mono uppercase">{lang || 'code'}</span>
        <button
          type="button"
          onClick={() => {
            void copyTextSafely(code).then((ok) => {
              if (!ok) return;
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            });
          }}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-slate-800 text-slate-300 cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? (isAr ? 'نُسخ' : 'Copied') : isAr ? 'نسخ' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto font-mono leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.includes('|') && (trimmed.startsWith('|') || trimmed.split('|').length >= 3);
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(trimmed);
}

function parseTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

export const MarkdownMathView: React.FC<MarkdownMathViewProps> = ({
  content,
  isAr = true,
  className = '',
}) => {
  const normalized = content.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced Code Block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <CodeBlockCard
          key={`blk-${blockKey++}`}
          code={codeLines.join('\n')}
          lang={lang}
          isAr={isAr}
        />
      );
      continue;
    }

    // Block Math ($$ ... $$ or \[ ... \])
    if (trimmed.startsWith('$$') || trimmed.startsWith('\\[')) {
      const endDelim = trimmed.startsWith('$$') ? '$$' : '\\]';
      const startLen = 2;
      if (trimmed.length > startLen && trimmed.endsWith(endDelim)) {
        const inner = trimmed.slice(startLen, -endDelim.length);
        blocks.push(
          <div
            key={`blk-${blockKey++}`}
            dir="ltr"
            className="my-2.5 px-4 py-3 rounded-xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200/70 dark:border-sky-800/70 text-center overflow-x-auto font-serif text-base text-slate-900 dark:text-sky-100"
          >
            {renderMathNodes(inner, `bm-${blockKey}`)}
          </div>
        );
        i++;
        continue;
      }

      const mathLines: string[] = [trimmed.slice(startLen)];
      i++;
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (cur.endsWith(endDelim)) {
          mathLines.push(cur.slice(0, -endDelim.length));
          i++;
          break;
        }
        mathLines.push(cur);
        i++;
      }
      blocks.push(
        <div
          key={`blk-${blockKey++}`}
          dir="ltr"
          className="my-2.5 px-4 py-3 rounded-xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200/70 dark:border-sky-800/70 text-center overflow-x-auto font-serif text-base text-slate-900 dark:text-sky-100"
        >
          {renderMathNodes(mathLines.join(' '), `bm-${blockKey}`)}
        </div>
      );
      continue;
    }

    // Markdown Table
    if (
      i + 1 < lines.length &&
      isTableRow(line) &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = parseTableCells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i]) && lines[i].trim() !== '') {
        rows.push(parseTableCells(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={`blk-${blockKey++}`}
          className="my-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-x-auto"
        >
          <table className="w-full text-xs sm:text-sm border-collapse text-start">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100">
              <tr>
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className="px-3 py-2 font-bold border-b border-slate-200 dark:border-slate-700 whitespace-nowrap"
                  >
                    {renderInlineMarkdownAndMath(h, `th-${blockKey}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="bg-white dark:bg-slate-900/60">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-slate-700 dark:text-slate-200 align-top">
                      {renderInlineMarkdownAndMath(row[cIdx] ?? '', `td-${blockKey}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Horizontal Rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`blk-${blockKey++}`} className="my-3 border-slate-200 dark:border-slate-800" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      const cls =
        level === 1
          ? 'text-base sm:text-lg font-bold text-slate-950 dark:text-white mt-3 mb-1.5'
          : level === 2
            ? 'text-[15px] sm:text-base font-bold text-slate-900 dark:text-slate-100 mt-2.5 mb-1'
            : 'text-sm font-bold text-slate-800 dark:text-slate-200 mt-2 mb-1';
      blocks.push(
        <div key={`blk-${blockKey++}`} dir="auto" className={cls}>
          {renderInlineMarkdownAndMath(headingText, `h-${blockKey}`)}
        </div>
      );
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`blk-${blockKey++}`}
          dir="auto"
          className="my-2 ps-3 border-s-3 border-sky-500/70 text-slate-600 dark:text-slate-300 text-sm space-y-1"
        >
          {quoteLines.map((q, qIdx) => (
            <p key={qIdx}>{renderInlineMarkdownAndMath(q, `bq-${blockKey}-${qIdx}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered List
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul
          key={`blk-${blockKey++}`}
          dir="auto"
          className="my-1.5 ps-5 list-disc space-y-1.5 text-sm leading-relaxed"
        >
          {items.map((item, idx) => (
            <li key={idx} className="marker:text-sky-600 dark:marker:text-sky-400">
              {renderInlineMarkdownAndMath(item, `ul-${blockKey}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered List
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push(
        <ol
          key={`blk-${blockKey++}`}
          dir="auto"
          className="my-1.5 ps-5 list-decimal space-y-1.5 text-sm leading-relaxed"
        >
          {items.map((item, idx) => (
            <li key={idx} className="marker:font-semibold marker:text-sky-600 dark:marker:text-sky-400">
              {renderInlineMarkdownAndMath(item, `ol-${blockKey}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (gather until empty line or block token)
    const paraLines: string[] = [line];
    i++;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        next.startsWith('```') ||
        next.startsWith('$$') ||
        next.startsWith('\\[') ||
        next.startsWith('>') ||
        /^#{1,4}\s+/.test(next) ||
        /^[-*•]\s+/.test(next) ||
        /^\d+[.)]\s+/.test(next) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(next) ||
        (i + 1 < lines.length && isTableRow(lines[i]) && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(lines[i]);
      i++;
    }

    blocks.push(
      <p key={`blk-${blockKey++}`} dir="auto" className="text-sm leading-relaxed break-words">
        {paraLines.map((pLine, pIdx) => (
          <React.Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInlineMarkdownAndMath(pLine, `p-${blockKey}-${pIdx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className={`space-y-2 min-w-0 select-text ${className}`}>{blocks}</div>;
};
