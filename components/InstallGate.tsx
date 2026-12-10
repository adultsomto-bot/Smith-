import { BellRing, Rocket, Smartphone, Zap } from "lucide-react";
import { SmithMark } from "./SmithMark";
import { Button } from "./Button";
import styles from "./InstallGate.module.css";

interface InstallGateProps {
  platform: "ios" | "android" | "desktop";
  onInstall: () => void;
  onContinue: () => void;
}

export const InstallGate = ({ platform, onInstall, onContinue }: InstallGateProps) => (
  <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="install-gate-title">
    <div className={styles.card}>
      <SmithMark size={64} className={styles.mark} />
      <h2 id="install-gate-title" className={styles.title}>
        Get the Smith app
      </h2>
      <p className={styles.sub}>Install Smith on your {platform === "desktop" ? "computer" : "phone"} and use it like a real app.</p>
      <ul className={styles.points}>
        <li>
          <Zap size={17} /> Opens instantly from your home screen
        </li>
        <li>
          <Rocket size={17} /> Full screen, faster and smoother than the browser
        </li>
        <li>
          <BellRing size={17} /> Daily nudges right on your phone
        </li>
        <li>
          <Smartphone size={17} /> Always the latest version, no updates to download
        </li>
      </ul>
      <Button size="lg" shape="pill" className={styles.install} onClick={onInstall}>
        {platform === "ios" ? "Show me how to install" : "Install Smith"}
      </Button>
      <button type="button" className={styles.later} onClick={onContinue}>
        Continue in browser for now
      </button>
    </div>
  </div>
);

