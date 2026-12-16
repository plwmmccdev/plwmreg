export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.REG_SCHEDULER === "1"
  ) {
    const { startLocalSchedules } = await import("./lib/scheduler");
    startLocalSchedules();
  }
}
