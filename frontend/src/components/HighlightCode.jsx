// src/components/MarkdownRenderer.jsx
import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";

export default function HighlightCode({ content }) {
  const handleCopy = (code) => {
    navigator.clipboard.writeText(code);
  };

  return (
    <ReactMarkdown
      className="prose prose-sm max-w-none"
      remarkPlugins={[remarkGfm]}
      components={{
        code({ node, inline, className, children, ...props }) {
          const match = /language-(\w+)/.exec(className || "");
          const code = String(children).replace(/\n$/, "");

          return !inline && match ? (
            <div className="relative group">
              <button
                onClick={() => handleCopy(code)}
                className="absolute right-2 top-2 text-xs bg-gray-800 text-white px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition"
              >
                Copy
              </button>
              <SyntaxHighlighter
                style={oneDark}
                language={match[1]}
                PreTag="div"
                {...props}
              >
                {code}
              </SyntaxHighlighter>
            </div>
          ) : (
            <code className="bg-gray-100 rounded px-1 py-0.5">{children}</code>
          );
        },
      }}
    >
      {content}
    </ReactMarkdown>
  );
}
