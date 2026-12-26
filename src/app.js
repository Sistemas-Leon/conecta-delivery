const app = document.querySelector("#app");
const toastNode = document.querySelector("#toast");
const CONFIG_KEY = "conecta-delivery-supabase";
const SESSION_KEY = "conecta-delivery-session";

const statuses = {
  open: { label: "Disponible", className: "status-open" },
  accepted: { label: "En camino", className: "status-active" },
  picked_up: { label: "Retirado", className: "status-active" },
  delivered: { label: "Entregado", className: "status-done" },
  cancelled: { label: "Cancelado", className: "status-muted" },
};

let config = readConfig();
let session = readSession();
let profile = null;
let deliveries = [];
let selectedView = "market";
let busy = false;
let toastTimeout;

function readConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) || "{}");
    return {
      url: (saved.url || window.APP_CONFIG?.supabaseUrl || "").trim().replace(/\/+$/, ""),
      key: (saved.key || window.APP_CONFIG?.supabaseAnonKey || "").trim(),
    };
  } catch {
    return { url: "", key: "" };
  }
}

function readSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

function persistSession(nextSession) {
  session = nextSession;
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function showToast(message, isError = false) {
  toastNode.textContent = message;
  toastNode.className = `toast visible${isError ? " toast-error" : ""}`;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toastNode.classList.remove("visible"), 3600);
}

function supabaseReady() {
  return Boolean(config.url && config.key);
}

function setupView(message = "") {
  app.innerHTML = `
    <main class="setup-page">
      <section class="setup-card">
        <a class="brand" href="./" aria-label="Conecta inicio">
          <span class="brand-mark">c</span><span>conecta<span class="brand-dot">.</span></span>
        </a>
        <p class="eyebrow">UN PUNTO DE ENCUENTRO LOCAL</p>
        <h1>Tu comunidad,<br /><span>en movimiento.</span></h1>
        <p class="muted">Conecta locales que necesitan entregar con repartidores disponibles en su ciudad.</p>
        ${message ? `<p class="inline-message">${escapeHtml(message)}</p>` : ""}
        <form id="config-form" class="form-stack">
          <label>URL del proyecto Supabase
            <input name="url" type="url" placeholder="https://tu-proyecto.supabase.co" value="${escapeHtml(config.url)}" required />
          </label>
          <label>Clave pública (anon / publishable)
            <input name="key" type="password" autocomplete="off" placeholder="sb_publishable_..." value="${escapeHtml(config.key)}" required />
          </label>
          <button class="button button-primary" type="submit">Conectar Supabase <span aria-hidden="true">→</span></button>
        </form>
        <p class="setup-footnote">Todavía no tienes un proyecto? <a href="https://supabase.com/" target="_blank" rel="noreferrer">Crea uno gratis en Supabase</a> y sigue las instrucciones del README.</p>
      </section>
      <aside class="setup-aside">
        <div class="orbit orbit-one"></div><div class="orbit orbit-two"></div>
        <div class="aside-copy"><span class="aside-number">01 / 03</span><h2>Más entregas.<br />Menos vueltas.</h2><p>Pedidos claros, repartidores locales y cada entrega en buenas manos.</p></div>
        <div class="aside-stamp"><span>HECHO PARA</span><strong>EL BARRIO</strong></div>
      </aside>
    </main>`;
  document.querySelector("#config-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const url = String(values.get("url") || "").trim().replace(/\/+$/, "");
    const key = String(values.get("key") || "").trim();
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) {
      showToast("Ingresa la URL de tu proyecto Supabase.", true);
      return;
    }
    config = { url, key };
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    render();
  });
}

function authView(mode = "signup", message = "") {
  const signup = mode === "signup";
  app.innerHTML = `
    <main class="auth-page">
      <section class="auth-intro">
        <a class="brand" href="./"><span class="brand-mark">c</span><span>conecta<span class="brand-dot">.</span></span></a>
        <p class="eyebrow">DEL BARRIO, PARA EL BARRIO</p>
        <h1>El siguiente pedido<br />está <span>más cerca.</span></h1>
        <p class="auth-lead">La forma sencilla de conectar comercios locales con repartidores de confianza.</p>
        <div class="intro-points">
          <p><span>01</span> Publica o encuentra entregas cerca</p>
          <p><span>02</span> Coordina desde un solo lugar</p>
          <p><span>03</span> Haz crecer el comercio local</p>
        </div>
      </section>
      <section class="auth-panel">
        <div class="auth-card">
          <p class="eyebrow">${signup ? "EMPIEZA EN UN MINUTO" : "QUÉ BUENO VERTE DE NUEVO"}</p>
          <h2>${signup ? "Crea tu cuenta" : "Inicia sesión"}</h2>
          <p class="muted">${signup ? "Cuéntanos qué te trae por aquí." : "Ingresa tus datos para continuar."}</p>
          ${message ? `<p class="inline-message">${escapeHtml(message)}</p>` : ""}
          <form id="auth-form" class="form-stack">
            ${signup ? `
              <label>Me registro como
                <select name="role" required>
                  <option value="store">Local / comercio</option>
                  <option value="courier">Repartidor/a</option>
                </select>
              </label>
              <label>Tu nombre<input name="displayName" autocomplete="name" maxlength="80" required placeholder="Ej. Alex García" /></label>
              <label>Nombre del local
                <input name="organizationName" maxlength="100" placeholder="Ej. Café del Centro" />
                <small class="field-hint">Solo para locales.</small>
              </label>
              <label>Ciudad<input name="city" maxlength="80" required placeholder="Ej. Mendoza" /></label>
            ` : ""}
            <label>Correo electrónico<input name="email" type="email" autocomplete="email" required placeholder="nombre@correo.com" /></label>
            <label>Contraseña<input name="password" type="password" autocomplete="${signup ? "new-password" : "current-password"}" minlength="8" required placeholder="Mínimo 8 caracteres" /></label>
            <button class="button button-primary" type="submit" ${busy ? "disabled" : ""}>${signup ? "Crear cuenta" : "Entrar"} <span aria-hidden="true">→</span></button>
          </form>
          <p class="auth-switch">${signup ? "¿Ya tienes cuenta?" : "¿Primera vez por aquí?"}
            <button class="text-button" data-auth-mode="${signup ? "login" : "signup"}">${signup ? "Inicia sesión" : "Crear cuenta"}</button>
          </p>
          <button class="setup-link" data-action="configure">Cambiar configuración de Supabase</button>
        </div>
      </section>
    </main>`;

  document.querySelector("#auth-form").addEventListener("submit", handleAuth);
  document.querySelector("[data-auth-mode]").addEventListener("click", (event) => authView(event.currentTarget.dataset.authMode));
  document.querySelector('[data-action="configure"]').addEventListener("click", () => setupView());
    const roleSelect = document.querySelector('[name="role"]');
    const organizationLabel = document.querySelector('[name="organizationName"]')?.closest("label");
    const updateOrganizationField = (role) => {
    const organization = document.querySelector('[name="organizationName"]');
      if (!organization) return;
      organization.required = role === "store";
      organizationLabel.hidden = role !== "store";
    };
    roleSelect?.addEventListener("change", (event) => updateOrganizationField(event.target.value));
    if (roleSelect) updateOrganizationField(roleSelect.value);
}

async function handleAuth(event) {
  event.preventDefault();
  if (busy) return;
  const form = event.currentTarget;
  const values = new FormData(form);
  const signup = Boolean(form.elements.role);
  const email = String(values.get("email")).trim().toLowerCase();
  const password = String(values.get("password"));
  busy = true;
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  button.textContent = signup ? "Creando cuenta..." : "Ingresando...";
  try {
    const result = signup
      ? await authRequest("/auth/v1/signup", {
          email,
          password,
          data: {
            role: values.get("role"),
            display_name: String(values.get("displayName")).trim(),
            organization_name: String(values.get("organizationName") || "").trim(),
            city: String(values.get("city")).trim(),
          },
        })
      : await authRequest("/auth/v1/token?grant_type=password", { email, password });

    if (result.access_token) {
      persistSession({
        access_token: result.access_token,
        refresh_token: result.refresh_token,
        expires_at: Date.now() + (result.expires_in || 3600) * 1000,
      });
      await render();
    } else if (signup) {
      authView("login", "Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.");
    } else {
      throw new Error("No se recibió una sesión. Verifica el correo y la contraseña.");
    }
  } catch (error) {
    showToast(error.message, true);
    button.disabled = false;
    button.innerHTML = `${signup ? "Crear cuenta" : "Entrar"} <span aria-hidden="true">→</span>`;
  } finally {
    busy = false;
  }
}

async function authRequest(path, body) {
  const response = await fetch(`${config.url}${path}`, {
    method: "POST",
    headers: { apikey: config.key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.msg || payload.message || payload.error_description || payload.error || "No se pudo completar la solicitud.");
  return payload;
}

async function refreshSession() {
  if (!session?.refresh_token) return false;
  const response = await fetch(`${config.url}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: config.key, "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    persistSession(null);
    return false;
  }
  persistSession({
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    expires_at: Date.now() + (payload.expires_in || 3600) * 1000,
  });
  return true;
}

async function api(path, options = {}, retry = true) {
  if (session && session.expires_at < Date.now() + 30_000) await refreshSession();
  const headers = new Headers(options.headers || {});
  headers.set("apikey", config.key);
  headers.set("Authorization", session?.access_token ? `Bearer ${session.access_token}` : `Bearer ${config.key}`);
  if (options.body) headers.set("Content-Type", "application/json");
  const response = await fetch(`${config.url}${path}`, { ...options, headers });
  if (response.status === 401 && retry && session && await refreshSession()) return api(path, options, false);
  const payload = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) persistSession(null);
    throw new Error(payload?.message || payload?.msg || payload?.error_description || payload?.error || "No se pudo completar la operación.");
  }
  return payload;
}

async function loadDashboard() {
  const profiles = await api("/rest/v1/profiles?select=id,role,display_name,organization_name,city&id=eq." + encodeURIComponent(await currentUserId()));
  profile = profiles[0] || null;
  if (!profile) {
    persistSession(null);
    throw new Error("No encontramos tu perfil. Ejecuta el esquema SQL de Supabase y vuelve a registrarte.");
  }
  const selection = "id,store_id,courier_id,title,pickup_address,dropoff_address,notes,offered_amount,city,status,created_at,store:profiles!deliveries_store_id_fkey(organization_name,display_name)";
  const filters = profile.role === "store"
    ? `store_id=eq.${encodeURIComponent(profile.id)}`
    : "or=(status.eq.open,courier_id.eq." + encodeURIComponent(profile.id) + ")";
  deliveries = await api(`/rest/v1/deliveries?select=${encodeURIComponent(selection)}&${filters}&order=created_at.desc`);
}

async function currentUserId() {
  const user = await api("/auth/v1/user");
  return user.id;
}

function statusBadge(status) {
  const item = statuses[status] || statuses.open;
  return `<span class="status-badge ${item.className}"><span class="status-dot"></span>${item.label}</span>`;
}

function formatDate(date) {
  return new Intl.DateTimeFormat("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(date));
}

function formatMoney(value) {
  return `$ ${new Intl.NumberFormat("es", { maximumFractionDigits: 0 }).format(Number(value) || 0)}`;
}

function deliveryCard(delivery) {
  const activeForCourier = profile.role === "courier" && delivery.courier_id === profile.id;
  const status = delivery.status;
  let action = "";
  if (profile.role === "courier" && status === "open") {
    action = `<button class="button button-small button-dark" data-action="accept" data-id="${escapeHtml(delivery.id)}">Tomar pedido <span aria-hidden="true">→</span></button>`;
  } else if (activeForCourier && status === "accepted") {
    action = `<button class="button button-small button-dark" data-action="picked_up" data-id="${escapeHtml(delivery.id)}">Marcar como retirado</button>`;
  } else if (activeForCourier && status === "picked_up") {
    action = `<button class="button button-small button-dark" data-action="delivered" data-id="${escapeHtml(delivery.id)}">Marcar como entregado</button>`;
  } else if (profile.role === "store" && status === "open") {
    action = `<button class="button button-small button-light" data-action="cancel" data-id="${escapeHtml(delivery.id)}">Cancelar pedido</button>`;
  }
  const storeName = delivery.store?.organization_name || delivery.store?.display_name || "Local";
  return `
    <article class="delivery-card">
      <div class="delivery-top"><div><span class="delivery-city">${escapeHtml(delivery.city)}</span><span class="delivery-date">${escapeHtml(formatDate(delivery.created_at))}</span></div>${statusBadge(status)}</div>
      <h3>${escapeHtml(delivery.title)}</h3>
      <p class="delivery-store">${profile.role === "courier" ? `Pedido de ${escapeHtml(storeName)}` : "Tu publicación"}</p>
      <div class="route">
        <div class="route-line"><span class="route-dot route-start"></span><div><small>RETIRO</small><p>${escapeHtml(delivery.pickup_address)}</p></div></div>
        <div class="route-line"><span class="route-dot route-end"></span><div><small>ENTREGA</small><p>${escapeHtml(delivery.dropoff_address)}</p></div></div>
      </div>
      ${delivery.notes ? `<p class="delivery-notes">${escapeHtml(delivery.notes)}</p>` : ""}
      <footer class="delivery-footer"><div><small>OFRECIDO</small><strong>${escapeHtml(formatMoney(delivery.offered_amount))}</strong></div>${action}</footer>
    </article>`;
}

function dashboardView() {
  const openCount = deliveries.filter((item) => item.status === "open").length;
  const activeCount = deliveries.filter((item) => ["accepted", "picked_up"].includes(item.status)).length;
  const showOrders = selectedView !== "market";
  const visible = profile.role === "store"
    ? deliveries
    : deliveries.filter((item) => showOrders ? item.status !== "open" : item.status === "open");
  const isStore = profile.role === "store";
  const greeting = profile.display_name.split(/\s+/)[0] || "Hola";
  app.innerHTML = `
    <div class="dashboard">
      <header class="topbar">
        <a class="brand" href="./"><span class="brand-mark">c</span><span>conecta<span class="brand-dot">.</span></span></a>
        <nav class="top-nav" aria-label="Navegación principal">
          <button class="nav-link ${!showOrders ? "nav-active" : ""}" data-view="market">${isStore ? "Publicar pedido" : "Pedidos disponibles"}${!isStore && openCount ? `<span class="nav-count">${openCount}</span>` : ""}</button>
          <button class="nav-link ${showOrders ? "nav-active" : ""}" data-view="orders">${isStore ? "Mis pedidos" : "Mis entregas"}${activeCount ? `<span class="nav-count nav-count-muted">${activeCount}</span>` : ""}</button>
        </nav>
        <div class="account-menu"><div class="avatar">${escapeHtml(greeting.slice(0, 1).toUpperCase())}</div><div class="account-copy"><strong>${escapeHtml(profile.display_name)}</strong><span>${isStore ? "Local" : "Repartidor/a"} · ${escapeHtml(profile.city)}</span></div><button class="logout-button" data-action="logout" title="Cerrar sesión" aria-label="Cerrar sesión">↗</button></div>
      </header>
      <main class="dashboard-main">
        <section class="welcome-row"><div><p class="eyebrow">${isStore ? "PANEL DEL LOCAL" : "PANEL DE REPARTIDOR"}</p><h1>Hola, ${escapeHtml(greeting)}<span class="welcome-period">.</span></h1><p class="muted">${isStore ? "Publica una entrega y conecta con alguien de tu zona." : "Encuentra pedidos cerca y pon el barrio en movimiento."}</p></div><div class="online-pill"><span></span> Conectado</div></section>
        ${isStore && !showOrders ? `
          <section class="workspace store-workspace">
            <div class="section-heading"><div><span class="step-label">NUEVO PEDIDO <span>01</span></span><h2>¿Qué necesitas entregar?</h2></div><span class="form-caption">Tarda menos de 1 minuto</span></div>
            <form id="delivery-form" class="delivery-form">
              <label class="wide-field">Nombre del pedido<input name="title" maxlength="100" required placeholder="Ej. Pedido de mostrador #24" /></label>
              <label>Punto de retiro<input name="pickup" maxlength="200" required placeholder="Calle y número, barrio" /></label>
              <label>Dirección de entrega<input name="dropoff" maxlength="200" required placeholder="Calle y número, barrio" /></label>
              <label>Monto ofrecido<input name="amount" type="number" min="0" max="10000000" step="100" required placeholder="Ej. 2500" /><small class="field-hint">Indica el monto en moneda local</small></label>
              <label class="wide-field">Notas para el repartidor <span class="optional">(opcional)</span><textarea name="notes" maxlength="500" rows="2" placeholder="Referencias, instrucciones especiales..."></textarea></label>
              <div class="form-bottom"><p><span class="secure-icon">✓</span> Tu pedido solo es visible para repartidores registrados.</p><button class="button button-primary" type="submit">Publicar pedido <span aria-hidden="true">→</span></button></div>
            </form>
          </section>
        ` : ""}
        <section class="orders-section">
          <div class="section-heading orders-heading"><div><span class="step-label">${showOrders ? "TU ACTIVIDAD" : isStore ? "ENCUENTRA UN REPARTIDOR" : "CERCA DE TI"}</span><h2>${showOrders ? (isStore ? "Mis pedidos" : "Mis entregas") : (isStore ? "Así va tu operación" : "Pedidos disponibles")}</h2></div>
            <span class="result-count">${visible.length} ${visible.length === 1 ? "pedido" : "pedidos"}</span>
          </div>
          ${visible.length ? `<div class="delivery-grid">${visible.map(deliveryCard).join("")}</div>` : `<div class="empty-state"><div class="empty-icon">${showOrders ? "◎" : "↗"}</div><h3>${emptyTitle(showOrders, isStore)}</h3><p>${emptyCopy(showOrders, isStore)}</p>${showOrders ? `<button class="text-button" data-view="market">${isStore ? "Publicar otro pedido" : "Ver pedidos disponibles"} →</button>` : ""}</div>`}
        </section>
        <footer class="dashboard-footer"><span>Hecho para mover el comercio local.</span><span>Conecta <b>·</b> ${escapeHtml(profile.city)}</span></footer>
      </main>
    </div>`;
  document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => {
    selectedView = button.dataset.view;
    render();
  }));
  document.querySelector('[data-action="logout"]').addEventListener("click", logout);
  document.querySelector("#delivery-form")?.addEventListener("submit", createDelivery);
  document.querySelectorAll("[data-action]").forEach((button) => {
    if (button.dataset.action !== "logout") button.addEventListener("click", () => updateDelivery(button.dataset.id, button.dataset.action, button));
  });
}

function emptyTitle(showOrders, isStore) {
  if (showOrders) return isStore ? "Aún no hay pedidos en curso" : "Todavía no aceptaste entregas";
  return isStore ? "Todo tranquilo por aquí" : "No hay pedidos nuevos por ahora";
}

function emptyCopy(showOrders, isStore) {
  if (showOrders) return isStore ? "Cuando publiques un pedido, su estado aparecerá aquí." : "Cuando tomes un pedido, podrás seguirlo desde aquí.";
  return isStore ? "Publica un pedido para encontrar un repartidor de tu zona." : "Vuelve a revisar en un rato. Los nuevos pedidos aparecerán aquí.";
}

async function createDelivery(event) {
  event.preventDefault();
  const button = event.currentTarget.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const values = new FormData(event.currentTarget);
    await api("/rest/v1/deliveries", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        title: String(values.get("title")).trim(),
        pickup_address: String(values.get("pickup")).trim(),
        dropoff_address: String(values.get("dropoff")).trim(),
        offered_amount: Number(values.get("amount")),
        notes: String(values.get("notes") || "").trim() || null,
        city: profile.city,
      }),
    });
    selectedView = "orders";
    await render();
    showToast("Pedido publicado. Ya pueden aceptarlo los repartidores.");
  } catch (error) {
    showToast(error.message, true);
    button.disabled = false;
  }
}

async function updateDelivery(id, action, button) {
  button.disabled = true;
  const operations = {
    accept: ["accept_delivery", "Pedido asignado. ¡Gracias por sumarte!"],
    picked_up: ["set_delivery_status", "Pedido marcado como retirado."],
    delivered: ["set_delivery_status", "Entrega completada. ¡Buen trabajo!"],
    cancel: ["set_delivery_status", "Pedido cancelado."],
  };
  const [rpc, successMessage] = operations[action] || [];
  const body = action === "accept" ? { p_delivery_id: id } : {
    p_delivery_id: id,
    p_status: action === "cancel" ? "cancelled" : action,
  };
  try {
    await api(`/rest/v1/rpc/${rpc}`, { method: "POST", body: JSON.stringify(body) });
    await render();
    showToast(successMessage);
  } catch (error) {
    showToast(error.message, true);
    button.disabled = false;
  }
}

async function logout() {
  try {
    if (session?.access_token) await api("/auth/v1/logout", { method: "POST" });
  } catch (error) {
    console.error("No se pudo cerrar la sesión en Supabase:", error);
  }
  persistSession(null);
  profile = null;
  deliveries = [];
  authView("login");
}

async function render() {
  if (!supabaseReady()) {
    setupView();
    return;
  }
  if (!session?.access_token) {
    authView("signup");
    return;
  }
  app.innerHTML = `<div class="loading-screen"><span class="brand-mark">c</span><p>Cargando tus pedidos...</p></div>`;
  try {
    await loadDashboard();
    dashboardView();
  } catch (error) {
    console.error("No se pudo cargar Conecta:", error);
    if (!session) authView("login", "Tu sesión venció. Inicia sesión de nuevo.");
    else {
      app.innerHTML = `<main class="error-page"><span class="brand-mark">c</span><p class="eyebrow">NO PUDIMOS CARGAR TU ESPACIO</p><h1>Algo no salió bien.</h1><p>${escapeHtml(error.message || "Revisa tu conexión y vuelve a intentarlo.")}</p><button class="button button-primary" data-action="retry">Intentar de nuevo <span aria-hidden="true">→</span></button><button class="setup-link" data-action="logout">Cerrar sesión</button></main>`;
      document.querySelector('[data-action="retry"]').addEventListener("click", render);
      document.querySelector('[data-action="logout"]').addEventListener("click", logout);
    }
  }
}

render();
