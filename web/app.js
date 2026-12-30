(function () {
  "use strict";
  const core = window.RevokeReady;
  const $ = (id) => document.getElementById(id);
  let state = core.blank(),
    actorEditing = null,
    grantEditing = null;
  const statusLabels = {
    unrecorded: "No observation",
    "client-only": "Client disconnected only",
    "issuer-action-reported": "Issuer action reported; not confirmed",
    "issuer-absence-reported": "Issuer absence/restriction reported",
    "denial-reported": "Issuer absence + independent denial reported",
    "active-reported": "Issuer still reports active",
    unknown: "Verification unavailable",
    reauthorized: "Reauthorized or identity changed",
    stale: "Issuer observation stale",
    "future-observation": "Invalid future observation",
  };
  const roleLabels = {
    self: "Account owner",
    "workspace-admin": "Workspace admin",
    "provider-admin": "Project / issuer admin",
    unknown: "Unknown authority",
  };
  const scopeLabels = {
    read: "Read",
    write: "Write",
    admin: "Administrative",
    unknown: "Unknown",
  };
  const relationLabels = {
    shared: "Shared grant",
    targeted: "Targeted grant",
    "targeted-unknown": "Targeted; consumers incomplete",
    unmapped: "Unknown mapping — investigate",
  };
  function element(tag, text, cls) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function button(label, fn, cls = "secondary small") {
    const el = element("button", label, cls);
    el.type = "button";
    el.addEventListener("click", fn);
    return el;
  }
  function options(sel, rows) {
    const old = sel.value;
    sel.replaceChildren(
      ...rows.map(([k, v]) => {
        const o = element("option", v);
        o.value = k;
        return o;
      }),
    );
    if (rows.some(([k]) => k === old)) sel.value = old;
  }
  function message(text, error = false) {
    $("message").textContent = text;
    $("message").classList.toggle("status-error", error);
  }
  const errors = {
    "invalid-actor-alias":
      "Choose a short, unique alias using letters, digits, spaces, underscores or hyphens. Never paste credentials.",
    "invalid-grant-alias":
      "Choose a short, unique grant alias; no secrets, account IDs, URLs or email addresses.",
    "duplicate-actor-alias": "Actor aliases must be unique.",
    "duplicate-grant-alias": "Grant aliases must be unique.",
    "invalid-consumer-coverage":
      "Select at least one consumer, or mark coverage unknown.",
    "observation-denial-without-absence":
      "Record an exact issuer absence/restriction observation before independent denial evidence.",
    "observation-time-order":
      "The system clock is behind a prior observation. Check the time before recording.",
    "invalid-freshness": "Freshness must be an integer from 1 to 720 hours.",
    "duplicate-or-reserved-key":
      "Input contains duplicate or reserved JSON keys.",
    "invalid-json": "File is not valid strict JSON.",
    "input-size": "File exceeds the 512 KiB import limit.",
    "unsupported-schema": "This schema version is not supported.",
  };
  function safe(fn) {
    try {
      fn();
    } catch (e) {
      message(
        errors[e.message] ||
          "The workspace input was rejected. Check the declared fields, IDs, limits, and timestamps. No state was changed.",
        true,
      );
    }
  }
  function commit(next, msg) {
    state = core.validate(next);
    $("attest").checked = false;
    render();
    if (msg) message(msg);
  }
  function nextId(prefix, list) {
    const max = Math.max(0, ...list.map((x) => Number(x.id.slice(1))));
    if (max >= 999999) throw Error("id-limit");
    return prefix + String(max + 1).padStart(3, "0");
  }
  function needsReset() {
    return (
      state.actors.length || state.grants.length || state.observations.length
    );
  }
  function resetForms() {
    actorEditing = null;
    grantEditing = null;
    $("actor-form").reset();
    $("grant-form").reset();
    $("coverage").value = "unknown";
    $("owner").value = "unknown";
    $("scope").value = "unknown";
    $("actor-submit").textContent = "Add";
    $("grant-submit").textContent = "Add grant";
    $("actor-cancel").classList.add("hidden");
    $("grant-cancel").classList.add("hidden");
    $("attest").checked = false;
  }
  function replace(next, label) {
    next = core.validate(next);
    if (
      needsReset() &&
      !window.confirm(
        "Replace the current in-memory workspace? Save a private copy first if needed.",
      )
    )
      return;
    resetForms();
    state = next;
    render();
    message(label);
  }
  function checkbox(name, id, label, checked, onChange) {
    const wrap = element("label", undefined, "check");
    const c = element("input");
    c.type = "checkbox";
    c.name = name;
    c.value = id;
    c.checked = checked;
    if (onChange) c.addEventListener("change", onChange);
    wrap.append(c, element("span", label));
    return wrap;
  }
  function selectedConsumers() {
    return [...$("consumers").querySelectorAll("input:checked")].map(
      (x) => x.value,
    );
  }
  function renderConsumers(selected = selectedConsumers()) {
    $("consumers").replaceChildren(
      ...state.actors.map((a) =>
        checkbox("consumer", a.id, a.label, selected.includes(a.id)),
      ),
    );
    if (!state.actors.length)
      $("consumers").append(
        element(
          "p",
          "Add an actor first, or mark this grant as unmapped.",
          "empty-note",
        ),
      );
  }
  function renderActorList() {
    const list = $("actors");
    list.replaceChildren();
    for (const a of state.actors) {
      const refs = state.grants.filter((g) => g.consumers.includes(a.id));
      const li = element("li");
      const details = element("div");
      details.append(
        element("strong", a.label),
        element("small", `${refs.length} linked grant(s)`),
      );
      const actions = element("div", undefined, "list-actions");
      const edit = button("Edit", () => {
        actorEditing = a.id;
        $("actor-alias").value = a.label;
        $("actor-submit").textContent = "Save";
        $("actor-cancel").classList.remove("hidden");
        $("actor-alias").focus();
      });
      const remove = button(
        "Remove",
        () =>
          safe(() => {
            if (state.grants.some((g) => g.consumers.includes(a.id)))
              throw Error("actor-referenced");
            commit(
              {
                ...state,
                actors: state.actors.filter((x) => x.id !== a.id),
                targets: state.targets.filter((x) => x !== a.id),
              },
              "Actor removed from inventory. No access changed.",
            );
          }),
        "secondary small danger",
      );
      edit.disabled = refs.length > 0;
      remove.disabled = refs.length > 0;
      edit.title = refs.length
        ? "Rename disabled while grants reference this identity"
        : "Edit alias";
      remove.title = refs.length
        ? "Remove links before removing actor"
        : "Remove unlinked actor";
      actions.append(edit, remove);
      li.append(details, actions);
      list.append(li);
    }
    if (!state.actors.length)
      list.append(element("li", "No actors recorded yet.", "empty"));
  }
  function renderGrantList() {
    const list = $("grants");
    list.replaceChildren();
    for (const g of state.grants) {
      const locked = state.observations.some((o) => o.grantId === g.id);
      const li = element("li");
      const d = element("div");
      d.append(
        element("strong", g.label),
        element(
          "small",
          `${core.providers[g.kind].name} · ${g.consumers.length} consumer(s)${locked ? " · Evidence locked" : ""}`,
        ),
      );
      const actions = element("div", undefined, "list-actions");
      const edit = button("Edit", () => {
        grantEditing = g.id;
        $("grant-alias").value = g.label;
        $("kind").value = g.kind;
        $("owner").value = g.ownerRole;
        $("scope").value = g.scope;
        $("coverage").value = g.coverage;
        renderConsumers(g.consumers);
        $("grant-submit").textContent = "Save grant";
        $("grant-cancel").classList.remove("hidden");
        $("grant-alias").focus();
      });
      const remove = button(
        "Remove",
        () =>
          safe(() => {
            if (state.observations.some((o) => o.grantId === g.id))
              throw Error("grant-locked");
            commit(
              { ...state, grants: state.grants.filter((x) => x.id !== g.id) },
              "Grant removed from inventory only. Provider access is unchanged.",
            );
          }),
        "secondary small danger",
      );
      edit.disabled = locked;
      remove.disabled = locked;
      edit.title = remove.title = locked
        ? "Evidence exists; create a new grant or scenario instead"
        : "Modify inventory only";
      actions.append(edit, remove);
      li.append(d, actions);
      list.append(li);
    }
    if (!state.grants.length)
      list.append(element("li", "No provider grants declared.", "empty"));
  }
  function openDocs(g) {
    const l = element("a", "Open official provider guidance ↗", "guide-link");
    l.href = core.providers[g.kind].source;
    l.target = "_blank";
    l.rel = "noopener noreferrer";
    return l;
  }
  function planCard(r) {
    const card = element("article", undefined, "plan-card");
    const title = element("div", undefined, "plan-card-top");
    const d = element("div");
    d.append(
      element("h3", r.label),
      element(
        "p",
        `${core.providers[r.kind].name} · ${scopeLabels[r.scope]} access · ${roleLabels[r.ownerRole]}`,
        "muted",
      ),
    );
    const fresh = ["issuer-absence-reported", "denial-reported"].includes(
      r.status,
    );
    const badge = element(
      "span",
      statusLabels[r.status] || "Unknown",
      `pill ${fresh ? "" : r.status === "active-reported" ? "danger-pill" : "caution"}`,
    );
    title.append(d, badge);
    card.append(title, element("p", relationLabels[r.relation]));
    if (r.requiresImpactReview) {
      let note = "Manual scope and collateral-impact review required. ";
      if (r.otherConsumers.length)
        note +=
          "Other declared consumers: " +
          r.otherConsumers
            .map(
              (id) => state.actors.find((a) => a.id === id)?.label || "Unknown",
            )
            .join(", ") +
          ". ";
      if (r.unknownConsumers)
        note += "Additional consumers may be unrecorded. ";
      if (r.ownerRole === "unknown")
        note += "Responsible authority is unknown. ";
      card.append(element("p", note, "risk-note"));
    }
    const guide = core.providers[r.kind];
    const action = element("p", undefined, "plan-stepline");
    action.append(
      element("strong", "Issuer action (manual): "),
      document.createTextNode(guide.action),
    );
    const verify = element("p");
    verify.append(
      element("strong", "Evidence to review: "),
      document.createTextNode(guide.verify),
    );
    card.append(action, verify);
    if (r.ageHours !== null)
      card.append(
        element(
          "p",
          `Most relevant reported observation: ${r.ageHours} whole hour(s) old.`,
          "muted",
        ),
      );
    card.append(openDocs(r));
    return card;
  }
  function renderPlan() {
    const p = core.plan(state);
    $("plan-count").textContent = p.rows.length;
    $("report-count").textContent = p.rows.filter((r) =>
      ["issuer-absence-reported", "denial-reported"].includes(r.status),
    ).length;
    $("coverage-pill").textContent =
      p.coverage === "declared-only"
        ? "Declared scope only"
        : p.coverage === "declared-with-gaps"
          ? "Coverage gaps"
          : "Unassessed";
    $("coverage-pill").classList.toggle(
      "caution",
      p.coverage !== "declared-only",
    );
    const summary = $("plan-summary");
    summary.replaceChildren();
    summary.append(
      element(
        "strong",
        state.mode === "tabletop"
          ? "Tabletop simulation — not real response"
          : "Incident — user-reported evidence only",
      ),
    );
    let msg;
    if (!p.selectedTargets)
      msg = "Select at least one actor to generate the plan.";
    else if (p.allMappedRecentIssuerObservations)
      msg =
        "All mapped target grants have recent reported issuer-side observations; this does not prove containment.";
    else
      msg =
        "Mapped grants still need issuer-side observations. Local disconnect is insufficient.";
    if (p.unknownCoverage)
      msg +=
        " Coverage gap: undeclared, unmapped or incomplete access may exist.";
    summary.append(element("span", msg));
    $("plan").replaceChildren(...p.rows.map(planCard));
    if (!p.rows.length)
      $("plan").append(
        element(
          "p",
          "No planned grant records. Add or map grants and choose targets.",
          "empty-note",
        ),
      );
  }
  function renderLedger() {
    const tbody = $("ledger");
    tbody.replaceChildren();
    for (const o of [...state.observations].reverse()) {
      const tr = element("tr");
      tr.append(
        element("td", o.at.replace("T", " ").slice(0, 19)),
        element(
          "td",
          state.grants.find((g) => g.id === o.grantId)?.label || "Unknown",
        ),
        element("td", core.OBS[o.kind]),
      );
      tbody.append(tr);
    }
    if (!state.observations.length) {
      const tr = element("tr"),
        td = element("td", "No observations recorded.");
      td.colSpan = 3;
      tr.append(td);
      tbody.append(tr);
    }
    options(
      $("obs-grant"),
      state.grants.map((g) => [g.id, g.label]),
    );
    $("obs-submit").disabled = !state.grants.length;
  }
  function render() {
    const mode = state.mode;
    $("mode-display").textContent = mode.toUpperCase();
    $("mode-description").textContent =
      mode === "tabletop"
        ? "Practice with aliases and simulated observations. Never count this as real containment."
        : "Report only observations for the exact issuer and scope. This is not a containment certificate.";
    $("switch-mode").textContent =
      mode === "tabletop"
        ? "Start new incident workspace"
        : "Start new tabletop workspace";
    $("attest-mode").textContent =
      mode === "tabletop"
        ? "simulated tabletop"
        : "real, manually observed incident";
    $("actor-count").textContent = state.actors.length;
    $("grant-count").textContent = state.grants.length;
    $("fresh").value = state.freshHours;
    renderActorList();
    renderConsumers();
    renderGrantList();
    $("targets").replaceChildren(
      ...state.actors.map((a) =>
        checkbox("target", a.id, a.label, state.targets.includes(a.id), () =>
          safe(() => {
            const targets = [
              ...$("targets").querySelectorAll("input:checked"),
            ].map((x) => x.value);
            commit({ ...state, targets });
          }),
        ),
      ),
    );
    if (!state.actors.length)
      $("targets").append(element("p", "No actors to select.", "empty-note"));
    $("targets-all").disabled =
      !state.actors.length || state.targets.length === state.actors.length;
    $("targets-clear").disabled = !state.targets.length;
    renderPlan();
    renderLedger();
  }
  function download(data, name) {
    const blob = new Blob([JSON.stringify(data, null, 2) + "\n"], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = element("a");
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  options(
    $("kind"),
    Object.entries(core.providers).map(([k, v]) => [k, v.name]),
  );
  options($("owner"), Object.entries(roleLabels));
  options($("scope"), Object.entries(scopeLabels));
  options($("obs-kind"), Object.entries(core.OBS));
  $("owner").value = "unknown";
  $("scope").value = "unknown";
  $("targets-all").addEventListener("click", () =>
    safe(() => commit({ ...state, targets: state.actors.map((a) => a.id) })),
  );
  $("targets-clear").addEventListener("click", () =>
    safe(() => commit({ ...state, targets: [] })),
  );
  $("actor-form").addEventListener("submit", (e) => {
    e.preventDefault();
    safe(() => {
      const label = $("actor-alias").value.trim();
      if (actorEditing) {
        if (!state.actors.some((a) => a.id === actorEditing))
          throw Error("actor-no-longer-present");
        if (state.grants.some((g) => g.consumers.includes(actorEditing)))
          throw Error("actor-referenced");
        commit(
          {
            ...state,
            actors: state.actors.map((a) =>
              a.id === actorEditing ? { ...a, label } : a,
            ),
          },
          "Actor alias saved.",
        );
      } else
        commit(
          {
            ...state,
            actors: [...state.actors, { id: nextId("A", state.actors), label }],
          },
          "Actor added.",
        );
      actorEditing = null;
      $("actor-form").reset();
      $("actor-submit").textContent = "Add";
      $("actor-cancel").classList.add("hidden");
    });
  });
  $("actor-cancel").addEventListener("click", () => {
    actorEditing = null;
    $("actor-form").reset();
    $("actor-submit").textContent = "Add";
    $("actor-cancel").classList.add("hidden");
  });
  function clearGrantForm() {
    grantEditing = null;
    $("grant-form").reset();
    $("owner").value = "unknown";
    $("scope").value = "unknown";
    $("coverage").value = "unknown";
    renderConsumers([]);
    $("grant-submit").textContent = "Add grant";
    $("grant-cancel").classList.add("hidden");
  }
  $("grant-form").addEventListener("submit", (e) => {
    e.preventDefault();
    safe(() => {
      const g = {
        id: grantEditing || nextId("G", state.grants),
        label: $("grant-alias").value.trim(),
        kind: $("kind").value,
        ownerRole: $("owner").value,
        scope: $("scope").value,
        coverage: $("coverage").value,
        consumers: selectedConsumers(),
      };
      if (grantEditing && !state.grants.some((g) => g.id === grantEditing))
        throw Error("grant-no-longer-present");
      if (
        grantEditing &&
        state.observations.some((o) => o.grantId === grantEditing)
      )
        throw Error("grant-locked");
      commit(
        {
          ...state,
          grants: grantEditing
            ? state.grants.map((x) => (x.id === g.id ? g : x))
            : [...state.grants, g],
        },
        "Grant inventory saved; provider access unchanged.",
      );
      clearGrantForm();
    });
  });
  $("grant-cancel").addEventListener("click", clearGrantForm);
  $("fresh-save").addEventListener("click", () =>
    safe(() => {
      if (!/^\d+$/.test($("fresh").value)) throw Error("invalid-freshness");
      commit(
        { ...state, freshHours: Number($("fresh").value) },
        "Freshness updated. This is a local review policy, not provider validity.",
      );
    }),
  );
  $("observe-form").addEventListener("submit", (e) => {
    e.preventDefault();
    safe(() => {
      if (!$("attest").checked) {
        message("Confirm the observation attestation before recording.", true);
        return;
      }
      const kind = $("obs-kind").value,
        grantId = $("obs-grant").value;
      const next = core.appendObservation(state, {
        grantId,
        kind,
        at: new Date().toISOString(),
      });
      commit(
        next,
        `${state.mode === "tabletop" ? "Simulated" : "User-reported"} observation recorded. No provider was contacted.`,
      );
      $("attest").checked = false;
    });
  });
  $("demo").addEventListener("click", () =>
    safe(() => replace(core.fixture(), "Loaded fictional tabletop example.")),
  );
  $("reset").addEventListener("click", () =>
    safe(() => replace(core.blank(), "Started a fresh tabletop.")),
  );
  $("switch-mode").addEventListener("click", () =>
    safe(() =>
      replace(
        core.blank(state.mode === "tabletop" ? "incident" : "tabletop"),
        "Started a new workspace; no access was changed.",
      ),
    ),
  );
  $("export").addEventListener("click", () =>
    safe(() => {
      if (
        window.confirm(
          "Private export includes aliases, grant mapping and observation times. Save it only to a protected local directory. Continue?",
        )
      ) {
        download(core.validate(state), "revokeready.private.json");
        message("Private workspace exported. Review before sharing.");
      }
    }),
  );
  $("export-report").addEventListener("click", () =>
    safe(() => {
      download(core.redacted(core.plan(state)), "revokeready.redacted.json");
      message(
        "Redacted plan exported. It still contains provider types and metadata; review before sharing.",
      );
    }),
  );
  $("import-button").addEventListener("click", () => $("import").click());
  $("obs-grant").addEventListener(
    "change",
    () => ($("attest").checked = false),
  );
  $("obs-kind").addEventListener("change", () => ($("attest").checked = false));
  $("import").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      if (f.size > core.limit) throw Error("input-size");
      const bytes = await f.arrayBuffer();
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const s = core.validate(core.parse(text));
      replace(s, "Imported validated inventory. No provider was contacted.");
    } catch (err) {
      message(
        errors[err.message] ||
          "Import rejected. Expected a valid UTF-8 RevokeReady private workspace. No state was changed.",
        true,
      );
    }
  });
  render();
})();
