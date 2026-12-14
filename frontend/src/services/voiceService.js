import { API_BASE } from './api';

const MALE_HINTS = [
  'david',
  'mark',
  'george',
  'daniel',
  'guy',
  'christopher',
  'roger',
  'ryan',
  'james',
  'andrew',
  'richard',
  'male',
];

const FEMALE_HINTS = [
  'zira',
  'aria',
  'jenny',
  'hazel',
  'susan',
  'samantha',
  'victoria',
  'karen',
  'emma',
  'libby',
  'female',
];

const TAMIL_MALE_HINTS = ['valluvar', 'male'];
const TAMIL_FEMALE_HINTS = ['pallavi', 'female'];
const TAMIL_CHAR_RE = /[\u0B80-\u0BFF]/;

export const TEACHER_PROFILES = {
  RIO: { id: 'RIO', label: 'RIO – Male Teacher', gender: 'male' },
  SRI: { id: 'SRI', label: 'SRI – Female Teacher', gender: 'female' },
};

export function hasTamilText(text) {
  return Boolean(text && TAMIL_CHAR_RE.test(text));
}

export function detectTamilVoiceMode({ activeDocument = null, topic = '', text = '' } = {}) {
  if (hasTamilText(text) || hasTamilText(topic)) {
    return 'tamil';
  }
  const preview = activeDocument?.text_preview || '';
  const topicsText = Array.isArray(activeDocument?.topics)
    ? activeDocument.topics.map((t) => `${t.title || ''} ${(t.subtopics || []).join(' ')}`).join(' ')
    : '';
  if (hasTamilText(preview) || hasTamilText(topicsText)) {
    return 'tamil';
  }
  return 'english';
}

export function isSpeechSupported() {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function getAvailableVoices() {
  if (!isSpeechSupported()) return [];
  return window.speechSynthesis.getVoices() || [];
}

export function getEnglishVoices() {
  const all = getAvailableVoices();
  const english = all.filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'));
  return english.length > 0 ? english : all;
}

export function getTamilVoices(availableVoices) {
  const all = availableVoices?.length ? availableVoices : getAvailableVoices();
  return all.filter((v) => v.lang && v.lang.toLowerCase().startsWith('ta'));
}

/**
 * Resolve the requested teacher ('RIO' or 'SRI') to an installed browser voice
 * or automatic Tamil Neural TTS when a Tamil document/lesson is active.
 */
export function resolveTeacherVoice(teacherId, availableVoices, language = 'english') {
  if (language === 'tamil') {
    const tamilVoices = getTamilVoices(availableVoices);
    const tamilHints = teacherId === 'RIO' ? TAMIL_MALE_HINTS : TAMIL_FEMALE_HINTS;
    const matchedTamil = tamilVoices.find((v) => {
      const name = v.name.toLowerCase();
      return tamilHints.some((hint) => name.includes(hint));
    });

    if (matchedTamil) {
      return {
        mode: 'browser',
        voice: matchedTamil,
        matched: true,
        voiceLabel: `${matchedTamil.name} (Tamil)`,
        notice: '',
      };
    }

    return {
      mode: 'neural_tamil',
      voice: null,
      matched: true,
      voiceLabel:
        teacherId === 'RIO'
          ? 'RIO – Neural Tamil (Valluvar)'
          : 'SRI – Neural Tamil (Pallavi)',
      notice: '',
    };
  }

  if (!isSpeechSupported() && !(availableVoices && availableVoices.length)) {
    return {
      mode: 'browser',
      voice: null,
      matched: false,
      voiceLabel: 'Unavailable',
      notice: 'Speech synthesis is not supported in this browser.',
    };
  }

  const all = availableVoices?.length ? availableVoices : getAvailableVoices();
  const englishOnly = all.filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'));
  const voices = englishOnly.length > 0 ? englishOnly : all;
  if (!voices.length) {
    return {
      mode: 'browser',
      voice: null,
      matched: false,
      voiceLabel: 'System Default (loading)',
      notice: 'No browser voices detected yet. Using default browser voice when ready.',
    };
  }

  const hints = teacherId === 'RIO' ? MALE_HINTS : FEMALE_HINTS;
  const matchedVoice = voices.find((v) => {
    const name = v.name.toLowerCase();
    return hints.some((hint) => name.includes(hint));
  });

  if (matchedVoice) {
    return {
      mode: 'browser',
      voice: matchedVoice,
      matched: true,
      voiceLabel: matchedVoice.name,
      notice: '',
    };
  }

  // Fallback safely without pretending the unavailable gender voice was found
  const fallbackVoice = voices[0];
  const roleWord = teacherId === 'RIO' ? 'male' : 'female';
  return {
    mode: 'browser',
    voice: fallbackVoice,
    matched: false,
    voiceLabel: fallbackVoice.name,
    notice: `No dedicated ${roleWord} voice was found on this browser; using available fallback voice "${fallbackVoice.name}".`,
  };
}

class VoiceTutorController {
  constructor() {
    this.token = 0;
    this.currentAudio = null;
    this.currentBlobUrl = null;
    this.fetchController = null;
    this.prefetchCache = new Map();
  }

  _cleanupAudio() {
    if (this.fetchController) {
      this.fetchController.abort();
      this.fetchController = null;
    }
    if (this.currentAudio) {
      try {
        this.currentAudio.onplay = null;
        this.currentAudio.onended = null;
        this.currentAudio.onerror = null;
        this.currentAudio.pause();
        this.currentAudio.src = '';
      } catch {
        // Ignore cleanup errors
      }
      this.currentAudio = null;
    }
    if (this.currentBlobUrl) {
      URL.revokeObjectURL(this.currentBlobUrl);
      this.currentBlobUrl = null;
    }
    for (const url of this.prefetchCache.values()) {
      if (typeof url === 'string') {
        URL.revokeObjectURL(url);
      }
    }
    this.prefetchCache.clear();
  }

  cancel() {
    this.token += 1;
    this._cleanupAudio();
    if (isSpeechSupported()) {
      window.speechSynthesis.cancel();
    }
  }

  pause() {
    if (this.currentAudio && !this.currentAudio.paused) {
      this.currentAudio.pause();
      return true;
    }
    if (isSpeechSupported() && window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
      return true;
    }
    return false;
  }

  resume() {
    if (this.currentAudio && this.currentAudio.paused) {
      this.currentAudio.play().catch(() => {});
      return true;
    }
    if (isSpeechSupported() && window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      return true;
    }
    return false;
  }

  async _fetchNeuralTtsUrl(text, teacherId, language, signal) {
    const cacheKey = `${teacherId}:${language}:${text}`;
    if (this.prefetchCache.has(cacheKey)) {
      const url = this.prefetchCache.get(cacheKey);
      this.prefetchCache.delete(cacheKey);
      return url;
    }

    const res = await fetch(`${API_BASE}/teach/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, teacher: teacherId, language }),
      signal,
    });
    if (!res.ok) {
      throw new Error(`TTS request failed (${res.status})`);
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  }

  _prefetchNext(sentences, nextIdx, teacherId, language, myToken, signal) {
    if (nextIdx >= sentences.length || myToken !== this.token) return;
    const nextText = (sentences[nextIdx]?.speechText || '').trim();
    if (!nextText) return;
    const nextLang = hasTamilText(nextText) ? 'tamil' : language;
    if (nextLang !== 'tamil') return;

    const cacheKey = `${teacherId}:${nextLang}:${nextText}`;
    if (this.prefetchCache.has(cacheKey)) return;

    fetch(`${API_BASE}/teach/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: nextText, teacher: teacherId, language: nextLang }),
      signal,
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!blob || myToken !== this.token) return;
        this.prefetchCache.set(cacheKey, URL.createObjectURL(blob));
      })
      .catch(() => {});
  }

  speakQueue({
    sentences,
    startIndex = 0,
    voice = null,
    teacherId = 'RIO',
    language = 'english',
    rate = 1,
    onSentenceStart,
    onComplete,
    onError,
  }) {
    this.cancel();
    const myToken = this.token;
    const controller = new AbortController();
    this.fetchController = controller;

    const speakWithBrowser = (idx, textToSpeak, sentenceLang, item) => {
      if (!isSpeechSupported()) {
        onError?.('Speech synthesis is not supported in this browser.');
        return;
      }

      const utterance = new window.SpeechSynthesisUtterance(textToSpeak);
      if (sentenceLang === 'tamil') {
        const tamilVoices = getTamilVoices();
        const hints = teacherId === 'RIO' ? TAMIL_MALE_HINTS : TAMIL_FEMALE_HINTS;
        const tamilVoice =
          tamilVoices.find((v) => hints.some((h) => v.name.toLowerCase().includes(h))) ||
          tamilVoices[0];
        if (tamilVoice) {
          utterance.voice = tamilVoice;
        }
        utterance.lang = tamilVoice?.lang || 'ta-IN';
      } else if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang || 'en-US';
      } else {
        utterance.lang = 'en-US';
      }
      utterance.rate = rate;
      utterance.pitch = 1.0;

      utterance.onstart = () => {
        if (myToken !== this.token) return;
        onSentenceStart?.(idx, item);
      };

      utterance.onend = () => {
        if (myToken !== this.token) return;
        speakNext(idx + 1);
      };

      utterance.onerror = (event) => {
        if (myToken !== this.token) return;
        if (event?.error === 'interrupted' || event?.error === 'canceled') {
          return;
        }
        onError?.(`Voice playback error: ${event?.error || 'unknown error'}`);
      };

      window.speechSynthesis.speak(utterance);
    };

    const speakNext = async (idx) => {
      if (myToken !== this.token) return;

      if (idx >= sentences.length) {
        onComplete?.();
        return;
      }

      const item = sentences[idx];
      const textToSpeak = (item?.speechText || '').trim();
      if (!textToSpeak) {
        speakNext(idx + 1);
        return;
      }

      const sentenceLang = hasTamilText(textToSpeak) ? 'tamil' : language;
      const hasNativeTamilVoice =
        voice && voice.lang && voice.lang.toLowerCase().startsWith('ta');

      if (sentenceLang === 'tamil' && !hasNativeTamilVoice) {
        try {
          const blobUrl = await this._fetchNeuralTtsUrl(
            textToSpeak,
            teacherId,
            'tamil',
            controller.signal
          );
          if (myToken !== this.token) {
            URL.revokeObjectURL(blobUrl);
            return;
          }

          if (this.currentBlobUrl) {
            URL.revokeObjectURL(this.currentBlobUrl);
          }
          this.currentBlobUrl = blobUrl;

          const audio = new Audio(blobUrl);
          audio.playbackRate = rate;
          this.currentAudio = audio;

          audio.onplay = () => {
            if (myToken !== this.token) return;
            onSentenceStart?.(idx, item);
            this._prefetchNext(sentences, idx + 1, teacherId, language, myToken, controller.signal);
          };

          audio.onended = () => {
            if (myToken !== this.token) return;
            speakNext(idx + 1);
          };

          audio.onerror = () => {
            if (myToken !== this.token) return;
            speakWithBrowser(idx, textToSpeak, sentenceLang, item);
          };

          await audio.play();
          return;
        } catch (err) {
          if (err?.name === 'AbortError' || myToken !== this.token) return;
          // Fall back to browser speech synthesis if neural endpoint is unavailable
          speakWithBrowser(idx, textToSpeak, sentenceLang, item);
          return;
        }
      }

      speakWithBrowser(idx, textToSpeak, sentenceLang, item);
    };

    speakNext(startIndex);
  }
}

export const voiceTutor = new VoiceTutorController();
