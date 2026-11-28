import { describe, expect, it } from "vitest";
import { DEFAULT_TITLE, extractTitle, levenshtein, matchPerson, normalise, parseCommand, parseWhen, resolveWhen, type ContactOption } from "../src/lib/parser";

// Saturday 28 Nov 2026, 3:00 PM local time.
const NOW = new Date(2026, 10, 28, 15, 0, 0).getTime();
const local = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m, 0, 0).getTime();

// The names are whatever the user saved; these are just this test's address book.
const PAPA: ContactOption = { userId: "u-papa", name: "Papa" };
const MUMMY: ContactOption = { userId: "u-mummy", name: "Mummy" };
const BILAL: ContactOption = { userId: "u-bilal", name: "Bilal Khan" };
const CHITRA: ContactOption = { userId: "u-chitra", name: "Chitra" };
const CONTACTS = [PAPA, MUMMY, BILAL, CHITRA];

function at(text: string) {
  const w = parseWhen(text, NOW);
  return w.kind === "at" ? w.at : w;
}

describe("the four required phrases", () => {
  it("Remind Dad tomorrow at 4 AM", () => {
    const p = parseCommand("Remind Dad tomorrow at 4 AM", CONTACTS, NOW);
    expect(p.person).toEqual({ kind: "match", contact: PAPA });
    expect(p.when).toEqual({ kind: "at", at: local(29, 4), assumed: false, dayGiven: true });
    expect(p.title).toBe(DEFAULT_TITLE);
  });

  it("Remind Mum today at 9:45 PM", () => {
    const p = parseCommand("Remind Mum today at 9:45 PM", CONTACTS, NOW);
    expect(p.person).toEqual({ kind: "match", contact: MUMMY });
    expect(p.when).toMatchObject({ kind: "at", at: local(28, 21, 45) });
  });

  it("Dad ko kal subah 4 baje yaad dilao", () => {
    const p = parseCommand("Dad ko kal subah 4 baje yaad dilao", CONTACTS, NOW);
    expect(p.person).toEqual({ kind: "match", contact: PAPA });
    expect(p.when).toMatchObject({ kind: "at", at: local(29, 4), assumed: false });
  });

  it("Remind Dad in 2 minutes", () => {
    const p = parseCommand("Remind Dad in 2 minutes", CONTACTS, NOW);
    expect(p.person).toEqual({ kind: "match", contact: PAPA });
    expect(p.when).toEqual({ kind: "relative", offsetMs: 120_000 });
    expect(resolveWhen(p.when, NOW + 30_000)).toBe(NOW + 30_000 + 120_000); // resolved when scheduling
  });
});

describe("more English phrases", () => {
  it.each<[string, number | object]>([
    ["remind papa at 9:30 pm", local(28, 21, 30)],
    ["Remind Chitra tomorrow at 16:00", local(29, 16)],
    ["remind bilal day after tomorrow at 7 am", local(30, 7)],
    ["Remind Mummy tomorrow morning at 8", local(29, 8)],
    ["remind dad tonight at 10", local(28, 22)],
    ["remind chitra on monday at 6 pm", local(30, 18)],
    ["remind dad at 9.15 p.m.", local(28, 21, 15)],
    ["remind dad tomorrow at noon", local(29, 12)],
    ["Remind Dad tomorrow at 4 a.m.", local(29, 4)],
  ])("%s", (text, expected) => {
    expect(at(text)).toBe(expected);
  });

  it.each<[string, number]>([
    ["remind papa in 30 seconds", 30_000],
    ["remind papa in five minutes", 300_000],
    ["remind papa in an hour", 3_600_000],
    ["remind papa after 1 hour 30 minutes", 5_400_000],
    ["remind papa in half an hour", 1_800_000],
  ])("%s", (text, ms) => {
    expect(parseWhen(text, NOW)).toEqual({ kind: "relative", offsetMs: ms });
  });
});

describe("Hindi and Hinglish, Latin and Devanagari", () => {
  it.each<[string, number]>([
    ["Mummy ko aaj shaam 6 baje yaad dilao", local(28, 18)],
    ["papa ko kal dopahar 2 baje yaad dilao", local(29, 14)],
    ["Chitra ko raat 10 baje yaad dilao", local(28, 22)],
    ["papa ko parso subah 7 baje", local(30, 7)],
    ["पापा को कल सुबह 4 बजे याद दिलाओ", local(29, 4)],
    ["पापा को कल सुबह ४ बजे याद दिलाओ", local(29, 4)],
    ["मम्मी को आज शाम ६ बजे याद दिलाओ", local(28, 18)],
    ["papa ko kal saadhe 8 baje subah", local(29, 8, 30)],
    ["papa ko kal subah 8 bajkar 15 minute pe", local(29, 8, 15)],
  ])("%s", (text, expected) => {
    expect(at(text)).toBe(expected);
  });

  it.each<[string, number]>([
    ["papa ko 2 minute baad yaad dilao", 120_000],
    ["papa ko do minute mein yaad dilao", 120_000],
    ["पापा को २ मिनट बाद याद दिलाओ", 120_000],
    ["papa ko 1 ghante baad", 3_600_000],
  ])("%s", (text, ms) => {
    expect(parseWhen(text, NOW)).toEqual({ kind: "relative", offsetMs: ms });
  });

  it("matches Devanagari aliases to the saved contact", () => {
    expect(matchPerson("पापा को कल सुबह 4 बजे याद दिलाओ", CONTACTS)).toEqual({ kind: "match", contact: PAPA });
    expect(matchPerson("मम्मी को याद दिलाओ", CONTACTS)).toEqual({ kind: "match", contact: MUMMY });
  });
});

describe("rules", () => {
  it("wraps to tomorrow when no day is given and the time has passed today", () => {
    expect(at("remind papa at 2 pm")).toBe(local(29, 14));
    expect(at("papa ko subah 9 baje")).toBe(local(29, 9));
    expect(at("remind dad at 15:00")).toBe(local(29, 15)); // exactly now counts as passed
  });

  it("does not wrap when a day was said; it asks instead", () => {
    expect(parseWhen("remind papa today at 2 pm", NOW)).toEqual({ kind: "past", at: local(28, 14) });
  });

  it("enforces the 10-second minimum lead time", () => {
    expect(parseWhen("remind papa in 5 seconds", NOW)).toEqual({ kind: "too_soon", offsetMs: 5_000 });
    expect(parseWhen("remind papa in 10 seconds", NOW)).toEqual({ kind: "relative", offsetMs: 10_000 });
  });

  it("flags an AM/PM guess for review instead of hiding it", () => {
    // 3:00 PM now: "at 4" -> 4 PM today, marked as assumed.
    expect(parseWhen("remind papa at 4", NOW)).toEqual({ kind: "at", at: local(28, 16), assumed: true, dayGiven: false });
    // "at 2" -> 2 PM has passed, 2 AM tomorrow is the earliest; still flagged.
    expect(parseWhen("remind papa at 2", NOW)).toMatchObject({ kind: "at", at: local(29, 2), assumed: true });
  });

  it("asks for a time when only a day is given, and reports nothing when nothing is said", () => {
    expect(parseWhen("remind papa tomorrow", NOW)).toEqual({ kind: "need_time", day: 1 });
    expect(parseWhen("remind papa", NOW)).toEqual({ kind: "none" });
  });
});

describe("people", () => {
  it("is case- and typo-tolerant within a small edit distance", () => {
    expect(matchPerson("remind chitraa at 5 pm", CONTACTS)).toEqual({ kind: "match", contact: CHITRA });
    expect(matchPerson("remind BILAL", CONTACTS)).toEqual({ kind: "match", contact: BILAL });
    expect(matchPerson("remind bilaal", CONTACTS)).toEqual({ kind: "match", contact: BILAL });
  });

  it("asks the user to pick when more than one contact matches", () => {
    const twoBilals = [BILAL, { userId: "u-b2", name: "Bilal Ahmed" }];
    const r = matchPerson("remind bilal tomorrow at 9 am", twoBilals);
    expect(r.kind).toBe("ambiguous");
    if (r.kind === "ambiguous") expect(r.options.map((o) => o.userId).sort()).toEqual(["u-b2", "u-bilal"]);
    // Saying the full name settles it.
    expect(matchPerson("remind bilal ahmed tomorrow", twoBilals)).toEqual({ kind: "match", contact: twoBilals[1] });
  });

  it("two contacts saved as Dad-like names are ambiguous, not guessed", () => {
    const r = matchPerson("remind dad at 5 pm", [PAPA, { userId: "u-d2", name: "Daddy" }]);
    expect(r.kind).toBe("ambiguous");
  });

  it("reports an unknown name it heard, and never matches short names fuzzily", () => {
    expect(matchPerson("remind rohan tomorrow at 9 am", CONTACTS)).toEqual({ kind: "unknown", heard: "rohan" });
    expect(matchPerson("Rohan ko kal subah yaad dilao", CONTACTS)).toEqual({ kind: "unknown", heard: "rohan" });
    expect(matchPerson("remind ali", [{ userId: "x", name: "Ari" }])).toEqual({ kind: "unknown", heard: "ali" });
  });

  it("returns none when no person was said", () => {
    expect(matchPerson("tomorrow at 4 am", CONTACTS)).toEqual({ kind: "none" });
    expect(matchPerson("remind me tomorrow", CONTACTS)).toEqual({ kind: "none" });
  });

  it("with no contacts, nothing matches", () => {
    expect(matchPerson("remind dad", [])).toEqual({ kind: "unknown", heard: "dad" });
  });
});

describe("title", () => {
  it.each<[string, string | null]>([
    ["Remind Dad in one minute to take your medicine", "Take your medicine"],
    ["Remind Mum to call the plumber tomorrow at 9 am", "Call the plumber"],
    ["remind chitra to bring the documents at 4:30 pm.", "Bring the documents"],
    ["Remind Dad tomorrow at 4 AM", null],
    ["Remind Mum today at 9:45 PM", null],
  ])("%s", (text, title) => {
    expect(extractTitle(text)).toBe(title);
  });

  it("defaults to Voice reminder", () => {
    expect(parseCommand("Dad ko kal subah 4 baje yaad dilao", CONTACTS, NOW).title).toBe("Voice reminder");
  });
});

describe("helpers", () => {
  it("normalises Devanagari digits and a.m./p.m.", () => {
    expect(normalise("४:३० P.M.")).toBe("4:30 pm");
  });
  it("computes edit distance", () => {
    expect(levenshtein("chitra", "chitraa")).toBe(1);
    expect(levenshtein("bilal", "billal")).toBe(1);
    expect(levenshtein("abc", "xyz")).toBe(3);
  });
});
