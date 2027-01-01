"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import styles from "./page.module.scss";
import Image from "next/image";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const TOKEN_KEY = "mtg_deck_builder_access_token";
const PAGE_SIZE = 12;

type User = { id: string; email: string; displayName: string };
type CollectionItem = {
  id: string;
  quantity: number;
  condition: string;
  finish: string;
  printing: {
    id: string;
    setCode: string;
    collectorNumber: string;
    imageUris?: Record<string, string> | null;
    card: {
      name: string;
      manaCost?: string | null;
      typeLine: string;
      oracleText?: string | null;
    };
  };
};
type CollectionStats = {
  totalCards: number;
  uniqueItems: number;
  byCondition: { condition: string; quantity: number }[];
  byFinish: { finish: string; quantity: number }[];
};
type AuthResponse = { user: User; accessToken: string };
type CollectionResponse = {
  data: CollectionItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
};

async function request<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers
    }
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = Array.isArray(payload?.message)
      ? payload.message.join(", ")
      : payload?.message ?? "Não foi possível concluir a operação.";
    throw new Error(message);
  }
  return payload as T;
}

const conditionLabels: Record<string, string> = {
  NEAR_MINT: "Near Mint",
  LIGHTLY_PLAYED: "Lightly Played",
  MODERATELY_PLAYED: "Moderately Played",
  HEAVILY_PLAYED: "Heavily Played",
  DAMAGED: "Damaged"
};
const finishLabels: Record<string, string> = {
  NON_FOIL: "Non-foil",
  FOIL: "Foil",
  ETCHED: "Etched"
};

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [stats, setStats] = useState<CollectionStats | null>(null);
  const [pagination, setPagination] = useState<CollectionResponse["pagination"]>({
    page: 1, limit: PAGE_SIZE, total: 0, totalPages: 0
  });
  const [search, setSearch] = useState("");
  const [conditionFilter, setConditionFilter] = useState("");
  const [finishFilter, setFinishFilter] = useState("");
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [cardName, setCardName] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [condition, setCondition] = useState("NEAR_MINT");
  const [finish, setFinish] = useState("NON_FOIL");
  const [editing, setEditing] = useState<CollectionItem | null>(null);
  const [editQuantity, setEditQuantity] = useState(1);
  const [editCondition, setEditCondition] = useState("NEAR_MINT");
  const [editFinish, setEditFinish] = useState("NON_FOIL");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadCollection = useCallback(async (
    accessToken: string,
    filters: { search: string; condition: string; finish: string; page: number }
  ) => {
    const params = new URLSearchParams({
      page: String(filters.page),
      limit: String(PAGE_SIZE)
    });
    if (filters.search.trim()) params.set("search", filters.search.trim());
    if (filters.condition) params.set("condition", filters.condition);
    if (filters.finish) params.set("finish", filters.finish);
    const [collection, summary] = await Promise.all([
      request<CollectionResponse>(`/collection?${params.toString()}`, {}, accessToken),
      request<CollectionStats>("/collection/stats", {}, accessToken)
    ]);
    setItems(collection.data);
    setPagination(collection.pagination);
    setStats(summary);
  }, []);

  const authenticate = useCallback(async (accessToken: string) => {
    const profile = await request<User>("/auth/me", {}, accessToken);
    setToken(accessToken);
    setUser(profile);
    await loadCollection(accessToken, { search: "", condition: "", finish: "", page: 1 });
  }, [loadCollection]);

  useEffect(() => {
    const savedToken = window.localStorage.getItem(TOKEN_KEY);
    if (!savedToken) return;
    authenticate(savedToken).catch(() => {
      window.localStorage.removeItem(TOKEN_KEY);
      setToken(null);
      setUser(null);
    });
  }, [authenticate]);

  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => {
      loadCollection(token, { search, condition: conditionFilter, finish: finishFilter, page }).catch(err => setError(err instanceof Error ? err.message : "Erro ao carregar coleção."));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [token, search, conditionFilter, finishFilter, page, loadCollection]);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const path = mode === "login" ? "/auth/login" : "/auth/register";
      const body = mode === "login" ? { email, password } : { email, password, displayName };
      const result = await request<AuthResponse>(path, { method: "POST", body: JSON.stringify(body) });
      window.localStorage.setItem(TOKEN_KEY, result.accessToken);
      await authenticate(result.accessToken);
      setMessage("Autenticação realizada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro de autenticação.");
    } finally { setBusy(false); }
  }

  function logout() {
    window.localStorage.removeItem(TOKEN_KEY);
    setToken(null); setUser(null); setItems([]); setStats(null);
    setMessage(""); setError("");
  }

  async function addCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const imported = await request<{ card: { id: string }; printing: { id: string } }>("/cards/import", {
        method: "POST", body: JSON.stringify({ name: cardName.trim() })
      });
      await request("/collection/items", {
        method: "POST",
        body: JSON.stringify({ printingId: imported.printing.id, quantity, condition, finish })
      }, token);
      await loadCollection(token, { search, condition: conditionFilter, finish: finishFilter, page });
      setCardName(""); setQuantity(1); setMessage("Carta adicionada à coleção.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível adicionar a carta.");
    } finally { setBusy(false); }
  }

  function openEdit(item: CollectionItem) {
    setEditing(item);
    setEditQuantity(item.quantity);
    setEditCondition(item.condition);
    setEditFinish(item.finish);
    setError("");
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !editing) return;
    setBusy(true); setError("");
    try {
      await request(`/collection/items/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          quantity: editQuantity,
          condition: editCondition,
          finish: editFinish
        })
      }, token);
      setEditing(null);
      await loadCollection(token, { search, condition: conditionFilter, finish: finishFilter, page });
      setMessage("Item atualizado.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível atualizar o item.");
    } finally { setBusy(false); }
  }

  async function removeItem(id: string) {
    if (!token) return;
    if (!window.confirm("Remover esta impressão da sua coleção?")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await request(`/collection/items/${id}`, { method: "DELETE" }, token);
      await loadCollection(token, { search, condition: conditionFilter, finish: finishFilter, page });
      setMessage("Item removido da coleção.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível remover o item.");
    } finally { setBusy(false); }
  }

  function clearFilters() {
    setSearch(""); setConditionFilter(""); setFinishFilter(""); setPage(1);
  }

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <a className={styles.brand} href="/">MTG <span>DECK BUILDER</span></a>
        {user && <div className={styles.account}><span>{user.displayName}</span><a className={styles.ghostButton} href="/decks">Meus decks</a><button className={styles.ghostButton} onClick={logout}>Sair</button></div>}
      </header>

      {!user ? (
        <section className={styles.authPanel}>
          <p className={styles.eyebrow}>Magic: The Gathering</p>
          <h1>Sua coleção começa aqui.</h1>
          <p className={styles.lead}>Entre para organizar suas cartas e preparar seus próximos decks.</p>
          <div className={styles.tabs}>
            <button className={mode === "login" ? styles.activeTab : ""} onClick={() => setMode("login")}>Entrar</button>
            <button className={mode === "register" ? styles.activeTab : ""} onClick={() => setMode("register")}>Criar conta</button>
          </div>
          <form className={styles.form} onSubmit={handleAuth}>
            {mode === "register" && <label>Nome de exibição<input value={displayName} onChange={e => setDisplayName(e.target.value)} minLength={2} maxLength={100} required /></label>}
            <label>E-mail<input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" /></label>
            <label>Senha<input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={mode === "register" ? 12 : 1} required autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>
            {mode === "register" && <small>A senha deve ter pelo menos 12 caracteres.</small>}
            <button className={styles.primaryButton} disabled={busy}>{busy ? "Aguarde..." : mode === "login" ? "Entrar na conta" : "Criar conta"}</button>
          </form>
          {error && <p className={styles.error}>{error}</p>}
        </section>
      ) : (
        <section className={styles.dashboard}>
          <div className={styles.pageHeading}>
            <div><p className={styles.eyebrow}>Biblioteca pessoal</p><h1>Minha coleção</h1><p className={styles.lead}>Gerencie suas cartas, impressões e quantidades.</p></div>
            <div className={styles.total}><strong>{stats?.totalCards ?? 0}</strong><span>cartas no total</span></div>
          </div>

          <div className={styles.statsGrid}>
            <article className={styles.statCard}><span>Cartas físicas</span><strong>{stats?.totalCards ?? 0}</strong><small>Soma das quantidades</small></article>
            <article className={styles.statCard}><span>Registros únicos</span><strong>{stats?.uniqueItems ?? 0}</strong><small>Impressão, condição e acabamento</small></article>
            <article className={styles.statCard}><span>Foil / Etched</span><strong>{(stats?.byFinish ?? []).filter(x => x.finish !== "NON_FOIL").reduce((sum, x) => sum + x.quantity, 0)}</strong><small>Cartas com acabamento especial</small></article>
          </div>

          <form className={styles.addPanel} onSubmit={addCard}>
            <div className={styles.panelHeading}><h2>Adicionar carta</h2><p>Busque pelo nome na Scryfall e adicione a impressão retornada.</p></div>
            <div className={styles.addFields}>
              <label className={styles.cardName}>Nome da carta<input value={cardName} onChange={e => setCardName(e.target.value)} placeholder="Ex.: Sol Ring" required /></label>
              <label>Quantidade<input type="number" min={1} max={999} value={quantity} onChange={e => setQuantity(Number(e.target.value))} required /></label>
              <label>Condição<select value={condition} onChange={e => setCondition(e.target.value)}>{Object.entries(conditionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label>Acabamento<select value={finish} onChange={e => setFinish(e.target.value)}>{Object.entries(finishLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <button className={styles.primaryButton} disabled={busy}>{busy ? "Processando..." : "Adicionar"}</button>
            </div>
          </form>

          {error && <p className={styles.error}>{error}</p>}
          {message && <p className={styles.success}>{message}</p>}

          <div className={styles.collectionHeading}><div><h2>Cartas cadastradas</h2><span>{pagination.total} registros encontrados</span></div></div>
          <div className={styles.filters}>
            <label className={styles.searchField}>Buscar carta<input value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="Nome da carta..." /></label>
            <label>Condição<select value={conditionFilter} onChange={e => { setConditionFilter(e.target.value); setPage(1); }}><option value="">Todas</option>{Object.entries(conditionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label>Acabamento<select value={finishFilter} onChange={e => { setFinishFilter(e.target.value); setPage(1); }}><option value="">Todos</option>{Object.entries(finishLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <button type="button" className={styles.ghostButton} onClick={clearFilters}>Limpar filtros</button>
          </div>

          {items.length === 0 ? <div className={styles.empty}><h3>Nenhuma carta encontrada</h3><p>Adicione uma carta ou ajuste os filtros de pesquisa.</p></div> : (
            <div className={styles.collectionGrid}>
              {items.map(item => {
                const image = item.printing.imageUris?.normal ?? item.printing.imageUris?.large;
                return <article className={styles.card} key={item.id}>
                  {image ? (
  <Image
    src={image}
    alt={item.printing.card.name}
    width={146}
    height={204}
    unoptimized
  />
) : (
  <div className={styles.imageFallback}>MTG</div>
)}
                  <div className={styles.cardInfo}>
                    <h3>{item.printing.card.name}</h3><p>{item.printing.card.typeLine}</p>
                    <div className={styles.cardMeta}><span>Qtd. <strong>{item.quantity}</strong></span><span>{item.printing.setCode.toUpperCase()} · {item.printing.collectorNumber}</span></div>
                    <div className={styles.cardMeta}><span>{conditionLabels[item.condition] ?? item.condition}</span><span>{finishLabels[item.finish] ?? item.finish}</span></div>
                    <div className={styles.cardActions}><button className={styles.editButton} onClick={() => openEdit(item)} disabled={busy}>Editar</button><button className={styles.removeButton} onClick={() => removeItem(item.id)} disabled={busy}>Remover</button></div>
                  </div>
                </article>;
              })}
            </div>
          )}
          {pagination.totalPages > 1 && <nav className={styles.pagination} aria-label="Paginação da coleção"><button className={styles.ghostButton} disabled={page <= 1} onClick={() => setPage(current => current - 1)}>Anterior</button><span>Página {pagination.page} de {pagination.totalPages}</span><button className={styles.ghostButton} disabled={page >= pagination.totalPages} onClick={() => setPage(current => current + 1)}>Próxima</button></nav>}
        </section>
      )}
      {editing && <div className={styles.modalBackdrop} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setEditing(null); }}><form className={styles.editModal} onSubmit={saveEdit}><div className={styles.modalHeading}><div><p className={styles.eyebrow}>Editar registro</p><h2>{editing.printing.card.name}</h2></div><button type="button" className={styles.ghostButton} onClick={() => setEditing(null)}>Fechar</button></div><label>Quantidade<input type="number" min={1} max={999} value={editQuantity} onChange={e => setEditQuantity(Number(e.target.value))} required /></label><label>Condição<select value={editCondition} onChange={e => setEditCondition(e.target.value)}>{Object.entries(conditionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>Acabamento<select value={editFinish} onChange={e => setEditFinish(e.target.value)}>{Object.entries(finishLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><button className={styles.primaryButton} disabled={busy}>{busy ? "Salvando..." : "Salvar alterações"}</button></form></div>}
      <footer className={styles.footer}>MTG Deck Builder <span>·</span> Projeto em desenvolvimento</footer>
    </main>
  );
}
