import { NextResponse } from "next/server";
import { syncRecentInboxEmailsToAirtable } from "@/lib/gmail";
import { getConfiguredApiKey, validateApiKey } from "@/lib/validation";

export const runtime = "nodejs";

function jsonError(message: string, status: number, details?: unknown) {
  return NextResponse.json(
    { error: message, ...(details !== undefined ? { details } : {}) },
    { status }
  );
}

export async function POST(request: Request) {
  if (!getConfiguredApiKey()) {
    return jsonError("API key is not configured (X_API_KEY).", 503);
  }
  if (!validateApiKey(request)) {
    return jsonError("Unauthorized. Invalid or missing API key.", 401);
  }

  try {
    const syncResult = await syncRecentInboxEmailsToAirtable();

    return NextResponse.json(
      {
        success: true,
        message: "Gmail inbox sync completed.",
        data: syncResult,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[vxaagency gmail sync] error", error);
    return jsonError("Failed to process Gmail inbox sync.", 500, String(error));
  }
}

export async function GET() {
  return NextResponse.json(
    {
      service: "VXA Agency Gmail inbox sync",
      method: "POST",
      path: "/api/vxaagency/leads",
      behavior:
        "Reads recent Gmail inbox messages, skips automated/duplicate emails, classifies as Lead or Cliente and stores in Airtable.",
    },
    { status: 200 }
  );
}
