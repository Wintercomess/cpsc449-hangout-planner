const token = localStorage.getItem("token");
const savedUser = getCurrentUser();
if (!token || !savedUser) {
  location.href = "index.html";
}

let me = String(savedUser?._id || savedUser?.id || savedUser?.userId || "");
const groupId = new URLSearchParams(location.search).get("id");
if (!groupId) {
  location.href = "groups.html";
}

const group = {
  _id: groupId,
  name: "",
  description: "",
  inviteCode: "",
  members: [],
  hangouts: [],
  tasks: [],
  expenses: [],
};

let myRole = "member";
let canOrganize = false;

// ---------- Header ----------
// Load group details from MongoDB
(async function loadRealGroup() {
  const token = localStorage.getItem("token");
  if (!token || !groupId) return;

  try {
    const res = await fetch(`/api/groups/${encodeURIComponent(groupId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (res.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      location.href = "index.html";
      return;
    }

    if (!res.ok) {
      showToast("Failed to load group");
      return;
    }

    const payload = await res.json();
    const realGroup = payload.data || payload.group || payload;
    if (!realGroup?.name) return;

    group.name = realGroup.name;
    group.description = realGroup.description || "";
    group.inviteCode = realGroup.inviteCode || "";

    document.title = `${group.name} · Hangout Planner`;
    document.getElementById("group-name").textContent = group.name;
    document.getElementById("group-desc").textContent = group.description;
    document.getElementById("group-code").textContent = group.inviteCode;

    if (realGroup.itinerary) {
      renderItinerary(realGroup.itinerary);
    }

    await loadRealMembers();
    await loadRealTasks();
    await loadRealExpenses();
    await loadRealIdeas();
  } catch (err) {
    console.error("Could not load group from API:", err);
    showToast("Could not load group");
  }
})();

async function loadRealMembers() {
  const token = localStorage.getItem("token");
  if (!token || !groupId) return;

  try {
    const res = await fetch(
      `/api/groups/${encodeURIComponent(groupId)}/members`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (!res.ok) return;

    const data = await res.json();
    myRole = data.yourRole || myRole;
    canOrganize = ["owner", "organizer"].includes(myRole);
    document
      .querySelectorAll(".organizer-only")
      .forEach((el) => (el.hidden = !canOrganize));
    document
      .querySelectorAll(".owner-only")
      .forEach((el) => (el.hidden = myRole !== "owner"));

    // Sync real users into USERS_CACHE so personHtml() / userName() work everywhere
    group.members = (data.members || []).map((m) => {
      const u =
        typeof m.user === "object" && m.user
          ? m.user
          : { _id: m.user, name: "Member" };
      const uid = String(u._id);
      USERS_CACHE[uid] = {
        _id: uid,
        name: u.name || u.email || "Member",
        email: u.email || "",
      };
      return { user: uid, role: m.role };
    });

    renderMembers();
    renderExpensePayerOptions();
  } catch (err) {
    console.warn("Could not load members from API:", err);
  }
}

function normalizeTask(t) {
  const assignee =
    t.assignedTo && typeof t.assignedTo === "object"
      ? t.assignedTo._id
      : t.assignedTo;
  return {
    _id: String(t._id),
    title: t.title,
    description: t.description || "",
    claimedBy: assignee ? String(assignee) : null,
    status: t.status || "pending",
  };
}

async function loadRealTasks() {
  const token = localStorage.getItem("token");
  if (!token || !groupId) return;

  try {
    const res = await fetch(
      `/api/groups/${encodeURIComponent(groupId)}/tasks`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (!res.ok) return;

    const payload = await res.json();
    group.tasks = (payload.data || []).map(normalizeTask);
    renderTasks();
  } catch (err) {
    console.warn("Could not load tasks from API:", err);
  }
}

function normalizeExpense(e) {
  const payer =
    e.paidBy && typeof e.paidBy === "object" ? e.paidBy._id : e.paidBy;
  return {
    _id: String(e._id),
    description: e.title || e.description || "",
    amount: Number(e.amount) || 0,
    paidBy: payer ? String(payer) : me,
    splitAmong: group.members.map((m) => m.user),
  };
}

function renderExpensePayerOptions() {
  const select = document.getElementById("expense-payer");
  if (!select) return;
  select.innerHTML = group.members
    .map(
      (m) =>
        `<option value="${m.user}" ${m.user === me ? "selected" : ""}>Paid by ${escapeHtml(userName(m.user))}</option>`,
    )
    .join("");
}

async function loadRealExpenses() {
  const token = localStorage.getItem("token");
  if (!token || !groupId) return;

  try {
    const res = await fetch(
      `/api/groups/${encodeURIComponent(groupId)}/expenses`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (!res.ok) return;

    const payload = await res.json();
    const list = payload.data?.expenses || [];
    group.expenses = list.map(normalizeExpense);
    renderExpenses();
  } catch (err) {
    console.warn("Could not load expenses from API:", err);
  }
}

document.title = `${group.name} · Hangout Planner`;
document.getElementById("group-name").textContent = group.name;
document.getElementById("group-desc").textContent = group.description || "";
document.getElementById("group-code").textContent = group.inviteCode;
document.getElementById("copy-code").addEventListener("click", () => {
  navigator.clipboard?.writeText(group.inviteCode);
  showToast("Invite code copied");
});
document
  .querySelectorAll(".organizer-only")
  .forEach((el) => (el.hidden = !canOrganize));
document
  .querySelectorAll(".owner-only")
  .forEach((el) => (el.hidden = myRole !== "owner"));

// ---------- Edit / delete group (owner only) ----------
function showGroupHeader() {
  document.title = `${group.name} · Hangout Planner`;
  document.getElementById("group-name").textContent = group.name;
  document.getElementById("group-desc").textContent = group.description || "";
}

document.getElementById("edit-group-btn").addEventListener("click", () => {
  document.getElementById("edit-group-name").value = group.name || "";
  document.getElementById("edit-group-desc").value = group.description || "";
  openModal("edit-group-modal");
});

document
  .getElementById("edit-group-form")
  .addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("edit-group-name").value.trim();
    const description = document.getElementById("edit-group-desc").value.trim();
    const token = localStorage.getItem("token");
    if (!name || !token) return;

    try {
      const res = await fetch(`/api/groups/${encodeURIComponent(groupId)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name, description }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update group");

      group.name = data.data.name;
      group.description = data.data.description || "";
      showGroupHeader();
      closeModal("edit-group-modal");
      showToast("Group updated");
    } catch (err) {
      showToast(err.message);
    }
  });

document
  .getElementById("delete-group-btn")
  .addEventListener("click", async () => {
    const token = localStorage.getItem("token");
    if (!token) return;
    if (
      !confirm(
        `Delete "${group.name}"? This removes its hangouts, tasks and expenses for everyone.`,
      )
    )
      return;

    try {
      const res = await fetch(`/api/groups/${encodeURIComponent(groupId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete group");
      location.href = "groups.html";
    } catch (err) {
      showToast(err.message);
    }
  });

// ---------- Tabs ----------
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document
      .querySelectorAll(".tab")
      .forEach((t) => t.classList.toggle("active", t === tab));
    document
      .querySelectorAll(".tab-panel")
      .forEach((p) => (p.hidden = p.id !== tab.dataset.tab));
    history.replaceState(null, "", "#tab=" + tab.dataset.tab);
  });
});
// Open the tab named in the URL, e.g. group.html?id=g1#tab=tasks
// ("tab=" prefix so the browser doesn't also scroll to the panel's id)
document
  .querySelector(`.tab[data-tab="${location.hash.replace("#tab=", "")}"]`)
  ?.click();

// ---------- Hangouts (Voting) ----------
function syncIdeasToHangouts(ideas) {
  if (!Array.isArray(ideas) || !ideas.length) {
    group.hangouts = [];
    return;
  }

  const byTitle = new Map();
  for (const idea of ideas) {
    const title = idea.hangoutTitle || "Group Plan";
    if (!byTitle.has(title)) byTitle.set(title, []);
    byTitle.get(title).push(idea);
  }

  const mapIdea = (i) => ({
    _id: String(i._id),
    label: i.value,
    votes: (i.votes || []).map(String),
    isFinalized: Boolean(i.isFinalized),
  });

  group.hangouts = Array.from(byTitle.entries()).map(([title, list]) => {
    const dateOptions = list.filter((i) => i.category === "date").map(mapIdea);
    const placeOptions = list
      .filter((i) => i.category === "location")
      .map(mapIdea);

    const finalizedDate = dateOptions.find((o) => o.isFinalized);
    const finalizedPlace = placeOptions.find((o) => o.isFinalized);
    const isFinalized = Boolean(finalizedDate || finalizedPlace);

    return {
      _id: encodeURIComponent(title),
      title,
      status: isFinalized ? "finalized" : "voting",
      dateOptions,
      placeOptions,
      finalDate: finalizedDate ? finalizedDate.label : "TBD",
      finalPlace: finalizedPlace ? finalizedPlace.label : "TBD",
    };
  });
}

async function loadRealIdeas() {
  const token = localStorage.getItem("token");
  if (!token || !groupId) return;

  try {
    const res = await fetch(
      `/api/groups/${encodeURIComponent(groupId)}/ideas`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (!res.ok) return;

    const payload = await res.json();
    syncIdeasToHangouts(payload.data || []);
    renderHangouts();
  } catch (err) {
    console.warn("Could not load voting ideas from API:", err);
  }
}

// Google Maps link that searches for a place by its name or address
function mapsUrl(place) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
}

function voteOptionsHtml(hangout, kind) {
  const options = hangout[kind] || [];
  if (!options.length) return '<div class="muted small">No options yet.</div>';
  const total = Math.max(1, ...options.map((o) => o.votes.length));
  return options
    .map((o) => {
      const voted = o.votes.includes(String(me));
      const pct = Math.round((o.votes.length / total) * 100);
      const button = `
        <button class="vote-option ${voted ? "voted" : ""}" data-hangout="${hangout._id}" data-kind="${kind}" data-option="${o._id}">
          <span class="bar" style="width:${pct}%"></span>
          <span class="label">${escapeHtml(o.label)}</span>
          <span class="muted small">${o.votes.length} vote${o.votes.length === 1 ? "" : "s"}</span>
        </button>`;
      if (kind !== "placeOptions") return button;
      // Places get a pin that opens the place in Google Maps (new tab)
      return `<div class="vote-row">${button}<a class="map-link" href="${mapsUrl(o.label)}" target="_blank" rel="noopener" title="Open in Google Maps">📍</a></div>`;
    })
    .join("");
}

function topOption(options) {
  return options.reduce(
    (best, o) => (o.votes.length > best.votes.length ? o : best),
    options[0],
  );
}

// Organizers and owners can delete a whole hangout (all its options and votes)
function deleteHangoutBtn(h) {
  return canOrganize
    ? `<button class="btn btn-sm" style="color:var(--danger);margin-right:8px" data-delete-hangout="${h._id}">Delete</button>`
    : "";
}

function renderHangouts() {
  const list = document.getElementById("hangout-list");
  if (!group.hangouts.length) {
    list.innerHTML = '<div class="card empty">No voting options yet.</div>';
    return;
  }
  list.innerHTML = group.hangouts
    .map((h) => {
      if (h.status === "finalized") {
        return `
          <div class="card">
            <div class="card-header"><h3>${escapeHtml(h.title)}</h3><span>${deleteHangoutBtn(h)}<span class="badge badge-finalized">Finalized</span></span></div>
            <p style="margin:0">📅 ${escapeHtml(h.finalDate)}</p>
            <p style="margin:0">📍 ${escapeHtml(h.finalPlace)}${h.finalPlace !== "TBD" ? ` <a href="${mapsUrl(h.finalPlace)}" target="_blank" rel="noopener" class="small">Open in Google Maps</a>` : ""}</p>
          </div>`;
      }
      return `
        <div class="card">
          <div class="card-header"><h3>${escapeHtml(h.title)}</h3><span>${deleteHangoutBtn(h)}<span class="badge badge-voting">Voting</span></span></div>
          <div class="vote-grid">
            <div><div class="muted small">When?</div>${voteOptionsHtml(h, "dateOptions")}</div>
            <div><div class="muted small">Where?</div>${voteOptionsHtml(h, "placeOptions")}</div>
          </div>
          ${canOrganize ? `<button class="btn btn-sm" style="margin-top:12px" data-finalize="${h._id}">Finalize with top votes</button>` : ""}
        </div>`;
    })
    .join("");
}

document.getElementById("hangout-list").addEventListener("click", async (e) => {
  const delBtn = e.target.closest("[data-delete-hangout]");
  if (!delBtn) return;
  const h = group.hangouts.find((x) => x._id === delBtn.dataset.deleteHangout);
  const token = localStorage.getItem("token");
  if (!h || !token) return;
  if (!confirm(`Delete "${h.title}" and all its votes?`)) return;

  try {
    const res = await fetch(
      `/api/groups/${encodeURIComponent(groupId)}/hangouts/${encodeURIComponent(h.title)}`,
      { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to delete hangout");
    showToast("Hangout deleted");
    await loadRealIdeas();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("hangout-list").addEventListener("click", async (e) => {
  if (e.target.closest("[data-delete-hangout]")) return;
  const token = localStorage.getItem("token");

  const option = e.target.closest(".vote-option");
  if (option) {
    if (!token) {
      const h = group.hangouts.find((x) => x._id === option.dataset.hangout);
      const o = h[option.dataset.kind].find(
        (x) => x._id === option.dataset.option,
      );
      o.votes = o.votes.includes(me)
        ? o.votes.filter((v) => v !== me)
        : [...o.votes, me];
      renderHangouts();
      return;
    }

    try {
      const res = await fetch(
        `/api/groups/${encodeURIComponent(groupId)}/vote`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ ideaId: option.dataset.option }),
        },
      );
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Failed to cast vote");

      syncIdeasToHangouts(payload.data || []);
      renderHangouts();
    } catch (err) {
      showToast(err.message);
    }
    return;
  }

  const finalize = e.target.closest("[data-finalize]");
  if (finalize) {
    if (!token) {
      const h = group.hangouts.find((x) => x._id === finalize.dataset.finalize);
      h.status = "finalized";
      h.finalDate = topOption(h.dateOptions).label;
      h.finalPlace = topOption(h.placeOptions).label;
      renderHangouts();
      showToast("Hangout finalized");
      return;
    }

    try {
      const hangoutTitle = decodeURIComponent(finalize.dataset.finalize);
      const res = await fetch(
        `/api/groups/${encodeURIComponent(groupId)}/finalize`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ hangoutTitle }),
        },
      );
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Failed to finalize plan");

      await loadRealIdeas();
      showToast("Plan finalized");
    } catch (err) {
      showToast(err.message);
    }
  }
});

document
  .getElementById("hangout-form")
  .addEventListener("submit", async (e) => {
    e.preventDefault();
    const parseLines = (id) =>
      document
        .getElementById(id)
        .value.split("\n")
        .map((s) => s.trim())
        .filter(Boolean);

    const hangoutTitle =
      document.getElementById("hangout-title").value.trim() || "Group Plan";
    const dates = parseLines("hangout-dates");
    const places = parseLines("hangout-places");
    const token = localStorage.getItem("token");

    if (!token) {
      group.hangouts.unshift({
        _id: "h" + Date.now(),
        title: hangoutTitle,
        status: "voting",
        dateOptions: dates.map((label, i) => ({
          _id: `d${Date.now()}${i}`,
          label,
          votes: [],
        })),
        placeOptions: places.map((label, i) => ({
          _id: `p${Date.now()}${i}`,
          label,
          votes: [],
        })),
      });
      e.target.reset();
      closeModal("hangout-modal");
      renderHangouts();
      return;
    }

    const requests = [
      ...dates.map((value) => ({ hangoutTitle, category: "date", value })),
      ...places.map((value) => ({ hangoutTitle, category: "location", value })),
    ];
    if (!requests.length) return;

    try {
      await Promise.all(
        requests.map((body) =>
          fetch(`/api/groups/${encodeURIComponent(groupId)}/ideas`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(body),
          }).then(async (res) => {
            if (!res.ok) {
              const err = await res.json().catch(() => ({}));
              throw new Error(err.error || "Failed to add option");
            }
          }),
        ),
      );

      e.target.reset();
      closeModal("hangout-modal");
      await loadRealIdeas();
      showToast("Voting options added");
    } catch (err) {
      showToast(err.message);
    }
  });

// ---------- Tasks ----------
// Owners/organizers assign tasks to anyone and set their order;
// members can only claim or unclaim tasks for themselves.
document.getElementById("task-hint").textContent = canOrganize
  ? "Drag ⠿ to reorder, and pick who does each task"
  : "Claim a task to let everyone know you’ve got it";

function assignSelectHtml(task) {
  const options = group.members
    .map(
      (m) =>
        `<option value="${m.user}" ${m.user === task.claimedBy ? "selected" : ""}>${escapeHtml(m.user === me ? "You" : userName(m.user))}</option>`,
    )
    .join("");
  return `<select data-assign="${task._id}" style="width:auto"><option value="">Unassigned</option>${options}</select>`;
}

function claimHtml(task) {
  if (!task.claimedBy)
    return `<button class="btn btn-sm" data-claim="${task._id}">Claim</button>`;
  if (task.claimedBy === me) {
    return `<span class="small">You · <button class="btn-link small" data-unclaim="${task._id}">unclaim</button></span>`;
  }
  return `<span class="small muted">${escapeHtml(userName(task.claimedBy))}</span>`;
}

function renderTasks() {
  const list = document.getElementById("task-list");
  if (!group.tasks.length) {
    list.innerHTML = '<li class="empty">No tasks yet.</li>';
    return;
  }
  list.innerHTML = group.tasks
    .map((t, i) => {
      // Only the handle is draggable, so the assign dropdown still works normally
      const handle = canOrganize
        ? `<span class="drag-handle" draggable="true" title="Drag to reorder">⠿</span>`
        : "";
      const deleteBtn = canOrganize
        ? `<button type="button" class="btn-ghost small" data-delete-task="${t._id}" title="Delete task">✕</button>`
        : "";
      return `
        <li data-task="${t._id}">
          <span class="task-title">${handle}<span class="muted small">${i + 1}.</span> ${escapeHtml(t.title)}</span>
          <span>${canOrganize ? assignSelectHtml(t) : claimHtml(t)}${deleteBtn}</span>
        </li>`;
    })
    .join("");
}

async function patchTaskAssignee(taskId, assignedTo) {
  const token = localStorage.getItem("token");
  const res = await fetch(
    `/api/groups/${encodeURIComponent(groupId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        assignedTo,
        status: assignedTo ? "claimed" : "open",
      }),
    },
  );
  const payload = await res.json();
  if (!res.ok) throw new Error(payload.error || "Failed to update task");
  return normalizeTask(payload.data);
}

document.getElementById("task-list").addEventListener("click", async (e) => {
  const del = e.target.closest("[data-delete-task]");
  if (del) {
    const taskId = del.dataset.deleteTask;
    const token = localStorage.getItem("token");

    if (!token) {
      group.tasks = group.tasks.filter((t) => t._id !== taskId);
      renderTasks();
      return;
    }

    try {
      const res = await fetch(
        `/api/groups/${encodeURIComponent(groupId)}/tasks/${encodeURIComponent(taskId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Failed to delete task");

      group.tasks = group.tasks.filter((t) => t._id !== taskId);
      renderTasks();
      showToast("Task deleted");
    } catch (err) {
      showToast(err.message);
    }
    return;
  }

  const claim = e.target.closest("[data-claim]");
  const unclaim = e.target.closest("[data-unclaim]");
  if (!claim && !unclaim) return;

  const taskId = claim ? claim.dataset.claim : unclaim.dataset.unclaim;
  const newAssignee = claim ? me : null;
  const task = group.tasks.find((t) => t._id === taskId);
  if (!task) return;

  if (!localStorage.getItem("token")) {
    task.claimedBy = newAssignee;
    renderTasks();
    return;
  }

  try {
    const updated = await patchTaskAssignee(taskId, newAssignee);
    task.claimedBy = updated.claimedBy;
    renderTasks();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("task-list").addEventListener("change", async (e) => {
  const select = e.target.closest("[data-assign]");
  if (!select) return;

  const taskId = select.dataset.assign;
  const newAssignee = select.value || null;
  const task = group.tasks.find((t) => t._id === taskId);
  if (!task) return;

  const oldAssignee = task.claimedBy;

  if (!localStorage.getItem("token")) {
    task.claimedBy = newAssignee;
    showToast(
      task.claimedBy
        ? `“${task.title}” assigned to ${userName(task.claimedBy)}`
        : `“${task.title}” is unassigned`,
    );
    return;
  }

  try {
    const updated = await patchTaskAssignee(taskId, newAssignee);
    task.claimedBy = updated.claimedBy;
    showToast(
      task.claimedBy
        ? `“${task.title}” assigned to ${userName(task.claimedBy)}`
        : `“${task.title}” is unassigned`,
    );
  } catch (err) {
    select.value = oldAssignee || "";
    showToast(err.message);
  }
});

document.getElementById("task-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const titleInput = document.getElementById("task-title");
  const title = titleInput.value.trim();
  if (!title) return;

  const token = localStorage.getItem("token");
  if (!token) {
    group.tasks.push({ _id: "t" + Date.now(), title, claimedBy: null });
    e.target.reset();
    renderTasks();
    return;
  }

  try {
    const res = await fetch(
      `/api/groups/${encodeURIComponent(groupId)}/tasks`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ title }),
      },
    );
    const payload = await res.json();
    if (!res.ok) throw new Error(payload.error || "Failed to create task");

    group.tasks.unshift(normalizeTask(payload.data));
    e.target.reset();
    renderTasks();
  } catch (err) {
    showToast(err.message);
  }
});

// Drag-and-drop reordering (owners/organizers only)
const taskList = document.getElementById("task-list");
let draggingId = null;

function clearDropMarkers() {
  taskList
    .querySelectorAll(".drop-before, .drop-after")
    .forEach((li) => li.classList.remove("drop-before", "drop-after"));
}

// Drop above the hovered task if the pointer is in its top half, otherwise below
function dropsAfter(li, e) {
  const rect = li.getBoundingClientRect();
  return e.clientY > rect.top + rect.height / 2;
}

taskList.addEventListener("dragstart", (e) => {
  const li = e.target.closest("li[data-task]");
  if (!li) return;
  draggingId = li.dataset.task;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", draggingId); // Firefox won't drag without data
  e.dataTransfer.setDragImage(li, 20, li.offsetHeight / 2);
  li.classList.add("dragging");
});

taskList.addEventListener("dragover", (e) => {
  const li = e.target.closest("li[data-task]");
  if (!draggingId || !li) return;
  e.preventDefault(); // allow dropping here
  clearDropMarkers();
  if (li.dataset.task !== draggingId)
    li.classList.add(dropsAfter(li, e) ? "drop-after" : "drop-before");
});

taskList.addEventListener("drop", (e) => {
  const li = e.target.closest("li[data-task]");
  if (!draggingId || !li) return;
  e.preventDefault();
  if (li.dataset.task !== draggingId) {
    const [moved] = group.tasks.splice(
      group.tasks.findIndex((t) => t._id === draggingId),
      1,
    );
    const target = group.tasks.findIndex((t) => t._id === li.dataset.task);
    group.tasks.splice(dropsAfter(li, e) ? target + 1 : target, 0, moved);
  }
  renderTasks();
});

taskList.addEventListener("dragend", () => {
  draggingId = null;
  clearDropMarkers();
  taskList.querySelector(".dragging")?.classList.remove("dragging");
});

// ---------- Expenses ----------
// Positive balance = the group owes this person; negative = they owe the group.
function computeBalances() {
  const balances = Object.fromEntries(group.members.map((m) => [m.user, 0]));
  group.expenses.forEach((exp) => {
    const share = exp.amount / exp.splitAmong.length;
    balances[exp.paidBy] = (balances[exp.paidBy] || 0) + exp.amount;
    exp.splitAmong.forEach(
      (id) => (balances[id] = (balances[id] || 0) - share),
    );
  });
  return balances;
}

function calculateSettlements(balances) {
  const debtors = [];
  const creditors = [];

  for (const [userId, amount] of Object.entries(balances)) {
    const rounded = Math.round(amount * 100) / 100;
    if (rounded < -0.005) debtors.push({ userId, amount: -rounded });
    else if (rounded > 0.005) creditors.push({ userId, amount: rounded });
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const transfers = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amount, creditors[j].amount);
    if (pay >= 0.01) {
      transfers.push({
        from: debtors[i].userId,
        to: creditors[j].userId,
        amount: pay,
      });
    }
    debtors[i].amount -= pay;
    creditors[j].amount -= pay;

    if (debtors[i].amount < 0.005) i++;
    if (creditors[j].amount < 0.005) j++;
  }

  return transfers;
}

function renderExpenses() {
  const list = document.getElementById("expense-list");
  list.innerHTML = group.expenses.length
    ? group.expenses
        .map((exp) => {
          const deleteBtn = canOrganize
            ? `<button type="button" class="btn-ghost small" data-delete-expense="${exp._id}" title="Delete expense">✕</button>`
            : "";
          return `
          <li>
            <span>${escapeHtml(exp.description)}<br><span class="muted small">Paid by ${escapeHtml(userName(exp.paidBy))}</span></span>
            <span><strong>${money(exp.amount)}</strong>${deleteBtn}</span>
          </li>`;
        })
        .join("")
    : '<li class="empty">No expenses yet.</li>';

  const balances = computeBalances();
  const balanceItems = Object.entries(balances)
    .map(([id, amt]) => {
      const cls =
        amt > 0.005 ? "balance-pos" : amt < -0.005 ? "balance-neg" : "muted";
      const text =
        amt > 0.005
          ? `gets ${money(amt)}`
          : amt < -0.005
            ? `owes ${money(-amt)}`
            : "settled";
      return `<li>${personHtml(id)}<span class="small ${cls}">${text}</span></li>`;
    })
    .join("");

  const transfers = calculateSettlements(balances);
  const settlementItems = transfers.length
    ? `<li class="muted small" style="margin-top:12px; padding-top:10px; border-top:1px solid var(--border, #e5e7eb)">Who pays whom</li>` +
      transfers
        .map(
          (t) =>
            `<li class="small"><span><strong>${escapeHtml(userName(t.from))}</strong> pays <strong>${escapeHtml(userName(t.to))}</strong></span><strong>${money(t.amount)}</strong></li>`,
        )
        .join("")
    : "";

  document.getElementById("balance-list").innerHTML =
    balanceItems + settlementItems;
}

document.getElementById("expense-list").addEventListener("click", async (e) => {
  const del = e.target.closest("[data-delete-expense]");
  if (!del) return;

  const expenseId = del.dataset.deleteExpense;
  const token = localStorage.getItem("token");

  if (!token) {
    group.expenses = group.expenses.filter((x) => x._id !== expenseId);
    renderExpenses();
    return;
  }

  try {
    const res = await fetch(
      `/api/groups/${encodeURIComponent(groupId)}/expenses/${encodeURIComponent(expenseId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    const payload = await res.json();
    if (!res.ok) throw new Error(payload.error || "Failed to delete expense");

    group.expenses = group.expenses.filter((x) => x._id !== expenseId);
    renderExpenses();
    showToast("Expense deleted");
  } catch (err) {
    showToast(err.message);
  }
});

document
  .getElementById("expense-form")
  .addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = document.getElementById("expense-desc").value.trim();
    const amount = parseFloat(document.getElementById("expense-amount").value);
    const paidBy = document.getElementById("expense-payer").value;
    if (!title || Number.isNaN(amount) || amount < 0) return;

    const token = localStorage.getItem("token");
    if (!token) {
      group.expenses.push({
        _id: "e" + Date.now(),
        description: title,
        amount,
        paidBy,
        splitAmong: group.members.map((m) => m.user),
      });
      e.target.reset();
      document.getElementById("expense-payer").value = me;
      renderExpenses();
      return;
    }

    try {
      const res = await fetch(
        `/api/groups/${encodeURIComponent(groupId)}/expenses`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ title, amount, paidBy }),
        },
      );
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Failed to add expense");

      group.expenses.unshift(normalizeExpense(payload.data));
      e.target.reset();
      document.getElementById("expense-payer").value = me;
      renderExpenses();
    } catch (err) {
      showToast(err.message);
    }
  });

// ---------- Members ----------
function renderMembers() {
  document.getElementById("member-count").textContent =
    `${group.members.length} members`;
  document.getElementById("member-list").innerHTML = group.members
    .map((m) => {
      // Owners can change other people's roles; everyone else just sees a badge
      let control = roleBadge(m.role);
      if (myRole === "owner" && m.user !== me) {
        control = `<span>
             <select data-member="${m.user}" style="width:auto">
               ${["organizer", "member"].map((r) => `<option ${r === m.role ? "selected" : ""}>${r}</option>`).join("")}
             </select>
             <button class="btn btn-sm" data-remove="${m.user}">Remove</button>
           </span>`;
      } else if (m.user === me && myRole !== "owner") {
        control = `<span>${roleBadge(m.role)} <button class="btn btn-sm" data-leave>Leave group</button></span>`;
      }
      return `<li>${personHtml(m.user)}${control}</li>`;
    })
    .join("");
}

// Owner removes (kicks) a member, or a member leaves the group
document.getElementById("member-list").addEventListener("click", async (e) => {
  const removeBtn = e.target.closest("[data-remove]");
  const leaveBtn = e.target.closest("[data-leave]");
  if (!removeBtn && !leaveBtn) return;

  const token = localStorage.getItem("token");
  if (!token) return;

  const userId = removeBtn ? removeBtn.dataset.remove : me;
  const question = removeBtn
    ? `Remove ${userName(userId)} from this group?`
    : "Leave this group?";
  if (!confirm(question)) return;

  const url = removeBtn
    ? `/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}`
    : `/api/groups/${encodeURIComponent(groupId)}/leave`;

  try {
    const res = await fetch(url, {
      method: removeBtn ? "DELETE" : "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Request failed");

    if (leaveBtn) {
      location.href = "groups.html";
      return;
    }
    showToast(`${userName(userId)} was removed`);
    await loadRealMembers();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("member-list").addEventListener("change", async (e) => {
  const select = e.target;
  const userId = select.dataset.member;
  const newRole = select.value;
  const member = group.members.find((m) => String(m.user) === String(userId));
  if (!member) return;

  const oldRole = member.role;
  const token = localStorage.getItem("token");

  if (!token) {
    member.role = newRole;
    showToast(`${userName(member.user)} is now ${member.role}`);
    return;
  }

  try {
    const res = await fetch(
      `/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ role: newRole }),
      },
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to update role");

    member.role = data.role;
    showToast(`${userName(member.user)} is now ${member.role}`);
  } catch (err) {
    select.value = oldRole; // revert dropdown on failure
    showToast(err.message);
  }
});

renderHangouts();
renderTasks();
renderExpenses();
renderMembers();

function renderItinerary(itinerary) {
  const output = document.getElementById("itinerary-output");
  if (!output || !itinerary) return;

  const scheduleHtml = (itinerary.schedule || [])
    .map(
      (item) => `
      <li>
        <strong>${escapeHtml(item.time)}</strong> — ${escapeHtml(item.activity)}
        <span class="muted small">(${escapeHtml(item.location)})</span>
        ${item.notes ? `<div class="muted small">${escapeHtml(item.notes)}</div>` : ""}
      </li>`,
    )
    .join("");

  const tipsHtml = (itinerary.tips || [])
    .map((tip) => `<li>${escapeHtml(tip)}</li>`)
    .join("");

  output.innerHTML = `
    <h4>${escapeHtml(itinerary.title)}</h4>
    <p>${escapeHtml(itinerary.summary)}</p>
    <ul>${scheduleHtml}</ul>
    ${tipsHtml ? `<h5>Tips</h5><ul>${tipsHtml}</ul>` : ""}
  `;
}

// ---------- AI Itinerary ----------
function renderItinerary(itinerary) {
  const output = document.getElementById("itinerary-output");
  if (!output || !itinerary) return;

  const scheduleHtml = (itinerary.schedule || [])
    .map(
      (item) => `
        <li>
          <strong>${escapeHtml(item.time)}</strong> — ${escapeHtml(item.activity)}
          ${item.location ? `<span class="muted small">(${escapeHtml(item.location)})</span>` : ""}
          ${item.notes ? `<div class="muted small">${escapeHtml(item.notes)}</div>` : ""}
        </li>`,
    )
    .join("");

  const tipsHtml = (itinerary.tips || [])
    .map((tip) => `<li>${escapeHtml(tip)}</li>`)
    .join("");

  output.innerHTML = `
    <h4>${escapeHtml(itinerary.title || "Group Itinerary")}</h4>
    ${itinerary.summary ? `<p>${escapeHtml(itinerary.summary)}</p>` : ""}
    <ul>${scheduleHtml}</ul>
    ${tipsHtml ? `<h5>Tips</h5><ul>${tipsHtml}</ul>` : ""}
  `;
}

document
  .getElementById("itinerary-form")
  ?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("itin-submit");
    const output = document.getElementById("itinerary-output");

    const destination = document
      .getElementById("itin-destination")
      .value.trim();
    const date = document.getElementById("itin-date").value.trim();
    const preferences = document.getElementById("itin-prefs").value.trim();
    const token = localStorage.getItem("token");

    btn.disabled = true;
    btn.textContent = "Generating...";
    output.innerHTML = '<p class="muted small">Asking Gemini for a plan...</p>';

    try {
      const res = await fetch(
        `/api/itineraries/groups/${encodeURIComponent(groupId)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            destination,
            date,
            preferences,
            groupName: group.name,
          }),
        },
      );

      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || data.message || "Failed to generate itinerary",
        );
      }

      renderItinerary(data.itinerary || data.data || data);
      showToast("Itinerary generated");
    } catch (err) {
      output.innerHTML = `<p style="color:red">${escapeHtml(err.message)}</p>`;
    } finally {
      btn.disabled = false;
      btn.textContent = "Generate Itinerary";
    }
  });

// ---------- Real-time updates (Socket.IO, same idea as Lab 08) ----------
// The server emits an event to this group's room whenever someone changes the
// votes, tasks, expenses, members or the group itself (see src/socket.js).
// We re-fetch that part, so every open page updates without a refresh.
(function connectRealtime() {
  if (typeof io === "undefined" || !localStorage.getItem("token")) return;

  const socket = io();

  // "connect" also fires after a reconnect, so we re-join the room every time
  socket.on("connect", () => {
    socket.emit("group:join", groupId);
  });

  socket.on("votes:updated", () => loadRealIdeas());

  socket.on("plan:finalized", () => {
    loadRealIdeas();
    showToast("A plan was finalized");
  });

  socket.on("tasks:updated", () => loadRealTasks());

  socket.on("expenses:updated", () => loadRealExpenses());

  // Someone joined, or the owner changed a role (maybe ours), so re-render
  // the parts that depend on what we're allowed to do
  socket.on("members:updated", async () => {
    await loadRealMembers();
    renderHangouts();
    renderTasks();
    renderExpenses();
  });

  // Someone left or was removed. If it was us, we can't see this group anymore.
  socket.on("members:removed", async ({ userId } = {}) => {
    if (String(userId) === String(me)) {
      showToast("You are no longer in this group");
      setTimeout(() => (location.href = "groups.html"), 1500);
      return;
    }
    await loadRealMembers();
    renderHangouts();
    renderTasks();
    renderExpenses();
  });

  socket.on("group:updated", (updated) => {
    if (!updated) return;
    group.name = updated.name || group.name;
    group.description = updated.description || "";
    showGroupHeader();
  });

  socket.on("group:deleted", () => {
    showToast("This group was deleted");
    setTimeout(() => (location.href = "groups.html"), 1500);
  });
})();

// ---------- Place search (LocationIQ) ----------
// Calls our backend (GET /api/location/search), which calls LocationIQ Autocomplete.
// Clicking a result adds its full address as a new line in "Place options".
let placeResults = [];

// Short label for a search result: "Main Beach Park, Laguna Beach, California"
// (drops the county, zip code and country that LocationIQ includes)
function placeLabel(p) {
  const a = p.address || {};
  const parts = [p.display_place || a.name, a.city || a.town || a.village, a.state || a.country];
  const unique = parts.filter((x, i) => x && parts.indexOf(x) === i);
  return unique.length ? unique.join(", ") : p.display_name;
}

// The user's location (asked once, only when they first search). Used so nearby
// places are listed first. If they say no, we just search the whole world.
let myLocation;
function getMyLocation() {
  if (myLocation !== undefined) return Promise.resolve(myLocation);
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve((myLocation = null));
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve((myLocation = { lat: pos.coords.latitude, lon: pos.coords.longitude })),
      () => resolve((myLocation = null)),
      { timeout: 8000, maximumAge: 10 * 60 * 1000 },
    );
  });
}

async function searchPlaces() {
  const q = document.getElementById("place-search").value.trim();
  const list = document.getElementById("place-results");
  const token = localStorage.getItem("token");
  if (!q || !token) return;

  list.innerHTML = '<li class="muted small">Searching...</li>';
  try {
    const loc = await getMyLocation();
    const near = loc ? `&lat=${loc.lat}&lon=${loc.lon}` : "";
    const res = await fetch(`/api/location/search?q=${encodeURIComponent(q)}${near}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    placeResults = res.ok ? (data.data || []).slice(0, 5) : [];
    list.innerHTML = placeResults.length
      ? placeResults
          .map((p, i) => `<li><button type="button" data-place="${i}">${escapeHtml(p.display_name)}</button></li>`)
          .join("")
      : '<li class="muted small">No places found</li>';
  } catch (err) {
    list.innerHTML = '<li class="muted small">Search failed, try again</li>';
  }
}

document.getElementById("place-search-btn").addEventListener("click", searchPlaces);

// Enter in the search box searches instead of submitting the hangout form
document.getElementById("place-search").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    searchPlaces();
  }
});

document.getElementById("place-results").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-place]");
  if (!btn) return;
  const place = placeResults[Number(btn.dataset.place)];
  if (!place) return;

  const textarea = document.getElementById("hangout-places");
  const current = textarea.value.trim();
  const label = placeLabel(place);
  textarea.value = current ? `${current}\n${label}` : label;
  document.getElementById("place-results").innerHTML = "";
  document.getElementById("place-search").value = "";
});
