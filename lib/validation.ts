/** E.164 international format, e.g. +5491112345678 */
const WHATSAPP_E164 = /^\+[1-9]\d{7,14}$/;

export interface LeadPayload {
  agency_name?: string;
  contact_name: string;
  whatsapp: string;
  challenge: string | string[];
  agents?: string;
  leads_per_week?: string;
  internal_note?: string;
  lead_status?: string;
  source?: string;
}

export type ValidationResult =
  | { ok: true; data: NormalizedLead }
  | { ok: false; error: string; status: number };

export interface NormalizedLead {
  agencyName: string;
  contactName: string;
  whatsapp: string;
  challenge: string;
  agents: string;
  leadsPerWeek: string;
  internalNote: string;
  leadStatus: string;
  source: string;
}

function normalizeWhatsApp(raw: string): string {
  const trimmed = raw.trim().replace(/\s/g, "");
  if (trimmed.startsWith("+")) return trimmed;
  if (trimmed.startsWith("00")) return `+${trimmed.slice(2)}`;
  return trimmed;
}

function normalizeChallenge(value: unknown): string | null {
  if (Array.isArray(value)) {
    const items = value.map((v) => String(v).trim()).filter(Boolean);
    return items.length > 0 ? items.join("; ") : null;
  }
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  return null;
}

export function validateLeadPayload(body: unknown): ValidationResult {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Invalid JSON body.", status: 400 };
  }

  const input = body as Record<string, unknown>;

  const contactName = String(input.contact_name ?? input.nombre ?? "").trim();
  if (!contactName) {
    return { ok: false, error: "contact_name (Nombre) is required.", status: 400 };
  }

  const whatsappRaw = String(input.whatsapp ?? "").trim();
  if (!whatsappRaw) {
    return { ok: false, error: "whatsapp is required.", status: 400 };
  }

  const whatsapp = normalizeWhatsApp(whatsappRaw);
  if (!WHATSAPP_E164.test(whatsapp)) {
    return {
      ok: false,
      error:
        "whatsapp must be in international E.164 format (e.g. +5491112345678).",
      status: 400,
    };
  }

  const challenge = normalizeChallenge(
    input.challenge ?? input.challenges ?? input.retos
  );
  if (!challenge) {
    return {
      ok: false,
      error: "challenge is required and cannot be empty.",
      status: 400,
    };
  }

  return {
    ok: true,
    data: {
      agencyName: String(input.agency_name ?? "").trim(),
      contactName,
      whatsapp,
      challenge,
      agents: String(input.agents ?? "").trim(),
      leadsPerWeek: String(input.leads_per_week ?? "").trim(),
      internalNote: String(input.internal_note ?? "").trim(),
      leadStatus: String(input.lead_status ?? "").trim(),
      source: String(input.source ?? "Tally").trim(),
    },
  };
}

export function getConfiguredApiKey(): string | undefined {
  return process.env.X_API_KEY ?? process.env.CRM_API_KEY;
}

export function validateApiKey(request: Request): boolean {
  const expected = getConfiguredApiKey();
  if (!expected) return false;

  const headerKey = request.headers.get("x-api-key");
  if (headerKey && headerKey === expected) return true;

  const auth = request.headers.get("authorization");
  if (auth?.startsWith("Bearer ") && auth.slice(7) === expected) return true;

  return false;
}
