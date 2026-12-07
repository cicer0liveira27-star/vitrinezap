import React, { useEffect, useState } from "react";
import { api, formatApiError, BACKEND_URL } from "../lib/api";
import { toast } from "sonner";
import { useAuth } from "../contexts/AuthContext";
import { Shield, User as UserIcon, Download, UserPlus, Trash2, Upload, Search } from "lucide-react";
import NewClientModal from "../components/NewClientModal";
import AuditLog from "../components/AuditLog";
import { exportClientsCsv } from "../lib/exportClients";
import ClientSheet, { StatusBadge, dateBR } from "../components/ClientSheet";
import TestDataReset from "../components/TestDataReset";
import RestoreBackup from "../components/RestoreBackup";
import TvAccess from "../components/TvAccess";
import ImportClients from "../components/ImportClients";
import { useTenant } from "../contexts/TenantContext";

const ROLE_LABEL = { master: "Master", barbeiro: "Barbeiro", cliente: "Cliente", admin: "Master", recepcionista: "Recepcionista" };

const STAFF = ["master", "admin", "barbeiro", "recepcionista"];

// kind="equipe": masters e barbeiros · kind="clientes": clientes com o plano de cada um
export default function Users({ kind = "equipe" }) {
  const isClients = kind === "clientes";
  const [subs, setSubs] = useState({});
  const { user: me } = useAuth();
  const isMasterMe = me?.role === "master" || me?.role === "admin";
  const [users, setUsers] = useState([]);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const { has } = useTenant();
  const [units, setUnits] = useState([]);
  const [barbers, setBarbers] = useState([]);
  useEffect(() => {
    api.get("/units").then(r => setUnits(r.data)).catch(() => {});
    api.get("/barbers").then(r => setBarbers(r.data)).catch(() => {});
  }, []);
  const barberOf = (uid) => barbers.find(b => b.user_id === uid);

  const load = async () => {
    try {
      const { data } = await api.get("/users");
      setUsers(data.filter(u => isClients ? !STAFF.includes(u.role) : STAFF.includes(u.role)));
      if (isClients && has("planos_assinatura")) {
        const r = await api.get("/subscriptions").catch(() => ({ data: [] }));
        setSubs(Object.fromEntries(r.data.map(s => [s.user_id, s])));
      }
    } catch (e) { toast.error("Erro ao carregar"); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [kind]);

  const exportCsv = async () => {
    try { await exportClientsCsv(); } catch { toast.error("Erro ao exportar"); }
  };

  const downloadBackup = async () => {
    try {
      const token = localStorage.getItem("bdl_token");
      const res = await fetch(`${BACKEND_URL}/api/admin/backup`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: "include",
      });
      if (!res.ok) throw new Error();
      const name = (res.headers.get("Content-Disposition") || "").match(/filename="(.+)"/)?.[1] || "backup-barbearia.json";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
      toast.success("Backup baixado. Guarde em local seguro: contém dados dos clientes.");
    } catch { toast.error("Erro ao gerar o backup"); }
  };

  const removeClient = async (u) => {
    if (!window.confirm(`Excluir ${u.name} da base? O cadastro e o plano dele serão apagados. Isso não tem volta.`)) return;
    try { await api.delete(`/clients/${u.id}`); toast.success("Cliente excluído"); load(); }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  const changeRole = async (uid, value) => {
    const [role, extra] = value.split(":");
    const body = { role, unit_id: role === "recepcionista" ? extra || null : null, barber_id: role === "barbeiro" ? extra || null : null };
    try {
      await api.patch(`/users/${uid}/role`, body); toast.success("Papel atualizado"); load();
      api.get("/barbers").then(r => setBarbers(r.data)).catch(() => {});
    }
    catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
  };

  const filtered = users.filter(u =>
    !filter || `${u.email} ${u.name} ${u.cpf || ""} ${u.cpf_ficticio || ""} ${u.phone || ""}`.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div data-testid="admin-users" className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="text-xs text-neutral-500">{filtered.length} {isClients ? "clientes" : "pessoas na equipe"}</div>
        {!isClients && (me?.role === "master" || me?.role === "admin") && (
          <div className="flex gap-3 flex-wrap">
          {has("backup") && <>
          <button onClick={downloadBackup} data-testid="backup-download"
            className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
            <Download size={14}/> Backup completo
          </button>
          <RestoreBackup />
          </>}
          <TvAccess />
          <TestDataReset onBackup={downloadBackup} />
          </div>
        )}
        {isClients && (
          <div className="flex gap-3">
          {isMasterMe && has("importar_clientes") && (
            <button onClick={() => setImporting(true)} data-testid="clients-import"
              className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
              <Upload size={14}/> Importar clientes
            </button>
          )}
          <button onClick={() => setCreating(true)} data-testid="clients-new"
            className="btn-ghost-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
            <UserPlus size={14}/> Novo cliente
          </button>
          <button onClick={exportCsv} data-testid="clients-export"
            className="btn-gold px-4 py-2 rounded-full text-sm inline-flex items-center gap-2">
            <Download size={14}/> Exportar CSV
          </button>
          </div>
        )}
      </div>
      {!isClients && (me?.role === "master" || me?.role === "admin") && has("auditoria") && <AuditLog />}
      {importing && <ImportClients onDone={load} onClose={() => setImporting(false)} />}
      <div className="relative w-full md:w-96">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
        <input placeholder={isClients ? "Pesquisar por nome, e-mail, CPF ou telefone…" : "Pesquisar por nome ou e-mail…"} value={filter} onChange={e => setFilter(e.target.value)}
          className="input-dark w-full pl-9 pr-3 py-2 rounded" data-testid="users-search" />
      </div>
      <div className="overflow-x-auto border border-white/5">
        <table className="w-full text-sm">
          <thead className="bg-[#1D1F23] text-xs text-neutral-400">
            <tr>
              <th className="text-left px-4 py-3">Nome</th>
              <th className="text-left px-4 py-3">E-mail</th>
              <th className="text-left px-4 py-3">Telefone</th>
              {isClients && <th className="text-left px-4 py-3">Plano</th>}
              {isClients && <th className="text-left px-4 py-3">Vencimento</th>}
              <th className="text-left px-4 py-3">{isClients ? "Situação" : "Papel atual"}</th>
              <th className="text-right px-4 py-3">{isClients ? "Ações" : "Alterar"}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(u => {
              const isSelf = me?.id === u.id;
              return (
                <tr key={u.id} data-testid={`user-${u.id}`} className="border-t border-white/5">
                  <td className="px-4 py-3">
                    <button onClick={() => setOpen(u.id)} className="hover:text-brand underline-offset-4 hover:underline text-left">{u.name}</button>
                  </td>
                  <td className="px-4 py-3 text-neutral-400">{u.email}</td>
                  <td className="px-4 py-3 text-neutral-500">{u.phone || "-"}</td>
                  {isClients && <td className="px-4 py-3">{subs[u.id]?.plan_name || <span className="text-neutral-600">Sem plano</span>}</td>}
                  {isClients && <td className="px-4 py-3">{subs[u.id] ? dateBR(subs[u.id].due_date) : "-"}</td>}
                  <td className="px-4 py-3">
                    {isClients ? (subs[u.id] ? <StatusBadge status={subs[u.id].status} /> : <span className="text-neutral-600">-</span>) : (
                    <span className={`text-xs px-2 py-1 border
                      ${u.role === "master" || u.role === "admin" ? "border-brand/40 text-brand" :
                        u.role === "barbeiro" ? "border-emerald-500/40 text-emerald-400" :
                        u.role === "recepcionista" ? "border-sky-500/40 text-sky-300" :
                        "border-white/10 text-neutral-400"}`}>
                      {u.role === "master" || u.role === "admin" ? <Shield size={10} className="inline -mt-0.5 mr-1"/> : <UserIcon size={10} className="inline -mt-0.5 mr-1"/>}
                      {ROLE_LABEL[u.role] || u.role}
                      {u.role === "recepcionista" && ` · ${units.find(x => x.id === u.unit_id)?.name || "sem unidade"}`}
                    </span>)}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {isClients && (
                      <button onClick={() => removeClient(u)} title="Excluir cliente" data-testid={`del-client-${u.id}`}
                        className="text-neutral-500 hover:text-red-400 mr-3 align-middle"><Trash2 size={15}/></button>
                    )}
                    {isMasterMe && <select data-testid={`role-${u.id}`}
                      value={u.role === "admin" ? "master" : u.role === "recepcionista" ? `recepcionista:${u.unit_id || ""}`
                        : u.role === "barbeiro" ? (barberOf(u.id) ? `barbeiro:${barberOf(u.id).id}` : "barbeiro") : u.role}
                      onChange={(e) => changeRole(u.id, e.target.value)}
                      disabled={isSelf}
                      className="input-dark px-2 py-1 rounded text-xs">
                      <option value="cliente">Cliente</option>
                      <option value="barbeiro">Barbeiro (sem perfil)</option>
                      {barbers.map(b => <option key={b.id} value={`barbeiro:${b.id}`}>Barbeiro · {b.name}</option>)}
                      {units.map(x => <option key={x.id} value={`recepcionista:${x.id}`}>Recepcionista · {x.name}</option>)}
                      <option value="master">Master</option>
                    </select>}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && <tr><td colSpan={isClients ? 7 : 5} className="text-center py-10 text-neutral-500">Nenhum registro.</td></tr>}
          </tbody>
        </table>
      </div>
      {creating && <NewClientModal onClose={() => setCreating(false)} onCreated={load} />}
      {open && <ClientSheet uid={open} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  );
}
