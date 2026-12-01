import { requireAssignedClient } from "@/lib/supabase/agent-clients";
export default async function NoteHistory({params,searchParams}: {params: Promise<{id:string}>;searchParams: Promise<{q?:string}>}) {
  const {id}=await params; const {q}=await searchParams;
  const {supabase}=await requireAssignedClient(id);
  const [notes,revisions]=await Promise.all([
    supabase.from("client_private_notes").select("id,title,body,category,updated_at").eq("client_id",id).order("updated_at",{ascending:false}),
    supabase.from("client_private_note_revisions").select("id,title,body,category,operation,recorded_at").eq("client_id",id).order("recorded_at",{ascending:false})
  ]);
  if(notes.error||revisions.error) throw new Error("Unable to load note history.");
  const query=typeof q === "string" ? q.slice(0,200).toLowerCase() : "";
  const matches=(n:{title:string;body:string;category:string})=>[n.title,n.body,n.category].some(v=>v.toLowerCase().includes(query));
  return <section className="space-y-5 rounded-xl border bg-white p-6"><h1 className="text-2xl font-bold text-[#253471]">Private note search and history</h1><form className="flex gap-2"><input name="q" defaultValue={query} maxLength={200} placeholder="Search notes" className="min-w-0 flex-1 rounded border p-2"/><button className="rounded border p-2">Search</button></form><h2 className="font-bold">Current notes</h2>{(notes.data??[]).filter(matches).map(n=><article key={n.id} className="rounded border p-4"><strong>{n.title}</strong><p className="whitespace-pre-wrap">{n.body}</p><small>{n.category} | {n.updated_at}</small></article>)}<h2 className="font-bold">Previous versions and deleted notes</h2>{(revisions.data??[]).filter(matches).map(n=><article key={n.id} className="rounded border p-4"><strong>{n.title}</strong><p className="whitespace-pre-wrap">{n.body}</p><small>{n.operation} | {n.category} | {n.recorded_at}</small></article>)}</section>;
}