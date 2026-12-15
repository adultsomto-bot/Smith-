import { useNavigate } from "react-router-dom";
import { BookOpen, Calculator, CalendarDays, LayoutGrid } from "lucide-react";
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
      <div className={styles.tools}>
        {studyOn && (
          <button type="button" className={styles.study} onClick={() => navigate("/study")}>
            <BookOpen size={16} /> Study mode
          </button>
        )}
        <button type="button" className={styles.study} onClick={() => navigate("/gpa")}>
          <Calculator size={16} /> CGPA
        </button>
        <button type="button" className={styles.study} onClick={() => navigate("/timetable")}>
          <CalendarDays size={16} /> Timetable
        </button>
        <button type="button" className={styles.study} onClick={() => navigate("/tools")}>
          <LayoutGrid size={16} /> All tools
        </button>
      </div>
    </div>
  );
};
