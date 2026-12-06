"use client";

import { useState } from "react";
import { queuexApi } from "@/lib/api/queuex";

export default function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState("Lab Feedback");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    try {
      await queuexApi.submitFeedback({ name, email, topic, message });
      setStatusMsg({ type: "ok", text: "Thank you — your feedback has been recorded." });
      setName("");
      setEmail("");
      setMessage("");
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Could not submit feedback.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6 space-y-6">
      <header className="space-y-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-teal">Contact</span>
        <h1 className="text-3xl font-bold text-charcoal">Project Feedback &amp; Inquiries</h1>
        <p className="text-sm text-muted-ink">
          Send bug reports, course lab questions, or suggestions for QueueX. Submissions are
          validated and rate-limited on the backend.
        </p>
      </header>

      <form onSubmit={handleSubmit} className="qx-card p-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-xs font-semibold uppercase text-muted-ink" htmlFor="fb-name">
              Full Name
            </label>
            <input
              id="fb-name"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="qx-input w-full"
              placeholder="Your name"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold uppercase text-muted-ink" htmlFor="fb-email">
              Email
            </label>
            <input
              id="fb-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="qx-input w-full"
              placeholder="you@university.edu"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold uppercase text-muted-ink" htmlFor="fb-topic">
            Topic
          </label>
          <select
            id="fb-topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="qx-input w-full"
          >
            <option>Lab Feedback</option>
            <option>Algorithm Question</option>
            <option>Bug Report</option>
            <option>Instructor / Operator Access</option>
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold uppercase text-muted-ink" htmlFor="fb-msg">
            Message
          </label>
          <textarea
            id="fb-msg"
            required
            minLength={10}
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="qx-input w-full"
            placeholder="Describe your question or feedback..."
          />
        </div>

        {statusMsg && (
          <div
            className={`rounded-lg border px-3 py-2 text-sm ${
              statusMsg.type === "ok"
                ? "bg-status-success-soft border-status-success/30 text-status-success"
                : "bg-status-critical-soft border-status-critical/30 text-status-critical"
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        <button type="submit" disabled={submitting} className="qx-btn-primary">
          {submitting ? "Submitting..." : "Send Feedback"}
        </button>
      </form>
    </div>
  );
}
