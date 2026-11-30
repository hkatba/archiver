"use client";

import { MotionConfig } from "motion/react";
import { ThemeProvider } from "next-themes";
import { SWRConfig } from "swr";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { fetcher } from "@/lib/api";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <SWRConfig value={{ fetcher, revalidateOnFocus: false, keepPreviousData: true }}>
        {/* Reduced motion: transforms and layout moves are skipped, opacity still eases */}
        <MotionConfig reducedMotion="user">
          <TooltipProvider delay={300}>
            {children}
            <Toaster position="bottom-right" offset={{ bottom: 20 }} mobileOffset={{ bottom: 88 }} />
          </TooltipProvider>
        </MotionConfig>
      </SWRConfig>
    </ThemeProvider>
  );
}
