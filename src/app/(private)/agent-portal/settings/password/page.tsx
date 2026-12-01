import { requireAgentSession } from "@/lib/supabase/agent-session";
import { changeOwnPassword } from "./actions";
export default async function PasswordPage({searchParams}: {searchParams: Promise<{status?: string}>}) {
  await requireAgentSession();
  const {status} = await searchParams;
  return <section className="max-w-xl rounded-xl border bg-white p-6 space-y-4">
    <h1 className="text-2xl font-bold text-[#253471]">Change password</h1>
    <p>Use at least 12 characters, including uppercase, lowercase and a number. You will need to sign in again.</p>
    {status && <p role="alert">Password change could not be completed. Check your credentials or contact the owner.</p>}
    <form action={changeOwnPassword} className="space-y-4">
      {[["currentPassword","Current password"],["password","New password"],["confirmation","Confirm new password"]].map(([name,label]) => <label key={name} className="block">{label}<input className="block w-full rounded border p-2" name={name} type="password" required maxLength={128} autoComplete={name === "currentPassword" ? "current-password" : "new-password"}/></label>)}
      <button className="rounded bg-[#253471] p-3 text-white">Change password</button>
    </form>
  </section>;
}