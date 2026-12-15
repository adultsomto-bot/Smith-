// Tool pages hand a ready-made question over to Smith: the text lands in the composer on the home screen.
export function askSmith(text: string, navigate: (to: string) => void) {
  try {
    sessionStorage.setItem("smith:prefill", text.slice(0, 20_000));
  } catch {
    /* ignore */
  }
  navigate("/");
}
