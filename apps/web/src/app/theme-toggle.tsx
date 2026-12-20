"use client";

import { Icon } from "./ui-icon";

export function ThemeToggle() {
  return (
    <button
      type="button"
      className="theme-toggle secondary-button"
      onClick={() => {
        const root = document.documentElement;
        const dark = root.dataset.theme
          ? root.dataset.theme === "dark"
          : matchMedia("(prefers-color-scheme: dark)").matches;
        root.dataset.theme = dark ? "light" : "dark";
        try {
          localStorage.setItem("nettiauto-theme", root.dataset.theme);
        } catch {
          /* Session only */
        }
      }}
    >
      <span className="choose-dark">
        <Icon name="moon" />
        <span className="sr-only">Use dark mode</span>
      </span>
      <span className="choose-light">
        <Icon name="sun" />
        <span className="sr-only">Use light mode</span>
      </span>
    </button>
  );
}
