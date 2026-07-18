import { motion } from 'motion/react';
import CodeBlock from '../ui/CodeBlock';

const codeAsk = `<span class="text-zinc-700 dark:text-zinc-300">“Add a new HTTP client dependency and refactor the model layer.”</span>`;

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="py-24 border-t border-zinc-200 dark:border-zinc-800/50">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-100px" }}
        transition={{ duration: 0.5 }}
      >
        <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 mb-8">How it works</h2>
        
        <div className="mb-12 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800/50 bg-zinc-50 dark:bg-[#141414] p-4 flex justify-center">
          <img src="/architecture.png" alt="Receipts Architecture" className="max-w-full h-auto rounded-lg shadow-sm" />
        </div>

        <div className="space-y-12">
          <div>
            <h3 className="text-zinc-800 dark:text-zinc-200 font-medium mb-3 text-[13px]">Paste a proposal</h3>
            <p className="text-zinc-600 dark:text-zinc-400 text-[13px] leading-relaxed max-w-2xl mb-4">
              Describe the change you want to make.
            </p>
            <CodeBlock code={codeAsk} />
          </div>
          
          <div>
            <h3 className="text-zinc-800 dark:text-zinc-200 font-medium mb-3 text-[13px]">Receipts checks the history</h3>
            <p className="text-zinc-600 dark:text-zinc-400 text-[13px] leading-relaxed max-w-2xl mb-4">
              It looks through public GitHub issues, pull requests, and maintainer feedback to find similar decisions.
            </p>
          </div>
          
          <div>
            <h3 className="text-zinc-800 dark:text-zinc-200 font-medium mb-3 text-[13px]">Review what it found</h3>
            <p className="text-zinc-600 dark:text-zinc-400 text-[13px] leading-relaxed max-w-2xl mb-4">
              Instead of guessing, you see the patterns directly:
            </p>
            <ul className="space-y-2">
              <li className="flex items-start">
                <span className="text-zinc-400 dark:text-zinc-600 mr-3 mt-0.5">•</span>
                <span className="text-zinc-600 dark:text-zinc-400 text-[13px]">similar changes that were rejected</span>
              </li>
              <li className="flex items-start">
                <span className="text-zinc-400 dark:text-zinc-600 mr-3 mt-0.5">•</span>
                <span className="text-zinc-600 dark:text-zinc-400 text-[13px]">repeated maintainer concerns</span>
              </li>
              <li className="flex items-start">
                <span className="text-zinc-400 dark:text-zinc-600 mr-3 mt-0.5">•</span>
                <span className="text-zinc-600 dark:text-zinc-400 text-[13px]">architectural boundaries the project keeps protecting</span>
              </li>
              <li className="flex items-start">
                <span className="text-zinc-400 dark:text-zinc-600 mr-3 mt-0.5">•</span>
                <span className="text-zinc-600 dark:text-zinc-400 text-[13px]">a safer direction based on past discussions</span>
              </li>
            </ul>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
