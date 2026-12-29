import { beforeEach, describe, expect, it, vi } from "vitest";
import { speak, voiceFile } from "./voiceCount";

const spoken: string[] = [];
beforeEach(() => {
  spoken.length = 0;
  localStorage.clear();
  vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
  Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    value: { cancel() {}, speak: (u: { text: string }) => spoken.push(u.text) },
  });
});

it("has a woman count for men and a man for women", () => {
  expect(voiceFile("male")).toContain("woman");
  expect(voiceFile("female")).toContain("count-man");
});

describe("speak", () => {
  it("says the number on the web", () => {
    speak("3");
    expect(spoken).toEqual(["3"]);
  });

  it("stays quiet when switched off", () => {
    localStorage.setItem("mbw_voice_count", "off");
    speak("3");
    expect(spoken).toEqual([]);
  });
});
