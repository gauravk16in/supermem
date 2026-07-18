import { motion } from 'motion/react';

export default function Overview() {
  return (
    <section id="overview" className="pt-12 pb-24">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="max-w-3xl"
      >
        <h1 className="text-3xl md:text-4xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 mb-6">
          Receipts
        </h1>
        <p className="text-[15px] text-zinc-800 dark:text-zinc-200 font-medium mb-4">
          The decision history of your codebase.
        </p>
        <p className="text-[13px] text-zinc-600 dark:text-zinc-400 mb-4 leading-relaxed">
          Receipts helps you check whether a proposed change fits how a repository has evolved.
        </p>
        <p className="text-[13px] text-zinc-600 dark:text-zinc-400 mb-10 leading-relaxed max-w-2xl">
          Before you spend hours on a pull request, see what maintainers have already rejected, what constraints keep coming up, and what direction is more likely to fit.
        </p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.1 }}
        className="mb-12 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800/50 bg-zinc-50 dark:bg-[#141414] aspect-video relative"
      >
        <iframe
          className="w-full h-full object-cover"
          src="https://www.youtube.com/embed/CD3w_dsnz2Y?autoplay=1&mute=1&loop=1&playlist=CD3w_dsnz2Y"
          title="Receipts Demo"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        ></iframe>
      </motion.div>
    </section>
  );
}
