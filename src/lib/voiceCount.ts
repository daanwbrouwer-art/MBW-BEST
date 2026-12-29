// Counts hold-timer seconds out loud with recorded voices: a woman counts for
// men, a man for women. If the recording can't load, the device's own voice
// takes over (Android's WebView has no speechSynthesis, so the native app uses
// the text-to-speech plugin).
import { TextToSpeech } from "@capacitor-community/text-to-speech";
import { Capacitor } from "@capacitor/core";
import type { WorkoutGender } from "@/hooks/use-workout";
import { useEffect, useState } from "react";

const KEY = "mbw_voice_count";

export function isVoiceOn(): boolean {
  return localStorage.getItem(KEY) !== "off";
}

/** Second n of the recording holds the number n; second 0 holds "Done". */
const SLOT_SECONDS = 1;

export function voiceFile(gender: WorkoutGender): string {
  return `/assets/voice/count-${gender === "female" ? "man" : "woman"}.mp3`;
}

let ctx: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
const recordings = new Map<string, Promise<AudioBuffer>>();

function loadRecording(gender: WorkoutGender): Promise<AudioBuffer> {
  const url = voiceFile(gender);
  let recording = recordings.get(url);
  if (!recording) {
    recording = (async () => {
      ctx ??= new AudioContext();
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      return ctx.decodeAudioData(await res.arrayBuffer());
    })();
    // A failed download may work next time.
    recording.catch(() => recordings.delete(url));
    recordings.set(url, recording);
  }
  return recording;
}

/** Says a number, or "Done" for 0, in the recorded voice. */
async function say(n: number, gender: WorkoutGender): Promise<void> {
  if (!isVoiceOn()) return;
  const asked = performance.now();
  try {
    const recording = await loadRecording(gender);
    // Loaded too late: this second has passed, the next number is on its way.
    if (n > 0 && performance.now() - asked > 500) return;
    if (!ctx || !isVoiceOn()) return;
    if (ctx.state === "suspended") await ctx.resume();
    playing?.stop();
    playing = ctx.createBufferSource();
    playing.buffer = recording;
    playing.connect(ctx.destination);
    playing.start(0, n * SLOT_SECONDS, SLOT_SECONDS);
  } catch {
    speak(n === 0 ? "Done" : String(n));
  }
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
export function useSpokenCount(
  count: number,
  running: boolean,
  done: boolean,
  gender: WorkoutGender,
): void {
  // Fetch the recording when a hold card shows, before its timer starts.
  const hasHold = count > 0;
  useEffect(() => {
    if (hasHold && isVoiceOn()) loadRecording(gender).catch(() => {});
  }, [hasHold, gender]);
  useEffect(() => {
    if (running && !done && count > 0) void say(count, gender);
  }, [count, running, done, gender]);
  useEffect(() => {
    if (done) void say(0, gender);
  }, [done, gender]);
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
