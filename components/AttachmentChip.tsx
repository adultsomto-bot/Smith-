import { FileText, X } from "lucide-react";
import { openPhotoStudio } from "../helpers/photoStudioBus";
import type { Attachment } from "../helpers/useSmithStore";
import styles from "./AttachmentChip.module.css";

interface AttachmentChipProps {
  attachment: Attachment;
  onRemove?: () => void;
  /** "message" shows images large, as they appear inside a sent message. */
  variant?: "composer" | "message";
  className?: string;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const AttachmentChip = ({ attachment, onRemove, variant = "composer", className }: AttachmentChipProps) => {
  const isImage = attachment.kind === "image" && !!attachment.dataUrl;

  if (variant === "message" && isImage) {
    return (
      <div className={`${styles.imageOnly} ${className ?? ""}`}>
        <img src={attachment.dataUrl} alt={attachment.name} className={styles.bigThumb} />
        <button type="button" className={styles.editPhoto} onClick={() => openPhotoStudio(attachment.dataUrl)} aria-label="Edit this photo in the Photo studio">
          Edit
        </button>
      </div>
    );
  }

  return (
    <div className={`${styles.chip} ${className ?? ""}`}>
      {isImage ? (
        <img src={attachment.dataUrl} alt="" className={styles.thumb} />
      ) : (
        <span className={styles.icon}>
          <FileText size={18} />
        </span>
      )}
      <span className={styles.meta}>
        <span className={styles.name}>{attachment.name}</span>
        <span className={styles.sub}>
          {attachment.kind === "pdf" ? "PDF" : attachment.kind === "image" ? "Image" : "Text"} · {formatSize(attachment.size)}
        </span>
      </span>
      {onRemove && (
        <button type="button" className={styles.remove} onClick={onRemove} aria-label={`Remove ${attachment.name}`}>
          <X size={12} />
        </button>
      )}
    </div>
  );
};
