import { NextResponse } from "next/server";
import { AirtableError, createLeadInAirtable } from "@/lib/airtable";
import {
  getConfiguredApiKey,
  validateApiKey,
  validateLeadPayload,
} from "@/lib/validation";

export const runtime = "nodejs";

function jsonError(message: string, status: number, details?: unknown) {
  return NextResponse.json(
    { error: message, ...(details !== undefined ? { details } : {}) },
    { status }
  );
}

/**
 * POST /api/leads
 *
 * Headers:
 *   x-api-key: <CRM_API_KEY>
 *   Content-Type: application/json
 *
 * Body (minimal):
 * {
 *   "contact_name": "Juan Pérez",
 *   "whatsapp": "+5491112345678",
 *   "challenge": "Slow lead response time"
 * }
 */
export async function POST(request: Request) {
  if (!getConfiguredApiKey()) {
    return jsonError("CRM API is not configured (X_API_KEY).", 503);
  }

  if (!validateApiKey(request)) {
    return jsonError("Unauthorized. Invalid or missing API key.", 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }

  const validation = validateLeadPayload(body);
  if (!validation.ok) {
    return jsonError(validation.error, validation.status);
  }

  try {
    const record = await createLeadInAirtable(validation.data);

    return NextResponse.json(
      {
        success: true,
        record_id: record.id,
        created_time: record.createdTime,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof AirtableError) {
      return jsonError(err.message, err.status, err.details);
    }
    console.error("[crm-vxa-backend] Unexpected error:", err);
    return jsonError("Internal server error.", 500);
  }
}

export async function GET() {
  return NextResponse.json(
    {
      service: "VXA CRM — Leads API",
      method: "POST",
      path: "/api/leads",
      docs: "See README.md in crm-vxa-backend",
    },
    { status: 200 }
  );
}
