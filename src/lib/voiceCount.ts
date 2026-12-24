// Counts hold-timer seconds out loud. Android's WebView has no
// speechSynthesis, so the native app uses the text-to-speech plugin.
import { TextToSpeech } from "@capacitor-community/text-to-speech";
import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";

const KEY = "mbw_voice_count";

export function isVoiceOn(): boolean {
  return localStorage.getItem(KEY) !== "off";
}

export function speak(text: string): void {
  if (!isVoiceOn()) return;
  if (Capacitor.isNativePlatform()) {
    TextToSpeech.speak({ text, lang: "en-US", rate: 1.1 }).catch(() => {});
    return;
  }
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return;
  synth.cancel(); // never let numbers queue up behind each other
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  u.rate = 1.1;
  synth.speak(u);
}

/** Says each second of a running timer, then "Done" when it finishes. */
export function useSpokenCount(count: number, running: boolean, done: boolean): void {
  useEffect(() => {
    if (running && !done && count > 0) speak(String(count));
  }, [count, running, done]);
  useEffect(() => {
    if (done) speak("Done");
  }, [done]);
}

/** On/off switch for the spoken count, remembered on this device. */
export function useVoiceToggle(): [boolean, () => void] {
  const [on, setOn] = useState(isVoiceOn);
  const toggle = () => {
    const next = !on;
    localStorage.setItem(KEY, next ? "on" : "off");
    setOn(next);
  };
  return [on, toggle];
}
