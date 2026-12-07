import React, { useState } from "react";
import { api, formatApiError } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import { Mail } from "lucide-react";
import ChargeAllModal from "./ChargeAllModal";

/** "Cobrar todos em atraso": busca quem está com o plano vencido e abre a cobrança geral
 *  (e-mail para todos de uma vez + WhatsApp em sequência). */
export default function ChargeAllButton({ className = "" }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  const { user } = useAuth();
  const open = async () => {
    setBusy(true);
    try {
      const { data } = await api.get("/billing/overdue");
      if (!data.length) { toast.success("Nenhum cliente com o plano em atraso."); return; }
      setList(data);
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
    finally { setBusy(false); }
  };
  if (user?.trial) return null;   // cobrança por e-mail: só o Master GestorBarber
  return (
    <>
      <button onClick={open} disabled={busy} data-testid="charge-all-plans"
        className={`px-4 py-2 rounded-full text-xs inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-black font-semibold disabled:opacity-50 ${className}`}>
        <Mail size={14} /> {busy ? "Buscando…" : "Cobrar todos em atraso"}
      </button>
      {list && <ChargeAllModal list={list} onClose={() => setList(null)} />}
    </>
  );
}
