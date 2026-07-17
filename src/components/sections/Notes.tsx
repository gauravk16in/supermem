import { motion } from 'motion/react';

export default function Notes() {
  return (
    <section id="notes" className="py-24 border-t border-zinc-200 dark:border-zinc-800/50">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-100px" }}
        transition={{ duration: 0.5 }}
      >
        <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 mb-6">Notes</h2>
        <p className="text-zinc-600 dark:text-zinc-400 mb-2 text-[13px] leading-relaxed max-w-2xl">
          Receipts does not replace maintainers.
        </p>
        <p className="text-zinc-600 dark:text-zinc-400 text-[13px] leading-relaxed max-w-2xl">
          It helps you arrive with better context.
        </p>
      </motion.div>
    </section>
  );
}
