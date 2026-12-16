import { Hono } from "hono";
import { badRequest } from "../lib/errors.js";
import { redactManagerCustomerView } from "../lib/leadMasking.js";
import { jsonOk } from "../lib/response.js";
import { validate } from "../lib/validate.js";
import {
  collectionSchema,
  invoicePatchSchema,
  listTcfQuerySchema,
  rejectTcfSchema,
} from "../lib/validators/transactionClosures.js";
import type { AuthUser } from "../middleware/auth.js";
import { recordCollection } from "../services/commissionCollectionService.js";
import { createTransactionClosureService } from "../services/transactionClosureService.js";

export const transactionClosureRoutes = new Hono();

transactionClosureRoutes.get("/", validate("query", listTcfQuerySchema), async (c) => {
  const user = c.get("authUser") as AuthUser;
  const data = await createTransactionClosureService(c.get("db")).list(user, c.req.valid("query"));
  return jsonOk(c, redactManagerCustomerView(user, data));
});

transactionClosureRoutes.post("/", async (c) => {
  const user = c.get("authUser") as AuthUser;
  const body = await c.req.json().catch(() => ({}));
  const data = await createTransactionClosureService(c.get("db")).create(user, body);
  return jsonOk(c, redactManagerCustomerView(user, data), undefined, 201);
});

transactionClosureRoutes.post("/:id/documents", async (c) => {
  const user = c.get("authUser") as AuthUser;
  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File)) throw badRequest("Choose a document to upload");
  const data = await createTransactionClosureService(c.get("db")).attachDocument(
    user,
    c.req.param("id"),
    {
      fileName: file.name,
      bytes: Buffer.from(await file.arrayBuffer()),
      contentType: file.type || "application/octet-stream",
      category: typeof body.category === "string" ? body.category : "booking",
      documentType: typeof body.documentType === "string" ? body.documentType : "",
    },
  );
  return jsonOk(c, redactManagerCustomerView(user, data));
});

transactionClosureRoutes.get("/:id/documents/:storageKey", async (c) => {
  const user = c.get("authUser") as AuthUser;
  const data = await createTransactionClosureService(c.get("db")).readDocument(
    user,
    c.req.param("id"),
    c.req.param("storageKey"),
  );
  if (data.stored.kind === "redirect") return c.redirect(data.stored.url);
  return new Response(new Uint8Array(data.stored.bytes), {
    headers: {
      "Content-Type": data.document.contentType || "application/octet-stream",
      "Content-Disposition": `inline; filename="${data.document.fileName.replace(/"/g, "")}"`,
    },
  });
});

transactionClosureRoutes.get("/:id", async (c) => {
  const user = c.get("authUser") as AuthUser;
  const data = await createTransactionClosureService(c.get("db")).get(user, c.req.param("id"));
  return jsonOk(c, redactManagerCustomerView(user, data));
});

transactionClosureRoutes.patch("/:id", async (c) => {
  const user = c.get("authUser") as AuthUser;
  const body = await c.req.json().catch(() => ({}));
  const data = await createTransactionClosureService(c.get("db")).update(
    user,
    c.req.param("id"),
    body,
  );
  return jsonOk(c, redactManagerCustomerView(user, data));
});

transactionClosureRoutes.post("/:id/submit", async (c) => {
  const user = c.get("authUser") as AuthUser;
  const data = await createTransactionClosureService(c.get("db")).submit(user, c.req.param("id"));
  return jsonOk(c, redactManagerCustomerView(user, data));
});

transactionClosureRoutes.post("/:id/approve", async (c) => {
  const user = c.get("authUser") as AuthUser;
  const data = await createTransactionClosureService(c.get("db")).decide(
    user,
    c.req.param("id"),
    "approved",
  );
  return jsonOk(c, redactManagerCustomerView(user, data));
});

transactionClosureRoutes.post("/:id/reject", validate("json", rejectTcfSchema), async (c) => {
  const user = c.get("authUser") as AuthUser;
  const data = await createTransactionClosureService(c.get("db")).decide(
    user,
    c.req.param("id"),
    "rejected",
    c.req.valid("json").reason,
  );
  return jsonOk(c, redactManagerCustomerView(user, data));
});

transactionClosureRoutes.post("/:id/collections", validate("json", collectionSchema), async (c) => {
  const user = c.get("authUser") as AuthUser;
  const body = c.req.valid("json");
  const data = await recordCollection(c.get("db"), user, {
    tcfId: c.req.param("id"),
    amountRs: body.amountRs,
    collectedOn: body.collectedOn,
    idempotencyKey: body.idempotencyKey,
  });
  return jsonOk(c, redactManagerCustomerView(user, data), undefined, data.replay ? 200 : 201);
});

transactionClosureRoutes.patch("/:id/invoice", validate("json", invoicePatchSchema), async (c) => {
  const user = c.get("authUser") as AuthUser;
  const data = await createTransactionClosureService(c.get("db")).setInvoice(
    user,
    c.req.param("id"),
    c.req.valid("json").invoiceStatus,
  );
  return jsonOk(c, redactManagerCustomerView(user, data));
});

transactionClosureRoutes.post("/:id/duplicate", async (c) => {
  const user = c.get("authUser") as AuthUser;
  const data = await createTransactionClosureService(c.get("db")).duplicate(
    user,
    c.req.param("id"),
  );
  return jsonOk(c, redactManagerCustomerView(user, data));
});

transactionClosureRoutes.delete("/:id", async (c) => {
  const user = c.get("authUser") as AuthUser;
  const data = await createTransactionClosureService(c.get("db")).remove(user, c.req.param("id"));
  return jsonOk(c, redactManagerCustomerView(user, data));
});
