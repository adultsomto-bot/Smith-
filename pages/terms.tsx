import { LegalPage } from "../components/LegalPage";

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use">
      <title>Terms of use · Smith</title>
      <p>By using Smith you agree to these simple terms.</p>
      <ul>
        <li><strong>Smith can be wrong.</strong> Answers come from AI and may contain mistakes. Check important facts, and do not rely on Smith alone for medical, legal, financial or safety decisions.</li>
        <li><strong>Be respectful and lawful.</strong> Do not use Smith to harm others, harass, break the law, create malware or attack other systems.</li>
        <li><strong>Your account is yours.</strong> Keep your password safe. You are responsible for what happens under your account.</li>
        <li><strong>Fair use.</strong> Smith runs on free services, so daily limits apply. Smith may slow down, limit or pause accounts that abuse it.</li>
        <li><strong>Your content.</strong> You keep ownership of what you write and upload. You allow Smith to process it only to give you answers and features.</li>
        <li><strong>No guarantees.</strong> Smith is provided as is and may change, be interrupted or stop at any time.</li>
        <li><strong>Leaving.</strong> You can delete your account at any time in Settings.</li>
      </ul>
      <p>Read the <a href="/privacy">privacy policy</a> to see how your data is handled.</p>
    </LegalPage>
  );
}
