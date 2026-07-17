import React from 'react';

interface CodeBlockProps {
  header?: string;
  code: string;
}

export default function CodeBlock({ header, code }: CodeBlockProps) {
  return (
    <div className="bg-zinc-50 dark:bg-[#141414] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-sm">
      {header && (
        <div className="bg-zinc-100 dark:bg-[#1a1a1a] px-4 py-2 border-b border-zinc-200 dark:border-zinc-800/50">
          <span className="text-xs text-zinc-500 dark:text-zinc-500 font-mono">{header}</span>
        </div>
      )}
      <div className="p-5 overflow-x-auto">
        <pre className="text-[13px] leading-relaxed font-mono">
          <code dangerouslySetInnerHTML={{ __html: code }} />
        </pre>
      </div>
    </div>
  );
}
