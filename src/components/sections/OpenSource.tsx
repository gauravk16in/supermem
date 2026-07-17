import { motion } from 'motion/react';

export default function OpenSource() {
  return (
    <section id="for-open-source" className="py-24 border-t border-zinc-200 dark:border-zinc-800/50">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-100px" }}
        transition={{ duration: 0.5 }}
      >
        <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 mb-6">For open source contributors</h2>
        <p className="text-zinc-600 dark:text-zinc-400 mb-6 text-[13px] leading-relaxed max-w-2xl">
          Receipts is built for people trying to understand a codebase before making a change.
        </p>
        <p className="text-zinc-600 dark:text-zinc-400 mb-6 text-[13px] leading-relaxed max-w-2xl">
          It helps you answer simple questions:
        </p>

        <ul className="space-y-3">
          <li className="flex items-start">
            <span className="text-zinc-400 dark:text-zinc-600 mr-3 mt-0.5">•</span>
            <span className="text-zinc-600 dark:text-zinc-400 text-[13px]">Has this kind of idea been rejected before?</span>
          </li>
          <li className="flex items-start">
            <span className="text-zinc-400 dark:text-zinc-600 mr-3 mt-0.5">•</span>
            <span className="text-zinc-600 dark:text-zinc-400 text-[13px]">What does this project usually avoid?</span>
          </li>
          <li className="flex items-start">
            <span className="text-zinc-400 dark:text-zinc-600 mr-3 mt-0.5">•</span>
            <span className="text-zinc-600 dark:text-zinc-400 text-[13px]">Which layer is this logic expected to live in?</span>
          </li>
          <li className="flex items-start">
            <span className="text-zinc-400 dark:text-zinc-600 mr-3 mt-0.5">•</span>
            <span className="text-zinc-600 dark:text-zinc-400 text-[13px]">Is there a smaller change that fits better?</span>
          </li>
        </ul>
      </motion.div>
    </section>
  );
}
