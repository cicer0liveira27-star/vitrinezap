import React, { createContext, useContext, useEffect, useState } from "react";
import { api } from "../lib/api";
import { useTenant } from "./TenantContext";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null); // null = loading, false = anon, obj = user
  const [ready, setReady] = useState(false);
  const { reload: reloadTenant } = useTenant();
  // Plano e recursos dependem de quem entrou (conta de teste tem o plano que escolheu)
  const uid = user ? user.id : user;
  useEffect(() => { if (ready) reloadTenant(); }, [uid, ready, reloadTenant]);

  useEffect(() => {
    const check = async () => {
      try {
        const { data } = await api.get("/auth/me");
        setUser(data);
      } catch {
        setUser(false);
      } finally {
        setReady(true);
      }
    };
    check();
  }, []);

  const persistToken = (token) => {
    if (token) localStorage.setItem("bdl_token", token);
  };

  const login = async (email, password) => {
    const { data } = await api.post("/auth/login", { email, password });
    if (data.go_to) return data;   // entra em outro endereço (barbearia de teste ou painel Master)
    persistToken(data.token);
    setUser({ id: data.id, name: data.name, email: data.email, phone: data.phone, role: data.role,
              unit_id: data.unit_id, must_change_password: !!data.must_change_password,
              trial: data.trial || null, super: !!data.super });
    return data;
  };

  // Teste grátis do GestorBarber (demonstração): cria a conta já com o plano escolhido
  const registerTrial = async (payload) => {
    const { data } = await api.post("/gb/trial", payload);
    if (data.go_to) return data;   // barbearia de teste própria: entra direto nela
    persistToken(data.token);
    setUser({ id: data.id, name: data.name, email: data.email, phone: data.phone, role: data.role,
              trial: data.trial, super: false });
    return data;
  };

  const register = async (payload) => {
    const { data } = await api.post("/auth/register", payload);
    persistToken(data.token);
    setUser({ id: data.id, name: data.name, email: data.email, phone: data.phone, role: data.role });
    return data;
  };

  const logout = async () => {
    try { await api.post("/auth/logout"); } catch {}
    localStorage.removeItem("bdl_token");
    setUser(false);
  };

  return (
    <AuthContext.Provider value={{ user, ready, login, register, registerTrial, logout, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
