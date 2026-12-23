interface VoiceAlternative {
  readonly transcript: string;
}

interface VoiceResult {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: VoiceAlternative;
}

interface VoiceResultList {
  readonly length: number;
  readonly [index: number]: VoiceResult;
}

export interface VoiceRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: VoiceResultList;
}

export interface VoiceRecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message: string;
}

export interface VoiceRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: VoiceRecognitionEvent) => void) | null;
  onerror: ((event: VoiceRecognitionErrorEvent) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type VoiceRecognitionConstructor = new () => VoiceRecognition;

export function voiceRecognitionConstructor(): VoiceRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as {
    SpeechRecognition?: VoiceRecognitionConstructor;
    webkitSpeechRecognition?: VoiceRecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function voiceTranscript(event: VoiceRecognitionEvent): { final: string; interim: string } {
  let final = "";
  let interim = "";
  for (let index = 0; index < event.results.length; index += 1) {
    const result = event.results[index];
    const text = result[0]?.transcript ?? "";
    if (result.isFinal) final += text;
    else interim += text;
  }
  return { final, interim };
}

export function voiceErrorMessage(error: string): string | null {
  switch (error) {
    case "aborted":
      return null;
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone access was blocked. Allow microphone access in your browser and try again.";
    case "audio-capture":
      return "No microphone was found. Connect a microphone and try again.";
    case "no-speech":
      return "No speech was detected. Try again.";
    case "network":
      return "Speech recognition is unavailable. Check your network connection.";
    case "language-not-supported":
      return "Voice typing is not available for this language.";
    default:
      return `Voice typing failed: ${error}.`;
  }
}
