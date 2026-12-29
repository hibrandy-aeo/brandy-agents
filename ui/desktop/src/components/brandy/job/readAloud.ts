import { useEffect, useState } from 'react';

/** Voices that need the internet would send the text away. */
const localVoice = () => {
  const voices = window.speechSynthesis.getVoices().filter(({ localService }) => localService);
  const [language] = navigator.language.split('-');
  return (
    voices.find((voice) => voice.default) ??
    voices.find(({ lang }) => lang.startsWith(language)) ??
    voices[0]
  );
};

/** Reads a text out with a voice of the computer. Null when it has none. */
export function useReadAloud(): { reading: boolean; toggle: (text: string) => void } | null {
  const [able, setAble] = useState(false);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const look = () => setAble(!!localVoice());
    look();
    window.speechSynthesis.addEventListener('voiceschanged', look);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', look);
  }, []);
  useEffect(() => {
    if (reading) return () => window.speechSynthesis.cancel();
    return undefined;
  }, [reading]);

  if (!able) return null;
  return {
    reading,
    toggle: (text) => {
      if (reading) {
        setReading(false);
        return;
      }
      window.speechSynthesis.cancel();
      const speech = new window.SpeechSynthesisUtterance(text);
      speech.voice = localVoice();
      speech.onend = speech.onerror = () => setReading(false);
      window.speechSynthesis.speak(speech);
      setReading(true);
    },
  };
}
