import AccountPasswordForm from "@/components/auth/AccountPasswordForm";
import { changeClientPassword } from "@/actions/account-security";
import { getPortalProfile } from "@/lib/supabase/profile";

export const dynamic = "force-dynamic";

export default async function ClientPasswordPage() {
  await getPortalProfile();

  return (
    <AccountPasswordForm
      action={changeClientPassword}
      backHref="/portal/settings"
    />
  );
}