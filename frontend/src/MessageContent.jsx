import { useState } from 'react';

// ```lang ... ``` blocks; while a reply is still streaming, an unclosed block counts as code.
const CODE_BLOCKS = /```([\w+#.-]*)[^\n]*\n?([\s\S]*?)(?:```|$)/g;
const INLINE_CODE = /`([^`\n]+)`/g;

// Renders an assistant reply: paragraphs, `inline code` and formatted code blocks.
function MessageContent({ text }) {
  const parts = [];
  let last = 0;

  for (const match of text.matchAll(CODE_BLOCKS)) {
    if (match.index > last) parts.push({ type: 'text', value: text.slice(last, match.index) });
    parts.push({ type: 'code', language: match[1], value: match[2].replace(/\n$/, '') });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ type: 'text', value: text.slice(last) });

  return (
    <div className="message-content">
      {parts.map((part, i) =>
        part.type === 'code' ? (
          <CodeBlock key={i} language={part.language} code={part.value} />
        ) : (
          part.value
            .split(/\n{2,}/)
            .filter((paragraph) => paragraph.trim())
            .map((paragraph, j) => <p key={`${i}-${j}`}>{withInlineCode(paragraph.trim())}</p>)
        )
      )}
    </div>
  );
}

function withInlineCode(text) {
  return text.split(INLINE_CODE).map((piece, i) => (i % 2 ? <code key={i}>{piece}</code> : piece));
}

function CodeBlock({ language, code }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="code-block">
      <div className="code-head">
        <span>{language || 'code'}</span>
        <button type="button" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default MessageContent;
