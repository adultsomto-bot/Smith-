import { useNavigate } from "react-router-dom";
import { BookOpen, Calculator, CalendarDays, GraduationCap, LayoutGrid } from "lucide-react";
import { useMemo } from "react";
import { todayItems } from "../helpers/today";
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
  const today = useMemo(() => todayItems(), []);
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
        <button type="button" className={styles.study} onClick={() => navigate("/masterclass")}>
          <GraduationCap size={16} /> Masterclass
        </button>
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
      {today.length > 0 && (
        <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 6, alignItems: "center", maxWidth: 360 }}>
          {today.map((t) => (
            <button key={t.text} type="button" onClick={() => navigate(t.to)} style={{ background: "none", border: 0, color: "inherit", opacity: 0.8, font: "inherit", fontSize: "0.88rem", cursor: "pointer", textAlign: "center" }}>
              {t.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
