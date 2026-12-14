import { useNavigate } from "react-router-dom";
import { BookOpen } from "lucide-react";
import { useAppConfig } from "../helpers/useAppConfig";
import { SmithMark } from "./SmithMark";
import styles from "./WelcomeScreen.module.css";

interface WelcomeScreenProps {
  name: string;
}

/** A clean start: the Smith mark with "Hey, <first name>" under it, centred on the screen. */
export const WelcomeScreen = ({ name }: WelcomeScreenProps) => {
  const navigate = useNavigate();
  const studyOn = useAppConfig()?.studyModeEnabled !== false;
  const first = name.trim().split(/\s+/)[0];
  return (
    <div className={styles.root}>
      <SmithMark size={58} className={styles.mark} />
      <h1 className={styles.heading}>{first ? `Hey, ${first}` : "Hey"}</h1>
      {studyOn && (
        <button type="button" className={styles.study} onClick={() => navigate("/study")}>
          <BookOpen size={16} /> Study mode
        </button>
      )}
    </div>
  );
};
