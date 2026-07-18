import { motion } from 'motion/react';
import CodeBlock from '../ui/CodeBlock';

const codeDemo = `<span class="text-zinc-500 dark:text-zinc-400"># Start Supermemory in a separate terminal</span>
<span class="text-zinc-700 dark:text-zinc-300">npx supermemory local</span>

<span class="text-zinc-500 dark:text-zinc-400"># Install deps, build, and link the CLI</span>
<span class="text-zinc-700 dark:text-zinc-300">npm install && npm run build && npm link</span>

<span class="text-zinc-500 dark:text-zinc-400"># Prepare an issue for an agent</span>
<span class="text-zinc-700 dark:text-zinc-300">receipts prepare-issue &lt;owner&gt;/&lt;repo&gt; &lt;issue-id&gt;</span>

<span class="text-zinc-500 dark:text-zinc-400"># Vibe-check a proposal</span>
<span class="text-zinc-700 dark:text-zinc-300">receipts check https://github.com/&lt;owner&gt;/&lt;repo&gt;/issues/123 \\
  --proposal "Add the foo package and refactor the model layer"</span>`;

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
          Set up the local CLI, extract unspoken rules from an issue thread, and predict PR success before writing code.
        </p>
      </motion.div>
    </section>
  );
}
