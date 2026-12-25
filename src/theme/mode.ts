// Dark or bright theme. Dark is the default; the choice stays on this device.
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";

export type ThemeMode = "dark" | "light";

const STORAGE_KEY = "mbw_theme_mode";

export function getStoredMode(): ThemeMode {
  try {
    return localStorage.getItem(STORAGE_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function applyMode(mode: ThemeMode, persist = true): void {
  const root = document.documentElement;
  root.classList.toggle("light", mode === "light");
  root.classList.toggle("dark", mode === "dark");
  root.style.colorScheme = mode;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", mode === "light" ? "#f2f4f6" : "#1f1f1f");
  // The clock and battery icons must stay readable on the phone.
  if (Capacitor.isNativePlatform()) {
    void SystemBars.setStyle({
      style: mode === "light" ? SystemBarsStyle.Light : SystemBarsStyle.Dark,
    }).catch(() => {});
  }
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Private mode / storage full: the theme still applies for this session.
    }
  }
}
