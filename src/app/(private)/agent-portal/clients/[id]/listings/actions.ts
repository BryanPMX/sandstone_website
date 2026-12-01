"use server";
import {requireAssignedClient} from "@/lib/supabase/agent-clients";
import {fetchVerifiedMapPropertyCards} from "@/services/listings.service";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
export async function addWebsiteProperty(id:string,form:FormData){
  const {supabase}=await requireAssignedClient(id);
  const listingId=String(form.get("listingId")??"");
  const purpose=String(form.get("purpose")??"");
  const type=String(form.get("property_type")??"");
  if(!listingId || listingId.length>200 || !["buying","selling","owned"].includes(purpose)||!["single_family","condo","townhouse","land","commercial","other"].includes(type)) throw new Error("Invalid property selection.");
  const listing=(await fetchVerifiedMapPropertyCards("active")).find(p=>p.routeId===listingId);
  if(!listing) throw new Error("Listing no longer available.");
  const address=listing.mapAddress??"";
  const match=address.match(/^(.+),\s*([^,]+),\s*([A-Z]{2})\s+(\d{5}(?:-\d{4})?)(?:,\s*(?:USA|United States))?$/i);
  if(!match) throw new Error("Listing address is incomplete. Use manual property entry instead.");
  const {error}=await supabase.from("client_properties").insert({client_id:id,source:"website",listing_id:listing.routeId,street_address:match[1].trim(),city:match[2].trim(),state:match[3].toUpperCase(),postal_code:match[4],property_type:type,purpose});
  if(error) throw new Error("Unable to save website property.");
  revalidatePath(`/agent-portal/clients/${id}`); redirect(`/agent-portal/clients/${id}#properties`);
}