import AccountPasswordForm from "@/components/auth/AccountPasswordForm";
import { changeOwnerPassword } from "@/actions/account-security";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export const dynamic = "force-dynamic";

export default async function OwnerPasswordPage() {
  await requireOwnerSession();

  return (
    <AccountPasswordForm
      action={changeOwnerPassword}
      backHref="/owner-portal/settings"
    />
  );
}