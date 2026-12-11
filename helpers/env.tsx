// Environment access that works the same everywhere in the Worker.
// worker/index.ts calls setEnv(env) at the start of every request; helpers read
// secrets with getEnv("NAME") instead of process.env.
let current: Record<string, unknown> = {};

export function setEnv(env: Record<string, unknown>) {
  current = env;
}

export function getEnv(name: string): string | undefined {
  const value = current[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** The names (never the values) of the string secrets and variables set on the Worker. */
export function listEnvNames(): string[] {
  return Object.entries(current)
    .filter(([, v]) => typeof v === "string")
    .map(([k]) => k)
    .sort();
}
