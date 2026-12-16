// Lets a tool page pass photos (which cannot live in sessionStorage) to the chat screen in the same visit.
let pending: { files: File[]; prompt: string } | null = null;
export const setPendingFiles = (files: File[], prompt: string) => {
  pending = { files, prompt };
};
export const takePendingFiles = () => {
  const p = pending;
  pending = null;
  return p;
};
