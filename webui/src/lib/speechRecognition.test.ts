import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { voiceErrorMessage, voiceTranscript, type VoiceRecognitionEvent } from "./speechRecognition.ts";

function event(results: { text: string; final: boolean }[]): VoiceRecognitionEvent {
  return {
    resultIndex: 0,
    results: Object.assign(
      results.map((result) => ({ isFinal: result.final, 0: { transcript: result.text }, length: 1 })),
      { length: results.length },
    ),
  } as unknown as VoiceRecognitionEvent;
}

describe("voiceTranscript", () => {
  it("separates final and interim text from the recognition event", () => {
    assert.deepEqual(
      voiceTranscript(
        event([
          { text: "hello ", final: true },
          { text: "wor", final: false },
        ]),
      ),
      { final: "hello ", interim: "wor" },
    );
  });

  it("returns empty strings for an empty event", () => {
    assert.deepEqual(voiceTranscript(event([])), { final: "", interim: "" });
  });
});

describe("voiceErrorMessage", () => {
  it("explains blocked microphone access", () => {
    assert.match(voiceErrorMessage("not-allowed") ?? "", /Allow microphone access/);
    assert.match(voiceErrorMessage("service-not-allowed") ?? "", /Allow microphone access/);
  });

  it("ignores an aborted recognition", () => {
    assert.equal(voiceErrorMessage("aborted"), null);
  });

  it("falls back to the browser error name", () => {
    assert.equal(voiceErrorMessage("weird-error"), "Voice typing failed: weird-error.");
  });
});
