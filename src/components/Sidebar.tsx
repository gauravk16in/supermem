import { ArrowUpRight, Sun, Moon } from 'lucide-react';
import Logo from './ui/Logo';
import { useEffect, useState } from 'react';

const navItems = [
  { label: 'Overview', href: '#overview' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'What you see', href: '#what-you-see' },
  { label: 'Why it matters', href: '#why-it-matters' },
  { label: 'Get started', href: '#get-started' },
  { label: 'For open source', href: '#for-open-source' },
  { label: 'Notes', href: '#notes' },
];

const externalLinks = [
  { label: 'GitHub', href: 'https://github.com/gauravk16in/receipts' },
];

export default function Sidebar() {
  const [activeSection, setActiveSection] = useState('#overview');
  const [isDark, setIsDark] = useState(true);

  useEffect(() => {
    // Initial check
    if (document.documentElement.classList.contains('dark')) {
      setIsDark(true);
    } else {
      // Since default is dark, let's enforce it if not set
      document.documentElement.classList.add('dark');
      setIsDark(true);
    }
  }, []);

  const toggleTheme = () => {
    if (isDark) {
      document.documentElement.classList.remove('dark');
      setIsDark(false);
    } else {
      document.documentElement.classList.add('dark');
      setIsDark(true);
    }
  };

  useEffect(() => {
    const handleScroll = () => {
      const sections = navItems.map(item => {
        const id = item.href.substring(1);
        const el = document.getElementById(id);
        return { id, el };
      }).filter(s => s.el);

      let currentId = navItems[0].href;
      for (const section of sections) {
        if (!section.el) continue;
        const rect = section.el.getBoundingClientRect();
        // If the top of the section is above the middle of the screen, it is the active one
        if (rect.top <= window.innerHeight * 0.4) {
          currentId = `#${section.id}`;
        }
      }
      setActiveSection(currentId);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    // Trigger once on mount
    handleScroll();

    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <aside className="w-64 fixed inset-y-0 left-0 bg-white dark:bg-[#0a0a0a] border-r border-zinc-200 dark:border-transparent flex flex-col justify-between py-12 px-8 z-50">
      <div>
        <Logo />
        <nav className="space-y-4">
          <ul className="space-y-4">
            {navItems.map((item) => (
              <li key={item.label}>
                <a
                  href={item.href}
                  className={`text-sm transition-all duration-300 ${
                    activeSection === item.href
                      ? 'text-zinc-900 dark:text-zinc-50 font-medium drop-shadow-sm dark:drop-shadow-[0_0_8px_rgba(255,255,255,0.4)]'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="pt-8 space-y-4">
            {externalLinks.map((item) => (
              <a
                key={item.label}
                href={item.href}
                className="flex items-center gap-1.5 text-sm text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
              >
                {item.label}
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            ))}
          </div>
        </nav>
      </div>

      <div className="fixed bottom-8 left-8 z-50">
        <button 
          onClick={toggleTheme}
          className="text-zinc-500 dark:text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300 transition-colors flex items-center justify-center p-2 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800/50"
          aria-label="Toggle theme"
        >
          {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
      </div>
    </aside>
  );
}
