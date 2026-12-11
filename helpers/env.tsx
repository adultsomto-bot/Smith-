// Environment access that works the same everywhere in the Worker.
// worker/index.ts calls setEnv(env) at the start of every request; helpers read
// secrets with getEnv("NAME") instead of process.env.
let current: Record<string, unknown> = {};

export function setEnv(env: Record<string, unknown>) {
  current = env;
}

const clean = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : undefined);

// People often type secret names a little differently in the Cloudflare dashboard (GROQ-API, NVIDA-API,
// GEMINI-API2...). So the right key still works straight away, these look-alike names are accepted for the
// provider keys. The admin System check still tells the owner to rename them.
const PROVIDER_SPELLINGS: Record<string, string[]> = {
  GEMINI: ["GEMINI", "GOOGLE", "GOOGLE_AI", "GOOGLE_GEMINI"],
  GROQ: ["GROQ"],
  OPENROUTER: ["OPENROUTER", "OPEN_ROUTER"],
  NVIDIA: ["NVIDIA", "NVIDA", "NVDIA", "NVIDIA_NIM"],
  COHERE: ["COHERE"],
  MISTRAL: ["MISTRAL", "MSTRL"],
  SAMBANOVA: ["SAMBANOVA", "SAMBA_NOVA"],
};

const norm = (k: string) => k.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");

export function getEnv(name: string): string | undefined {
  const exact = clean(current[name]);
  if (exact) return exact;
  const m = name.match(/^([A-Z]+)_API_KEY(?:_([0-9]))?$/);
  if (!m || !PROVIDER_SPELLINGS[m[1]]) return undefined;
  const wanted = new Set<string>();
  const suffixes = m[2] ? [m[2], `_${m[2]}`] : [""];
  for (const spelling of PROVIDER_SPELLINGS[m[1]]) {
    for (const base of [`${spelling}_API`, `${spelling}_API_KEY`, `${spelling}_KEY`, spelling]) {
      for (const suf of suffixes) wanted.add(base + suf);
    }
  }
  // The plain name (no number) must not pick up a numbered one.
  for (const [key, value] of Object.entries(current)) {
    const v = clean(value);
    if (v && wanted.has(norm(key))) return v;
  }
  return undefined;
}

/** The names (never the values) of the string secrets and variables set on the Worker. */
export function listEnvNames(): string[] {
  return Object.entries(current)
    .filter(([, v]) => typeof v === "string")
    .map(([k]) => k)
    .sort();
}
