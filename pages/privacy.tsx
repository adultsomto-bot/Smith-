import { LegalPage } from "../components/LegalPage";

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <title>Privacy policy · Smith</title>
      <p>Smith is an AI assistant designed and developed by Omoha Somtochuku Victor. This page explains in plain words what Smith keeps and why.</p>
      <h2>What Smith stores</h2>
      <ul>
        <li><strong>Your account:</strong> your name, email address and a scrambled (hashed) version of your password. Smith cannot read your password.</li>
        <li><strong>Your chats:</strong> kept on your phone. If chat sync is on, an encrypted-in-transit copy is saved on Smith's server so you can restore it on a new phone. You can turn sync off and the server copy is deleted.</li>
        <li><strong>Memories:</strong> short facts you asked Smith to remember, so it can help you better.</li>
        <li><strong>Usage records:</strong> when you sign in or send a message, and which AI service answered, for limits, fixing problems and improving Smith. These records do not contain your message text.</li>
        <li><strong>Notifications:</strong> if you allow them, your phone's notification address, and (once you have played Study mode) your study streak and whether you want study reminders.</li>
        <li><strong>Study mode:</strong> the PDFs, photos or notes you drop are sent to an AI service to write your questions and are not saved on Smith's server. Your saved question sets, scores and levels stay on your phone. If you share a set as a challenge, its questions and the first name and scores of people who play it are stored on the server until you stop sharing.</li>
        <li><strong>Shared chat links:</strong> if you choose "Create a public link", the text of that chat (never photos or files) is stored on Smith's server and anyone who has the link can read it until you stop sharing it.</li>
        <li><strong>Feedback and support messages</strong> you choose to send.</li>
      </ul>
      <h2>Who else sees your messages</h2>
      <p>To reply, your message (and files you attach) is sent to free AI services such as Google Gemini (which also reads the material you give Study mode), Groq, OpenRouter, Cloudflare, NVIDIA, Mistral and Cohere. Spoken replies in voice calls use text-to-speech services. Those companies handle the text under their own terms. Do not share passwords, card numbers or other secrets in chats.</p>
      <h2>What Smith does not do</h2>
      <p>Smith does not sell your data, show ads or share it with advertisers.</p>
      <h2>Your choices</h2>
      <ul>
        <li>Delete all chats, turn off sync, or remove memories in Settings.</li>
        <li>Delete your whole account in Settings → Privacy and account. This removes your account, memories and synced chats from Smith's server.</li>
        <li>Turn off notifications in your phone's settings.</li>
      </ul>
      <h2>Security</h2>
      <p>Connections are encrypted, passwords are hashed, sign-in attempts are limited, and admin access can be protected with a second step. No system is perfect, so please use a strong password.</p>
      <h2>Contact</h2>
      <p>Questions or requests? Use the Support option inside Smith.</p>
    </LegalPage>
  );
}
