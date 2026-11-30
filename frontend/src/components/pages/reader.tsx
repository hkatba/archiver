"use client";

import { ArrowLeft } from "lucide-react";
import { motion, useScroll, useSpring } from "motion/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { Markdown } from "@/components/markdown";
import { MaskText, Reveal } from "@/components/motion/reveal";
import { PageSkeleton } from "@/components/page-skeleton";
import { ago, hostPath } from "@/lib/format";
import type { LinkDetail } from "@/lib/types";

export function ReaderPage() {
  const { id } = useParams<{ id: string }>();
  const { data: link } = useSWR<LinkDetail>(`/api/links/${id}`);
  // How far you have read: a blaze line under the top bar, eased so it never jitters
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 220, damping: 32, restDelta: 0.001 });
  if (!link) return <PageSkeleton />;
  return (
    <article className="mx-auto max-w-[68ch]">
      <motion.div aria-hidden="true" style={{ scaleX: progress }} className="fixed inset-x-0 top-14 z-40 h-[3px] origin-left bg-blaze" />
      <Link href={`/links/${link.id}`} transitionTypes={["nav-back"]} className="group inline-flex items-center gap-1.5 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-3.5 transition-transform duration-200 group-hover:-translate-x-0.5" aria-hidden="true" />
        <span className="ink-link">Back to {link.name ?? link.domain}</span>
      </Link>
      <h1 className="mt-10 font-serif text-[clamp(2.1rem,1.6rem+2vw,3.4rem)] leading-[1.08] font-normal tracking-[-0.01em]">
        <MaskText text={link.title || link.name || link.domain} />
      </h1>
      <Reveal now i={2} className="plate mt-6 text-muted-foreground">
        Archived from <a className="underline decoration-blaze underline-offset-4 hover:text-foreground" href={link.url} target="_blank" rel="noopener noreferrer">{hostPath(link.url)}</a>{" "}
        · {ago(link.extraction?.created_at)}
      </Reveal>
      <div className="mt-8 h-px bg-border" />
      <Reveal now i={3} className="mt-10">
        {link.markdown ? <Markdown>{link.markdown}</Markdown> : <p className="text-muted-foreground">No readable content was saved for this page.</p>}
      </Reveal>
    </article>
  );
}
