import Link from "next/link";
import { BrandMark } from "@/components/layout/BrandMark";

export default function AuthErrorPage() {
  return (
    <div className="min-h-screen bg-ivory flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <BrandMark />
        </div>
        <div className="qx-card p-6 sm:p-8 space-y-4 text-center">
          <h1 className="text-xl font-bold text-charcoal">Authentication Link Invalid or Expired</h1>
          <p className="text-sm text-muted-ink">
            The verification or recovery link could not be completed. Please sign in or request a
            new email link.
          </p>
          <div className="flex gap-2 justify-center pt-2">
            <Link href="/login" className="qx-btn-primary">
              Go to Login
            </Link>
            <Link href="/forgot-password" className="qx-btn-secondary">
              Reset Password
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
