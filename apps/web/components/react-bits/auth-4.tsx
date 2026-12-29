"use client";

import { motion, useReducedMotion } from "motion/react";
import { LogoMark } from "@/components/logo";
import BlurHighlight from "./blur-highlight";

/**
 * Adapted from React Bits Pro `auth-4` (split sign-in with an orbital trust ring). The orbit is
 * a student's knowledge graph: subjects circle the Retently mark, coloured by memory state.
 */

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const rings = ["size-36", "size-[260px]", "size-[380px]", "size-[500px]"];

const subjects = [
  {
    label: "Newton's laws",
    state: "Solid",
    hue: "#34d399",
    position: "left-1/2 top-[calc(50%-130px)]",
  },
  {
    label: "Recursion",
    state: "Fading",
    hue: "#fbbf24",
    position: "left-[calc(50%+170px)] top-[calc(50%-40px)]",
  },
  {
    label: "Photosynthesis",
    state: "Sure, but wrong",
    hue: "#fb7185",
    position: "left-[calc(50%+110px)] top-[calc(50%+150px)]",
  },
  {
    label: "Integration",
    state: "Steady",
    hue: "#38bdf8",
    position: "left-[calc(50%-150px)] top-[calc(50%+110px)]",
  },
  {
    label: "Thermodynamics",
    state: "New",
    hue: "#c4b5fd",
    position: "left-[calc(50%-175px)] top-[calc(50%-70px)]",
  },
];

export function AuthOrbit() {
  const reduce = useReducedMotion();
  return (
    <motion.aside
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.8, ease: EASE }}
      className="mesh-hero relative hidden flex-col justify-between overflow-hidden p-[clamp(2rem,4vw,4rem)] lg:flex"
    >
      <div className="flex items-center gap-2.5">
        <LogoMark className="bg-white/15 shadow-none backdrop-blur" />
        <span className="font-display text-2xl font-bold tracking-tight">Retently</span>
      </div>

      <div className="relative my-6 flex flex-1 items-center justify-center">
        <div className="relative size-[500px] shrink-0">
          {rings.map((size) => (
            <div
              key={size}
              className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/12 ${size}`}
            />
          ))}
          <div className="absolute top-1/2 left-1/2 size-[320px] -translate-x-1/2 -translate-y-1/2">
            <motion.div
              animate={reduce ? undefined : { rotate: 360 }}
              transition={{ duration: 90, repeat: Infinity, ease: "linear" }}
              className="size-full rounded-full border border-dashed border-white/30"
            />
          </div>
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
            <span className="grid size-20 place-items-center rounded-3xl bg-white/12 ring-1 ring-white/25 backdrop-blur">
              <LogoMark className="size-14 rounded-2xl" />
            </span>
          </div>
          {subjects.map((subject, index) => (
            <motion.div
              key={subject.label}
              className={`absolute -translate-x-1/2 -translate-y-1/2 ${subject.position}`}
              initial={{ opacity: 0, scale: reduce ? 1 : 0.85 }}
              animate={reduce ? { opacity: 1, scale: 1 } : { opacity: 1, scale: 1, y: [0, -6, 0] }}
              transition={{
                opacity: { duration: 0.6, delay: 0.3 + index * 0.12, ease: EASE },
                scale: { duration: 0.6, delay: 0.3 + index * 0.12, ease: EASE },
                y: {
                  duration: 4 + index * 0.6,
                  repeat: Infinity,
                  ease: "easeInOut",
                  delay: index * 0.4,
                },
              }}
            >
              <span className="flex items-center gap-2 rounded-full border border-white/20 bg-[#14123a]/70 py-1.5 pr-3.5 pl-2 text-xs font-medium whitespace-nowrap text-white shadow-lg backdrop-blur">
                <span className="size-2.5 rounded-full" style={{ background: subject.hue }} />
                {subject.label}
                <span className="text-white/60">· {subject.state}</span>
              </span>
            </motion.div>
          ))}
        </div>
      </div>

      <div className="max-w-lg">
        <h2 className="font-display text-[clamp(2.6rem,4vw,3.8rem)] leading-[0.98] font-bold tracking-tight">
          Make it stick.{" "}
          <span className="block text-[#fde68a]">
            <BlurHighlight
              highlightedBits={["One day"]}
              highlightColor="#fde68a33"
              blurAmount={1.5}
              inactiveOpacity={1}
              blurDuration={0.6}
              highlightDelay={0.15}
              highlightDuration={0.8}
              viewportOptions={{ once: true, amount: 0.15 }}
            >
              One day at a time.
            </BlurHighlight>
          </span>
        </h2>
        <p className="mt-4 max-w-md text-base leading-relaxed text-white/80">
          Retently remembers what you&apos;re about to forget, and catches what you&apos;re sure of
          but have wrong.
        </p>
      </div>
    </motion.aside>
  );
}

export default AuthOrbit;
