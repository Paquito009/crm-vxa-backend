export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startGmailSyncCron } = await import("@/lib/gmail-sync-cron");
    startGmailSyncCron();
  }
}
