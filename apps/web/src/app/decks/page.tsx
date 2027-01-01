"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import styles from "./page.module.scss";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const TOKEN_KEY = "mtg_deck_builder_access_token";

type User = { id: string; email: string; displayName: string };
type PrintingOption = {
  id: string;
  setCode: string;
  collectorNumber: string;
  language: string;
  releasedAt?: string | null;
};
type DeckCard = {
  id: string;
  quantity: number;
  board: "MAINBOARD" | "SIDEBOARD" | "COMMANDER";
  card: { id: string; name: string; typeLine: string; manaCost?: string | null };
  printing?: PrintingOption | null;
};
type Deck = {
  id: string;
  name: string;
  description?: string | null;
  format: string;
  cards?: DeckCard[];
  _count?: { cards: number };
};
type DeckStats = {
  deckId: string;
  format: string;
  totalCards: number;
  mainDeckCards: number;
  uniqueCardEntries: number;
  boardTotals: { MAINBOARD: number; SIDEBOARD: number; COMMANDER: number };
  colorIdentity: string[];
  colorIdentityComplete: boolean;
  typeDistribution: { type: string; count: number }[];
  manaCurve: { manaValue: number; label: string; count: number }[];
};
type AuthResponse = { user: User };

const formats = [
  "COMMANDER", "STANDARD", "PIONEER", "MODERN", "LEGACY", "VINTAGE",
  "PAUPER", "BRAWL", "OATHBREAKER", "HISTORIC", "EXPLORER", "TIMELESS", "CUSTOM"
] as const;
const boards = ["MAINBOARD", "SIDEBOARD", "COMMANDER"] as const;

async function api<T>(path: string, token: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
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

export default function DecksPage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [selectedDeck, setSelectedDeck] = useState<Deck | null>(null);
  const [deckStats, setDeckStats] = useState<DeckStats | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [format, setFormat] = useState<(typeof formats)[number]>("COMMANDER");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [cardName, setCardName] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [board, setBoard] = useState<(typeof boards)[number]>("MAINBOARD");
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editingQuantity, setEditingQuantity] = useState(1);
  const [editingBoard, setEditingBoard] = useState<(typeof boards)[number]>("MAINBOARD");
  const [editingPrintings, setEditingPrintings] = useState<PrintingOption[]>([]);
  const [editingPrintingId, setEditingPrintingId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadDecks = useCallback(async (accessToken: string) => {
    const result = await api<Deck[]>("/decks", accessToken);
    setDecks(result);
    if (selectedDeck) {
      const refreshed = await api<Deck>(`/decks/${selectedDeck.id}`, accessToken);
      setSelectedDeck(refreshed);
    }
  }, [selectedDeck]);

  useEffect(() => {
    const saved = window.localStorage.getItem(TOKEN_KEY);
    if (!saved) {
      setError("Faça login na página inicial para acessar seus decks.");
      return;
    }
    setToken(saved);
    Promise.all([
      api<User>("/auth/me", saved),
      api<Deck[]>("/decks", saved)
    ]).then(([profile, result]) => {
      setUser(profile);
      setDecks(result);
    }).catch(err => {
      setError(err instanceof Error ? err.message : "Não foi possível carregar seus decks.");
    });
  }, []);

  async function saveDeck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const body = { name: name.trim(), description: description.trim(), format };
      if (editingId) {
        await api<Deck>(`/decks/${editingId}`, token, {
          method: "PATCH", body: JSON.stringify(body)
        });
        setMessage("Deck atualizado.");
      } else {
        await api<Deck>("/decks", token, {
          method: "POST", body: JSON.stringify(body)
        });
        setMessage("Deck criado.");
      }
      setName(""); setDescription(""); setFormat("COMMANDER"); setEditingId(null);
      await loadDecks(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar o deck.");
    } finally { setBusy(false); }
  }

  function editDeck(deck: Deck) {
    setEditingId(deck.id);
    setName(deck.name);
    setDescription(deck.description ?? "");
    setFormat(deck.format as (typeof formats)[number]);
    setSelectedDeck(null);
    setDeckStats(null);
  }

  async function deleteDeck(deck: Deck) {
    if (!token || !window.confirm(`Excluir o deck "${deck.name}"?`)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await api(`/decks/${deck.id}`, token, { method: "DELETE" });
      if (selectedDeck?.id === deck.id) setSelectedDeck(null);
      if (editingId === deck.id) setEditingId(null);
      setMessage("Deck removido.");
      await loadDecks(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível remover o deck.");
    } finally { setBusy(false); }
  }

  async function openDeck(deck: Deck) {
    if (!token) return;
    setBusy(true); setError("");
    try {
      const [detail, stats] = await Promise.all([
        api<Deck>(`/decks/${deck.id}`, token),
        api<DeckStats>(`/decks/${deck.id}/stats`, token)
      ]);
      setSelectedDeck(detail);
      setDeckStats(stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível abrir o deck.");
    } finally { setBusy(false); }
  }

  async function addCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !selectedDeck) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const imported = await api<{ card: { id: string }; printing: { id: string } }>(
        "/cards/import", token, {
          method: "POST", body: JSON.stringify({ name: cardName.trim() })
        }
      );
      await api<DeckCard>(`/decks/${selectedDeck.id}/cards`, token, {
        method: "POST",
        body: JSON.stringify({
          cardId: imported.card.id,
          printingId: imported.printing.id,
          quantity,
          board
        })
      });
      setCardName(""); setQuantity(1);
      await openDeck(selectedDeck);
      await loadDecks(token);
      setMessage("Carta adicionada ao deck.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível adicionar a carta.");
    } finally { setBusy(false); }
  }

  async function removeCard(card: DeckCard) {
    if (!token || !selectedDeck) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await api(`/decks/${selectedDeck.id}/cards/${card.id}`, token, { method: "DELETE" });
      await openDeck(selectedDeck);
      await loadDecks(token);
      setMessage("Carta removida do deck.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível remover a carta.");
    } finally { setBusy(false); }
  }

  async function startCardEdit(card: DeckCard) {
    if (!token) return;
    setEditingCardId(card.id);
    setEditingQuantity(card.quantity);
    setEditingBoard(card.board);
    setEditingPrintingId(card.printing?.id ?? "");
    setEditingPrintings([]);
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const detail = await api<{ printings: PrintingOption[] }>(
        `/cards/${card.card.id}`, token
      );
      setEditingPrintings(detail.printings);
    } catch (err) {
      setEditingCardId(null);
      setError(err instanceof Error ? err.message : "Não foi possível carregar as impressões da carta.");
    } finally {
      setBusy(false);
    }
  }

  async function saveCardEdit(event: FormEvent<HTMLFormElement>, card: DeckCard) {
    event.preventDefault();
    if (!token || !selectedDeck) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await api<DeckCard>(`/decks/${selectedDeck.id}/cards/${card.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({
          quantity: editingQuantity,
          board: editingBoard,
          printingId: editingPrintingId || null
        })
      });
      const [refreshed, refreshedStats, result] = await Promise.all([
        api<Deck>(`/decks/${selectedDeck.id}`, token),
        api<DeckStats>(`/decks/${selectedDeck.id}/stats`, token),
        api<Deck[]>("/decks", token)
      ]);
      setSelectedDeck(refreshed);
      setDeckStats(refreshedStats);
      setDecks(result);
      setEditingCardId(null);
      setMessage("Carta atualizada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível atualizar a carta.");
    } finally { setBusy(false); }
  }

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <a className={styles.brand} href="/">MTG <span>DECK BUILDER</span></a>
        <div className={styles.headerActions}>
          {user && <span>{user.displayName}</span>}
          <a className={styles.secondaryButton} href="/">Minha coleção</a>
        </div>
      </header>

      <section className={styles.content}>
        <div className={styles.heading}>
          <div>
            <p className={styles.eyebrow}>Construção e organização</p>
            <h1>Meus decks</h1>
            <p className={styles.subtitle}>Crie listas, organize cartas por seção e acompanhe suas construções.</p>
          </div>
          <span className={styles.deckCount}>{decks.length} {decks.length === 1 ? "deck" : "decks"}</span>
        </div>

        {error && <p className={styles.error}>{error}</p>}
        {message && <p className={styles.success}>{message}</p>}

        {user && <div className={styles.layout}>
          <section className={styles.panel}>
            <div className={styles.panelTitle}>
              <h2>{editingId ? "Editar deck" : "Novo deck"}</h2>
              {editingId && <button className={styles.textButton} onClick={() => { setEditingId(null); setName(""); setDescription(""); setFormat("COMMANDER"); }}>Cancelar edição</button>}
            </div>
            <form className={styles.form} onSubmit={saveDeck}>
              <label>Nome<input value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={100} required placeholder="Ex.: Atraxa counters" /></label>
              <label>Descrição<textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={1000} rows={3} placeholder="Estratégia, observações ou objetivo do deck" /></label>
              <label>Formato<select value={format} onChange={e => setFormat(e.target.value as (typeof formats)[number])}>{formats.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
              <button className={styles.primaryButton} disabled={busy}>{busy ? "Aguarde..." : editingId ? "Salvar alterações" : "Criar deck"}</button>
            </form>
          </section>

          <section className={styles.deckSection}>
            <h2>Biblioteca de decks</h2>
            {decks.length === 0 ? (
              <div className={styles.empty}><h3>Você ainda não criou decks</h3><p>Use o formulário para criar seu primeiro deck.</p></div>
            ) : (
              <div className={styles.deckGrid}>
                {decks.map(deck => <article className={`${styles.deckCard} ${selectedDeck?.id === deck.id ? styles.selected : ""}`} key={deck.id}>
                  <button className={styles.deckOpen} onClick={() => openDeck(deck)}>
                    <span className={styles.format}>{deck.format}</span>
                    <strong>{deck.name}</strong>
                    <span className={styles.deckDescription}>{deck.description || "Sem descrição"}</span>
                    <span className={styles.deckMeta}>{deck._count?.cards ?? 0} registros de cartas</span>
                  </button>
                  <div className={styles.deckActions}>
                    <button className={styles.textButton} onClick={() => editDeck(deck)}>Editar</button>
                    <button className={styles.dangerButton} onClick={() => deleteDeck(deck)} disabled={busy}>Excluir</button>
                  </div>
                </article>)}
              </div>
            )}
          </section>
        </div>}

        {selectedDeck && <section className={styles.detailPanel}>
          <div className={styles.detailHeading}>
            <div><p className={styles.eyebrow}>{selectedDeck.format}</p><h2>{selectedDeck.name}</h2><p>{selectedDeck.description}</p></div>
            <button className={styles.secondaryButton} onClick={() => { setSelectedDeck(null); setDeckStats(null); }}>Fechar deck</button>
          </div>
          {deckStats && <section className={styles.statsPanel}>
            <div className={styles.statsHeader}>
              <div><p className={styles.eyebrow}>Visão geral</p><h3>Análise do deck</h3></div>
              <div className={styles.colorIdentity}>
                <span>Identidade de cor</span>
                {!deckStats.colorIdentityComplete ? <strong title="Reimporte as cartas para atualizar esses dados">Dados incompletos</strong> : deckStats.colorIdentity.length ? deckStats.colorIdentity.map(color => <b className={`${styles.colorChip} ${styles[`color${color}`]}`} key={color}>{color}</b>) : <strong>Incolor</strong>}
              </div>
            </div>
            <div className={styles.statCards}>
              <article><span>Cartas no deck</span><strong>{deckStats.mainDeckCards}</strong></article>
              <article><span>Registros únicos</span><strong>{deckStats.uniqueCardEntries}</strong></article>
              <article><span>Mainboard</span><strong>{deckStats.boardTotals.MAINBOARD}</strong></article>
              <article><span>Commander</span><strong>{deckStats.boardTotals.COMMANDER}</strong></article>
              <article><span>Sideboard</span><strong>{deckStats.boardTotals.SIDEBOARD}</strong></article>
            </div>
            <div className={styles.statsGrid}>
              <section className={styles.chartPanel}>
                <h4>Curva de mana</h4>
                <p>Quantidade de cartas por valor de mana. Terrenos e sideboard não entram no cálculo.</p>
                <div className={styles.manaChart}>
                  {deckStats.manaCurve.map(item => {
                    const max = Math.max(1, ...deckStats.manaCurve.map(entry => entry.count));
                    return <div className={styles.manaColumn} key={item.manaValue}>
                      <strong>{item.count}</strong>
                      <div className={styles.manaTrack}><span style={{ height: `${item.count / max * 100}%` }} /></div>
                      <small>{item.label}</small>
                    </div>;
                  })}
                </div>
              </section>
              <section className={styles.chartPanel}>
                <h4>Tipos de carta</h4>
                <p>As categorias podem se sobrepor: uma criatura artefato conta nas duas.</p>
                <div className={styles.typeList}>
                  {deckStats.typeDistribution.map(item => {
                    const max = Math.max(1, ...deckStats.typeDistribution.map(entry => entry.count));
                    const labels: Record<string, string> = {
                      creatures: "Criaturas", lands: "Terrenos", artifacts: "Artefatos",
                      enchantments: "Encantamentos", instants: "Mágicas instantâneas",
                      sorceries: "Feitiços", planeswalkers: "Planeswalkers", battles: "Batalhas"
                    };
                    return <div className={styles.typeRow} key={item.type}>
                      <span>{labels[item.type] ?? item.type}</span><div><i style={{ width: `${item.count / max * 100}%` }} /></div><strong>{item.count}</strong>
                    </div>;
                  })}
                </div>
              </section>
            </div>
            <p className={styles.statsNote}>A análise considera mainboard e commander. O sideboard é exibido separadamente. A identidade de cor é obtida dos dados da Scryfall; cartas antigas podem precisar ser reimportadas para preencher essa informação.</p>
          </section>}
          <form className={styles.addForm} onSubmit={addCard}>
            <label>Nome da carta<input value={cardName} onChange={e => setCardName(e.target.value)} placeholder="Ex.: Sol Ring" required /></label>
            <label>Quantidade<input type="number" min={1} max={999} value={quantity} onChange={e => setQuantity(Number(e.target.value))} required /></label>
            <label>Seção<select value={board} onChange={e => setBoard(e.target.value as (typeof boards)[number])}>{boards.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
            <button className={styles.primaryButton} disabled={busy}>{busy ? "Adicionando..." : "Adicionar carta"}</button>
          </form>
          <div className={styles.boardGrid}>
            {boards.map(section => {
              const cards = (selectedDeck.cards ?? []).filter(card => card.board === section);
              return <section className={styles.board} key={section}>
                <div className={styles.boardHeading}><h3>{section}</h3><span>{cards.reduce((sum, card) => sum + card.quantity, 0)} cartas</span></div>
                {cards.length === 0 ? <p className={styles.noCards}>Nenhuma carta nesta seção.</p> : cards.map(card => <div className={styles.deckCardRow} key={card.id}>
                  {editingCardId === card.id ? (
                    <form className={styles.cardEditForm} onSubmit={event => saveCardEdit(event, card)}>
                      <strong>{card.card.name}</strong>
                      <label>Quantidade<input type="number" min={1} max={999} value={editingQuantity} onChange={event => setEditingQuantity(Number(event.target.value))} required /></label>
                      <label>Seção<select value={editingBoard} onChange={event => setEditingBoard(event.target.value as (typeof boards)[number])}>{boards.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
                      <label>Impressão<select value={editingPrintingId} onChange={event => setEditingPrintingId(event.target.value)}><option value="">Sem impressão selecionada</option>{editingPrintings.map(printing => <option key={printing.id} value={printing.id}>{printing.setCode.toUpperCase()} · #{printing.collectorNumber} · {printing.language.toUpperCase()}</option>)}</select></label>
                      <div className={styles.cardEditActions}>
                        <button className={styles.primaryButton} type="submit" disabled={busy}>Salvar</button>
                        <button className={styles.textButton} type="button" onClick={() => setEditingCardId(null)}>Cancelar</button>
                      </div>
                    </form>
                  ) : <>
                    <div><strong>{card.card.name}</strong><span>{card.card.typeLine}</span></div>
                    <span className={styles.quantity}>x{card.quantity}</span>
                    <div className={styles.cardActions}>
                      <button className={styles.textButton} onClick={() => startCardEdit(card)} disabled={busy}>Editar</button>
                      <button className={styles.dangerButton} onClick={() => removeCard(card)} disabled={busy}>Remover</button>
                    </div>
                  </>}
                </div>)}
              </section>;
            })}
          </div>
        </section>}
      </section>
      <footer className={styles.footer}>MTG Deck Builder <span>·</span> Projeto em desenvolvimento</footer>
    </main>
  );
}
