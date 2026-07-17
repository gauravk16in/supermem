import { motion } from 'motion/react';
import CodeBlock from '../ui/CodeBlock';

const codeDemo = `<span class="text-zinc-700 dark:text-zinc-300">npm install && npm run demo</span>`;

export default function GetStarted() {
  return (
    <section id="get-started" className="py-24 border-t border-zinc-200 dark:border-zinc-800/50">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-100px" }}
        transition={{ duration: 0.5 }}
      >
        <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 mb-8">Get started</h2>
        
        <div className="mb-6">
          <CodeBlock code={codeDemo} />
        </div>

        <p className="text-[13px] text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
          Run the demo, open the local app, and try a proposal against the sample project history.
        </p>
      </motion.div>
    </section>
  );
}
