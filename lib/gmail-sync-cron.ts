const DEFAULT_INTERVAL_MS = 90 * 60 * 1000;
const CRON_FLAG = "__vxaGmailSyncCronStarted";

type GlobalState = typeof globalThis & {
  [CRON_FLAG]?: boolean;
};

function getIntervalMs(): number {
  const raw = Number(process.env.GMAIL_SYNC_INTERVAL_MINUTES ?? "90");
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_INTERVAL_MS;
  return raw * 60 * 1000;
}

async function runSync(trigger: "startup" | "interval") {
  try {
    const { syncRecentInboxEmailsToAirtable } = await import("@/lib/gmail");
    const result = await syncRecentInboxEmailsToAirtable();
    console.log("[gmail-sync-cron]", trigger, result);
  } catch (error) {
    console.error("[gmail-sync-cron] failed", trigger, error);
  }
}

export function startGmailSyncCron() {
  const state = globalThis as GlobalState;
  if (state[CRON_FLAG]) return;
  state[CRON_FLAG] = true;

  const intervalMs = getIntervalMs();
  void runSync("startup");
  setInterval(() => {
    void runSync("interval");
  }, intervalMs);

  console.log(
    "[gmail-sync-cron] started",
    `every ${Math.round(intervalMs / 60000)} minutes`
  );
}
