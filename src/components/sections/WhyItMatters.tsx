import { motion } from 'motion/react';

export default function WhyItMatters() {
  return (
    <section id="why-it-matters" className="py-24 border-t border-zinc-200 dark:border-zinc-800/50">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-100px" }}
        transition={{ duration: 0.5 }}
      >
        <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 mb-6">Why it matters</h2>
        <p className="text-zinc-600 dark:text-zinc-400 mb-4 text-[13px] leading-relaxed max-w-2xl">
          The most important rules in a project are often not written in the current file.
        </p>
        <p className="text-zinc-600 dark:text-zinc-400 mb-4 text-[13px] leading-relaxed max-w-2xl">
          They live in old pull requests, review comments, and issue threads. That means contributors repeat ideas the repo has already discussed, rejected, or moved on from.
        </p>
        <p className="text-zinc-600 dark:text-zinc-400 mb-4 text-[13px] leading-relaxed max-w-2xl">
          Receipts makes that history easier to check before you write the code.
        </p>
      </motion.div>
    </section>
  );
}
