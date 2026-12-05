"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { useOnClickOutside } from "usehooks-ts";
import { cn } from "@/lib/utils";

interface Tab {
  title: string;
  icon: LucideIcon;
  type?: never;
}

interface Separator {
  type: "separator";
  title?: never;
  icon?: never;
}

export type TabItem = Tab | Separator;

interface ExpandableTabsProps {
  tabs: TabItem[];
  label: string;
  className?: string;
  activeColor?: string;
  selectedIndex?: number | null;
  collapseOnOutside?: boolean;
  onChange?: (index: number | null) => void;
}

const collapsed = { width: 0, opacity: 0 };
const expanded = { width: "auto", opacity: 1 };
const spring = { type: "spring", bounce: 0, duration: 0.42 } as const;

export function ExpandableTabs({
  tabs,
  label,
  className,
  activeColor,
  selectedIndex,
  collapseOnOutside = true,
  onChange,
}: ExpandableTabsProps) {
  const [uncontrolledIndex, setUncontrolledIndex] = React.useState<number | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const selected = selectedIndex === undefined ? uncontrolledIndex : selectedIndex;

  function select(index: number | null) {
    if (selectedIndex === undefined) setUncontrolledIndex(index);
    onChange?.(index);
  }

  // The hook handles null refs at runtime, but its types predate React 19.
  useOnClickOutside(ref as React.RefObject<HTMLDivElement>, () => {
    if (collapseOnOutside && selected !== null) select(null);
  });

  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      className={cn("expandable-tabs inline-flex max-w-full flex-wrap items-center", className)}
    >
      {tabs.map((tab, index) => {
        if (tab.type === "separator") {
          return <span key={index} className="expandable-divider" aria-hidden="true" />;
        }

        const Icon = tab.icon;
        const isSelected = selected === index;

        return (
          <button
            key={tab.title}
            type="button"
            title={tab.title}
            aria-label={tab.title}
            aria-pressed={isSelected}
            onClick={() => select(index)}
            className={cn("expandable-option inline-flex items-center text-sm font-medium", isSelected && activeColor)}
          >
            <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
            <AnimatePresence initial={false}>
              {isSelected && (
                <motion.span
                  aria-hidden="true"
                  className="expandable-caption overflow-hidden"
                  initial={reducedMotion ? false : collapsed}
                  animate={expanded}
                  exit={collapsed}
                  transition={reducedMotion ? { duration: 0 } : spring}
                >
                  <span>{tab.title}</span>
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        );
      })}
    </div>
  );
}
