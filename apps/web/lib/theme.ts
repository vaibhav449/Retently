export const themeBootstrap = `(() => {
  let saved;
  try { saved = localStorage.getItem("retently-theme"); } catch {}
  document.documentElement.classList.toggle(
    "dark",
    saved === "dark" || (saved !== "light" && matchMedia("(prefers-color-scheme: dark)").matches)
  );
})()`;
