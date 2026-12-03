import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const seed = fs.readFileSync(path.join(root, "packages/db/src/seed.ts"), "utf8");
const passwordMatch = seed.match(/const DEV_PASSWORD = "([^"]+)"/);
if (!passwordMatch) {
  throw new Error("Could not read the existing development seed password constant");
}
const password = passwordMatch[1];
const api = "http://127.0.0.1:3012";

async function login(email) {
  const response = await fetch(`${api}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await response.json();
  if (!response.ok || !body.ok) {
    throw new Error(`Login failed for ${email} with status ${response.status}`);
  }
  return {
    email,
    role: body.data.user.role,
    id: body.data.user.id,
    token: body.data.token,
  };
}

async function apiFetch(session, method, route, payload) {
  const response = await fetch(`${api}${route}`, {
    method,
    headers: {
      authorization: `Bearer ${session.token}`,
      "content-type": "application/json",
      "x-requested-with": "XMLHttpRequest",
    },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
}

const admin = await login("admin@propninja.local");
const manager = await login("manager@demo.propninja");
const agent = await login("agent1@demo.propninja");

const leads = await apiFetch(admin, "GET", "/api/leads?limit=100");
const rows = leads.body?.data?.items ?? leads.body?.data ?? [];
const list = Array.isArray(rows) ? rows : [];
const sample = list.find((lead) => lead.notes) ?? list[0];
const detail = await apiFetch(admin, "GET", `/api/leads/${sample.id}`);
const followups = await apiFetch(admin, "GET", "/api/leads/followups/upcoming");
const activities = await apiFetch(admin, "GET", "/api/leads/activities/recent");

const otherLead = list.find((lead) => lead.assignedTo && lead.assignedTo !== agent.id) ?? sample;
const phoneResponse = await apiFetch(admin, "GET", `/api/leads/${otherLead.id}/dial-phone`);
const phone = phoneResponse.body?.data?.phone;

const duplicateAdmin = await apiFetch(admin, "POST", "/api/leads", {
  firstName: "Duplicate",
  lastName: "Check",
  phone,
});
const duplicateAgent = await apiFetch(agent, "POST", "/api/leads", {
  firstName: "Duplicate",
  lastName: "Hidden",
  phone,
});

const projectId = detail.body?.data?.projectId ?? null;
const visit = await apiFetch(admin, "POST", "/api/site-visits", {
  leadId: sample.id,
  projectId,
  visitDate: "2026-12-10",
  visitTime: "11:00",
  notes: "Synthetic local test visit",
});

const followupRows = followups.body?.data?.items ?? followups.body?.data ?? [];
const activityRows = activities.body?.data?.items ?? activities.body?.data ?? [];

const report = {
  sessions: [admin, manager, agent].map((session) => ({
    email: session.email,
    role: session.role,
  })),
  leadListStatus: leads.status,
  leadCount: list.length,
  detailStatus: detail.status,
  detailHasNotes: Boolean(detail.body?.data?.notes),
  detailHasNextFollowup: Boolean(detail.body?.data?.nextFollowupAt),
  followupStatus: followups.status,
  followupCount: Array.isArray(followupRows) ? followupRows.length : 0,
  activityStatus: activities.status,
  activityCount: Array.isArray(activityRows) ? activityRows.length : 0,
  adminDuplicateStatus: duplicateAdmin.status,
  adminDuplicateCode: duplicateAdmin.body?.error?.code ?? null,
  adminCanNavigate: Boolean(duplicateAdmin.body?.error?.details?.existingLeadId),
  agentDuplicateStatus: duplicateAgent.status,
  agentDuplicateCode: duplicateAgent.body?.error?.code ?? null,
  agentExistingLeadExposed: Boolean(duplicateAgent.body?.error?.details?.existingLeadId),
  siteVisitStatus: visit.status,
  siteVisitIdPresent: Boolean(visit.body?.data?.id),
};

console.log(JSON.stringify(report, null, 2));
if (
  report.sessions.some((session) => !session.role) ||
  report.leadListStatus !== 200 ||
  report.detailStatus !== 200 ||
  report.adminDuplicateStatus !== 409 ||
  !report.adminCanNavigate ||
  report.agentDuplicateStatus !== 409 ||
  report.agentExistingLeadExposed
) {
  process.exitCode = 1;
}
