import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeServer, signUp, type TestServer } from "../helpers.js";

const A = "+919876500001";
const B = "+919876500002";
const C = "+919876500003";
const D = "+919876500004";

let s: TestServer;
beforeEach(() => {
  s = makeServer();
});
afterEach(() => s.close());

const count = (sql: string, ...args: unknown[]) => (s.ctx.db.prepare(sql).get(...args) as { n: number }).n;

describe("contacts", () => {
  it("adds by number, normalises it, and shows On Heed with the user's display name only", async () => {
    const a = await signUp(s, A, "Asha");
    await signUp(s, B, "Bilal");
    const res = await request(s.app)
      .post("/api/contacts")
      .set("Cookie", a)
      .send({ contacts: [{ name: "Bilal bhai", phone: "98765 00002" }] });
    expect(res.status).toBe(200);
    expect(res.body.saved[0]).toMatchObject({ name: "Bilal bhai", phone: B, onHeed: true, user: { displayName: "Bilal" } });
    // Another user's phone number, auth mode etc. are never part of what is shown about them.
    expect(Object.keys(res.body.saved[0].user).sort()).toEqual(["displayName", "id", "photoUrl"]);
  });

  it("splits On Heed and Not on Heed, and a number moves to On Heed after it signs up", async () => {
    const a = await signUp(s, A, "Asha");
    await signUp(s, B, "Bilal");
    await request(s.app)
      .post("/api/contacts")
      .set("Cookie", a)
      .send({ contacts: [{ name: "Bilal", phone: B }, { name: "Chitra", phone: C }] });

    let list = (await request(s.app).get("/api/contacts").set("Cookie", a)).body.contacts;
    expect(list.map((c: { name: string; onHeed: boolean }) => [c.name, c.onHeed])).toEqual([
      ["Bilal", true],
      ["Chitra", false],
    ]);

    await signUp(s, C, "Chitra S");
    list = (await request(s.app).get("/api/contacts").set("Cookie", a)).body.contacts;
    expect(list.find((c: { phone: string }) => c.phone === C)).toMatchObject({ onHeed: true, user: { displayName: "Chitra S" } });
  });

  it("a contact who deletes their account goes back to Not on Heed", async () => {
    const a = await signUp(s, A, "Asha");
    const b = await signUp(s, B, "Bilal");
    await request(s.app).post("/api/contacts").set("Cookie", a).send({ contacts: [{ name: "Bilal", phone: B }] });
    await request(s.app).delete("/api/me").set("Cookie", b).send({ confirm: true });
    const list = (await request(s.app).get("/api/contacts").set("Cookie", a)).body.contacts;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ phone: B, onHeed: false, user: null });
  });

  it("re-adding a number renames it instead of duplicating it", async () => {
    const a = await signUp(s, A, "Asha");
    await request(s.app).post("/api/contacts").set("Cookie", a).send({ contacts: [{ name: "C", phone: C }] });
    await request(s.app).post("/api/contacts").set("Cookie", a).send({ contacts: [{ name: "Chitra", phone: "0" + C.slice(3) }] });
    const list = (await request(s.app).get("/api/contacts").set("Cookie", a)).body.contacts;
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe("Chitra");
  });

  it("rejects invalid numbers and the user's own number; saves the rest", async () => {
    const a = await signUp(s, A, "Asha");
    const res = await request(s.app)
      .post("/api/contacts")
      .set("Cookie", a)
      .send({ contacts: [{ name: "Me", phone: A }, { name: "Bad", phone: "123" }, { name: "", phone: C }] });
    expect(res.status).toBe(200);
    expect(res.body.saved).toHaveLength(1);
    expect(res.body.saved[0]).toMatchObject({ phone: C, name: C });
    expect(res.body.rejected.map((r: { reason: string }) => r.reason).sort()).toEqual(["invalid_phone", "own_number"]);

    const own = await request(s.app).post("/api/contacts").set("Cookie", a).send({ contacts: [{ name: "Me", phone: A }] });
    expect(own.status).toBe(400);
    expect(own.body.error).toBe("own_number");
  });

  it("deletes only the owner's own contact", async () => {
    const a = await signUp(s, A, "Asha");
    const b = await signUp(s, B, "Bilal");
    const saved = await request(s.app).post("/api/contacts").set("Cookie", a).send({ contacts: [{ name: "C", phone: C }] });
    const id = saved.body.saved[0].id;
    expect((await request(s.app).delete(`/api/contacts/${id}`).set("Cookie", b)).status).toBe(404);
    expect(count("SELECT COUNT(*) n FROM contacts")).toBe(1);
    expect((await request(s.app).delete(`/api/contacts/${id}`).set("Cookie", a)).status).toBe(200);
    expect(count("SELECT COUNT(*) n FROM contacts")).toBe(0);
  });
});

describe("contact privacy", () => {
  it("user B never sees user A's contacts", async () => {
    const a = await signUp(s, A, "Asha");
    const b = await signUp(s, B, "Bilal");
    await request(s.app)
      .post("/api/contacts")
      .set("Cookie", a)
      .send({ contacts: [{ name: "Asha's secret friend", phone: C }, { name: "Bilal", phone: B }] });
    await request(s.app).post("/api/contacts").set("Cookie", b).send({ contacts: [{ name: "Dev", phone: D }] });

    const bList = await request(s.app).get("/api/contacts").set("Cookie", b);
    expect(bList.body.contacts).toHaveLength(1);
    expect(bList.body.contacts[0].phone).toBe(D);
    const text = JSON.stringify(bList.body);
    expect(text).not.toContain(C);
    expect(text).not.toContain("secret friend");

    // Looking A up exposes only A's display name, never A's address book.
    const lookA = await request(s.app).get(`/api/users/lookup?phone=${encodeURIComponent(A)}`).set("Cookie", b);
    expect(lookA.body).toEqual({ phone: A, self: false, onHeed: true, user: expect.objectContaining({ displayName: "Asha" }) });
    expect(JSON.stringify(lookA.body)).not.toContain(C);
  });

  it("match checks only the numbers sent and stores nothing", async () => {
    const a = await signUp(s, A, "Asha");
    await signUp(s, B, "Bilal");
    const res = await request(s.app)
      .post("/api/contacts/match")
      .set("Cookie", a)
      .send({ phones: ["98765 00002", C, "12", A] });
    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([
      { input: "98765 00002", phone: B, valid: true, self: false, onHeed: true, user: expect.objectContaining({ displayName: "Bilal" }) },
      { input: C, phone: C, valid: true, self: false, onHeed: false, user: null },
      { input: "12", phone: null, valid: false, self: false, onHeed: false, user: null },
      { input: A, phone: A, valid: true, self: true, onHeed: true, user: null },
    ]);
    expect(count("SELECT COUNT(*) n FROM contacts")).toBe(0);
  });

  it("all contact and lookup endpoints need a session", async () => {
    expect((await request(s.app).get("/api/contacts")).status).toBe(401);
    expect((await request(s.app).post("/api/contacts").send({ contacts: [{ phone: B }] })).status).toBe(401);
    expect((await request(s.app).post("/api/contacts/match").send({ phones: [B] })).status).toBe(401);
    expect((await request(s.app).delete("/api/contacts/x")).status).toBe(401);
    expect((await request(s.app).get(`/api/users/lookup?phone=${B}`)).status).toBe(401);
  });
});

describe("exact-number lookup", () => {
  it("finds a user only by their full number, never a partial one", async () => {
    const a = await signUp(s, A, "Asha");
    await signUp(s, B, "Bilal");
    const exact = await request(s.app).get("/api/users/lookup?phone=9876500002").set("Cookie", a);
    expect(exact.body).toMatchObject({ phone: B, onHeed: true, user: { displayName: "Bilal" } });
    const partial = await request(s.app).get("/api/users/lookup?phone=98765").set("Cookie", a);
    expect(partial.status).toBe(400);
    const unknown = await request(s.app).get(`/api/users/lookup?phone=${encodeURIComponent(C)}`).set("Cookie", a);
    expect(unknown.body).toEqual({ phone: C, self: false, onHeed: false, user: null });
  });

  it("is rate limited per user (20 per 10 minutes)", async () => {
    const a = await signUp(s, A, "Asha");
    for (let i = 0; i < 20; i++) {
      const r = await request(s.app).get(`/api/users/lookup?phone=${encodeURIComponent(C)}`).set("Cookie", a);
      expect(r.status).toBe(200);
    }
    const blocked = await request(s.app).get(`/api/users/lookup?phone=${encodeURIComponent(C)}`).set("Cookie", a);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe("rate_limited");
    s.clock.advance(10 * 60 * 1000);
    expect((await request(s.app).get(`/api/users/lookup?phone=${encodeURIComponent(C)}`).set("Cookie", a)).status).toBe(200);
  });

  it("match is rate limited per user too", async () => {
    const a = await signUp(s, A, "Asha");
    let status = 200;
    for (let i = 0; i < 31; i++) {
      status = (await request(s.app).post("/api/contacts/match").set("Cookie", a).send({ phones: [C] })).status;
    }
    expect(status).toBe(429);
  });

  it("caps batch size at 100 numbers", async () => {
    const a = await signUp(s, A, "Asha");
    const phones = Array.from({ length: 101 }, (_, i) => `+9198765${10000 + i}`);
    expect((await request(s.app).post("/api/contacts/match").set("Cookie", a).send({ phones })).status).toBe(400);
  });
});
