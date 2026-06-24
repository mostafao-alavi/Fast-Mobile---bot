/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Home, Swords, User } from "lucide-react";
import { useAppStore } from "../store";
import { getTranslation } from "../lib/localization";

interface BottomNavProps {
  activeTab: "home" | "match" | "profile";
  setActiveTab: (tab: "home" | "match" | "profile") => void;
  matchStatus: string;
}

export default function BottomNav({ activeTab, setActiveTab, matchStatus }: BottomNavProps) {
  const language = useAppStore((state) => state.language);
  const t = getTranslation(language);

  interface TabItem {
    id: "home" | "match" | "profile";
    label: string;
    icon: typeof Home;
    badge?: string | null;
  }

  const tabs: TabItem[] = [
    { id: "home", label: t.navHome, icon: Home },
    { 
      id: "match", 
      label: t.navMatch, 
      icon: Swords,
      badge: matchStatus === "searching" ? "🔍" : matchStatus === "matched" ? "⚡️" : null 
    },
    { id: "profile", label: t.navProfile, icon: User }
  ];

  return (
    <nav className="absolute bottom-0 left-0 right-0 bg-[#0c1020]/95 backdrop-blur-md border-t-2 border-[#232e54] pb-safe-bottom z-40 shadow-[0_-8px_32px_rgba(0,0,0,0.5)]">
      <div className="max-w-md mx-auto flex items-center justify-around py-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center gap-1 py-1 px-4 relative transition-all duration-150 cursor-pointer ${
                isActive 
                  ? "text-[#ffcc00] scale-105" 
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <div className="relative">
                <div className={`p-1.5 rounded-xl transition-all ${
                  isActive 
                    ? "bg-amber-500/10 border-2 border-[#ffcc00] shadow-[0_0_12px_rgba(255,204,0,0.2)]" 
                    : "border-2 border-transparent"
                }`}>
                  <Icon className="w-5 h-5" />
                </div>
                {tab.badge && (
                  <span className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[9px] w-4.5 h-4.5 flex items-center justify-center rounded-full border-2 border-[#ffcc00] font-black animate-pulse">
                    {tab.badge}
                  </span>
                )}
              </div>
              <span className={`text-[10px] font-sans font-black tracking-wide uppercase ${isActive ? "text-[#ffcc00]" : "text-slate-400"}`}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
