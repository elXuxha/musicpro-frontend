import { useEffect, useState } from "react";

const API_BASE = "http://127.0.0.1:8000/api/v0";

const EMPTY_FORM = {
  name: "",
  sku: "",
  category: "",
  brand: "",
  price: "",
  stock: 0,
  description: "",
  is_active: true,
};

export default function App() {
  const [user, setUser] = useState(null);
  const [credentials, setCredentials] = useState({ username: "", password: "" });

  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({ count: 0, next: null, previous: null });
  const [categories, setCategories] = useState([]);

  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [searchId, setSearchId] = useState("");
  const [foundProduct, setFoundProduct] = useState(null);

  const [alert, setAlert] = useState(null); // { type: 'success' | 'danger' | 'warning', text }
  const [loading, setLoading] = useState(false);

  const showAlert = (type, text) => setAlert({ type, text });

  const clearSession = (msg) => {
    localStorage.removeItem("access");
    localStorage.removeItem("refresh");
    setUser(null);
    setProducts([]);
    if (msg) showAlert("warning", msg);
  };

  // Intenta renovar el access token usando el refresh token
  const refreshAccessToken = async () => {
    const refresh = localStorage.getItem("refresh");
    if (!refresh) return null;
    try {
      const res = await fetch(`${API_BASE}/auth/refresh/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      localStorage.setItem("access", data.access);
      return data.access;
    } catch {
      return null;
    }
  };

  // Cliente centralizado con JWT, refresh automático y manejo de errores HTTP
  const apiFetch = async (urlOrEndpoint, options = {}, isRetry = false) => {
    const url = urlOrEndpoint.startsWith("http")
      ? urlOrEndpoint
      : `${API_BASE}${urlOrEndpoint}`;
    const isLogin = url.includes("/auth/login/");
    const token = localStorage.getItem("access");

    const headers = {
      "Content-Type": "application/json",
      ...(token && !isLogin ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    };

    let res;
    try {
      res = await fetch(url, { ...options, headers });
    } catch {
      throw new Error("Error interno del servidor o sin conexión. Intenta más tarde.");
    }

    // Si expira el token (401), intenta refrescar una vez
    if (res.status === 401 && !isLogin && !isRetry) {
      const newToken = await refreshAccessToken();
      if (newToken) return apiFetch(urlOrEndpoint, options, true);
      clearSession("Tu sesión expiró o el token es inválido. Inicia sesión nuevamente.");
      throw new Error("Tu sesión expiró o el token es inválido. Inicia sesión nuevamente.");
    }

    if (res.status === 204) return null;

    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      if (res.status === 400 && data) {
        const details = Object.entries(data)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
          .join(" | ");
        throw new Error(`Datos inválidos (400): ${details}`);
      }
      if (res.status === 401) {
        throw new Error(
          isLogin
            ? "Credenciales incorrectas (401)."
            : "Tu sesión expiró o el token es inválido (401)."
        );
      }
      if (res.status === 403) {
        throw new Error("Acceso denegado (403): tu usuario no tiene permisos para esta acción.");
      }
      if (res.status === 404) {
        throw new Error("El producto solicitado no existe (404).");
      }
      throw new Error("Error interno del servidor (500). Intenta más tarde.");
    }

    return data;
  };

  const loadProducts = async (url = "/productos/") => {
    const data = await apiFetch(url);
    if (Array.isArray(data)) {
      setProducts(data);
      setPagination({ count: data.length, next: null, previous: null });
    } else {
      setProducts(data.results || []);
      setPagination({ count: data.count || 0, next: data.next, previous: data.previous });
    }
  };

  const loadInitialData = async () => {
    setLoading(true);
    try {
      const me = await apiFetch("/auth/me/");
      setUser(me);
      const cats = await apiFetch("/categorias/");
      setCategories(Array.isArray(cats) ? cats : cats.results || []);
      await loadProducts("/productos/");
    } catch (err) {
      showAlert("danger", err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (localStorage.getItem("access")) {
      loadInitialData();
    }
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setAlert(null);
    setLoading(true);
    try {
      const tokens = await apiFetch("/auth/login/", {
        method: "POST",
        body: JSON.stringify(credentials),
      });
      localStorage.setItem("access", tokens.access);
      localStorage.setItem("refresh", tokens.refresh);
      setCredentials({ username: "", password: "" });
      await loadInitialData();
      showAlert("success", "Sesión iniciada correctamente.");
    } catch (err) {
      showAlert("danger", err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSearchById = async (e) => {
    e.preventDefault();
    if (!searchId.trim()) return;
    setAlert(null);
    setFoundProduct(null);
    try {
      const item = await apiFetch(`/productos/${searchId.trim()}/`);
      setFoundProduct(item);
    } catch (err) {
      showAlert("danger", err.message);
    }
  };

  const handleSubmitProduct = async (e) => {
    e.preventDefault();
    setAlert(null);
    const payload = {
    ...form,
    category: form.category ? Number(form.category) : null,
    brand: form.brand !== "" && form.brand !== null ? Number(form.brand) : null,
    price: form.price === "" ? 0 : Number(form.price),
    stock: Number(form.stock),
  };

    try {
      if (editingId) {
        await apiFetch(`/productos/${editingId}/`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        showAlert("success", `Producto #${editingId} actualizado (PUT).`);
      } else {
        await apiFetch("/productos/", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showAlert("success", "Producto creado correctamente (POST).");
      }
      setForm(EMPTY_FORM);
      setEditingId(null);
      await loadProducts("/productos/");
    } catch (err) {
      showAlert("danger", err.message);
    }
  };

  const handleEditClick = (item) => {
    setEditingId(item.id);
    setForm({
      name: item.name || "",
      sku: item.sku || "",
      category: item.category || "",
      brand: item.brand || "",
      price: item.price ?? "",
      stock: item.stock ?? 0,
      description: item.description || "",
      is_active: item.is_active ?? true,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handlePatchStock = async (item) => {
    setAlert(null);
    try {
      await apiFetch(`/productos/${item.id}/`, {
        method: "PATCH",
        body: JSON.stringify({ stock: Number(item.stock) + 1 }),
      });
      showAlert("success", `Stock de "${item.name}" aumentado a ${Number(item.stock) + 1} (PATCH).`);
      await loadProducts("/productos/");
    } catch (err) {
      showAlert("danger", err.message);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`¿Eliminar "${item.name}" (ID ${item.id})?`)) return;
    setAlert(null);
    try {
      await apiFetch(`/productos/${item.id}/`, { method: "DELETE" });
      showAlert("success", `Producto #${item.id} eliminado (DELETE).`);
      await loadProducts("/productos/");
    } catch (err) {
      showAlert("danger", err.message);
    }
  };

  if (!user) {
    return (
      <div className="container py-5" style={{ maxWidth: 420 }}>
        <div className="card shadow-sm">
          <div className="card-body p-4">
            <h4 className="mb-3">Music Pro - Acceso Sucursal</h4>
            {alert && <div className={`alert alert-${alert.type}`}>{alert.text}</div>}
            <form onSubmit={handleLogin}>
              <div className="mb-3">
                <label className="form-label">Usuario</label>
                <input
                  className="form-control"
                  value={credentials.username}
                  onChange={(e) => setCredentials({ ...credentials, username: e.target.value })}
                  required
                />
              </div>
              <div className="mb-3">
                <label className="form-label">Contraseña</label>
                <input
                  type="password"
                  className="form-control"
                  value={credentials.password}
                  onChange={(e) => setCredentials({ ...credentials, password: e.target.value })}
                  required
                />
              </div>
              <button className="btn btn-primary w-100" disabled={loading}>
                {loading ? "Ingresando..." : "Iniciar sesión"}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container py-4">
      <div className="d-flex justify-content-between align-items-center bg-dark text-white p-3 rounded mb-4">
        <div>
          <h5 className="mb-0">Music Pro — Gestión de Productos (Sucursal)</h5>
          <small className="text-light">
            Usuario: <strong>{user.username}</strong> | Rol: {user.user_type || (user.is_staff ? "Staff" : "Cliente")}
          </small>
        </div>
        <button className="btn btn-outline-light btn-sm" onClick={() => clearSession("Sesión cerrada.")}>
          Cerrar sesión
        </button>
      </div>

      {alert && (
        <div className={`alert alert-${alert.type} d-flex justify-content-between`}>
          <span>{alert.text}</span>
          <button className="btn-close" onClick={() => setAlert(null)} />
        </div>
      )}

      {/* Buscador por ID (GET /productos/<id>/ y prueba de 404) */}
      <div className="card mb-4">
        <div className="card-body">
          <form className="row g-2 align-items-center" onSubmit={handleSearchById}>
            <div className="col-auto">
              <label className="col-form-label fw-semibold">Consultar por ID:</label>
            </div>
            <div className="col-auto">
              <input
                type="number"
                className="form-control form-control-sm"
                placeholder="Ej: 1 o 999999"
                value={searchId}
                onChange={(e) => setSearchId(e.target.value)}
              />
            </div>
            <div className="col-auto">
              <button className="btn btn-secondary btn-sm">Buscar ID</button>
            </div>
          </form>
          {foundProduct && (
            <div className="mt-3 p-2 bg-light border rounded small">
              <strong>#{foundProduct.id} — {foundProduct.name}</strong> | SKU: {foundProduct.sku} | Categoría:{" "}
              {foundProduct.category_name} | Precio: ${foundProduct.price} | Stock: {foundProduct.stock}
            </div>
          )}
        </div>
      </div>

      {/* Formulario Crear (POST) / Editar (PUT) */}
      <div className="card mb-4">
        <div className="card-header fw-semibold">
          {editingId ? `Editando Producto #${editingId} (PUT)` : "Nuevo Producto (POST)"}
        </div>
        <div className="card-body">
          <form className="row g-3" onSubmit={handleSubmitProduct}>
            <div className="col-md-4">
              <label className="form-label">Nombre</label>
              <input
                className="form-control"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>
            <div className="col-md-3">
              <label className="form-label">SKU</label>
              <input
                className="form-control"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                required
              />
            </div>
            <div className="col-md-3">
              <label className="form-label">Categoría</label>
              <select
                className="form-select"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                required
              >
                <option value="">Selecciona...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="col-md-2">
              <label className="form-label">Marca (ID)</label>
              <input
                type="number"
                className="form-control"
                placeholder="Ej: 1"
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label">Precio</label>
              <input
                type="number"
                className="form-control"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                required
              />
            </div>
            <div className="col-md-2">
              <label className="form-label">Stock</label>
              <input
                type="number"
                className="form-control"
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                required
              />
            </div>
            <div className="col-md-6">
              <label className="form-label">Descripción</label>
              <input
                className="form-control"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="col-md-2 d-flex align-items-end">
              <div className="form-check mb-2">
                <input
                  type="checkbox"
                  className="form-check-input"
                  id="isActive"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                />
                <label className="form-check-label" htmlFor="isActive">Activo</label>
              </div>
            </div>
            <div className="col-12 d-flex gap-2">
              <button className="btn btn-primary">{editingId ? "Guardar cambios (PUT)" : "Crear producto (POST)"}</button>
              {editingId && (
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={() => {
                    setEditingId(null);
                    setForm(EMPTY_FORM);
                  }}
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>
        </div>
      </div>

      {/* Tabla de Productos */}
      <div className="card">
        <div className="card-header d-flex justify-content-between align-items-center">
          <span className="fw-semibold">Productos ({pagination.count})</span>
          <div className="btn-group btn-group-sm">
            <button
              className="btn btn-outline-secondary"
              disabled={!pagination.previous}
              onClick={() => loadProducts(pagination.previous)}
            >
              Anterior
            </button>
            <button
              className="btn btn-outline-secondary"
              disabled={!pagination.next}
              onClick={() => loadProducts(pagination.next)}
            >
              Siguiente
            </button>
          </div>
        </div>
        <div className="table-responsive">
          <table className="table table-hover mb-0 align-middle">
            <thead className="table-light">
              <tr>
                <th>ID</th>
                <th>SKU</th>
                <th>Nombre</th>
                <th>Categoría</th>
                <th>Precio</th>
                <th>Stock</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <td>{p.id}</td>
                  <td>{p.sku}</td>
                  <td>{p.name}</td>
                  <td>{p.category_name}</td>
                  <td>${p.price}</td>
                  <td>{p.stock}</td>
                  <td className="d-flex gap-1">
                    <button className="btn btn-sm btn-outline-success" onClick={() => handlePatchStock(p)}>
                      +1 Stock
                    </button>
                    <button className="btn btn-sm btn-outline-primary" onClick={() => handleEditClick(p)}>
                      Editar
                    </button>
                    <button className="btn btn-sm btn-outline-danger" onClick={() => handleDelete(p)}>
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
              {products.length === 0 && (
                <tr>
                  <td colSpan="7" className="text-center text-muted py-3">Sin productos para mostrar.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}