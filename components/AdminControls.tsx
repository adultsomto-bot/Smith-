import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Brain, Code2, Copy, ExternalLink, Globe, Megaphone, Sparkles, UserPlus, Wrench, Gauge } from "lucide-react";
import { adminSettings, type AdminSettings } from "../endpoints/admin_POST.schema";
import { adminBroadcastAll } from "../endpoints/admin/push_POST.schema";
import { copyToClipboard } from "../helpers/copyToClipboard";
import { toast } from "../helpers/toast";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { Switch } from "./Switch";
import { AdminCard, Chip, ErrorNote, LoadingBlock } from "./AdminUi";
import styles from "./AdminControls.module.css";

const SETTINGS_KEY = ["admin", "settings"] as const;

const ToggleRow = ({
  icon,
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) => (
  <div className={styles.toggleRow}>
    <span className={styles.toggleIcon}>{icon}</span>
    <span className={styles.toggleText}>
      <strong>{title}</strong>
      <small>{description}</small>
    </span>
    <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={title} />
  </div>
);

export const AdminControls = () => {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: SETTINGS_KEY, queryFn: () => adminSettings() });
  const settings = query.data;

  const [maintenanceMessage, setMaintenanceMessage] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [tone, setTone] = useState<AdminSettings["announcementTone"]>("info");
  const [link, setLink] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [expiry, setExpiry] = useState(0);
  const [alsoNotify, setAlsoNotify] = useState(false);
  const [limit, setLimit] = useState("0");
  const [addendum, setAddendum] = useState("");
  const [historyLimit, setHistoryLimit] = useState("40");
  const [studyLimit, setStudyLimit] = useState("8");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (settings && !ready) {
      setMaintenanceMessage(settings.maintenanceMessage);
      setAnnouncement(settings.announcement);
      setTone(settings.announcementTone);
      setLink(settings.announcementLink);
      setLinkLabel(settings.announcementLinkLabel);
      setLimit(String(settings.dailyMessageLimit));
      setAddendum(settings.systemAddendum);
      setStudyLimit(String(settings.studyDailyLimit));
      setHistoryLimit(String(settings.chatHistoryLimit ?? 40));
      setReady(true);
    }
  }, [settings, ready]);

  const save = useMutation({
    mutationFn: (patch: Partial<AdminSettings>) => adminSettings(patch),
    onSuccess: (data) => {
      setError(null);
      qc.setQueryData(SETTINGS_KEY, data);
      toast.success("Saved. Smith is updated for everyone.");
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Could not save. Please try again."),
  });

  if (!settings) {
    return query.isError ? (
      <ErrorNote message="Couldn't load the controls." onRetry={() => void query.refetch()} />
    ) : (
      <LoadingBlock label="Loading controls…" />
    );
  }

  const busy = save.isPending;
  const appUrl = `${window.location.origin}/`;
  const limitNumber = Math.max(0, Math.min(10000, Math.floor(Number(limit) || 0)));

  return (
    <div className={styles.stack}>
      {error && <ErrorNote message={error} />}

      <AdminCard
        title="Smith status"
        subtitle="Pause Smith for everyone except admins, for example while you upgrade it."
        action={<Wrench size={18} className={styles.cardIcon} />}
      >
        <ToggleRow
          icon={<Wrench size={17} />}
          title="Maintenance mode"
          description={settings.maintenanceMode ? "Smith is paused for users right now." : "Smith is open for everyone."}
          checked={settings.maintenanceMode}
          disabled={busy}
          onChange={(v) => save.mutate({ maintenanceMode: v })}
        />
        <label className={styles.field}>
          <span>Message people see</span>
          <Textarea
            value={maintenanceMessage}
            onChange={(e) => setMaintenanceMessage(e.target.value)}
            maxLength={300}
            rows={2}
          />
        </label>
        <div className={styles.actions}>
          <Button
            size="sm"
            shape="pill"
            variant="outline"
            disabled={busy || maintenanceMessage.trim() === settings.maintenanceMessage || !maintenanceMessage.trim()}
            onClick={() => save.mutate({ maintenanceMessage: maintenanceMessage.trim() })}
          >
            Save message
          </Button>
        </div>
      </AdminCard>

      <AdminCard
        title="Announcement"
        subtitle="A banner at the top of Smith with an optional button, an end time and a matching notification. People can close it, and a new message shows again."
        action={<Megaphone size={18} className={styles.cardIcon} />}
      >
        <label className={styles.field}>
          <span>Message</span>
          <Textarea
            value={announcement}
            onChange={(e) => setAnnouncement(e.target.value)}
            maxLength={400}
            rows={2}
            placeholder="For example: New! Smith can now read your PDFs."
          />
        </label>
        <div className={styles.tones} role="group" aria-label="Banner colour">
          <Chip active={tone === "info"} onClick={() => setTone("info")}>
            Blue
          </Chip>
          <Chip active={tone === "success"} onClick={() => setTone("success")}>
            Green
          </Chip>
          <Chip active={tone === "warning"} onClick={() => setTone("warning")}>
            Amber
          </Chip>
        </div>
        <label className={styles.field}>
          <span>Button link (optional)</span>
          <Input value={link} onChange={(e) => setLink(e.target.value)} maxLength={300} placeholder="https://… or /" />
        </label>
        {link.trim() && (
          <label className={styles.field}>
            <span>Button words</span>
            <Input value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} maxLength={30} placeholder="Learn more" />
          </label>
        )}
        <div className={styles.tones} role="group" aria-label="Hide the banner after">
          <Chip active={expiry === 0} onClick={() => setExpiry(0)}>
            Until I remove it
          </Chip>
          <Chip active={expiry === 24} onClick={() => setExpiry(24)}>
            1 day
          </Chip>
          <Chip active={expiry === 72} onClick={() => setExpiry(72)}>
            3 days
          </Chip>
          <Chip active={expiry === 168} onClick={() => setExpiry(168)}>
            7 days
          </Chip>
        </div>
        <ToggleRow
          icon={<Megaphone size={17} />}
          title="Also send as a notification"
          description="Everyone with notifications on gets this message on their phone too."
          checked={alsoNotify}
          disabled={busy}
          onChange={setAlsoNotify}
        />
        <div className={styles.actions}>
          <Button
            size="sm"
            shape="pill"
            disabled={busy || !announcement.trim()}
            onClick={() => {
              const text = announcement.trim();
              save.mutate({
                announcement: text,
                announcementTone: tone,
                announcementLink: link.trim(),
                announcementLinkLabel: linkLabel.trim(),
                announcementExpiresAt: expiry ? Date.now() + expiry * 3600_000 : 0,
              });
              if (alsoNotify) {
                void adminBroadcastAll("Smith", text)
                  .then((r) => toast.success(`Notification sent to ${r.sent} ${r.sent === 1 ? "phone" : "phones"}`))
                  .catch((e) => toast.error(e instanceof Error ? e.message : "The notification could not be sent."));
                setAlsoNotify(false);
              }
            }}
          >
            Publish banner
          </Button>
          <Button
            size="sm"
            shape="pill"
            variant="outline"
            disabled={busy || !settings.announcement}
            onClick={() => {
              setAnnouncement("");
              setLink("");
              setLinkLabel("");
              save.mutate({ announcement: "", announcementLink: "", announcementLinkLabel: "", announcementExpiresAt: 0 });
            }}
          >
            Remove banner
          </Button>
        </div>
        {settings.announcement && (
          <p className={styles.live}>
            Live now: “{settings.announcement}”
            {settings.announcementExpiresAt > 0 ? ` · hides ${new Date(settings.announcementExpiresAt).toLocaleString()}` : ""}
          </p>
        )}
      </AdminCard>

      <AdminCard
        title="Access and limits"
        subtitle="Who can join, and how much each person can use."
        action={<Gauge size={18} className={styles.cardIcon} />}
      >
        <ToggleRow
          icon={<UserPlus size={17} />}
          title="Allow new sign-ups"
          description={settings.signupsOpen ? "Anyone can create an account." : "Sign-ups are closed. Existing users can still log in."}
          checked={settings.signupsOpen}
          disabled={busy}
          onChange={(v) => save.mutate({ signupsOpen: v })}
        />
        <label className={styles.field}>
          <span>Daily message limit per person (0 means no limit)</span>
          <div className={styles.inline}>
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={10000}
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              className={styles.number}
            />
            <Button
              size="sm"
              shape="pill"
              variant="outline"
              disabled={busy || limitNumber === settings.dailyMessageLimit}
              onClick={() => {
                setLimit(String(limitNumber));
                save.mutate({ dailyMessageLimit: limitNumber });
              }}
            >
              Save limit
            </Button>
          </div>
          <small className={styles.hint}>Resets at midnight UTC. Admins are never limited.</small>
        </label>
      </AdminCard>

      <AdminCard
        title="Smith's abilities"
        subtitle="Switch features on or off for every user."
        action={<Sparkles size={18} className={styles.cardIcon} />}
      >
        <ToggleRow
          icon={<Globe size={17} />}
          title="Live web search"
          description="Lets Smith look things up on the internet."
          checked={settings.webSearchEnabled}
          disabled={busy}
          onChange={(v) => save.mutate({ webSearchEnabled: v })}
        />
        <ToggleRow
          icon={<Sparkles size={17} />}
          title="Deep mode"
          description="The slower, more careful way of thinking."
          checked={settings.deepModeEnabled}
          disabled={busy}
          onChange={(v) => save.mutate({ deepModeEnabled: v })}
        />
        <ToggleRow
          icon={<Code2 size={17} />}
          title="Code mode"
          description="Smith writes and runs code."
          checked={settings.codeModeEnabled}
          disabled={busy}
          onChange={(v) => save.mutate({ codeModeEnabled: v })}
        />
        <ToggleRow
          icon={<Code2 size={17} />}
          title="Study mode"
          description="The PDF quiz game page. Off hides it for everyone."
          checked={settings.studyModeEnabled}
          disabled={busy}
          onChange={(v) => save.mutate({ studyModeEnabled: v })}
        />
        <ToggleRow
          icon={<Code2 size={17} />}
          title="Study mode banner"
          description="The banner at the top of Smith that tells people Study mode exists. Turn it off to remove it."
          checked={settings.studyBannerEnabled}
          disabled={busy}
          onChange={(v) => save.mutate({ studyBannerEnabled: v })}
        />
        <label className={styles.field}>
          <span>Study sets one person can make per day</span>
          <div className={styles.inline}>
            <Input type="number" inputMode="numeric" min={1} max={50} value={studyLimit} onChange={(e) => setStudyLimit(e.target.value)} className={styles.number} />
            <Button
              size="sm"
              shape="pill"
              variant="outline"
              disabled={busy || Math.max(1, Math.min(50, Math.floor(Number(studyLimit) || 1))) === settings.studyDailyLimit}
              onClick={() => {
                const n = Math.max(1, Math.min(50, Math.floor(Number(studyLimit) || 1)));
                setStudyLimit(String(n));
                save.mutate({ studyDailyLimit: n });
              }}
            >
              Save limit
            </Button>
          </div>
          <small className={styles.hint}>Each set uses about 3 free Gemini calls. Replaying saved sets and flashcards cost nothing. Admins are never limited.</small>
        </label>
      </AdminCard>

      <AdminCard title="Message history" subtitle="How much of each chat Smith reads when it answers">
        <label className={styles.field}>
          <span>Messages Smith remembers per chat (4 to 80)</span>
          <div className={styles.inline}>
            <Input type="number" inputMode="numeric" min={4} max={80} value={historyLimit} onChange={(e) => setHistoryLimit(e.target.value)} className={styles.number} />
            <Button
              size="sm"
              shape="pill"
              variant="outline"
              disabled={busy || Math.max(4, Math.min(80, Math.floor(Number(historyLimit) || 4))) === (settings.chatHistoryLimit ?? 40)}
              onClick={() => {
                const n = Math.max(4, Math.min(80, Math.floor(Number(historyLimit) || 4)));
                setHistoryLimit(String(n));
                save.mutate({ chatHistoryLimit: n });
              }}
            >
              Save
            </Button>
          </div>
          <small className={styles.hint}>Smith reads this many of the newest messages in the conversation. Higher means better memory of a long chat but uses more of your free AI quota and is slower. Lower is faster and cheaper. Everyone's saved chats stay as they are. Starts at 40.</small>
        </label>
        <div className={styles.inline}>
          {[10, 20, 40, 60].map((n) => (
            <Button key={n} size="sm" shape="pill" variant="ghost" disabled={busy} onClick={() => { setHistoryLimit(String(n)); save.mutate({ chatHistoryLimit: n }); }}>{n}</Button>
          ))}
        </div>
      </AdminCard>

      <AdminCard
        title="Smith's standing instructions"
        subtitle="Extra guidance Smith follows in every chat, for every user."
        action={<Brain size={18} className={styles.cardIcon} />}
      >
        <label className={styles.field}>
          <span>Instructions</span>
          <Textarea
            value={addendum}
            onChange={(e) => setAddendum(e.target.value)}
            maxLength={2000}
            rows={4}
            placeholder="For example: Always answer in a friendly tone and keep replies short."
          />
          <small className={styles.hint}>{addendum.length} / 2000</small>
        </label>
        <div className={styles.actions}>
          <Button
            size="sm"
            shape="pill"
            disabled={busy || addendum.trim() === settings.systemAddendum.trim()}
            onClick={() => save.mutate({ systemAddendum: addendum.trim() })}
          >
            Save instructions
          </Button>
        </div>
      </AdminCard>

      <AdminCard title="Share Smith" subtitle="Invite people with this link. They create an account and start chatting.">
        <div className={styles.linkRow}>
          <code className={styles.link}>{appUrl}</code>
          <Button
            size="sm"
            shape="pill"
            variant="outline"
            onClick={async () => {
              if (await copyToClipboard(appUrl)) toast.success("Link copied");
            }}
          >
            <Copy /> Copy
          </Button>
          <Button size="sm" shape="pill" variant="outline" asChild>
            <a href="/" target="_blank" rel="noopener noreferrer">
              <ExternalLink /> Open
            </a>
          </Button>
        </div>
      </AdminCard>
    </div>
  );
};

