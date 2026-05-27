import { gmail_v1, google } from "googleapis";
import {
  createClassifiedEmailRecord,
  isMessageAlreadyProcessed,
  isSenderInClientesTable,
} from "./airtable-clients";

const EMAIL_REGEX = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const AUTO_EMAIL_HINTS = [
  "noreply",
  "no-reply",
  "mailer-daemon",
  "newsletter",
  "notifications",
];

function decodeBase64Url(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

function extractTextFromPayload(part?: gmail_v1.Schema$MessagePart): string {
  if (!part) return "";

  let text = "";
  if (part.body?.data) {
    text += `\n${decodeBase64Url(part.body.data)}`;
  }

  if (part.parts?.length) {
    for (const child of part.parts) {
      text += `\n${extractTextFromPayload(child)}`;
    }
  }

  return text;
}

function parseFromHeader(rawFrom: string): { name: string; email: string } {
  const value = rawFrom.trim();
  const bracketMatch = value.match(/^(.*)<([^>]+)>$/);
  if (bracketMatch) {
    const name = bracketMatch[1].replace(/"/g, "").trim();
    return { name: name || bracketMatch[2].trim(), email: bracketMatch[2].trim().toLowerCase() };
  }
  const plain = value.match(new RegExp(EMAIL_REGEX, "i"))?.[0] ?? value;
  return { name: value, email: plain.trim().toLowerCase() };
}

function isLikelyAutomatedEmail(input: {
  email: string;
  fromHeader: string;
  headers: gmail_v1.Schema$MessagePartHeader[];
}): boolean {
  const lowerEmail = input.email.toLowerCase();
  const localPart = lowerEmail.split("@")[0] ?? "";
  const fromLower = input.fromHeader.toLowerCase();

  if (localPart.startsWith("support") || localPart.startsWith("team")) return true;
  if (fromLower.includes("support@") || fromLower.includes("team@")) return true;
  if (AUTO_EMAIL_HINTS.some((hint) => lowerEmail.includes(hint) || localPart.includes(hint))) {
    return true;
  }

  const autoSubmitted = input.headers.find(
    (h) => h.name?.toLowerCase() === "auto-submitted"
  )?.value;
  if (autoSubmitted && autoSubmitted.toLowerCase() !== "no") return true;

  const precedence = input.headers.find((h) => h.name?.toLowerCase() === "precedence")?.value;
  if (precedence && /(bulk|list|junk|auto)/i.test(precedence)) return true;

  const hasListUnsubscribe = input.headers.some(
    (h) => h.name?.toLowerCase() === "list-unsubscribe"
  );
  return hasListUnsubscribe;
}

function getGmailClient() {
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
  const redirectUri =
    process.env.GMAIL_REDIRECT_URI ?? "https://developers.google.com/oauthplayground";

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Gmail OAuth env vars are missing.");
  }

  const auth = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  auth.setCredentials({ refresh_token: refreshToken });

  return google.gmail({ version: "v1", auth });
}

export async function findProspectEmailFromGmail(input: {
  contactName: string;
  whatsapp: string;
}): Promise<string | null> {
  const gmail = getGmailClient();
  const userId = process.env.GMAIL_USER ?? "me";
  const query =
    process.env.GMAIL_LEAD_QUERY ??
    "newer_than:3d (subject:(form OR lead OR contacto OR consulta) OR from:(forms OR tally OR wordpress OR webflow))";
  const maxResults = Number(process.env.GMAIL_MAX_RESULTS ?? "15");

  const list = await gmail.users.messages.list({
    userId,
    q: query,
    maxResults,
  });

  const messages = list.data.messages ?? [];
  if (messages.length === 0) return null;

  const allCandidates: string[] = [];

  for (const message of messages) {
    if (!message.id) continue;

    const detail = await gmail.users.messages.get({
      userId,
      id: message.id,
      format: "full",
    });

    const payload = detail.data.payload;
    const headers = payload?.headers ?? [];
    const from = headers.find((h) => h.name?.toLowerCase() === "from")?.value ?? "";
    const replyTo =
      headers.find((h) => h.name?.toLowerCase() === "reply-to")?.value ?? "";
    const subject =
      headers.find((h) => h.name?.toLowerCase() === "subject")?.value ?? "";
    const bodyText = extractTextFromPayload(payload);

    const blob = [from, replyTo, subject, bodyText].join("\n");
    const found = blob.match(new RegExp(EMAIL_REGEX, "gi")) ?? [];
    allCandidates.push(...found);
  }

  const unique = Array.from(new Set(allCandidates));
  return unique[0]?.toLowerCase() ?? null;
}

export interface GmailSyncResult {
  processed: number;
  skippedAutomated: number;
  skippedDuplicates: number;
  leads: number;
  clientes: number;
}

export async function syncRecentInboxEmailsToAirtable(): Promise<GmailSyncResult> {
  const gmail = getGmailClient();
  const userId = process.env.GMAIL_USER ?? "me";
  const query = process.env.GMAIL_LEAD_QUERY ?? "in:inbox newer_than:7d";
  const maxResults = Number(process.env.GMAIL_MAX_RESULTS ?? "15");

  const list = await gmail.users.messages.list({
    userId,
    q: query,
    maxResults,
  });

  const messages = list.data.messages ?? [];
  const result: GmailSyncResult = {
    processed: 0,
    skippedAutomated: 0,
    skippedDuplicates: 0,
    leads: 0,
    clientes: 0,
  };

  for (const message of messages) {
    if (!message.id) continue;

    const alreadyProcessed = await isMessageAlreadyProcessed(message.id);
    if (alreadyProcessed) {
      result.skippedDuplicates += 1;
      continue;
    }

    const detail = await gmail.users.messages.get({
      userId,
      id: message.id,
      format: "full",
    });

    const payload = detail.data.payload;
    const headers = payload?.headers ?? [];
    const from = headers.find((h) => h.name?.toLowerCase() === "from")?.value ?? "";
    const subject = headers.find((h) => h.name?.toLowerCase() === "subject")?.value ?? "";
    const bodyText = extractTextFromPayload(payload).replace(/\s+/g, " ").trim();
    const bodyPreview = bodyText.slice(0, 500);

    const parsed = parseFromHeader(from);
    if (!parsed.email || isLikelyAutomatedEmail({ email: parsed.email, fromHeader: from, headers })) {
      result.skippedAutomated += 1;
      continue;
    }

    const existsAsCliente = await isSenderInClientesTable(parsed.email);
    const classification: "Lead" | "Cliente" = existsAsCliente ? "Cliente" : "Lead";

    await createClassifiedEmailRecord({
      messageId: message.id,
      senderName: parsed.name,
      senderEmail: parsed.email,
      subject: subject || "(sin asunto)",
      bodyPreview,
      classification,
    });

    result.processed += 1;
    if (classification === "Cliente") result.clientes += 1;
    if (classification === "Lead") result.leads += 1;
  }

  return result;
}
