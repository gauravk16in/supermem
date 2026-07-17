import { Receipt } from 'lucide-react';

export default function Logo() {
  return (
    <div className="flex items-center gap-3 font-medium text-[15px] tracking-wide text-zinc-900 dark:text-zinc-100 mb-10 mt-2">
      <Receipt className="w-5 h-5 text-zinc-900 dark:text-zinc-100" />
      Receipts
    </div>
  );
}
