import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_VAPID_SUBJECT, loadOrCreateVapid, vapidSubject } from "../../src/push/vapid.js";
import { tempDir } from "../helpers.js";

const dirs: string[] = [];
const dir = () => {
  const d = tempDir("heed-vapid-");
  dirs.push(d);
  return d;
};
afterEach(() => dirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

describe("VAPID key persistence", () => {
  it("generates keys once and writes vapid.json", () => {
    const d = dir();
    const keys = loadOrCreateVapid(d);
    expect(keys.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    const onDisk = JSON.parse(fs.readFileSync(path.join(d, "vapid.json"), "utf8"));
    expect(onDisk.publicKey).toBe(keys.publicKey);
    expect(onDisk.privateKey).toBe(keys.privateKey);
    expect(fs.readdirSync(d).filter((f) => f.endsWith(".tmp"))).toEqual([]); // atomic: no temp file left
  });

  it("never overwrites an existing file and never calls the generator again", () => {
    const d = dir();
    const first = loadOrCreateVapid(d);
    const bytes = fs.readFileSync(path.join(d, "vapid.json"));
    let calls = 0;
    const again = loadOrCreateVapid(d, () => {
      calls++;
      return { publicKey: "NEW", privateKey: "NEW" };
    });
    expect(calls).toBe(0);
    expect(again).toEqual(first);
    expect(fs.readFileSync(path.join(d, "vapid.json")).equals(bytes)).toBe(true);
  });

  it("uses an existing file exactly as is", () => {
    const d = dir();
    fs.writeFileSync(path.join(d, "vapid.json"), JSON.stringify({ publicKey: "pub-from-file", privateKey: "priv-from-file" }));
    expect(loadOrCreateVapid(d, () => ({ publicKey: "x", privateKey: "y" }))).toEqual({ publicKey: "pub-from-file", privateKey: "priv-from-file" });
  });

  it("refuses to replace a broken file (that would break every subscription)", () => {
    const d = dir();
    fs.writeFileSync(path.join(d, "vapid.json"), JSON.stringify({ publicKey: "" }));
    expect(() => loadOrCreateVapid(d)).toThrow(/Refusing to replace/);
    expect(JSON.parse(fs.readFileSync(path.join(d, "vapid.json"), "utf8"))).toEqual({ publicKey: "" });
  });

  it("takes the subject from VAPID_SUBJECT, with a placeholder mailto default", () => {
    expect(vapidSubject({})).toBe(DEFAULT_VAPID_SUBJECT);
    expect(DEFAULT_VAPID_SUBJECT.startsWith("mailto:")).toBe(true);
    expect(vapidSubject({ VAPID_SUBJECT: "mailto:me@heed.test" })).toBe("mailto:me@heed.test");
    expect(vapidSubject({ VAPID_SUBJECT: "https://heed.test" })).toBe("https://heed.test");
    expect(vapidSubject({ VAPID_SUBJECT: "not a url" })).toBe(DEFAULT_VAPID_SUBJECT);
  });
});
