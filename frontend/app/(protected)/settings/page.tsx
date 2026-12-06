"use client";

import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function SettingsPage() {
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (newPassword.length < 8) {
      setMsg("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirm) {
      setMsg("Passwords do not match.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setSaving(false);
    if (error) {
      setMsg(error.message);
    } else {
      setMsg("Password updated successfully.");
      setNewPassword("");
      setConfirm("");
    }
  }

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-charcoal">Account Settings</h1>
        <p className="text-sm text-muted-ink">Update your password via Supabase Auth.</p>
      </div>

      <form onSubmit={handlePasswordChange} className="qx-card p-6 space-y-4">
        <h2 className="text-sm font-bold text-charcoal">Change Password</h2>
        <input
          type="password"
          required
          minLength={8}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="New password (min 8 chars)"
          className="qx-input w-full"
        />
        <input
          type="password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Confirm new password"
          className="qx-input w-full"
        />
        {msg && <p className="text-xs font-medium text-teal">{msg}</p>}
        <button type="submit" disabled={saving} className="qx-btn-primary">
          {saving ? "Updating..." : "Update Password"}
        </button>
      </form>
    </div>
  );
}
