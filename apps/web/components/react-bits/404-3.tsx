"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";

/**
 * Adapted from React Bits Pro `404-3` (large blurred numerals): the numerals in the brand
 * gradient, fading upwards, with Retently's copy and a way back.
 */

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export default function NotFound3() {
  const reduce = useReducedMotion();

  const rise = (delay: number) => ({
    initial: { opacity: 0, y: reduce ? 0 : 12 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.6, ease: EASE, delay },
  });

  return (
    <section className="flex w-full flex-1 items-center px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col items-center text-center">
        <motion.div
          initial={{ opacity: 0, scale: reduce ? 1 : 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8, ease: EASE }}
          aria-hidden="true"
          className="relative select-none"
        >
          <span
            className="brand-text font-display flex items-center justify-center text-[110px] leading-none font-extrabold tracking-tight sm:text-[200px] md:text-[260px]"
            style={{
              WebkitMaskImage: "linear-gradient(to top, rgba(0,0,0,1) 18%, rgba(0,0,0,0.12) 92%)",
              maskImage: "linear-gradient(to top, rgba(0,0,0,1) 18%, rgba(0,0,0,0.12) 92%)",
            }}
          >
            404
          </span>
        </motion.div>

        <motion.h1
          {...rise(0.2)}
          className="font-display mt-6 text-2xl font-bold tracking-tight sm:mt-8 sm:text-3xl"
        >
          This page slipped our memory.
        </motion.h1>

        <motion.p
          {...rise(0.28)}
          className="text-muted-foreground mt-4 max-w-sm text-base leading-relaxed"
        >
          The link may be broken, or the page may have moved. Your notes and reviews are safe.
        </motion.p>

        <motion.div {...rise(0.36)} className="mt-8">
          <Link
            href="/"
            className="brand-gradient inline-flex h-11 items-center justify-center rounded-xl px-6 text-sm font-semibold text-white shadow-[0_10px_24px_-12px_#6d28d9] transition-transform hover:-translate-y-0.5"
          >
            Back to today
          </Link>
        </motion.div>
      </div>
    </section>
  );
}
