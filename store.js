const fs = require("node:fs/promises");
const path = require("node:path");

const storageFile = path.resolve(process.env.DATA_FILE || path.join(__dirname, "data", "ideas.json"));
let readyPromise;
let writeQueue = Promise.resolve();

async function initialize() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await fs.mkdir(path.dirname(storageFile), { recursive: true });
      try {
        const raw = await fs.readFile(storageFile, "utf8");
        const value = JSON.parse(raw);
        if (!Array.isArray(value)) throw new Error("Storage file must contain a JSON array");
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        await fs.writeFile(storageFile, "[]\n", "utf8");
      }
    })();
  }
  return readyPromise;
}

async function readAll() {
  await initialize();
  const raw = await fs.readFile(storageFile, "utf8");
  const value = JSON.parse(raw);
  if (!Array.isArray(value)) throw new Error("Storage file must contain a JSON array");
  return value;
}

async function writeAll(ideas) {
  const temporaryFile = storageFile + "." + process.pid + ".tmp";
  await fs.writeFile(temporaryFile, JSON.stringify(ideas, null, 2) + "\n", "utf8");
  await fs.rename(temporaryFile, storageFile);
}

function serialize(work) {
  const result = writeQueue.then(work, work);
  writeQueue = result.then(() => undefined, () => undefined);
  return result;
}

async function listIdeas({ mode, favorite, query, sort, limit, offset }) {
  const all = await readAll();
  const normalizedQuery = (query || "").toLocaleLowerCase();
  const filtered = all.filter((idea) => {
    if (mode && idea.mode !== mode) return false;
    if (favorite !== undefined && idea.favorite !== favorite) return false;
    if (!normalizedQuery) return true;
    const searchable = [idea.title, idea.summary, idea.note, ...(idea.tags || [])]
      .join(" ")
      .toLocaleLowerCase();
    return searchable.includes(normalizedQuery);
  });

  filtered.sort((left, right) => {
    const comparison = String(right.createdAt).localeCompare(String(left.createdAt));
    return sort === "oldest" ? -comparison : comparison;
  });

  return {
    items: filtered.slice(offset, offset + limit),
    total: filtered.length,
    limit,
    offset,
    hasMore: offset + limit < filtered.length
  };
}

async function findIdea(id) {
  const all = await readAll();
  return all.find((idea) => idea.id === id) || null;
}

function saveIdea(idea) {
  return serialize(async () => {
    const all = await readAll();
    all.unshift(idea);
    await writeAll(all);
    return idea;
  });
}

function updateIdea(id, patch) {
  return serialize(async () => {
    const all = await readAll();
    const index = all.findIndex((idea) => idea.id === id);
    if (index < 0) return null;
    all[index] = { ...all[index], ...patch };
    await writeAll(all);
    return all[index];
  });
}

function deleteIdea(id) {
  return serialize(async () => {
    const all = await readAll();
    const index = all.findIndex((idea) => idea.id === id);
    if (index < 0) return false;
    all.splice(index, 1);
    await writeAll(all);
    return true;
  });
}

module.exports = { deleteIdea, findIdea, initialize, listIdeas, saveIdea, updateIdea };
