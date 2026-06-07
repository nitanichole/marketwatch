// Market Watch — Frontend
// Vanilla JS, no build step required.

// ── Constants ─────────────────────────────────────────────────────────────────

const STORES = [
  { id: "tjs",     label: "Trader Joe's", short: "TJ", color: "#8060c0" },
  { id: "costco",  label: "Costco",       short: "C",  color: "#e8a030" },
  { id: "regular", label: "Regular",      short: "R",  color: "#6080a0" },
];

const UNITS = ["oz", "fl oz", "lb", "g", "kg", "ml", "L", "each", "count", "sq ft"];

// ── State ─────────────────────────────────────────────────────────────────────

let state = {
  view: "ref",
  items: [],
  ref: {},
  log: [],
  catFilter: "All",
  search: "",
  modal: null,
  toast: null,
  _editingItemId: null,
  _logItemSearch: "",
  _logItemId: "",
  _logDropdownOpen: false,
};

// ── API ───────────────────────────────────────────────────────────────────────

const api = {
  get:   (path)       => fetch(path).then(r => r.json()),
  post:  (path, body) => fetch(path, { method:"POST",  headers:{"Content-Type":"application/json"}, body:JSON.stringify(body) }).then(r => r.json()),
  patch: (path, body) => fetch(path, { method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body) }).then(r => r.json()),
  del:   (path)       => fetch(path, { method:"DELETE" }).then(r => r.json()),
};

async function loadAll() {
  const [items, ref, log] = await Promise.all([
    api.get("/api/items"),
    api.get("/api/reference"),
    api.get("/api/log"),
  ]);
  state.items = items;
  state.ref   = ref;
  state.log   = log;
  render();
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const fmt$    = (n)       => n != null && !isNaN(n) ? `$${Number(n).toFixed(2)}` : "—";
const fmtUnit = (n, unit) => n != null && !isNaN(n) ? `$${Number(n).toFixed(3)}/${unit}` : "—";
const pct     = (n)       => n != null ? `${n > 0 ? "+" : ""}${Number(n).toFixed(1)}%` : "—";
const monthLabel = (k)    => { const [y,m] = k.split("-"); return new Date(y, m-1).toLocaleDateString("en-US",{month:"short",year:"numeric"}); };

function unitPrice(price, qty, unit) {
  if (!price || !qty || !unit) return null;
  const conv = { "fl oz":1, oz:1, lb:16, g:0.03527, kg:35.27, ml:0.03381, L:33.81 };
  if (conv[unit] !== undefined) return price / (qty * conv[unit]);
  return price / qty;
}
function unitLabel(unit) {
  const norm = { "fl oz":"oz", oz:"oz", lb:"oz", g:"oz", kg:"oz", ml:"oz", L:"oz" };
  return norm[unit] || unit;
}

function bestStore(itemId) {
  const r = state.ref[itemId] || {};
  const ups = STORES.map(s => {
    const d = r[s.id];
    if (!d?.price) return null;
    const up = unitPrice(d.price, d.qty, d.unit);
    if (up == null) return null;
    return { storeId: s.id, up };
  }).filter(Boolean);
  if (ups.length < 2) return null;
  return ups.sort((a,b) => a.up - b.up)[0].storeId;
}

function categories() {
  return [...new Set(state.items.map(i => i.category))].sort();
}

function showToast(msg) {
  state.toast = msg;
  render();
  setTimeout(() => { state.toast = null; render(); }, 2200);
}

function setView(v)            { state.view = v; render(); }
function openModal(type, data) { state.modal = { type, data: data||{} }; render(); }
function closeModal()          { state.modal = null; render(); }

// ── Render ────────────────────────────────────────────────────────────────────

function render() {
  const app = document.getElementById("app");
  app.innerHTML = `
    ${renderHeader()}
    ${renderNav()}
    <div class="body">
      <div class="inner">
        ${renderView()}
      </div>
    </div>
    ${state.modal ? renderModal() : ""}
    ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}
  `;
  attachEvents();
}

function renderHeader() {
  return `
    <header>
      <div>
        <div class="logo">Market Watch</div>
        <div class="logo-sub">Your grocery price intelligence</div>
      </div>
      <div class="flex gap-8" style="align-items:center">
        ${STORES.map(s => `<div class="store-pill" style="background:${s.color}22;color:${s.color};border:1px solid ${s.color}44">${s.short}</div>`).join("")}
        <button class="btn-ghost btn-sm" onclick="exportData()">Export CSV</button>
      </div>
    </header>`;
}

function renderNav() {
  const tabs = [["ref","Reference"],["log","Log Price"],["dash","Dashboard"],["items","My Items"]];
  return `<nav>${tabs.map(([k,l]) => `<button class="nav-btn${state.view===k?" active":""}" onclick="setView('${k}')">${l}</button>`).join("")}</nav>`;
}

function renderView() {
  switch(state.view) {
    case "ref":   return renderRef();
    case "log":   return renderLog();
    case "dash":  return renderDash();
    case "items": return renderItems();
    default:      return "";
  }
}

// ── Reference View ────────────────────────────────────────────────────────────

function renderRef() {
  const cats = categories();
  const filtered = state.items.filter(item => {
    if (state.catFilter !== "All" && item.category !== state.catFilter) return false;
    if (state.search && !item.name.toLowerCase().includes(state.search.toLowerCase())) return false;
    return true;
  });
  const visibleCats = cats.filter(c => state.catFilter === "All" || c === state.catFilter);

  return `
    <div class="toolbar">
      <input class="flex-1" placeholder="Search items…" value="${state.search}" oninput="onRefSearch(this.value)" />
      <select style="flex:0 0 140px" onchange="state.catFilter=this.value;render()">
        <option${state.catFilter==="All"?" selected":""}>All</option>
        ${cats.map(c=>`<option${state.catFilter===c?" selected":""}>${c}</option>`).join("")}
      </select>
    </div>

    <div class="flex gap-12" style="margin-bottom:16px;flex-wrap:wrap">
      ${STORES.map(s=>`<div class="flex gap-8 text-xs" style="align-items:center;color:var(--text-dim)"><div style="width:10px;height:10px;border-radius:2px;background:${s.color}"></div>${s.label}</div>`).join("")}
      <div class="flex gap-8 text-xs" style="align-items:center;color:var(--text-dim)">
        <div style="width:10px;height:10px;border-radius:2px;background:var(--sale-bg);border:1px dashed var(--text-faint)"></div>Best sale seen
      </div>
    </div>

    ${visibleCats.map(cat => {
      const items = filtered.filter(i => i.category === cat);
      if (!items.length) return "";
      return `<div style="margin-bottom:24px">
        <div class="cat-label">${cat}</div>
        ${items.map(item => renderRefRow(item)).join("")}
      </div>`;
    }).join("")}

    ${filtered.length === 0 ? `<div class="empty">No items match your filter.</div>` : ""}
  `;
}

function renderRefRow(item) {
  const r = state.ref[item.id] || {};
  const best = bestStore(item.id);
  const hasAny = STORES.some(s => r[s.id]?.price);

  const storeCells = STORES.map(store => {
    const d = r[store.id];
    const saleD = r[`sale_${store.id}`];
    const up = d ? unitPrice(d.price, d.qty, d.unit) : null;
    const isBest = best === store.id;
    const borderColor = isBest ? store.color + "99" : "var(--border)";
    const bgColor = isBest ? store.color + "0d" : "#12140e";

    return `<div class="store-cell${isBest?" best":""}" style="border-color:${borderColor};background:${bgColor}">
      <div class="flex" style="justify-content:space-between;align-items:center;margin-bottom:8px">
        <div class="store-pill" style="background:${store.color}33;color:${store.color};border:none">${store.label}</div>
        ${isBest ? `<div class="best-badge" style="color:${store.color}">BEST</div>` : ""}
      </div>
      ${d?.price ? `
        <div class="bold" style="font-size:16px;color:var(--text)">${fmt$(d.price)}</div>
        <div class="text-xs text-faint">${d.qty && d.unit ? `${d.qty} ${d.unit}` : ""}</div>
        ${up != null ? `<div class="text-xs" style="color:var(--text-mid);margin-top:2px">${fmtUnit(up, unitLabel(d.unit))}</div>` : ""}
        ${d.note ? `<div class="text-xxs text-faint italic" style="margin-top:2px">${d.note}</div>` : ""}
        ${d.updated_at ? `<div class="text-xxs" style="color:var(--text-faint);margin-top:4px">${monthLabel(d.updated_at.slice(0,7))}</div>` : ""}
        ${saleD?.price ? `
          <div style="margin-top:6px;padding-top:6px;border-top:1px dashed #3a3830">
            <div class="text-xxs" style="color:var(--sale-text)">Best sale: ${fmt$(saleD.price)}</div>
            ${saleD.updated_at ? `<div class="text-xxs text-faint">${monthLabel(saleD.updated_at.slice(0,7))}</div>` : ""}
          </div>
        ` : ""}
        <button class="edit-btn" onclick="openModal('refEdit',{itemId:'${item.id}',storeId:'${store.id}',isSale:false})">edit</button>
      ` : `
        <button class="add-price-btn" onclick="openModal('refEdit',{itemId:'${item.id}',storeId:'${store.id}',isSale:false})">+ price</button>
      `}
    </div>`;
  }).join("");

  return `<div class="ref-card">
    <div class="flex" style="justify-content:space-between;align-items:center;margin-bottom:${hasAny?10:8}px">
      <div class="bold" style="color:var(--text);font-size:15px">${item.name}</div>
      <button class="btn-ghost btn-sm" onclick="openModal('logEntry',{itemId:'${item.id}'})">+ log</button>
    </div>
    ${hasAny ? `<div class="store-grid">${storeCells}</div>` : `
      <div class="flex gap-8" style="flex-wrap:wrap">
        ${STORES.map(s=>`<button class="store-pill" style="background:${s.color}33;color:${s.color};border:none;cursor:pointer" onclick="openModal('refEdit',{itemId:'${item.id}',storeId:'${s.id}',isSale:false})">+ ${s.label}</button>`).join("")}
      </div>
    `}
  </div>`;
}

// ── Log View ──────────────────────────────────────────────────────────────────

function renderLog() {
  return `
    <button class="btn-gold w-full" style="margin-bottom:20px" onclick="openModal('logEntry',{})">+ Log a price observation</button>

    ${state.log.length === 0 ? `<div class="empty">No price logs yet. Start logging what you see at the store.</div>` : `
      <div class="cat-label">Recent Entries</div>
      <div class="card">
        ${state.log.slice(0,100).map((entry, idx) => {
          const item  = state.items.find(i => i.id === entry.item_id);
          const store = STORES.find(s => s.id === entry.store_id);
          const up    = unitPrice(entry.price, entry.qty, entry.unit);
          return `<div class="row" style="border-bottom:${idx<Math.min(state.log.length,100)-1?"1px solid var(--border2)":"none"}">
            <div class="flex-1">
              <div class="flex gap-8" style="align-items:center">
                <span style="color:var(--text)">${item?.name || "Unknown"}</span>
                ${entry.is_sale ? `<span class="sale-badge">SALE</span>` : ""}
              </div>
              <div class="text-xs text-faint" style="margin-top:3px">
                ${store ? `<span style="color:${store.color}">${entry.store_name || store.label}</span>` : ""}
                ${entry.qty && entry.unit ? ` · ${entry.qty} ${entry.unit}` : ""}
                ${entry.note ? ` · ${entry.note}` : ""}
                · ${entry.logged_at ? entry.logged_at.slice(0,10) : ""}
              </div>
            </div>
            <div class="text-right">
              <div class="bold text-gold">${fmt$(entry.price)}</div>
              ${up != null ? `<div class="text-xs text-faint">${fmtUnit(up, unitLabel(entry.unit))}</div>` : ""}
            </div>
            <button class="btn-danger" onclick="deleteLog(${entry.id})">×</button>
          </div>`;
        }).join("")}
      </div>
    `}
  `;
}

// ── Dashboard ─────────────────────────────────────────────────────────────────

function renderDash() {
  const nonSale = state.log.filter(e => !e.is_sale);
  const months  = [...new Set(nonSale.map(e => e.month))].sort().reverse();

  if (months.length < 2) {
    return `<div class="empty">Log prices (non-sale) across at least 2 months to see your dashboard.</div>`;
  }

  const latest = months[0];
  const prev   = months[1];
  const oldest = months[months.length - 1];

  function calcChange(mA, mB) {
    const aE = nonSale.filter(e => e.month === mA);
    const bE = nonSale.filter(e => e.month === mB);
    const pairs = [];
    for (const b of bE) {
      const a = aE.find(e => e.item_id === b.item_id && e.store_id === b.store_id);
      if (!a?.price || !b?.price) continue;
      const item = state.items.find(i => i.id === b.item_id);
      pairs.push({ item, storeId: b.store_id, a: a.price, b: b.price, change: ((b.price - a.price) / a.price) * 100 });
    }
    return pairs;
  }

  const mom      = calcChange(prev, latest);
  const total    = calcChange(oldest, latest);
  const avgMoM   = mom.length   ? mom.reduce((s,r)=>s+r.change,0)/mom.length   : null;
  const avgTotal = total.length ? total.reduce((s,r)=>s+r.change,0)/total.length : null;

  return `
    <div class="stat-grid">
      <div class="stat-card">
        <div class="text-xxs text-dim" style="letter-spacing:2px;text-transform:uppercase">Month-over-month</div>
        <div class="stat-num ${avgMoM > 0 ? "text-up" : "text-down"}">${avgMoM != null ? pct(avgMoM) : "—"}</div>
        <div class="stat-sub">${monthLabel(prev)} → ${monthLabel(latest)}</div>
        <div class="stat-sub">${mom.length} items compared</div>
      </div>
      <div class="stat-card">
        <div class="text-xxs text-dim" style="letter-spacing:2px;text-transform:uppercase">Since ${monthLabel(oldest)}</div>
        <div class="stat-num ${avgTotal > 0 ? "text-up" : "text-down"}">${avgTotal != null ? pct(avgTotal) : "—"}</div>
        <div class="stat-sub">cumulative avg</div>
        <div class="stat-sub">${total.length} items compared</div>
      </div>
    </div>

    ${total.length > 0 ? `
      <div class="cat-label">Biggest movers (${monthLabel(oldest)} → ${monthLabel(latest)})</div>
      <div class="card">
        ${[...total].sort((a,b)=>Math.abs(b.change)-Math.abs(a.change)).slice(0,15).map((r,idx,arr) => {
          const store = STORES.find(s=>s.id===r.storeId);
          return `<div class="row" style="border-bottom:${idx<arr.length-1?"1px solid var(--border2)":"none"}">
            <div class="flex-1">
              <span style="color:var(--text)">${r.item?.name||"?"}</span>
              ${store ? `<span class="text-xs" style="color:${store.color};margin-left:8px">${store.short}</span>` : ""}
            </div>
            <div class="text-xs text-faint">${fmt$(r.a)} → ${fmt$(r.b)}</div>
            <div class="bold" style="min-width:55px;text-align:right;color:${r.change>3?"var(--up)":r.change<-1?"var(--down)":"var(--text-mid)"}">${pct(r.change)}</div>
          </div>`;
        }).join("")}
      </div>
    ` : ""}

    <div class="cat-label">Monthly history</div>
    <div class="card">
      ${months.slice(0,-1).map((m,idx) => {
        const older = months[idx+1];
        const pairs = calcChange(older, m);
        const avg   = pairs.length ? pairs.reduce((s,r)=>s+r.change,0)/pairs.length : null;
        return `<div class="row" style="border-bottom:${idx<months.length-2?"1px solid var(--border2)":"none"}">
          <div class="flex-1 text-dim">${monthLabel(older)} → ${monthLabel(m)}</div>
          <div class="text-xs text-faint">${pairs.length} items</div>
          <div class="bold" style="min-width:55px;text-align:right;color:${avg>2?"var(--up)":avg<-1?"var(--down)":"var(--text-mid)"}">${avg!=null?pct(avg):"—"}</div>
        </div>`;
      }).join("")}
    </div>
  `;
}

// ── Items View ────────────────────────────────────────────────────────────────

function renderItems() {
  const cats      = categories();
  const editingId = state._editingItemId || null;

  return `
    <div class="text-xs text-faint" style="margin-bottom:16px">
      Rename items freely — price history stays connected. Removing an item doesn't delete its history.
    </div>

    ${cats.map(cat => `
      <div style="margin-bottom:20px">
        <div class="cat-label">${cat}</div>
        <div class="card">
          ${state.items.filter(i => i.category === cat).map((item, idx, arr) => {
            const border    = idx < arr.length-1 ? "1px solid var(--border2)" : "none";
            const isEditing = editingId === item.id;

            if (isEditing) return `
              <div style="padding:12px 14px;border-bottom:${border};background:#16180c">
                <div class="flex gap-8" style="margin-bottom:8px;flex-wrap:wrap">
                  <div class="flex-1" style="min-width:160px">
                    <div class="field-label">Name</div>
                    <input id="ei-name-${item.id}" value="${item.name.replace(/"/g,'&quot;').replace(/'/g,'&#39;')}" />
                  </div>
                  <div style="flex:0 0 150px">
                    <div class="field-label">Category</div>
                    <select id="ei-cat-${item.id}" onchange="toggleNewCat('${item.id}')">
                      ${cats.map(c => `<option${c===item.category?" selected":""}>${c}</option>`).join("")}
                      <option value="__new">+ New category…</option>
                    </select>
                  </div>
                </div>
                <div id="ei-newcat-wrap-${item.id}" style="display:none;margin-bottom:8px">
                  <div class="field-label">New category name</div>
                  <input id="ei-newcat-${item.id}" placeholder="Category name" />
                </div>
                <div class="flex gap-8">
                  <button class="btn-gold btn-sm" onclick="saveItemEdit('${item.id}')">Save</button>
                  <button class="btn-ghost btn-sm" onclick="state._editingItemId=null;render()">Cancel</button>
                </div>
              </div>`;

            return `
              <div class="row" style="border-bottom:${border}">
                <div class="flex-1" style="color:var(--text)">${item.name}</div>
                <button class="btn-ghost btn-sm" onclick="state._editingItemId='${item.id}';render()">edit</button>
                <button class="btn-danger" onclick="deleteItem('${item.id}')">×</button>
              </div>`;
          }).join("")}
        </div>
      </div>
    `).join("")}

    <div class="cat-label">Add Item</div>
    <div class="card" style="padding:14px">
      <button class="btn-ghost w-full" onclick="openModal('addItem',{})">+ Add item</button>
    </div>
  `;
}

// ── Modals ────────────────────────────────────────────────────────────────────

function renderModal() {
  const { type, data } = state.modal;
  let content = "";
  if (type === "refEdit")        content = renderRefEditModal(data);
  if (type === "logEntry")       content = renderLogModal(data);
  if (type === "addItem")        content = renderAddItemModal(data);
  if (type === "addItemFromLog") content = renderAddItemFromLogModal(data);

  return `
    <div class="modal-overlay" onclick="closeModal()">
      <div class="modal-box" onclick="event.stopPropagation()">
        ${content}
      </div>
    </div>`;
}

function renderRefEditModal(data) {
  const { itemId, storeId, isSale } = data;
  const item  = state.items.find(i => i.id === itemId);
  const store = STORES.find(s => s.id === storeId);
  const key   = isSale ? `sale_${storeId}` : storeId;
  const ex    = state.ref[itemId]?.[key] || {};

  return `
    <div class="text-xs text-mid" style="margin-bottom:4px">${item?.name}</div>
    <div style="font-size:15px;margin-bottom:16px;color:var(--text)">
      <span style="color:${store?.color}">${store?.label}</span>${isSale?" <span class='sale-badge'>SALE</span>":""} reference price
    </div>
    <div class="flex col gap-8">
      <div>
        <div class="field-label">Package price ($)</div>
        <input type="number" step="0.01" id="rf-price" placeholder="0.00" value="${ex.price||""}" />
      </div>
      <div class="flex gap-8">
        <div class="flex-1">
          <div class="field-label">Package size</div>
          <input type="number" step="0.1" id="rf-qty" placeholder="e.g. 33.8" value="${ex.qty||""}" />
        </div>
        <div class="flex-1">
          <div class="field-label">Unit</div>
          <select id="rf-unit">${UNITS.map(u=>`<option${(ex.unit||"oz")===u?" selected":""}>${u}</option>`).join("")}</select>
        </div>
      </div>
      <div id="rf-preview" class="unit-preview" style="display:none"></div>
      <div>
        <div class="field-label">Note (brand, size description…)</div>
        <input id="rf-note" placeholder="e.g. Kirkland 2L, TJ's EVOO 500ml" value="${ex.note||""}" />
      </div>
      <div class="flex gap-8" style="margin-top:4px">
        <button class="btn-gold" onclick="saveRefPrice('${itemId}','${storeId}',${isSale})">Save reference</button>
        <button class="btn-ghost" onclick="closeModal()">Cancel</button>
      </div>
    </div>
  `;
}

function renderLogModal(data) {
  const { itemId } = data;
  // Pre-populate search if opened from a specific item
  if (itemId && !state._logItemId) {
    const item = state.items.find(i => i.id === itemId);
    if (item) { state._logItemId = itemId; state._logItemSearch = item.name; }
  }

  const searchVal    = state._logItemSearch || "";
  const selectedId   = state._logItemId || "";
  const selectedItem = state.items.find(i => i.id === selectedId);

  return `
    <div style="font-size:15px;margin-bottom:16px;color:var(--text)">Log a price</div>
    <div class="flex col gap-10">

      <div style="position:relative">
        <div class="field-label">Item</div>
        <input
          id="lg-item-search"
          placeholder="Type to search items…"
          value="${searchVal.replace(/"/g,'&quot;')}"
          autocomplete="off"
          oninput="onLogItemSearch(this.value)"
        />
        <div id="lg-item-selected" class="text-xs" style="color:var(--gold);margin-top:4px;display:${selectedItem?'block':'none'}">${selectedItem ? `✓ ${selectedItem.name}` : ''}</div>
        <div id="lg-item-dropdown" style="position:absolute;top:calc(100% + 2px);left:0;right:0;background:#1a1c10;border:1px solid var(--gold);border-radius:6px;z-index:50;max-height:200px;overflow-y:auto;display:none"></div>
      </div>

      <div>
        <div class="field-label">Store</div>
        <div class="flex gap-6">
          ${STORES.map((s,si)=>`
            <button onclick="selectStore('${s.id}')" id="store-btn-${s.id}"
              style="flex:1;padding:9px 4px;border-radius:6px;border:2px solid ${si===0?s.color:"var(--border)"};background:${si===0?s.color+"22":"#12140e"};color:${si===0?s.color:"var(--text-faint)"};font-size:13px;font-family:'DM Mono',monospace;cursor:pointer;transition:all 0.15s">
              ${s.label}
            </button>`).join("")}
        </div>
        <input id="lg-store-name" placeholder="Which store? (Safeway, QFC, Target…)" style="margin-top:8px;display:none" />
      </div>

      <div class="flex gap-8">
        <div class="flex-1">
          <div class="field-label">Price paid ($)</div>
          <input type="number" step="0.01" id="lg-price" placeholder="0.00" />
        </div>
      </div>
      <div class="flex gap-8">
        <div class="flex-1">
          <div class="field-label">Package size</div>
          <input type="number" step="0.1" id="lg-qty" placeholder="e.g. 33.8" />
        </div>
        <div class="flex-1">
          <div class="field-label">Unit</div>
          <select id="lg-unit">${UNITS.map(u=>`<option>${u}</option>`).join("")}</select>
        </div>
      </div>
      <div id="lg-preview" class="unit-preview" style="display:none"></div>
      <div>
        <div class="field-label">Note</div>
        <input id="lg-note" placeholder="Brand, size, anything useful" />
      </div>
      <label class="flex gap-8 text-mid" style="align-items:center">
        <input type="checkbox" id="lg-sale" /> This was a sale price
      </label>
      <label class="flex gap-8 text-mid" style="align-items:center">
        <input type="checkbox" id="lg-also-ref" /> Also update my reference price
      </label>
      <div class="flex gap-8" style="margin-top:4px">
        <button class="btn-gold" onclick="saveLogEntry()">Save</button>
        <button class="btn-ghost" onclick="closeModal()">Cancel</button>
      </div>
    </div>
  `;
}

function renderAddItemModal() {
  const cats = categories();
  return `
    <div style="font-size:15px;margin-bottom:16px;color:var(--text)">Add Item</div>
    <div class="flex col gap-10">
      <div>
        <div class="field-label">Name</div>
        <input id="ai-name" placeholder="Item name" />
      </div>
      <div>
        <div class="field-label">Category</div>
        <select id="ai-cat">
          ${cats.map(c=>`<option>${c}</option>`).join("")}
          <option value="__new">+ New category…</option>
        </select>
      </div>
      <div id="ai-newcat-wrap" style="display:none">
        <div class="field-label">New category name</div>
        <input id="ai-newcat" placeholder="Category" />
      </div>
      <div class="flex gap-8 mt-8">
        <button class="btn-gold" onclick="saveNewItem()">Add item</button>
        <button class="btn-ghost" onclick="closeModal()">Cancel</button>
      </div>
    </div>
  `;
}

function renderAddItemFromLogModal(data) {
  const { name } = data;
  const cats = categories();
  return `
    <div class="text-xs text-mid" style="margin-bottom:4px">New item</div>
    <div style="font-size:15px;margin-bottom:16px;color:var(--text)">Add &amp; select</div>
    <div class="flex col gap-10">
      <div>
        <div class="field-label">Name</div>
        <input id="afl-name" value="${name.replace(/"/g,'&quot;')}" />
      </div>
      <div>
        <div class="field-label">Category</div>
        <select id="afl-cat" onchange="document.getElementById('afl-newcat-wrap').style.display=this.value==='__new'?'block':'none'">
          ${cats.map(c => `<option>${c}</option>`).join("")}
          <option value="__new">+ New category…</option>
        </select>
      </div>
      <div id="afl-newcat-wrap" style="display:none">
        <div class="field-label">New category name</div>
        <input id="afl-newcat" placeholder="Category" />
      </div>
      <div class="flex gap-8 mt-8">
        <button class="btn-gold" onclick="saveItemFromLog()">Add &amp; select</button>
        <button class="btn-ghost" onclick="openModal('logEntry',{})">Back</button>
      </div>
    </div>
  `;
}

// ── Event attachment ──────────────────────────────────────────────────────────

let _selectedStore = "tjs";

function attachEvents() {
  // Restore focus to ref search input if it was active (survives partial re-render)
  const refSearch = document.querySelector(".toolbar input");
  if (refSearch && state.view === "ref" && document.activeElement !== refSearch) {
    const val = refSearch.value;
    refSearch.focus();
    refSearch.setSelectionRange(val.length, val.length);
  }

  ["rf-price","rf-qty","rf-unit"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", updateRefPreview);
  });
  ["lg-price","lg-qty","lg-unit"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", updateLogPreview);
  });
  const aiCat = document.getElementById("ai-cat");
  if (aiCat) aiCat.addEventListener("change", () => {
    const wrap = document.getElementById("ai-newcat-wrap");
    if (wrap) wrap.style.display = aiCat.value === "__new" ? "block" : "none";
  });
  if (_selectedStore === "regular") {
    const sn = document.getElementById("lg-store-name");
    if (sn) sn.style.display = "block";
  }
  // Item search: show dropdown on focus, close on blur (delay lets click register first)
  const lgSearch = document.getElementById("lg-item-search");
  if (lgSearch) {
    lgSearch.addEventListener("focus", () => {
      state._logDropdownOpen = true;
      updateLogDropdown();
    });
    lgSearch.addEventListener("blur", () => {
      setTimeout(() => {
        state._logDropdownOpen = false;
        updateLogDropdown();
      }, 200);
    });
  }
}

function updateRefPreview() {
  const price = parseFloat(document.getElementById("rf-price")?.value);
  const qty   = parseFloat(document.getElementById("rf-qty")?.value);
  const unit  = document.getElementById("rf-unit")?.value;
  const prev  = document.getElementById("rf-preview");
  if (!prev) return;
  const up = unitPrice(price, qty, unit);
  if (up != null) { prev.style.display = "block"; prev.textContent = `Unit price: ${fmtUnit(up, unitLabel(unit))}`; }
  else prev.style.display = "none";
}

function updateLogPreview() {
  const price = parseFloat(document.getElementById("lg-price")?.value);
  const qty   = parseFloat(document.getElementById("lg-qty")?.value);
  const unit  = document.getElementById("lg-unit")?.value;
  const prev  = document.getElementById("lg-preview");
  if (!prev) return;
  const up = unitPrice(price, qty, unit);
  if (up != null) { prev.style.display = "block"; prev.textContent = `Unit price: ${fmtUnit(up, unitLabel(unit))}`; }
  else prev.style.display = "none";
}

function selectStore(storeId) {
  _selectedStore = storeId;
  STORES.forEach(s => {
    const btn = document.getElementById(`store-btn-${s.id}`);
    if (!btn) return;
    const active = s.id === storeId;
    btn.style.borderColor = active ? s.color : "var(--border)";
    btn.style.background  = active ? s.color + "22" : "#12140e";
    btn.style.color       = active ? s.color : "var(--text-faint)";
  });
  const sn = document.getElementById("lg-store-name");
  if (sn) sn.style.display = storeId === "regular" ? "block" : "none";
}

function onRefSearch(val) {
  state.search = val;
  // Re-render only the content area, not header/nav (preserves input focus)
  const inner = document.querySelector(".inner");
  if (inner) inner.innerHTML = renderView();
  attachEvents();
}

function onLogItemSearch(val) {
  state._logItemSearch   = val;
  state._logDropdownOpen = true;
  // Clear selection if user edits the text away from selected item name
  if (state._logItemId) {
    const sel = state.items.find(i => i.id === state._logItemId);
    if (sel && sel.name !== val) {
      state._logItemId = "";
      const selDiv = document.getElementById("lg-item-selected");
      if (selDiv) { selDiv.textContent = ""; selDiv.style.display = "none"; }
    }
  }
  updateLogDropdown();
}

function selectLogItem(id, name) {
  state._logItemId       = id;
  state._logItemSearch   = name;
  state._logDropdownOpen = false;
  const input = document.getElementById("lg-item-search");
  if (input) input.value = name;
  const selDiv = document.getElementById("lg-item-selected");
  if (selDiv) { selDiv.textContent = `✓ ${name}`; selDiv.style.display = "block"; }
  updateLogDropdown();
}

function updateLogDropdown() {
  const container = document.getElementById("lg-item-dropdown");
  if (!container) return;
  const val = state._logItemSearch || "";
  const filtered = val.length > 0
    ? state.items.filter(i => i.name.toLowerCase().includes(val.toLowerCase())).slice(0, 8)
    : [];

  if (state._logDropdownOpen && val.length > 0) {
    const escapedVal = val.replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'&quot;');
    const rows = filtered.map(i => `
      <div onclick="selectLogItem('${i.id}','${i.name.replace(/\\/g,'\\\\').replace(/'/g,"\\'")}')"
        style="padding:10px 14px;cursor:pointer;color:var(--text);border-bottom:1px solid var(--border2)"
        onmouseover="this.style.background='#2a2c20'" onmouseout="this.style.background=''"
      >
        <span>${i.name}</span>
        <span class="text-xs text-faint" style="margin-left:8px">${i.category}</span>
      </div>
    `).join("");

    const addRow = `
      <div onclick="openAddItemFromLog('${escapedVal}')"
        style="padding:10px 14px;cursor:pointer;color:var(--gold);display:flex;align-items:center;gap:8px"
        onmouseover="this.style.background='#2a2c20'" onmouseout="this.style.background=''"
      >
        <span style="font-size:16px;line-height:1">+</span>
        <span>Add "<strong>${val}</strong>" as new item</span>
      </div>
    `;

    container.innerHTML = rows + addRow;
    container.style.display = "block";
  } else {
    container.style.display = "none";
  }
}

function toggleNewCat(itemId) {
  const sel  = document.getElementById(`ei-cat-${itemId}`);
  const wrap = document.getElementById(`ei-newcat-wrap-${itemId}`);
  if (sel && wrap) wrap.style.display = sel.value === "__new" ? "block" : "none";
}

// ── Actions ───────────────────────────────────────────────────────────────────

async function saveRefPrice(itemId, storeId, isSale) {
  const price = parseFloat(document.getElementById("rf-price")?.value);
  const qty   = parseFloat(document.getElementById("rf-qty")?.value);
  const unit  = document.getElementById("rf-unit")?.value;
  const note  = document.getElementById("rf-note")?.value || "";
  if (!price) return;
  await api.post("/api/reference", { item_id:itemId, store_id:storeId, is_sale:isSale, price, qty:isNaN(qty)?null:qty, unit, note });
  await loadAll();
  showToast("Reference price saved");
}

async function saveLogEntry() {
  const itemId    = state._logItemId;
  const price     = parseFloat(document.getElementById("lg-price")?.value);
  const qty       = parseFloat(document.getElementById("lg-qty")?.value);
  const unit      = document.getElementById("lg-unit")?.value;
  const note      = document.getElementById("lg-note")?.value || "";
  const isSale    = document.getElementById("lg-sale")?.checked || false;
  const alsoRef   = document.getElementById("lg-also-ref")?.checked || false;
  const storeName = document.getElementById("lg-store-name")?.value || "";
  if (!itemId || !price) { showToast("Select an item and enter a price"); return; }

  const body = { item_id:itemId, store_id:_selectedStore, store_name:storeName, price, qty:isNaN(qty)?null:qty, unit, is_sale:isSale, note };
  await api.post("/api/log", body);
  if (alsoRef) await api.post("/api/reference", { item_id:itemId, store_id:_selectedStore, is_sale:isSale, price, qty:isNaN(qty)?null:qty, unit, note, store_name:storeName });

  // Reset log form state
  state._logItemId = ""; state._logItemSearch = ""; state._logDropdownOpen = false;
  await loadAll();
  showToast("Price logged");
}

async function saveItemEdit(itemId) {
  const nameEl   = document.getElementById(`ei-name-${itemId}`);
  const catEl    = document.getElementById(`ei-cat-${itemId}`);
  const newCatEl = document.getElementById(`ei-newcat-${itemId}`);
  const name     = nameEl?.value.trim();
  let   cat      = catEl?.value;
  if (cat === "__new") cat = newCatEl?.value.trim();
  if (!name || !cat) return;
  await api.patch(`/api/items/${itemId}`, { name, category: cat });
  state._editingItemId = null;
  await loadAll();
  showToast("Item updated");
}

async function deleteItem(itemId) {
  if (!confirm("Remove this item from your basket? Price history is kept.")) return;
  await api.del(`/api/items/${itemId}`);
  await loadAll();
  showToast("Item removed");
}

async function deleteLog(logId) {
  await api.del(`/api/log/${logId}`);
  state.log = state.log.filter(e => e.id !== logId);
  render();
  showToast("Entry deleted");
}

function openAddItemFromLog(name) {
  state._logDropdownOpen = false;
  openModal('addItemFromLog', { name });
}

async function saveItemFromLog() {
  const name  = document.getElementById("afl-name")?.value.trim();
  const catEl = document.getElementById("afl-cat");
  let   cat   = catEl?.value;
  if (cat === "__new") cat = document.getElementById("afl-newcat")?.value.trim();
  if (!name || !cat) return;
  const result = await api.post("/api/items", { name, category: cat });
  // Add to local state immediately so log modal can find it
  state.items.push({ id: result.id, name, category: cat, active: 1 });
  // Pre-select the new item and return to log modal
  state._logItemId     = result.id;
  state._logItemSearch = name;
  state._logDropdownOpen = false;
  openModal('logEntry', {});
  showToast(`"${name}" added`);
}

async function saveNewItem() {
  const name  = document.getElementById("ai-name")?.value.trim();
  const catEl = document.getElementById("ai-cat");
  let   cat   = catEl?.value;
  if (cat === "__new") cat = document.getElementById("ai-newcat")?.value.trim();
  if (!name || !cat) return;
  await api.post("/api/items", { name, category: cat });
  await loadAll();
  showToast("Item added");
}

async function exportData() {
  const result = await api.get("/api/export");
  showToast(result.message || "Exported!");
}

// ── Boot ──────────────────────────────────────────────────────────────────────

loadAll();
