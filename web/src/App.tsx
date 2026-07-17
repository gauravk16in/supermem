/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { StrictMode } from 'react';
import Sidebar from './components/Sidebar';
import Overview from './components/sections/Overview';
import HowItWorks from './components/sections/HowItWorks';
import WhatYouSee from './components/sections/WhatYouSee';
import WhyItMatters from './components/sections/WhyItMatters';
import GetStarted from './components/sections/GetStarted';
import OpenSource from './components/sections/OpenSource';
import Notes from './components/sections/Notes';

export default function App() {
  return (
    <div className="flex min-h-screen bg-white dark:bg-[#0a0a0a] text-zinc-900 dark:text-zinc-50 font-sans selection:bg-zinc-200 dark:selection:bg-zinc-800 selection:text-zinc-900 dark:selection:text-zinc-50">
      <Sidebar />
      <main className="flex-1 ml-64 pl-12 pr-8 lg:pl-24 lg:pr-16 py-12">
        <div className="max-w-[800px]">
          <Overview />
          <HowItWorks />
          <WhatYouSee />
          <WhyItMatters />
          <GetStarted />
          <OpenSource />
          <Notes />
        </div>
      </main>
    </div>
  );
}

