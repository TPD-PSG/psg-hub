import { NextRequest, NextResponse } from "next/server";
import { sameSecret } from "@/lib/sameSecret";
import { recordRun } from "@/lib/job-status";
import { summariseImport } from "@/lib/jobSummaries";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { parseShowReportPdf, type ParsedReport } from "@/lib/showReportParser";
import { isReportAttachment, isDocx, DOCX_MIME } from "@/lib/reportFiles";
import { ClaudeOutputError } from "@/lib/claude";
import { toDate } from "@/lib/parse";
import { saveFile, removeFile } from "@/lib/storage";
import { attentionFrom, isReplyWithoutReport, isReplySubject, saveAttentionNow } from "@/lib/importAttention";
import { alertShowReports, alertWhichShow } from "@/lib/showReportAlert";
import { matchCandidates, decideBeforeReading, decideFromReport, placesFor, type ShowForMatch } from "@/lib/reportMatch";
import { readUndecided, mergeUndecided, removeAttentionItem, readAttention } from "@/lib/importAttention";
import { requireProductionAccess } from "@/lib/access";
import { ensureReportsWatch } from "@/lib/mailWatch";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const REPORTS_MAILBOX = process.env.REPORTS_MAILBOX ?? "reports@production-solutions.group";

async function getGraphToken(): Promise<string> {
  const res = await fetch(
    `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.AZURE_CLIENT_ID!,
        client_secret: process.env.AZURE_CLIENT_SECRET!,
        scope: "https://graph.microsoft.com/.default",
        grant_type: "client_credentials",
      }),
    }
  );
  if (!res.ok) throw new Error(`Graph token error: ${await res.text()}`);
  const { access_token } = await res.json();
  return access_token;
}

// The Graph message fields this route asks for ($select below)
type GraphMessage = { id: string; subject: string; from?: { emailAddress?: { address?: string } }; receivedDateTime: string; hasAttachments?: boolean; bodyPreview?: string };

/** How many unread emails a scheduled run looks at, newest first. */
const UNREAD_LIMIT = 100;

async function fetchAllMessages(token: string, url: string, limit = 500): Promise<{ messages: GraphMessage[]; error?: string }> {
  const all: GraphMessage[] = [];
  let next: string | null = url;
  while (next && all.length < limit) {
    const res: Response = await fetch(next, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      const errText = await res.text();
      return { messages: all, error: `Graph ${res.status}: ${errText}` };
    }
    const data = (await res.json()) as { value?: GraphMessage[]; "@odata.nextLink"?: string };
    all.push(...(data.value ?? []));
    next = data["@odata.nextLink"] ?? null;
  }
  return { messages: all };
}

async function getOrCreateProcessedFolder(token: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://graph.microsoft.com/v1.0/users/${REPORTS_MAILBOX}/mailFolders?$filter=displayName eq 'Processed'`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const { value: folders } = await res.json();
    if (folders?.[0]?.id) return folders[0].id;
    const createRes = await fetch(
      `https://graph.microsoft.com/v1.0/users/${REPORTS_MAILBOX}/mailFolders`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: "Processed" }),
      }
    );
    return (await createRes.json()).id ?? null;
  } catch { return null; }
}

async function runIngest(req: NextRequest): Promise<Response> {
  const session = await auth();
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("x-cron-secret");
  const isCron = sameSecret(authHeader, cronSecret);
  if (!session && !isCron) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const callerRole = (session?.user as { role?: string } | undefined)?.role;
  if (!isCron && callerRole !== "admin" && callerRole !== "member") {
    return NextResponse.json({ error: "Only PSG staff can run the report import" }, { status: 403 });
  }

  if (!process.env.AZURE_TENANT_ID || !process.env.AZURE_CLIENT_ID || !process.env.AZURE_CLIENT_SECRET) {
    return NextResponse.json({ error: "Microsoft Graph not configured" }, { status: 503 });
  }

  const url = new URL(req.url);
  const backfill = url.searchParams.get("backfill") === "true";
  // ?productionIds=1,4 limits a run to those productions (e.g. re-importing one show's reports)
  const onlyIds = url.searchParams.get("productionIds");
  const only = onlyIds ? new Set(onlyIds.split(",").map(Number).filter(Number.isInteger)) : null;
  // Raw Claude output only for admins, never for the cron caller
  const debug = url.searchParams.get("debug") === "true" && (session?.user as { role?: string } | undefined)?.role === "admin";

  const token = await getGraphToken();
  const productions = await prisma.production.findMany({
    select: { id: true, name: true, venue: true, venueRef: { select: { name: true, city: true } }, tourStops: { select: { startDate: true, endDate: true, venue: { select: { name: true, city: true } } } } },
    where: { archived: false },
  });
  // ?message=<id>&to=<productionId>: someone chose which show an email is for (Hub Settings)
  const chosenMessage = url.searchParams.get("message");
  const chosenTo = Number(url.searchParams.get("to")) || null;
  if (chosenMessage && (!chosenTo || !productions.some(p => p.id === chosenTo))) {
    return NextResponse.json({ error: "Choose one of the Hub's shows" }, { status: 400 });
  }
  if (chosenMessage && chosenTo) {
    // Only one of the shows the email could be for, and only a show this person can open (round 4 audit)
    const waiting = (await readAttention(prisma))?.items.find(i => i.messageId === chosenMessage);
    // A "which show?" email: one of its shows. An email that matched no show (6 Dec 2026): any Hub show.
    if (!waiting || (waiting.reason !== "no_match" && !waiting.choices?.some(c => c.id === chosenTo))) {
      return NextResponse.json({ error: "That email isn't waiting for a show any more, or that's not one of its shows" }, { status: 400 });
    }
    if (!isCron) {
      const access = await requireProductionAccess(chosenTo, "reports");
      if ("error" in access) return access.error;
    }
  }
  // Emails we've read but couldn't tell which same-named show they're for: not read again each run
  const undecided = await readUndecided(prisma);
  const undecidedBefore = { ...undecided };

  // Build already-imported set to avoid duplicates (by emailSubject + emailFrom)
  const existing = await prisma.showReport.findMany({
    where: { emailSubject: { not: null } },
    select: { emailSubject: true, emailFrom: true },
  });
  const importedKeys = new Set(existing.map(r => `${r.emailSubject}||${r.emailFrom}`));

  // Collect messages to process
  let messages: GraphMessage[] = [];
  const fields = "$select=id,subject,from,receivedDateTime,hasAttachments,bodyPreview";

  const graphErrors: string[] = [];

  if (chosenMessage) {
    const one = await fetch(`https://graph.microsoft.com/v1.0/users/${REPORTS_MAILBOX}/messages/${encodeURIComponent(chosenMessage)}?${fields}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!one.ok) return NextResponse.json({ error: `That email isn't in the reports inbox any more (Graph ${one.status})` }, { status: 404 });
    messages = [await one.json()];
  } else if (backfill) {
    const [inboxResult, processedFolderRes] = await Promise.all([
      fetchAllMessages(token, `https://graph.microsoft.com/v1.0/users/${REPORTS_MAILBOX}/mailFolders/inbox/messages?${fields}&$top=50`),
      fetch(`https://graph.microsoft.com/v1.0/users/${REPORTS_MAILBOX}/mailFolders?$filter=displayName eq 'Processed'`, { headers: { Authorization: `Bearer ${token}` } }),
    ]);
    if (inboxResult.error) graphErrors.push(`inbox: ${inboxResult.error}`);
    messages.push(...inboxResult.messages);

    if (processedFolderRes.ok) {
      const { value: folders } = await processedFolderRes.json();
      if (folders?.[0]?.id) {
        const processedResult = await fetchAllMessages(token,
          `https://graph.microsoft.com/v1.0/users/${REPORTS_MAILBOX}/mailFolders/${folders[0].id}/messages?${fields}&$top=50`
        );
        if (processedResult.error) graphErrors.push(`processed folder: ${processedResult.error}`);
        messages.push(...processedResult.messages);
      }
    } else {
      graphErrors.push(`folders list: Graph ${processedFolderRes.status}`);
    }
  } else {
    // Unread emails, newest first (6 Dec 2026). Emails for shows that aren't in the Hub stay unread,
    // and the old call took 20 in no set order, so a run of those could hide a new report for good.
    // Graph only sorts a filtered list by a field the filter names first, hence the date test.
    const unread = await fetchAllMessages(token,
      `https://graph.microsoft.com/v1.0/users/${REPORTS_MAILBOX}/mailFolders/inbox/messages?$filter=receivedDateTime ge 2000-01-01T00:00:00Z and isRead eq false&$orderby=receivedDateTime desc&$top=50&${fields}`,
      UNREAD_LIMIT);
    if (unread.error && !unread.messages.length) return NextResponse.json({ error: `Graph messages error: ${unread.error}` }, { status: 502 });
    messages = unread.messages.slice(0, UNREAD_LIMIT);
  }

  const processedFolderId = await getOrCreateProcessedFolder(token);
  const results: { subject: string; from?: string | null; receivedAt?: string | null; status: string; reportId?: number; production?: string; parsed?: ParsedReport[]; messageId?: string; choices?: { id: number; name: string; place: string | null }[] }[] = [];
  // Where each sender's earlier reports went, to tell same-named shows apart
  const sentBy = new Map<string, Set<number>>();
  for (const r of await prisma.showReport.findMany({ where: { emailFrom: { not: null } }, select: { emailFrom: true, productionId: true }, distinct: ["emailFrom", "productionId"] })) {
    const k = r.emailFrom!.toLowerCase();
    if (!sentBy.has(k)) sentBy.set(k, new Set());
    sentBy.get(k)!.add(r.productionId);
  }
  type Show = (typeof productions)[number];
  const asMatch = (p: Show, at: string): ShowForMatch & { show: Show } => ({ id: p.id, name: p.name, places: placesFor(p, at), show: p });
  const choicesOf = (shows: (ShowForMatch & { show: Show })[]) => shows.map(c => ({ id: c.id, name: c.name.trim(), place: c.places?.[0] ?? c.show.venueRef?.name ?? null }));
  // Who sent it and when, so emails that need attention can be listed in Hub Settings
  const about = (msg: GraphMessage) => ({ subject: msg?.subject, from: msg?.from?.emailAddress?.address ?? null, receivedAt: msg?.receivedDateTime ?? null });
  // Railway ends requests at 60s. Stop starting new PDFs after 40s and parse a few at once;
  // anything left is reported as "deferred" and picked up by the next call.
  const started = Date.now();
  const TIME_BUDGET_MS = 40_000;
  const CONCURRENCY = 3;
  let deferred = 0;
  const inFlight = new Set<string>();

  const handle = async (msg: GraphMessage): Promise<void> => {
    const dedupKey = `${msg.subject}||${msg.from?.emailAddress?.address ?? ""}`;

    if (importedKeys.has(dedupKey)) {
      results.push({ ...about(msg), status: "already_imported" });
      return;
    }

    // Reply-all chat on a report ("RE: Show report 17", no attachment, 14 Dec 2026): not a report,
    // so it's left alone and not listed as needing attention. A reply carrying a report still imports.
    if (!chosenTo && isReplyWithoutReport(msg)) {
      results.push({ ...about(msg), status: "skipped_reply" });
      return;
    }
    // A reply with attachments (17 Dec 2026, "RE: Show report 21"): chat too unless one is a report
    // file; a signature logo or a photo isn't. Only replies pay for this look at the attachment list.
    if (!chosenTo && msg.hasAttachments && isReplySubject(msg.subject)) {
      const ar = await fetch(`https://graph.microsoft.com/v1.0/users/${REPORTS_MAILBOX}/messages/${msg.id}/attachments?$select=name,contentType`, { headers: { Authorization: `Bearer ${token}` } });
      const list = ar.ok ? ((await ar.json()).value as { name?: string; contentType?: string }[] | undefined) : undefined;
      if (list && isReplyWithoutReport({ ...msg, attachments: list })) {
        results.push({ ...about(msg), status: "skipped_reply" });
        return;
      }
    }

    // Skip reports for shows that aren't Hub productions before downloading anything.
    // (This used to apply only to backfill, so the scheduled import re-downloaded every
    // unrelated PDF in the inbox on every run.)
    const candidates = chosenTo
      ? productions.filter(p => p.id === chosenTo).map(p => asMatch(p, msg.receivedDateTime))
      : matchCandidates(msg.subject, productions.map(p => asMatch(p, msg.receivedDateTime)));
    // No show named (6 Dec 2026, "Show report 4"): if every earlier report from this sender went to
    // one Hub show, it's that show's; else it waits in Hub Settings for someone to choose.
    if (!candidates.length && !chosenTo) {
      const before = [...(sentBy.get((msg.from?.emailAddress?.address ?? "").toLowerCase()) ?? [])].filter(id => productions.some(p => p.id === id));
      if (before.length === 1) candidates.push(asMatch(productions.find(p => p.id === before[0])!, msg.receivedDateTime));
    }
    if (!candidates.length) {
      results.push({ ...about(msg), status: "skipped_no_match", messageId: msg.id });
      return;
    }
    // Same-named shows: try the sender, then the email's own words, before reading anything
    let decided = decideBeforeReading(candidates, sentBy.get((msg.from?.emailAddress?.address ?? "").toLowerCase()) ?? new Set(), [msg.subject, msg.bodyPreview]);
    // Matched against every production (so "Jack and the Beanstalk DRAG" isn't mistaken for
    // "Jack and the Beanstalk"), then limited to the requested ones
    if (only && !candidates.some(c => only.has(c.id))) {
      results.push({ ...about(msg), status: "skipped_other_production" });
      return;
    }
    if (decided && only && !only.has(decided.id)) {
      results.push({ ...about(msg), status: "skipped_other_production" });
      return;
    }
    // Already read once and still unclear: wait for someone to choose (don't pay to read it again)
    if (!decided && undecided[msg.id]) {
      results.push({ ...about(msg), status: "which_show", messageId: msg.id, choices: choicesOf(candidates) });
      return;
    }

    if (!msg.hasAttachments) {
      if (!backfill) {
        await fetch(`https://graph.microsoft.com/v1.0/users/${REPORTS_MAILBOX}/messages/${msg.id}`, {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ isRead: true }),
        });
      }
      results.push({ ...about(msg), status: "skipped_no_attachment" });
      return;
    }

    // Fetch attachment list (without contentBytes — avoid inline size limit)
    const attRes = await fetch(
      `https://graph.microsoft.com/v1.0/users/${REPORTS_MAILBOX}/messages/${msg.id}/attachments?$select=id,name,contentType,size`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!attRes.ok) {
      results.push({ ...about(msg), status: `attachment_error_${attRes.status}` });
      return;
    }
    const { value: attachments } = await attRes.json();

    // Every PDF on the email (some emails carry one report per attachment, e.g. matinee + evening)
    // Every PDF or Word report on the email
    const pdfMetas: { id: string; name: string }[] = (attachments ?? []).filter(isReportAttachment);
    if (!pdfMetas.length) {
      results.push({ ...about(msg), status: "skipped_no_pdf" });
      return;
    }

    // Out of time for this request: leave it for the next batch (don't download what we won't parse)
    if (Date.now() - started > TIME_BUDGET_MS) {
      deferred++;
      results.push({ ...about(msg), status: "deferred" });
      return;
    }
    // Claim it so a parallel worker doesn't import a duplicate email twice
    if (inFlight.has(dedupKey)) { results.push({ ...about(msg), status: "already_imported" }); return; }
    inFlight.add(dedupKey);


    // Download and read every attachment. Nothing is saved unless all of them succeed, so a
    // failure leaves the whole email in the inbox for the next run (no half-imported emails).
    let readPdfs: { name: string; base64: string; reports: ParsedReport[] }[];
    try {
      readPdfs = await Promise.all(pdfMetas.map(async meta => {
        // Download each attachment separately (handles any size)
        const res = await fetch(
          `https://graph.microsoft.com/v1.0/users/${REPORTS_MAILBOX}/messages/${msg.id}/attachments/${meta.id}/$value`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!res.ok) throw new Error(`attachment_download_error_${res.status} (${meta.name})`);
        const base64 = Buffer.from(await res.arrayBuffer()).toString("base64");
        const reports = await parseShowReportPdf(base64, { subject: msg.subject, filename: meta.name, oneOfSeveral: pdfMetas.length > 1, receivedAt: msg.receivedDateTime });
        return { name: meta.name, base64, reports };
      }));
      console.log(`[ingest] parsed ${readPdfs.reduce((n, p) => n + p.reports.length, 0)} report(s) from ${readPdfs.length} attachment(s) in message ${msg.id}`);
    } catch (err) {
      inFlight.delete(dedupKey);
      results.push({ ...about(msg), status: err instanceof ClaudeOutputError ? `parse_error: ${err.message}` : `error: ${err instanceof Error ? err.message : "parse failed"}` });
      return;
    }

    // Still unclear which same-named show: the venue the report gives
    decided ??= decideFromReport(candidates, readPdfs.flatMap(p => p.reports.map(r => r.venue)));
    if (!decided) {
      undecided[msg.id] = new Date().toISOString();
      // First time it's stuck (later runs stop above): ask the shows' teams to choose
      if (!chosenTo) void alertWhichShow(choicesOf(candidates), msg.subject, msg.from?.emailAddress?.address ?? null);
      inFlight.delete(dedupKey);
      results.push({ ...about(msg), status: "which_show", messageId: msg.id, choices: choicesOf(candidates) });
      return;
    }
    const productionId = decided.id;
    const production = productions.find(p => p.id === productionId);
    if (only && !only.has(productionId)) {
      inFlight.delete(dedupKey);
      results.push({ ...about(msg), status: "skipped_other_production" });
      return;
    }
    delete undecided[msg.id];

    // Store each PDF once (R2 if configured), shared by every report it contains
    const storedPdfs = await Promise.all(readPdfs.map(async pdf => ({
      pdf,
      stored: await (async () => { const b = Buffer.from(pdf.base64, "base64"); const docx = isDocx(b); return saveFile("show-reports", pdf.name || `${msg.subject}.${docx ? "docx" : "pdf"}`, b, docx ? DOCX_MIME : "application/pdf"); })(),
    })));
    const emailFrom = msg.from?.emailAddress?.address ?? null;

    // Check-and-save in one transaction, so two overlapping imports (e.g. the scheduled one and a
    // manual "Import from Email") can't both save the same email
    const parsedReports: ParsedReport[] = [];
    const newIds: number[] = [];
    const saved = await prisma.$transaction(async tx => {
      if (await tx.showReport.count({ where: { emailSubject: msg.subject, emailFrom } })) return false;
      for (const { pdf, stored } of storedPdfs) {
        for (const parsed of pdf.reports) {
          parsedReports.push(parsed);
          const made = await tx.showReport.create({
            data: {
              productionId: productionId,
              reportDate: toDate(parsed.reportDate) ?? new Date(msg.receivedDateTime),
              venue: parsed.venue,
              performance: parsed.performance,
              performanceNumber: parsed.performanceNumber,
              attendance: parsed.attendance,
              houseCapacity: parsed.houseCapacity,
              runningTime: parsed.runningTime,
              playingTime: parsed.playingTime,
              notes: parsed.notes,
              emailSubject: msg.subject,
              emailFrom,
              rawPdf: stored.base64,
              pdfKey: stored.key,
              productionMatched: productionId !== null,
            },
            select: { id: true },
          });
          newIds.push(made.id);
        }
      }
      return true;
    });
    if (!saved) {
      // Another import got there first: drop the PDFs this run uploaded
      for (const { stored } of storedPdfs) await removeFile(stored.key);
      inFlight.delete(dedupKey);
      results.push({ ...about(msg), status: "already_imported" });
      return;
    }

    // Add to dedup set so we don't re-import within the same run
    importedKeys.add(dedupKey);
    // Tell the show's team it's in, with the summary (in the background, as each person chooses)
    void alertShowReports(productionId, newIds);

    // Move to Processed folder (non-fatal)
    if (processedFolderId) {
      try {
        await fetch(`https://graph.microsoft.com/v1.0/users/${REPORTS_MAILBOX}/messages/${msg.id}/move`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ destinationId: processedFolderId }),
        });
      } catch { /* non-fatal */ }
    }

    results.push({
      ...about(msg),
      status: productionId ? "imported" : "imported_unmatched",
      production: production?.name,
      ...(debug ? { parsed: parsedReports } : {}),
    });
  };

  const queue = [...messages];
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length) {
      const msg = queue.shift() as GraphMessage; // the while condition means there is one
      try {
        await handle(msg);
      } catch (err) {
        // One bad email shouldn't stop the rest of the batch
        console.error(`[ingest] message ${msg?.id} failed:`, err instanceof Error ? err.message : err);
        results.push({ ...about(msg), status: "error" });
      }
    }
  }));

  if (JSON.stringify(undecided) !== JSON.stringify(undecidedBefore)) await mergeUndecided(prisma, undecidedBefore, undecided);
  return NextResponse.json({ processed: results.length, deferred, results, graphErrors: graphErrors.length ? graphErrors : undefined });
}

// Runs runIngest and records the outcome for the Hub Settings status panel. Rejected callers
// (401/403) aren't runs, so they aren't recorded.
// One import at a time (6 Dec 2026): a run started by a new email can land while the scheduled one is
// still going, and two at once could file the same report twice. Each waits for the one before.
let queue: Promise<unknown> = Promise.resolve();

export async function POST(req: NextRequest) {
  // Each scheduled run keeps Microsoft watching the inbox, so new reports file straight away (lib/mailWatch)
  if (sameSecret(req.headers.get("x-cron-secret"), process.env.CRON_SECRET)) void ensureReportsWatch();
  const turn = queue.then(() => importOnce(req));
  queue = turn.catch(() => undefined);
  return turn;
}

async function importOnce(req: NextRequest) {
  let res: Response;
  try {
    res = await runIngest(req);
  } catch (err) {
    await recordRun(prisma, "report-import", false, `Crashed: ${err instanceof Error ? err.message : String(err)}`);
    throw err;
  }
  if (res.status === 401 || res.status === 403) return res;
  const body = await res.clone().json().catch(() => ({}));
  const { ok, summary } = summariseImport(res, body);
  await recordRun(prisma, "report-import", ok, summary);
  // Only a full scheduled-style run (not a backfill or one show's re-import) gives the whole
  // picture of what's left unread, so only those replace the "needs attention" list
  const url = new URL(req.url);
  const chosen = url.searchParams.get("message");
  if (chosen && res.ok && body?.results?.some((r: { status: string }) => r.status.startsWith("imported") || r.status === "already_imported")) {
    await removeAttentionItem(prisma, chosen).catch(err => console.error("[ingest] couldn't update attention list:", err));
  }
  if (!chosen && res.ok && !body?.graphErrors && Array.isArray(body?.results) && url.searchParams.get("backfill") !== "true" && !url.searchParams.get("productionIds")) {
    await saveAttentionNow(prisma, attentionFrom(body.results)).catch(err => console.error("[ingest] couldn't save attention list:", err));
  }
  return res;
}
