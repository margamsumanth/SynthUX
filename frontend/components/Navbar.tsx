
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { checkBackendHealth } from "@/lib/api";

type HealthState = "checking" | "online" | "offline";

const NAV_ITEMS = [
  { href: "/", label: "Mission Control" },
  { href: "/missions", label: "Test History" },
  { href: "/defects", label: "Defects" },
];

function NavbarContent() {
  const pathname = usePathname();
  const [health, setHealth] = useState<HealthState>("checking");

  useEffect(() => {
    let active = true;

    const poll = async () => {
      try {
        await checkBackendHealth();
        if (active) setHealth("online");
      } catch {
        if (active) setHealth("offline");
      }
    };

    poll();
    const timer = setInterval(poll, 15000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const badgeStyle =
    health === "online"
      ? { dot: "bg-green-400", text: "text-green-400", label: "API Online" }
      : health === "offline"
        ? { dot: "bg-red-400", text: "text-red-400", label: "API Offline" }
        : {
            dot: "bg-yellow-400",
            text: "text-yellow-400",
            label: "Checking API...",
          };

  return (
    <header className="border-b border-white/10 bg-[#080b12]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div className="flex items-center gap-8">
          <Link href="/" className="block">
            <h1 className="text-xl font-bold tracking-wide text-white">
              SYNTH<span className="text-cyan-400">UX</span>
            </h1>
            <p className="text-xs text-gray-500">
              Autonomous UX Intelligence Platform
            </p>
          </Link>

          <nav className="flex items-center gap-2">
            {NAV_ITEMS.map((item) => {
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    isActive
                      ? "bg-cyan-500/15 text-cyan-300 border border-cyan-400/30"
                      : "text-gray-400 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-[#0b0f18] px-3 py-1.5">
          <span className={`h-2 w-2 rounded-full ${badgeStyle.dot}`} />
          <span className={`text-xs font-medium ${badgeStyle.text}`}>
            {badgeStyle.label}
          </span>
        </div>
      </div>
    </header>
  );
}

export function Navbar() {
  return (
    <Suspense
      fallback={
        <header className="min-h-20 border-b border-white/10 bg-[#080b12]" />
      }
    >
      <NavbarContent />
    </Suspense>
  );
}
