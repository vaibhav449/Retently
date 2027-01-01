import { createDb } from "@repo/db";

// What players reported, for the team (there is no admin screen):
//   npm run reports --workspace @repo/duels                      the open reports
//   npm run reports --workspace @repo/duels -- <id> actioned     or: dismissed
// Needs DATABASE_URL. It prints what people wrote, so run it where nobody reads along.

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL.");
  process.exit(1);
}
const { db, close } = createDb(url);
const [id, status] = process.argv.slice(2);

try {
  if (id === undefined) {
    const reports = await db.peerReport.findMany({
      where: { status: "open" },
      orderBy: { createdAt: "asc" },
    });
    if (reports.length === 0) console.log("No open reports.");
    for (const report of reports) {
      console.log(`\n${report.id}  ${report.createdAt.toISOString()}  ${report.reason}`);
      console.log(`reported: ${report.reportedId}  by: ${report.reporterId}`);
      if (report.details) console.log(`details: ${report.details}`);
      console.log(JSON.stringify(report.snapshot, null, 2));
    }
  } else if (status === "actioned" || status === "dismissed") {
    const { count } = await db.peerReport.updateMany({
      where: { id, status: "open" },
      data: { status, resolvedAt: new Date() },
    });
    console.log(count === 1 ? `Marked as ${status}.` : "No open report with this id.");
  } else {
    console.error('Give a report id and "actioned" or "dismissed".');
    process.exitCode = 1;
  }
} finally {
  await close();
}
