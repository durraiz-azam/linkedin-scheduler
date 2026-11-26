"use client";

import { useEffect, useMemo, useState } from "react";
import { addDays, cadence, formatWhen, todayInZone } from "@/lib/schedule";

type PostView = {
  id: string;
  caption: string;
  filename: string;
  order: number;
  status: "queued" | "scheduled" | "posting" | "posted" | "failed";
  scheduledAt: string | null;
  postedAt: string | null;
  error?: string | null;
};

type StatusPayload = {
  ready: { database: boolean; linkedinApp: boolean; databaseError?: string };
  account: { name: string; expiresAt: string } | null;
  schedule: { startDate: string; hour: number; timeZone: string; days: number } | null;
  posts: PostView[];
};

const ZONES = [
  ["Asia/Karachi", "Pakistan"],
  ["Asia/Dubai", "Dubai"],
  ["Asia/Kolkata", "India"],
  ["Europe/London", "London"],
  ["America/New_York", "New York"],
  ["America/Los_Angeles", "Los Angeles"],
  ["UTC", "UTC"],
] as const;

const emptyStatus: StatusPayload = {
  ready: { database: false, linkedinApp: false },
  account: null,
  schedule: null,
  posts: [],
};

async function compress(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = Math.min(1, 1600 / longest);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not prepare that image");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("Could not compress that image");
  const name = file.name.replace(/\.\w+$/, "") || "photo";
  return new File([blob], `${name}.jpg`, { type: "image/jpeg" });
}

function hourLabel(hour: number): string {
  const suffix = hour < 12 ? "am" : "pm";
  const twelve = hour % 12 || 12;
  return `${twelve}:00 ${suffix}`;
}

export default function Dashboard() {
  const [status, setStatus] = useState<StatusPayload>(emptyStatus);
  const [captions, setCaptions] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [uploadLabel, setUploadLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState("");
  const [timeZone, setTimeZone] = useState("Asia/Karachi");
  const [startDate, setStartDate] = useState("");
  const [hour, setHour] = useState(9);
  const [daysText, setDaysText] = useState("");

  async function load() {
    const response = await fetch("/api/status");
    if (response.status === 401) {
      window.location.href = "/login";
      return;
    }
    const body = (await response.json()) as StatusPayload;
    setStatus(body);
    setCaptions(Object.fromEntries(body.posts.map((post) => [post.id, post.caption])));
    if (body.schedule) {
      setTimeZone(body.schedule.timeZone);
      setStartDate(body.schedule.startDate);
      setHour(body.schedule.hour);
      setDaysText(String(body.schedule.days));
    }
    setLoading(false);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const flag = params.get("linkedin");
    if (flag === "connected") setNotice("LinkedIn is connected. Posts you schedule can go to that profile.");
    else if (flag) setProblem(flag);
    if (flag) window.history.replaceState({}, "", "/");
    setOrigin(window.location.origin);
    const zone = "Asia/Karachi";
    setStartDate(addDays(todayInZone(zone), 1));
    void load();
  }, []);

  const openPosts = status.posts.filter((post) => post.status !== "posted" && post.status !== "posting");
  const days = Math.max(1, Number(daysText) || openPosts.length || 1);
  const summary = useMemo(() => cadence(openPosts.length, days), [openPosts.length, days]);
  const counts = {
    posted: status.posts.filter((post) => post.status === "posted").length,
    failed: status.posts.filter((post) => post.status === "failed").length,
    waiting: status.posts.filter((post) => post.status === "scheduled" || post.status === "queued").length,
  };

  async function upload(fileList: FileList | null) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    setBusy(true);
    setProblem("");
    for (let index = 0; index < files.length; index += 1) {
      setUploadLabel(`Adding ${index + 1} of ${files.length}`);
      try {
        const image = await compress(files[index]);
        const body = new FormData();
        body.set("file", image);
        body.set("caption", "");
        const response = await fetch("/api/posts", { method: "POST", body });
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        if (!response.ok) throw new Error(payload.error || "Upload failed");
      } catch (error) {
        setProblem(error instanceof Error ? error.message : "Upload failed");
        break;
      }
    }
    setUploadLabel("");
    setBusy(false);
    await load();
  }

  async function saveCaption(id: string) {
    const response = await fetch(`/api/posts/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caption: captions[id] || "" }),
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      setProblem(payload.error || "Could not save the caption");
    }
  }

  async function removePost(id: string) {
    if (!window.confirm("Remove this post from the queue?")) return;
    setBusy(true);
    await fetch(`/api/posts/${id}`, { method: "DELETE" });
    setBusy(false);
    await load();
  }

  async function move(id: string, direction: "up" | "down") {
    setBusy(true);
    await fetch("/api/posts/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, direction }),
    });
    setBusy(false);
    await load();
  }

  async function schedule() {
    setBusy(true);
    setProblem("");
    const response = await fetch("/api/schedule", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startDate, hour, timeZone, days }),
    });
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setProblem(payload.error || "Could not schedule");
      return;
    }
    setNotice(`${summary}. The clock will send them in order.`);
    await load();
  }

  async function postNext() {
    setBusy(true);
    setProblem("");
    const response = await fetch("/api/publish", { method: "POST" });
    const payload = (await response.json().catch(() => ({}))) as { error?: string; reason?: string };
    setBusy(false);
    if (!response.ok) setProblem(payload.error || "LinkedIn did not accept the post");
    else setNotice(payload.reason || "Sent the next post to LinkedIn.");
    await load();
  }

  async function retry(id: string) {
    setBusy(true);
    setProblem("");
    const response = await fetch(`/api/posts/${id}/retry`, { method: "POST" });
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response.ok) setProblem(payload.error || "Retry failed");
    else setNotice("That post is on LinkedIn.");
    await load();
  }

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    window.location.href = "/login";
  }

  async function disconnect() {
    await fetch("/api/account", { method: "DELETE" });
    await load();
  }

  const redirect = `${origin}/api/auth/linkedin/callback`;

  return (
    <main className="page">
      <header className="topbar">
        <div>
          <p className="eyebrow">LinkedIn, one day at a time</p>
          <h1>Dayline</h1>
          <p className="lede">Add as many images and captions as you need, choose how many days they should cover, and Dayline publishes them to your LinkedIn.</p>
        </div>
        <div className="header-actions">
          {status.account ? <span className="who">{status.account.name}</span> : null}
          <button className="button secondary" type="button" onClick={() => void logout()}>Log out</button>
        </div>
      </header>

      {problem ? <p className="banner bad">{problem}</p> : null}
      {notice ? <p className="banner good">{notice}</p> : null}

      {!status.ready.database || !status.ready.linkedinApp ? (
        <section className="setup">
          <h2>Before the first post</h2>
          <ol>
            <li>
              MongoDB: {status.ready.database ? "connected." : status.ready.databaseError || "add MONGODB_URI on the host."}
            </li>
            <li>
              Create a LinkedIn app at{" "}
              <a href="https://www.linkedin.com/developers/apps" target="_blank" rel="noreferrer">linkedin.com/developers/apps</a>.
              Add the products <strong>Share on LinkedIn</strong> and <strong>Sign In with LinkedIn using OpenID Connect</strong>.
            </li>
            <li>
              In the app’s Auth tab, add this redirect URL: <code>{redirect || "/api/auth/linkedin/callback"}</code>
            </li>
            <li>
              Put the Client ID and Client Secret on the host as <code>LINKEDIN_CLIENT_ID</code> and <code>LINKEDIN_CLIENT_SECRET</code>.
              {status.ready.linkedinApp ? " Those are set." : " They are not set yet."}
            </li>
          </ol>
        </section>
      ) : null}

      {status.ready.linkedinApp && status.ready.database && !status.account ? (
        <section className="panel">
          <h2>Connect your LinkedIn</h2>
          <p className="quiet">Dayline posts only as the member who approves this screen. The token stays in your database.</p>
          <p><a className="button blue" href="/api/auth/linkedin">Connect LinkedIn</a></p>
        </section>
      ) : null}

      {status.account ? (
        <section className="panel">
          <div className="queue-head">
            <div>
              <h2>Connected</h2>
              <p className="quiet">
                {status.account.name}. Access lasts until{" "}
                {formatWhen(status.account.expiresAt, timeZone)}. Reconnect before that date.
              </p>
            </div>
            <button className="text-button" type="button" onClick={() => void disconnect()}>Disconnect</button>
          </div>
        </section>
      ) : null}

      <section className="workspace">
        <div className="panel">
          <h2>Add posts</h2>
          <label className="drop">
            <span>
              <strong>Drop images</strong>
              <br />
              JPEG, PNG, or WebP. Each one becomes its own day in the queue.
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={!status.ready.database || busy}
              onChange={(event) => {
                void upload(event.target.files);
                event.target.value = "";
              }}
            />
          </label>
          {uploadLabel ? <p className="quiet">{uploadLabel}</p> : null}

          <div className="schedule-grid">
            <label className="field">
              Start
              <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
            </label>
            <label className="field">
              Days
              <input
                inputMode="numeric"
                value={daysText}
                placeholder={String(openPosts.length || 1)}
                onChange={(event) => setDaysText(event.target.value.replace(/[^\d]/g, ""))}
              />
            </label>
            <label className="field">
              First post
              <select value={hour} onChange={(event) => setHour(Number(event.target.value))}>
                {Array.from({ length: 24 }, (_, value) => (
                  <option key={value} value={value}>{hourLabel(value)}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Timezone
              <select value={timeZone} onChange={(event) => setTimeZone(event.target.value)}>
                {ZONES.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          </div>
          <p className="quiet">{openPosts.length} waiting. {summary}.</p>
          <div className="composer-actions">
            <button className="button primary" type="button" disabled={busy || !status.ready.database} onClick={() => void schedule()}>
              Schedule
            </button>
            <button className="button secondary" type="button" disabled={busy || !status.account} onClick={() => void postNext()}>
              Post the next one now
            </button>
          </div>
        </div>

        <div className="panel">
          <div className="queue-head">
            <div>
              <h2>Queue</h2>
              <p className="quiet">{loading ? "Loading…" : `${counts.waiting} waiting · ${counts.posted} posted · ${counts.failed} failed`}</p>
            </div>
          </div>
          <div className="queue">
            {status.posts.length === 0 ? <p className="empty">The queue is empty. Add the images you want LinkedIn to see.</p> : null}
            {status.posts.map((post, index) => (
              <article className="post" key={post.id}>
                {status.ready.database ? (
                  <img src={`/api/posts/${post.id}/image`} alt="" />
                ) : (
                  <div className="thumb-fallback">Image</div>
                )}
                <div>
                  <div className="post-top">
                    <span className={`pill ${post.status}`}>{post.status}</span>
                    <span className="when">{formatWhen(post.scheduledAt, timeZone)}</span>
                  </div>
                  <textarea
                    aria-label={`Caption ${index + 1}`}
                    value={captions[post.id] ?? post.caption}
                    maxLength={3000}
                    placeholder="Write the text that goes with this image"
                    onChange={(event) => setCaptions((current) => ({ ...current, [post.id]: event.target.value }))}
                    onBlur={() => void saveCaption(post.id)}
                    disabled={post.status === "posted" || post.status === "posting"}
                  />
                  {post.error ? <p className="post-error">{post.error}</p> : null}
                  <div className="row-actions">
                    <button className="text-button" type="button" onClick={() => void move(post.id, "up")} disabled={index === 0 || busy}>Earlier</button>
                    <button className="text-button" type="button" onClick={() => void move(post.id, "down")} disabled={index === status.posts.length - 1 || busy}>Later</button>
                    {post.status === "failed" ? (
                      <button className="text-button" type="button" onClick={() => void retry(post.id)} disabled={busy}>Try again</button>
                    ) : null}
                    <button className="text-button danger" type="button" onClick={() => void removePost(post.id)} disabled={busy}>Remove</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
