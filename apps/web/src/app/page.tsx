"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import styles from "./page.module.scss";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const TOKEN_KEY = "mtg_deck_builder_access_token";

type User = {
  id: string;
  email: string;
  displayName: string;
};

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

type AuthResponse = { user: User; accessToken: string };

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

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [cardName, setCardName] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [condition, setCondition] = useState("NEAR_MINT");
  const [finish, setFinish] = useState("NON_FOIL");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadCollection = useCallback(async (accessToken: string) => {
    const result = await request<{ data: CollectionItem[] }>("/collection", {}, accessToken);
    setItems(result.data);
  }, []);

  const authenticate = useCallback(async (accessToken: string) => {
    const profile = await request<User>("/auth/me", {}, accessToken);
    setToken(accessToken);
    setUser(profile);
    await loadCollection(accessToken);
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

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const path = mode === "login" ? "/auth/login" : "/auth/register";
      const body = mode === "login"
        ? { email, password }
        : { email, password, displayName };
      const result = await request<AuthResponse>(path, {
        method: "POST",
        body: JSON.stringify(body)
      });
      window.localStorage.setItem(TOKEN_KEY, result.accessToken);
      await authenticate(result.accessToken);
      setMessage("Autenticação realizada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro de autenticação.");
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    window.localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setItems([]);
    setMessage("");
    setError("");
  }

  async function addCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const imported = await request<{ card: { id: string }; printing: { id: string } }>("/cards/import", {
        method: "POST",
        body: JSON.stringify({ name: cardName.trim() })
      });
      const printingId = imported.printing.id;
      if (!printingId) throw new Error("A resposta da importação não contém o ID da impressão.");
      await request("/collection/items", {
        method: "POST",
        body: JSON.stringify({ printingId, quantity, condition, finish })
      }, token);
      await loadCollection(token);
      setCardName("");
      setQuantity(1);
      setMessage("Carta adicionada à coleção.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível adicionar a carta.");
    } finally {
      setBusy(false);
    }
  }

  async function removeItem(id: string) {
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      await request(`/collection/items/${id}`, { method: "DELETE" }, token);
      await loadCollection(token);
      setMessage("Item removido da coleção.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível remover o item.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <a className={styles.brand} href="/">MTG <span>DECK BUILDER</span></a>
        {user && <div className={styles.account}><span>{user.displayName}</span><button className={styles.ghostButton} onClick={logout}>Sair</button></div>}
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
            <div><p className={styles.eyebrow}>Biblioteca pessoal</p><h1>Minha coleção</h1><p className={styles.lead}>Gerencie as impressões e quantidades das suas cartas.</p></div>
            <div className={styles.total}><strong>{items.reduce((sum, item) => sum + item.quantity, 0)}</strong><span>cartas</span></div>
          </div>

          <form className={styles.addPanel} onSubmit={addCard}>
            <div className={styles.panelHeading}><h2>Adicionar carta</h2><p>Busque pelo nome. A impressão retornada pela Scryfall será adicionada à coleção.</p></div>
            <div className={styles.addFields}>
              <label className={styles.cardName}>Nome da carta<input value={cardName} onChange={e => setCardName(e.target.value)} placeholder="Ex.: Sol Ring" required /></label>
              <label>Quantidade<input type="number" min={1} max={999} value={quantity} onChange={e => setQuantity(Number(e.target.value))} required /></label>
              <label>Condição<select value={condition} onChange={e => setCondition(e.target.value)}><option value="NEAR_MINT">Near Mint</option><option value="LIGHTLY_PLAYED">Lightly Played</option><option value="MODERATELY_PLAYED">Moderately Played</option><option value="HEAVILY_PLAYED">Heavily Played</option><option value="DAMAGED">Damaged</option></select></label>
              <label>Acabamento<select value={finish} onChange={e => setFinish(e.target.value)}><option value="NON_FOIL">Non-foil</option><option value="FOIL">Foil</option><option value="ETCHED">Etched</option></select></label>
              <button className={styles.primaryButton} disabled={busy}>{busy ? "Processando..." : "Adicionar"}</button>
            </div>
          </form>

          {error && <p className={styles.error}>{error}</p>}
          {message && <p className={styles.success}>{message}</p>}

          <div className={styles.collectionHeading}><h2>Cartas cadastradas</h2><span>{items.length} {items.length === 1 ? "registro" : "registros"}</span></div>
          {items.length === 0 ? <div className={styles.empty}><h3>Sua coleção está vazia</h3><p>Adicione sua primeira carta usando o formulário acima.</p></div> : (
            <div className={styles.collectionGrid}>
              {items.map(item => {
                const image = item.printing.imageUris?.normal ?? item.printing.imageUris?.large;
                return <article className={styles.card} key={item.id}>
                  {image ? <img src={image} alt={item.printing.card.name} /> : <div className={styles.imageFallback}>MTG</div>}
                  <div className={styles.cardInfo}><h3>{item.printing.card.name}</h3><p>{item.printing.card.typeLine}</p><div className={styles.cardMeta}><span>Qtd. <strong>{item.quantity}</strong></span><span>{item.printing.setCode.toUpperCase()} · {item.printing.collectorNumber}</span></div><div className={styles.cardMeta}><span>{item.condition.replaceAll("_", " ")}</span><span>{item.finish.replaceAll("_", " ")}</span></div><button className={styles.removeButton} onClick={() => removeItem(item.id)} disabled={busy}>Remover</button></div>
                </article>;
              })}
            </div>
          )}
        </section>
      )}
      <footer className={styles.footer}>MTG Deck Builder <span>·</span> Projeto em desenvolvimento</footer>
    </main>
  );
}
