import { NextResponse } from "next/server";
import { fetchShopFooterConfig } from "@/lib/footerConfig";

export const dynamic = "force-dynamic";

export async function GET() {
  const footer = await fetchShopFooterConfig();
  return NextResponse.json(
    { footer },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
