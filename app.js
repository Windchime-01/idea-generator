const API = "/api/v1";
const PAGE_SIZE = 8;
const state = {
  currentIdea: null,
  page: 0,
  total: 0,
  requestNumber: 0,
  modeLabels: {}
};
let ideaNumber = 0;

const ui = {
  apiState: document.getElementById("api-state"),
  apiStateLabel: document.getElementById("api-state-label"),
  notice: document.getElementById("notice"),
  generatorForm: document.getElementById("generator-form"),
  mode: document.getElementById("mode"),
  budget: document.getElementById("budget"),
  seed: document.getElementById("seed"),
  generate: document.getElementById("generate-button"),
  currentIdea: document.getElementById("current-idea"),
  firstState: document.getElementById("first-state"),
  category: document.getElementById("idea-category"),
  number: document.getElementById("idea-number"),
  title: document.getElementById("idea-title"),
  summary: document.getElementById("idea-summary"),
  steps: document.getElementById("idea-steps"),
  save: document.getElementById("save-button"),
  copy: document.getElementById("copy-button"),
  search: document.getElementById("search"),
  filterMode: document.getElementById("filter-mode"),
  favoritesOnly: document.getElementById("favorites-only"),
  export: document.getElementById("export-button"),
  total: document.getElementById("total-count"),
  listStatus: document.getElementById("library-status"),
  savedList: document.getElementById("saved-list"),
  pageLabel: document.getElementById("page-label"),
  previous: document.getElementById("previous-page"),
  next: document.getElementById("next-page")
};

async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");
  if (options.body) headers.set("Content-Type", "application/json");
  const response = await fetch(API + path, { ...options, headers });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(result?.error?.message || "服务暂时无法完成请求");
  }
  return result;
}

function setNotice(message, isError = false) {
  ui.notice.hidden = !message;
  ui.notice.textContent = message || "";
  ui.notice.classList.toggle("is-error", isError);
}

function setLibraryStatus(message, isError = false) {
  ui.listStatus.textContent = message || "";
  ui.listStatus.classList.toggle("is-error", isError);
}

function setBusy(button, busy, label) {
  if (!button.dataset.idleLabel) button.dataset.idleLabel = button.textContent.trim();
  button.disabled = busy;
  button.textContent = busy ? label : button.dataset.idleLabel;
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function renderIdea(idea) {
  state.currentIdea = idea;
  ideaNumber += 1;
  ui.firstState.hidden = true;
  ui.currentIdea.hidden = false;
  ui.category.textContent = idea.modeLabel + " / " + idea.budgetLabel;
  ui.number.textContent = String(ideaNumber).padStart(3, "0");
  ui.title.textContent = idea.title;
  ui.summary.textContent = idea.summary;
  ui.steps.replaceChildren();

  idea.steps.forEach((step, index) => {
    const item = makeElement("li");
    item.append(
      makeElement("span", "", String(index + 1).padStart(2, "0")),
      makeElement("span", "", step)
    );
    ui.steps.append(item);
  });
  ui.save.disabled = false;
  ui.copy.disabled = false;
}

async function generateIdea(event) {
  event?.preventDefault();
  setNotice("");
  setBusy(ui.generate, true, "正在组合…");
  try {
    const result = await request("/ideas/generate", {
      method: "POST",
      body: JSON.stringify({
        mode: ui.mode.value,
        budget: ui.budget.value,
        seed: ui.seed.value.trim()
      })
    });
    renderIdea(result.data);
  } catch (error) {
    setNotice(error.message, true);
  } finally {
    setBusy(ui.generate, false);
  }
}

function ideaText(idea) {
  return [
    idea.title,
    idea.summary,
    ...idea.steps.map((step, index) => (index + 1) + ". " + step)
  ].join("\n");
}

async function copyIdea(idea, statusTarget) {
  try {
    await navigator.clipboard.writeText(ideaText(idea));
    statusTarget.textContent = "已复制";
  } catch {
    statusTarget.textContent = "复制不可用，请手动选择文字";
  }
}

async function saveCurrentIdea() {
  if (!state.currentIdea) return;
  setBusy(ui.save, true, "保存中…");
  setNotice("");
  try {
    const result = await request("/ideas", {
      method: "POST",
      body: JSON.stringify(state.currentIdea)
    });
    state.page = 0;
    setLibraryStatus("已保存到灵感库。");
    await loadIdeas();
    ui.savedList.scrollIntoView({ behavior: "smooth", block: "start" });
    return result.data;
  } catch (error) {
    setNotice(error.message, true);
  } finally {
    setBusy(ui.save, false);
  }
}

function queryString(extra = {}) {
  const params = new URLSearchParams({
    limit: String(PAGE_SIZE),
    offset: String(state.page * PAGE_SIZE),
    sort: "newest"
  });
  const query = ui.search.value.trim();
  if (query) params.set("q", query);
  if (ui.filterMode.value) params.set("mode", ui.filterMode.value);
  if (ui.favoritesOnly.checked) params.set("favorite", "true");
  Object.entries(extra).forEach(([key, value]) => params.set(key, String(value)));
  return "?" + params.toString();
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(date);
}

function makeSavedCard(idea) {
  const card = makeElement("article", "saved-card");
  const top = makeElement("div", "saved-card-top");
  const tags = makeElement("div", "saved-tags");
  tags.append(
    makeElement("span", "saved-tag", idea.modeLabel),
    makeElement("span", "saved-tag", idea.budgetLabel)
  );
  top.append(tags, makeElement("time", "saved-date", formatDate(idea.createdAt)));
  card.append(top, makeElement("h3", "", idea.title), makeElement("p", "", idea.summary));

  const details = makeElement("details");
  details.append(makeElement("summary", "", "查看行动步骤"));
  const steps = makeElement("ol");
  idea.steps.forEach((step) => steps.append(makeElement("li", "", step)));
  details.append(steps);
  card.append(details);

  const actions = makeElement("div", "saved-actions");
  const favorite = makeElement("button", "icon-button", idea.favorite ? "★ 已收藏" : "☆ 收藏");
  favorite.type = "button";
  favorite.classList.toggle("is-favorite", idea.favorite);
  favorite.setAttribute("aria-pressed", String(idea.favorite));
  favorite.addEventListener("click", () => updateSavedIdea(idea.id, { favorite: !idea.favorite }));

  const copy = makeElement("button", "icon-button", "复制");
  copy.type = "button";
  copy.addEventListener("click", () => copyIdea(idea, copy));

  const remove = makeElement("button", "icon-button", "删除");
  remove.type = "button";
  remove.addEventListener("click", () => removeSavedIdea(idea.id));
  actions.append(favorite, copy, remove);
  card.append(actions);

  const noteWrap = makeElement("div", "note-wrap");
  const note = document.createElement("textarea");
  note.className = "note-input";
  note.maxLength = 1000;
  note.value = idea.note || "";
  note.placeholder = "给这张卡加一个自己的备注";
  note.setAttribute("aria-label", "灵感备注");
  const noteActions = makeElement("div", "note-actions");
  const noteHint = makeElement("span", "note-hint", "最多 1000 字");
  const saveNote = makeElement("button", "button button-light note-save", "保存备注");
  saveNote.type = "button";
  saveNote.addEventListener("click", () => updateSavedIdea(idea.id, { note: note.value }, saveNote));
  noteActions.append(noteHint, saveNote);
  noteWrap.append(note, noteActions);
  card.append(noteWrap);
  return card;
}

function renderList(items, meta) {
  ui.savedList.replaceChildren();
  ui.total.textContent = meta.total + " 张";
  if (items.length === 0) {
    const empty = makeElement("div", "empty-state");
    empty.append(
      makeElement("strong", "", meta.total ? "没有符合条件的卡片" : "灵感库还是空的"),
      makeElement("span", "", meta.total ? "试试清空筛选或换一个关键词。" : "生成一张喜欢的灵感卡，再保存到这里。")
    );
    ui.savedList.append(empty);
  } else {
    items.forEach((idea) => ui.savedList.append(makeSavedCard(idea)));
  }

  const start = meta.total === 0 ? 0 : meta.offset + 1;
  const end = Math.min(meta.offset + meta.limit, meta.total);
  ui.pageLabel.textContent = start + "–" + end + " / " + meta.total;
  ui.previous.disabled = meta.offset === 0;
  ui.next.disabled = !meta.hasMore;
}

async function loadIdeas() {
  const requestNumber = ++state.requestNumber;
  setLibraryStatus("正在读取灵感库…");
  try {
    const result = await request("/ideas" + queryString());
    if (requestNumber !== state.requestNumber) return;
    state.total = result.meta.total;
    renderList(result.data, result.meta);
    setLibraryStatus("");
  } catch (error) {
    if (requestNumber !== state.requestNumber) return;
    renderList([], { total: 0, offset: 0, limit: PAGE_SIZE, hasMore: false });
    setLibraryStatus(error.message, true);
  }
}

async function updateSavedIdea(id, patch, button) {
  if (button) setBusy(button, true, "保存中…");
  try {
    await request("/ideas/" + encodeURIComponent(id), {
      method: "PATCH",
      body: JSON.stringify(patch)
    });
    setLibraryStatus("已更新。");
    await loadIdeas();
  } catch (error) {
    setLibraryStatus(error.message, true);
  } finally {
    if (button) setBusy(button, false);
  }
}

async function removeSavedIdea(id) {
  if (!window.confirm("删除这张已保存的灵感卡？")) return;
  try {
    await request("/ideas/" + encodeURIComponent(id), { method: "DELETE" });
    if (state.page > 0 && state.total - 1 <= state.page * PAGE_SIZE) state.page -= 1;
    setLibraryStatus("已删除。");
    await loadIdeas();
  } catch (error) {
    setLibraryStatus(error.message, true);
  }
}

async function exportIdeas() {
  setBusy(ui.export, true, "准备中…");
  try {
    let offset = 0;
    let all = [];
    let total = 0;
    do {
      const result = await request("/ideas?limit=100&offset=" + offset);
      all = all.concat(result.data);
      total = result.meta.total;
      offset += result.meta.limit;
    } while (offset < total);

    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ideas: all }, null, 2)], {
      type: "application/json"
    });
    const url = URL.createObjectURL(blob);
    const link = makeElement("a");
    link.href = url;
    link.download = "idea-library.json";
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setLibraryStatus("已导出 " + all.length + " 张卡片。");
  } catch (error) {
    setLibraryStatus(error.message, true);
  } finally {
    setBusy(ui.export, false);
  }
}

async function connect() {
  try {
    await request("/health");
    const result = await request("/catalog");
    state.modeLabels = Object.fromEntries(result.data.modes.map((mode) => [mode.id, mode.label]));
    ui.apiState.classList.add("is-online");
    ui.apiState.classList.remove("is-offline");
    ui.apiStateLabel.textContent = "本地服务已连接";
    setNotice("");
    await loadIdeas();
  } catch {
    ui.apiState.classList.add("is-offline");
    ui.apiState.classList.remove("is-online");
    ui.apiStateLabel.textContent = "后端未连接";
    setNotice("请在项目目录运行 npm start，再打开本地地址 127.0.0.1:4173。", true);
    setLibraryStatus("启动后端服务即可使用灵感库。");
    renderList([], { total: 0, offset: 0, limit: PAGE_SIZE, hasMore: false });
  }
}

let searchTimer;
ui.generatorForm.addEventListener("submit", generateIdea);
ui.save.addEventListener("click", saveCurrentIdea);
ui.copy.addEventListener("click", () => {
  if (state.currentIdea) copyIdea(state.currentIdea, ui.copy);
});
ui.export.addEventListener("click", exportIdeas);
ui.search.addEventListener("input", () => {
  state.page = 0;
  state.requestNumber += 1;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadIdeas, 220);
});
ui.filterMode.addEventListener("change", () => { state.page = 0; loadIdeas(); });
ui.favoritesOnly.addEventListener("change", () => { state.page = 0; loadIdeas(); });
ui.previous.addEventListener("click", () => {
  state.page = Math.max(0, state.page - 1);
  loadIdeas();
});
ui.next.addEventListener("click", () => {
  state.page += 1;
  loadIdeas();
});

ui.save.disabled = true;
ui.copy.disabled = true;
connect();
