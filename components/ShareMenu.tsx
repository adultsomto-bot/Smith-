import { Link2, Download, FileText, Image as ImageIcon, Share2, FileType } from "lucide-react";
import type { Conversation } from "../helpers/useSmithStore";
import { chatAsText, questionLink, exportMarkdown, exportPdf, exportWord, shareChat, shareImage } from "../helpers/shareExport";
import { postChatShare } from "../endpoints/share/chat_POST.schema";
import { toast } from "../helpers/toast";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./DropdownMenu";
import { Button } from "./Button";

const KEY = "smith.sharedLinks";
const readLinks = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
};
const writeLinks = (m: Record<string, string>) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    /* ignore */
  }
};

async function makeLink(conversation: Conversation) {
  try {
    const messages = conversation.messages.filter((m) => m.content.trim()).slice(-120).map((m) => ({ role: m.role, content: m.content.slice(0, 20_000) }));
    const { code } = await postChatShare<{ code: string }>({ op: "create", title: conversation.title, messages });
    writeLinks({ ...readLinks(), [conversation.id]: code });
    const url = `${window.location.origin}/shared?c=${code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: conversation.title, url });
        return;
      } catch {
        /* cancelled: fall through to copy */
      }
    }
    await navigator.clipboard?.writeText(url);
    toast.success("Link copied. Anyone with it can read this chat (not your photos or files).");
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Couldn't make a link.");
  }
}

async function stopLink(conversation: Conversation) {
  const links = readLinks();
  const code = links[conversation.id];
  if (!code) return;
  try {
    await postChatShare({ op: "remove", code });
    delete links[conversation.id];
    writeLinks(links);
    toast.success("The link no longer works.");
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Couldn't remove the link.");
  }
}

/** One menu for sharing and exporting the open chat. */
export const ShareMenu = ({ conversation }: { conversation: Conversation }) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="ghost" size="icon-md" aria-label="Share or export this chat">
        <Share2 />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuItem
        onSelect={async () => {
          const r = await shareChat(conversation);
          if (r === "copied") toast.success("Chat copied. Paste it anywhere.");
          else if (r === "failed") toast.error("Couldn't share this chat.");
        }}
      >
        <Share2 size={15} /> Share chat
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void makeLink(conversation)}>
        <Link2 size={15} /> Create a public link
      </DropdownMenuItem>
      {readLinks()[conversation.id] && (
        <DropdownMenuItem onSelect={() => void stopLink(conversation)}>
          <Link2 size={15} /> Stop sharing the link
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        onSelect={async () => {
          const r = await shareImage(conversation);
          if (r === "saved") toast.success("Picture saved to your downloads.");
          else if (r === "failed") toast.error("Couldn't make the picture.");
        }}
      >
        <ImageIcon size={15} /> Share as picture
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => { if (!exportPdf(conversation)) toast.error("Allow pop-ups, then try again."); }}>
        <FileType size={15} /> Save as PDF
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => exportWord(conversation)}>
        <FileText size={15} /> Download Word file
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => exportMarkdown(conversation)}>
        <Download size={15} /> Download Markdown
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={() => {
          const first = conversation.messages.find((m) => m.role === "user")?.content ?? "";
          if (!first.trim()) return;
          void navigator.clipboard?.writeText(questionLink(first)).then(() => toast.success("Link copied. Anyone who opens it can ask the same question.")).catch(() => toast.error("Couldn't copy."));
        }}
      >
        <Share2 size={15} /> Copy link to my question
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => { void navigator.clipboard?.writeText(chatAsText(conversation)).then(() => toast.success("Copied.")).catch(() => toast.error("Couldn't copy.")); }}>
        <FileText size={15} /> Copy as text
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);
