import { MessageSquareHeart, X } from "lucide-react";
import styles from "./ContactTipBanner.module.css";

interface ContactTipBannerProps {
  isMobile: boolean;
  onShow: () => void;
  onClose: () => void;
}

export const ContactTipBanner = ({ isMobile, onShow, onClose }: ContactTipBannerProps) => (
  <div className={styles.banner} role="note">
    <MessageSquareHeart size={14} className={styles.icon} aria-hidden="true" />
    <p className={styles.text}>
      <strong>Message the developer</strong> is in {isMobile ? "the menu" : "the sidebar"}, above your name.
    </p>
    <button type="button" className={styles.show} onClick={onShow}>
      Show me
    </button>
    <button type="button" className={styles.close} onClick={onClose} aria-label="Close this tip">
      <X size={14} />
    </button>
  </div>
);

