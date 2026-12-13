import { SmithMark } from "./SmithMark";
import styles from "./WelcomeScreen.module.css";

interface WelcomeScreenProps {
  name: string;
}

/** A clean start: the Smith mark with "Hey, <first name>" under it, centred on the screen. */
export const WelcomeScreen = ({ name }: WelcomeScreenProps) => {
  const first = name.trim().split(/\s+/)[0];
  return (
    <div className={styles.root}>
      <SmithMark size={58} className={styles.mark} />
      <h1 className={styles.heading}>{first ? `Hey, ${first}` : "Hey"}</h1>
    </div>
  );
};
