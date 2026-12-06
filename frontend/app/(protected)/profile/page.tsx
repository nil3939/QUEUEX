"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function ProfilePage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("user");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) return;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setEmail(user.email || "");
      const [{ data: p }, { data: r }] = await Promise.all([
        supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", user.id).maybeSingle(),
      ]);
      if (p?.full_name) setFullName(p.full_name);
      if (r?.role) setRole(r.role);
    }
    void load();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: fullName.trim(), updated_at: new Date().toISOString() })
      .eq("id", user.id);
    setSaving(false);
    setMsg(error ? error.message : "Profile updated.");
  }

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-charcoal">Profile</h1>
        <p className="text-sm text-muted-ink">
          Manage your display name. Role and account status are read-only and controlled server-side.
        </p>
      </div>

      <form onSubmit={handleSave} className="qx-card p-6 space-y-4">
        <div className="space-y-1">
          <label className="text-xs font-semibold uppercase text-muted-ink">Email</label>
          <input value={email} disabled className="qx-input w-full opacity-70" />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-semibold uppercase text-muted-ink">Verified Role</label>
          <input value={role.toUpperCase()} disabled className="qx-input w-full opacity-70 font-mono" />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-semibold uppercase text-muted-ink" htmlFor="prof-name">
            Full Name
          </label>
          <input
            id="prof-name"
            required
            minLength={2}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="qx-input w-full"
          />
        </div>
        {msg && <p className="text-xs font-medium text-teal">{msg}</p>}
        <button type="submit" disabled={saving} className="qx-btn-primary">
          {saving ? "Saving..." : "Save Profile"}
        </button>
      </form>
    </div>
  );
}
