// Everyday phrases for the three big Nigerian languages. Kept short and common on purpose.
export type Lang = "Igbo" | "Yoruba" | "Hausa";
export type Phrase = { en: string } & Record<Lang, string>;
export const LANGS: Lang[] = ["Igbo", "Yoruba", "Hausa"];
export const SPEECH_CODE: Record<Lang, string> = { Igbo: "ig", Yoruba: "yo", Hausa: "ha" };

export const PHRASES: Phrase[] = [
  { en: "Hello", Igbo: "Ndewo", Yoruba: "Báwo ni", Hausa: "Sannu" },
  { en: "Good morning", Igbo: "Ụtụtụ ọma", Yoruba: "Ẹ kú àárọ̀", Hausa: "Ina kwana" },
  { en: "How are you?", Igbo: "Kedụ ka ị mere?", Yoruba: "Ṣé àlàáfíà ni?", Hausa: "Lafiya lau?" },
  { en: "I am fine", Igbo: "Adị m mma", Yoruba: "Mo wà dáadáa", Hausa: "Ina lafiya" },
  { en: "Thank you", Igbo: "Daalụ", Yoruba: "Ẹ ṣé", Hausa: "Na gode" },
  { en: "Please", Igbo: "Biko", Yoruba: "Jọ̀wọ́", Hausa: "Don Allah" },
  { en: "Yes", Igbo: "Ee", Yoruba: "Bẹ́ẹ̀ni", Hausa: "Ee" },
  { en: "No", Igbo: "Mba", Yoruba: "Rárá", Hausa: "A'a" },
  { en: "Welcome", Igbo: "Nnọọ", Yoruba: "Ẹ káàbọ̀", Hausa: "Barka da zuwa" },
  { en: "Goodbye", Igbo: "Ka ọ dị", Yoruba: "Ó dàbọ̀", Hausa: "Sai an jima" },
  { en: "Sorry", Igbo: "Ndo", Yoruba: "Má bínú", Hausa: "Yi hakuri" },
  { en: "Water", Igbo: "Mmiri", Yoruba: "Omi", Hausa: "Ruwa" },
  { en: "Food", Igbo: "Nri", Yoruba: "Oúnjẹ", Hausa: "Abinci" },
  { en: "One", Igbo: "Otu", Yoruba: "Ọ̀kan", Hausa: "Ɗaya" },
  { en: "Two", Igbo: "Abụọ", Yoruba: "Èjì", Hausa: "Biyu" },
  { en: "Three", Igbo: "Atọ", Yoruba: "Ẹ̀ta", Hausa: "Uku" },
  { en: "Four", Igbo: "Anọ", Yoruba: "Ẹ̀rin", Hausa: "Huɗu" },
  { en: "Five", Igbo: "Ise", Yoruba: "Àrún", Hausa: "Biyar" },
];

const shuffle = <T,>(a: T[]) => {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
};

export type QuizQ = { prompt: string; options: string[]; answer: string; en: string };
/** Builds a quiz that favours phrases you haven't learned yet. `reverse` asks you to translate into English instead. */
export function makeQuiz(lang: Lang, n = 8, known: string[] = [], reverse = false): QuizQ[] {
  const pool = [...shuffle(PHRASES.filter((p) => !known.includes(p.en))), ...shuffle(PHRASES.filter((p) => known.includes(p.en)))];
  return shuffle(pool.slice(0, n)).map((p) => {
    if (reverse) {
      const wrong = shuffle(PHRASES.filter((x) => x.en !== p.en)).slice(0, 3).map((x) => x.en);
      return { en: p.en, prompt: `What does "${p[lang]}" mean?`, options: shuffle([p.en, ...wrong]), answer: p.en };
    }
    const wrong = shuffle(PHRASES.filter((x) => x.en !== p.en && x[lang] !== p[lang])).slice(0, 3).map((x) => x[lang]);
    return { en: p.en, prompt: `How do you say "${p.en}" in ${lang}?`, options: shuffle([p[lang], ...wrong]), answer: p[lang] };
  });
}
