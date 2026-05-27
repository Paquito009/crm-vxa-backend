import Airtable from "airtable";

export interface ClienteRecordInput {
  contact_name: string;
  whatsapp: string;
  email: string;
}

export interface ClassifiedEmailInput {
  messageId: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  bodyPreview: string;
  classification: "Lead" | "Cliente";
}

function getAirtableClientesTable() {
  const token =
    process.env.AIRTABLE_PERSONAL_ACCESS_TOKEN ?? process.env.AIRTABLE_API_KEY;
  const baseId = process.env.AIRTABLE_BASE_ID;
  const tableName = process.env.AIRTABLE_CLIENTES_TABLE ?? "Clientes";

  if (!token || !baseId) {
    throw new Error("Airtable env vars are missing.");
  }

  const base = new Airtable({ apiKey: token }).base(baseId);
  return base(tableName);
}

export async function createClienteRecord(input: ClienteRecordInput) {
  const table = getAirtableClientesTable();
  const [record] = await table.create([
    {
      fields: {
        contact_name: input.contact_name,
        whatsapp: input.whatsapp,
        email: input.email,
      },
    },
  ]);

  return { id: record.getId(), fields: record.fields };
}

function normalize(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

function getFieldName(envKey: string, fallback: string) {
  return process.env[envKey]?.trim() || fallback;
}

async function findRecordByFieldValue(fieldName: string, value: string): Promise<boolean> {
  const table = getAirtableClientesTable();
  const target = normalize(value);
  if (!target) return false;

  const records = await table.select({ pageSize: 100 }).all();
  for (const record of records) {
    const fieldValue = record.get(fieldName);
    if (normalize(fieldValue) === target) return true;
  }

  return false;
}

export async function isSenderInClientesTable(email: string): Promise<boolean> {
  const configuredField = getFieldName("AIRTABLE_CLIENT_EMAIL_FIELD", "email");
  if (await findRecordByFieldValue(configuredField, email)) return true;
  if (configuredField !== "Email" && (await findRecordByFieldValue("Email", email))) return true;
  if (configuredField !== "email" && (await findRecordByFieldValue("email", email))) return true;
  return false;
}

export async function isMessageAlreadyProcessed(messageId: string): Promise<boolean> {
  const field = getFieldName("AIRTABLE_GMAIL_MESSAGE_ID_FIELD", "gmail_message_id");
  if (await findRecordByFieldValue(field, messageId)) return true;
  if (field !== "Gmail Message ID" && (await findRecordByFieldValue("Gmail Message ID", messageId))) return true;
  return false;
}

export async function createClassifiedEmailRecord(input: ClassifiedEmailInput) {
  const table = getAirtableClientesTable();

  const senderNameField = getFieldName(
    "AIRTABLE_SENDER_NAME_FIELD",
    "contact_name"
  );
  const senderEmailField = getFieldName("AIRTABLE_SENDER_EMAIL_FIELD", "email");
  const subjectField = getFieldName("AIRTABLE_SUBJECT_FIELD", "Asunto");
  const bodyField = getFieldName("AIRTABLE_BODY_FIELD", "Cuerpo del mensaje");
  const classificationField = getFieldName("AIRTABLE_CLASSIFICATION_FIELD", "Clasificación");
  const messageIdField = getFieldName(
    "AIRTABLE_GMAIL_MESSAGE_ID_FIELD",
    "gmail_message_id"
  );

  const [record] = await table.create([
    {
      fields: {
        [senderNameField]: input.senderName,
        [senderEmailField]: input.senderEmail,
        [subjectField]: input.subject,
        [bodyField]: input.bodyPreview,
        [classificationField]: input.classification,
        [messageIdField]: input.messageId,
      },
    },
  ]);

  return { id: record.getId(), fields: record.fields };
}
