import { insertRow, selectRow, rowExists } from "@/lib/supabase";

const TABLE = "notes";
const CODE_LENGTH = 4;
const CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const EXPIRE_AFTER = 90;

function randomCode() {
  let result = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    result += CHARSET[Math.floor(Math.random() * CHARSET.length)];
  }
  return result;
}

async function generateUniqueCode() {
  while (true) {
    const code = randomCode();
    if (!(await rowExists(TABLE, { code }))) return code;
  }
}

function normalizeNote(note) {
  return {
    title: note.title?.trim() || "Untitled Note",
    author: note.author?.trim() || "Unknown Author",
    content: note.content,
    date: note.date
  };
}

export async function createShortLink(note) {
  const code = await generateUniqueCode();
  const savedNote = normalizeNote(note);
  await insertRow(TABLE, {
    code,
    note: savedNote,
    expire_at: new Date(
      Date.now() + 1000 * 60 * 60 * 24 * EXPIRE_AFTER
    ).toISOString()
  });
  return { code, note: savedNote };
}

export async function resolveCode(code) {
  const row = await selectRow(TABLE, {
    columns: "note, expire_at",
    where: { code }
  });
  if (!row) return null;
  if (row.expire_at !== null && new Date(row.expire_at) <= new Date()) return null;
  return row.note ?? null;
}
