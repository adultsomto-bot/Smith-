import { MoreVertical, PlusSquare, Share, Smartphone } from "lucide-react";
import type { InstallPlatform } from "../helpers/useInstallApp";
import { SmithMark } from "./SmithMark";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./Dialog";
import styles from "./InstallDialog.module.css";

interface InstallDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  platform: InstallPlatform;
}

type Step = { icon: React.ReactNode; text: React.ReactNode };

function stepsFor(platform: InstallPlatform): Step[] {
  if (platform === "ios") {
    return [
      {
        icon: <Share size={18} />,
        text: (
          <>
            Open Smith in <strong>Safari</strong>, then tap the <strong>Share</strong> button at the bottom of the
            screen.
          </>
        ),
      },
      {
        icon: <PlusSquare size={18} />,
        text: (
          <>
            Scroll down and tap <strong>Add to Home Screen</strong>.
          </>
        ),
      },
      {
        icon: <Smartphone size={18} />,
        text: (
          <>
            Tap <strong>Add</strong>. Smith now sits on your home screen like any other app.
          </>
        ),
      },
    ];
  }
  if (platform === "android") {
    return [
      {
        icon: <MoreVertical size={18} />,
        text: (
          <>
            In <strong>Chrome</strong>, tap the <strong>⋮ menu</strong> at the top right.
          </>
        ),
      },
      {
        icon: <PlusSquare size={18} />,
        text: (
          <>
            Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>).
          </>
        ),
      },
      {
        icon: <Smartphone size={18} />,
        text: (
          <>
            Confirm, and Smith appears on your home screen and in your app drawer.
          </>
        ),
      },
    ];
  }
  return [
    {
      icon: <PlusSquare size={18} />,
      text: (
        <>
          In Chrome or Edge, click the <strong>install icon</strong> at the right end of the address bar.
        </>
      ),
    },
    {
      icon: <Smartphone size={18} />,
      text: (
        <>
          Or open the browser menu and choose <strong>Install Smith</strong>.
        </>
      ),
    },
  ];
}

export const InstallDialog = ({ open, onOpenChange, platform }: InstallDialogProps) => {
  const steps = stepsFor(platform);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <div className={styles.hero}>
          <SmithMark size={52} />
        </div>
        <DialogHeader className={styles.header}>
          <DialogTitle>Install Smith on your device</DialogTitle>
          <DialogDescription>
            It opens full screen with its own icon, and works like a real app.
          </DialogDescription>
        </DialogHeader>
        <ol className={styles.steps}>
          {steps.map((s, i) => (
            <li key={i} className={styles.step}>
              <span className={styles.stepIcon}>{s.icon}</span>
              <span className={styles.stepText}>{s.text}</span>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
};

