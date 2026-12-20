// Arabic text the agents write must be Modern Standard Arabic. Words that only occur in dialects:
export const DIALECT = /الإيجنت|إيجنت|الجاية|غلط|وين|هيك|هلق|هلأ|بدك|بدي|مليان|كتير|منيح|لسا|شو /;

// True when the text is Arabic (has Arabic letters) and has none of the dialect words above.
export function isMsa(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text) && !DIALECT.test(text);
}
