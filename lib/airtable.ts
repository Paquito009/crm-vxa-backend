import type { NormalizedLead } from "./validation";

const AIRTABLE_API = "https://api.airtable.com/v0";

export interface AirtableCreateResult {
  id: string;
  createdTime: string;
}

export class AirtableError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "AirtableError";
  }
}

function getAirtableConfig() {
  const apiKey =
    process.env.AIRTABLE_PERSONAL_ACCESS_TOKEN ?? process.env.AIRTABLE_API_KEY;
  const baseId = process.env.AIRTABLE_BASE_ID;
  const tableName = process.env.AIRTABLE_TABLE_NAME ?? "Leads";

  if (!apiKey || !baseId) {
    return null;
  }

  return { apiKey, baseId, tableName };
}

/**
 * Maps to your Airtable column names (snake_case).
 * Add optional columns in Airtable and extend this map as needed.
 */
export function leadToAirtableFields(
  lead: NormalizedLead
): Record<string, string> {
  const fields: Record<string, string> = {
    contact_name: lead.contactName,
    whatsapp: lead.whatsapp,
    challenge: lead.challenge,
  };

  if (lead.agencyName) fields.agency_name = lead.agencyName;
  if (lead.agents) fields.agents = lead.agents;
  if (lead.leadsPerWeek) fields.leads_per_week = lead.leadsPerWeek;
  if (lead.internalNote) fields.internal_note = lead.internalNote;
  if (lead.leadStatus) fields.lead_status = lead.leadStatus;

  return fields;
}

export async function createLeadInAirtable(
  lead: NormalizedLead
): Promise<AirtableCreateResult> {
  const config = getAirtableConfig();
  if (!config) {
    throw new AirtableError("Airtable is not configured.", 503);
  }

  const url = `${AIRTABLE_API}/${config.baseId}/${encodeURIComponent(config.tableName)}`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      fields: leadToAirtableFields(lead),
    }),
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new AirtableError(
      "Airtable rejected the record.",
      response.status === 422 ? 422 : 502,
      body
    );
  }

  const record = body as { id?: string; createdTime?: string };
  if (!record.id) {
    throw new AirtableError("Airtable returned an unexpected response.", 502, body);
  }

  return {
    id: record.id,
    createdTime: record.createdTime ?? new Date().toISOString(),
  };
}
