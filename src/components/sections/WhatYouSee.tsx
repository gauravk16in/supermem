import { motion } from 'motion/react';
import CodeBlock from '../ui/CodeBlock';

const codeOutput = `<span class="text-zinc-700 dark:text-zinc-300">This proposal may go against how the project usually works.

Found related discussions in this repository:

- Maintainers previously pushed back on adding a new dependency here
- Similar changes were asked to stay outside the model layer
- A smaller change through the existing request utility may fit better</span>`;

export default function WhatYouSee() {
  return (
    <section id="what-you-see" className="py-24 border-t border-zinc-200 dark:border-zinc-800/50">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-100px" }}
        transition={{ duration: 0.5 }}
      >
        <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 mb-6">What you see</h2>
        <p className="text-[13px] text-zinc-600 dark:text-zinc-400 mb-8 leading-relaxed max-w-2xl">
          Not a black-box score. Just useful context.
        </p>

        <div className="mb-6">
          <CodeBlock code={codeOutput} />
        </div>

        <p className="text-[13px] text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
          Every point links back to the original GitHub discussion so you can check it yourself.
        </p>
      </motion.div>
    </section>
  );
}
