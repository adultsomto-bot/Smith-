import { useNavigate } from "react-router-dom";
import { openLectureRecorder } from "../helpers/lectureBus";
import { startSlideshow } from "../helpers/slideshowVideo";
import {
  BellOff,
  BellRing,
  ChevronsUpDown,
  Cloud,
  CloudOff,
  Compass,
  Gauge,
  LayoutDashboard,
  LogOut,
  MessageSquareHeart,
  Phone,
  Share2,
  Image as ImageIcon,
  Mic,
  BookOpen,
} from "lucide-react";
import { useMenuExtras } from "../helpers/menuExtras";
import { openPhotoStudio } from "../helpers/photoStudioBus";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./DropdownMenu";
import { toast } from "../helpers/toast";
import styles from "./AccountMenu.module.css";

interface AccountMenuProps {
  name: string;
  email: string;
  isAdmin: boolean;
  onLogout: () => void;
  /** Opens the "Message the developer" window. */
  onContact?: () => void;
  /** Developer replies the person has not read yet. */
  unreadReplies?: number;
  /** Morning notifications: only shown when this device can receive them. */
  pushSupported?: boolean;
  pushEnabled?: boolean;
  onTogglePush?: () => void;
}

const SHARE_TEXT = "Try Smith, a smart AI assistant that solves problems, reads your PDFs and photos, and helps you plan your day.";

/** Opens the phone's share sheet, or copies the link when the browser has none. */
async function shareSmith() {
  const url = window.location.origin;
  try {
    if (navigator.share) {
      await navigator.share({ title: "Smith", text: SHARE_TEXT, url });
      return;
    }
    await navigator.clipboard.writeText(`${SHARE_TEXT} ${url}`);
    toast.success("Link copied. Paste it anywhere to share Smith.");
  } catch {
    // The person closed the share sheet, so there is nothing to do.
  }
}

export const AccountMenu = ({ name, email, isAdmin, onLogout, onContact, unreadReplies = 0, pushSupported, pushEnabled, onTogglePush }: AccountMenuProps) => {
  const navigate = useNavigate();
  const initial = (name.trim()[0] ?? email[0] ?? "S").toUpperCase();
  const extras = useMenuExtras();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={styles.row}
          aria-label={unreadReplies > 0 ? "Account menu, you have a reply from the developer" : "Account menu"}
        >
          <span className={styles.avatar} aria-hidden="true">
            {initial}
            {unreadReplies > 0 && <i className={styles.dot} />}
          </span>
          <span className={styles.who}>
            <strong>{name}</strong>
            <small>{email}</small>
          </span>
          <ChevronsUpDown size={15} className={styles.chevron} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top">
        {onContact && (
          <DropdownMenuItem onSelect={onContact}>
            <MessageSquareHeart size={15} /> Message the developer
            {unreadReplies > 0 && <span className={styles.badge}>{unreadReplies} new</span>}
          </DropdownMenuItem>
        )}
        {extras?.onStartCall && (
          <DropdownMenuItem onSelect={extras.onStartCall}>
            <Phone size={15} /> Start a voice call
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => openPhotoStudio()}>
          <ImageIcon size={15} /> Photo studio
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate("/study")}>
          <BookOpen size={15} /> Study mode
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => openLectureRecorder()}>
          <Mic size={15} /> Lecture recorder
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => startSlideshow()}>
          <ImageIcon size={15} /> Make a video from photos
        </DropdownMenuItem>
        {extras && (
          <>
            <DropdownMenuItem onSelect={extras.onToggleSync} disabled={extras.syncBusy}>
              {extras.syncEnabled ? <CloudOff size={15} /> : <Cloud size={15} />}{" "}
              {extras.syncEnabled ? "Turn off chat sync" : "Sync chats across my devices"}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={extras.onToggleDataSaver}>
              <Gauge size={15} /> {extras.dataSaver ? "Turn off Data saver" : "Turn on Data saver"}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={extras.onTour}>
              <Compass size={15} /> Take the quick tour
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuItem onSelect={() => void shareSmith()}>
          <Share2 size={15} /> Share Smith with a friend
        </DropdownMenuItem>
        {pushSupported && onTogglePush && (
          <DropdownMenuItem onSelect={onTogglePush}>
            {pushEnabled ? <BellOff size={15} /> : <BellRing size={15} />}{" "}
            {pushEnabled ? "Turn off daily notifications" : "Turn on daily notifications"}
          </DropdownMenuItem>
        )}
        {isAdmin && (
          <DropdownMenuItem onSelect={() => window.location.assign("/admin")}>
            <LayoutDashboard size={15} /> Admin dashboard
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onLogout}>
          <LogOut size={15} /> Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

