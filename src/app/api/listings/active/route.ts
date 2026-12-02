import { logServerFailure } from "@/lib/security/safe-server-error";
import { guardListingsRequest } from "@/lib/security/listings-request-guard";
import { NextResponse } from "next/server";
import { fetchActivePropertyCards, fetchMyPropertyCards } from "@/services";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {

    const rejected = guardListingsRequest(request);

    if (rejected) {
        return rejected;
    }

  try {
    const [activeProperties, myProperties] = await Promise.all([
      fetchActivePropertyCards(),
      fetchMyPropertyCards(),
    ]);

    const allProperties = [...activeProperties, ...myProperties];

    return NextResponse.json(allProperties);
  } catch (error) {
    logServerFailure("listings.active");
    return NextResponse.json(
      { error: "Failed to fetch listings" },
      { status: 500 }
    );
  }
}