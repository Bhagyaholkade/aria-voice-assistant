export const LANGUAGES = {
  'en-IN': 'English',
  'kn-IN': 'Kannada',
  'hi-IN': 'Hindi',
  'mr-IN': 'Marathi',
  'gu-IN': 'Gujarati',
  'ta-IN': 'Tamil',
} as const;

export type LanguageCode = keyof typeof LANGUAGES;

// Returns the code if it is one of the supported languages.
export function toLanguage(code?: string | null): LanguageCode | undefined {
  return code && code in LANGUAGES ? (code as LanguageCode) : undefined;
}

// Common words that tell Marathi apart from Hindi (both use Devanagari).
const MARATHI_WORDS =
  /(^|\s)(आहे|आहेत|आहात|आहोत|तुम्ही|आम्ही|मी|मला|तुला|काय|नाही|कसे|कसा|कशी|आणि|पण|होते|होता|करा|करू|माझे|माझा|माझी|तुमचे|तुमचा|तुमची|सांगा|कुठे|केव्हा)(?=\s|[?.!,।]|$)/g;
const HINDI_WORDS =
  /(^|\s)(है|हैं|हूँ|हूं|क्या|नहीं|मैं|मुझे|आप|और|कैसे|कैसा|कैसी|था|थी|करो|करें|मेरा|मेरी|आपका|आपकी|बताओ|बताइए|कहाँ|कब)(?=\s|[?.!,।]|$)/g;

// Detects the language of typed text from its script.
// Voice input uses the language detected by the STT provider instead.
export function detectLanguage(text: string): LanguageCode {
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn-IN';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta-IN';
  if (/[\u0A80-\u0AFF]/.test(text)) return 'gu-IN';
  if (/[\u0900-\u097F]/.test(text)) {
    const marathi = (text.match(MARATHI_WORDS) ?? []).length + (text.match(/ळ/g) ?? []).length;
    const hindi = (text.match(HINDI_WORDS) ?? []).length;
    return marathi > hindi ? 'mr-IN' : 'hi-IN';
  }
  return 'en-IN';
}
