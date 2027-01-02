"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect } from "react";
import { buttonVariants } from "./ui/button";

export function ThemeToggle() {
  useEffect(() => {
    const preference = matchMedia("(prefers-color-scheme: dark)");
    const followSystem = () => {
      try {
        if (localStorage.getItem("retently-theme")) return;
      } catch {}
      document.documentElement.classList.toggle("dark", preference.matches);
    };
    preference.addEventListener("change", followSystem);
    return () => preference.removeEventListener("change", followSystem);
  }, []);

  function toggle() {
    const dark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem("retently-theme", dark ? "dark" : "light");
    } catch {}
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className={buttonVariants({ variant: "ghost", size: "icon" })}
    >
      <Moon aria-hidden className="dark:hidden" />
      <Sun aria-hidden className="hidden dark:block" />
      <span className="sr-only dark:hidden">Switch to dark mode</span>
      <span className="sr-only hidden dark:block">Switch to light mode</span>
    </button>
  );
}
