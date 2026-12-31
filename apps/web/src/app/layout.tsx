import type { Metadata } from "next";
import "./globals.scss";

export const metadata: Metadata = {
  title: "MTG Deck Builder",
  description: "Gerencie sua coleção e construa decks de Magic: The Gathering."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
