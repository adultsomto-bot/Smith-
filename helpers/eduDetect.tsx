// Decides whether a question is about learning, so study helpers (Timeline, Quiz me, flashcards) are only
// offered when they make sense. A football score or a gist should never get a "Quiz me" button.

const STUDY_WORDS = [
  "explain", "define", "definition", "meaning of", "what is the difference", "difference between", "how does", "how do", "why does", "why do", "what causes",
  "derive", "derivation", "prove", "proof", "solve", "calculate", "compute", "formula", "equation", "theorem", "law of", "principle", "concept", "theory",
  "example of", "types of", "stages of", "steps of", "characteristics of", "advantages and disadvantages", "functions of", "role of", "causes of", "effects of",
  "exam", "test", "quiz", "revise", "revision", "study", "studying", "lecture", "lecturer", "assignment", "homework", "course", "semester", "syllabus", "textbook", "chapter", "past question", "flashcard",
  "history of", "when did", "who discovered", "who invented", "origin of", "evolution of", "timeline of", "summary of", "summarise", "summarize", "note on", "notes on",
  "physics", "chemistry", "biology", "mathematics", "maths", "math", "calculus", "algebra", "geometry", "trigonometry", "statistics", "probability", "mechanics", "thermodynamics", "circuit", "voltage", "current", "resistor", "transistor",
  "algorithm", "programming", "python", "javascript", "database", "machine learning", "data structure", "engineering", "robotics", "mechatronics", "microcontroller", "arduino",
  "economics", "accounting", "geography", "government", "literature", "grammar", "essay", "anatomy", "physiology", "photosynthesis", "cell", "atom", "molecule", "enzyme", "genetics",
];

const OFF_TOPIC = ["football", "match", "fixture", "premier league", "la liga", "champions league", "arsenal", "chelsea", "barcelona", "real madrid", "manchester", "liverpool", "score", "lineup", "transfer", "gist", "gossip", "celebrity", "movie", "film", "series", "song", "lyrics", "album", "music", "weather", "joke", "riddle", "meme", "love", "crush", "girlfriend", "boyfriend", "relationship", "dating", "recipe", "jollof", "price of", "exchange rate", "bitcoin", "stock", "horoscope", "good morning", "good night", "wassup", "how far", "thank"];

const has = (text: string, words: string[]) => words.filter((w) => new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(text)).length;

/** True when the question looks like schoolwork or real learning, and is not clearly something else. */
export function isEducationalQuestion(raw: string | undefined | null): boolean {
  const text = (raw ?? "").toLowerCase();
  if (text.length < 8) return false;
  const study = has(text, STUDY_WORDS);
  const off = has(text, OFF_TOPIC);
  if (study === 0) return false;
  return study > off;
}
