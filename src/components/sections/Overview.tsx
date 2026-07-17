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
        <video 
          className="w-full h-full object-cover"
          autoPlay 
          loop 
          muted 
          playsInline
          poster="https://placehold.co/1920x1080/1a1a1a/333333?text=Video+Placeholder"
        >
          {/* Replace with actual source tag when you have a video URL:
              <source src="your-video.mp4" type="video/mp4" /> 
          */}
          Your browser does not support the video tag.
        </video>
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <p className="text-zinc-500 dark:text-zinc-500 font-medium text-[13px] bg-white/80 dark:bg-black/50 px-4 py-2 rounded-md backdrop-blur-sm">
            Video Placeholder (Replace with your video)
          </p>
        </div>
      </motion.div>
    </section>
  );
}
