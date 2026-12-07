import React from "react";
import "./App.css";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { TenantProvider, useTenant } from "./contexts/TenantContext";
import Navbar from "./components/Navbar";
import WhatsFlutuante from "./components/WhatsFlutuante";
import BlockScreen from "./components/BlockScreen";
import ShopSuspended from "./components/ShopSuspended";
import ProtectedRoute from "./components/ProtectedRoute";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import { isAdminHost } from "./lib/gbHost";
import Register from "./pages/Register";
import TrialSignup from "./pages/TrialSignup";
import Schedule from "./pages/Schedule";
import MyAppointments from "./pages/MyAppointments";
import MyHistory from "./pages/MyHistory";
import Admin from "./pages/Admin";
import Queue from "./pages/Queue";
import Plans, { CardOk } from "./pages/Plans";
import ChangePassword from "./pages/ChangePassword";
import { PaymentSuccess, PaymentCancel } from "./pages/Payment";
import PaymentReturn from "./pages/PaymentReturn";
import Survey from "./pages/Survey";
import Presenca from "./pages/Presenca";
import BarberLink from "./pages/BarberLink";
import TvPanel from "./pages/TvPanel";
import { ForgotPassword, ResetPassword } from "./pages/ForgotPassword";

// Clientes importados precisam trocar a senha provisória antes de usar o site.
function ForcePasswordGate({ children }) {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const { tenant } = useTenant();
  // Barbearia própria com mensalidade vencida ou suspensa: tela de aviso para todos
  if (tenant.barbearia_suspensa && !pathname.startsWith("/tv")) return <ShopSuspended info={tenant.barbearia_suspensa} />;
  // Conta GestorBarber sem pagamento reconhecido: tela de bloqueio em todo o site
  if (user && user.acesso_bloqueado) return <BlockScreen block={user.acesso_bloqueado} onExit={logout} />;
  if (user && user.must_change_password && pathname !== "/alterar-senha" && !pathname.startsWith("/presenca/")) {
    return <Navigate to="/alterar-senha" replace />;
  }
  return children;
}

function Layout({ children }) {
  const { tenant } = useTenant();
  const unidades = (tenant.units || []).map(u => u.name);
  return (
    <div className="App min-h-screen bg-[#141518] text-neutral-100">
      <Navbar />
      {children}
      <WhatsFlutuante />
      <footer className="border-t border-white/5 mt-24 py-10 text-center text-xs text-neutral-500">
        {tenant.name}{unidades.length > 1 ? ` · ${unidades.length} unidades · ${unidades.join(" · ")}` : tenant.city ? ` · ${tenant.city}` : ""}
        <div className="mt-3 normal-case tracking-normal text-[11px] text-neutral-600">{tenant.plataforma === "vitrinezap" ? "Site e agenda por Vitrinezap" : "Sistema GestorBarber"}</div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <TenantProvider>
    <AuthProvider>
      <BrowserRouter>
        <Toaster richColors position="top-right" theme="dark" />
        <Layout>
          <ForcePasswordGate>
          <Routes>
            <Route path="/" element={isAdminHost() ? <Navigate to="/admin?aba=gbmaster" replace /> : <Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/teste-gratis" element={<TrialSignup />} />
            <Route path="/esqueci-senha" element={<ForgotPassword />} />
            <Route path="/redefinir-senha" element={<ResetPassword />} />
            <Route path="/agendar" element={<Schedule />} />
            <Route path="/fila" element={<Queue />} />
            <Route path="/pesquisa/:token" element={<Survey />} />
            <Route path="/presenca/:token" element={<Presenca />} />
            <Route path="/b/:slug" element={<BarberLink />} />
            <Route path="/tv" element={<TvPanel />} />
            <Route path="/planos" element={<Plans />} />
            <Route path="/payment/success" element={<PaymentSuccess />} />
            <Route path="/pagamento/retorno" element={<ProtectedRoute><PaymentReturn /></ProtectedRoute>} />
            <Route path="/payment/cancel" element={<PaymentCancel />} />
            <Route path="/meus-agendamentos" element={
              <ProtectedRoute><MyAppointments /></ProtectedRoute>
            } />
            <Route path="/meu-historico" element={<ProtectedRoute><MyHistory /></ProtectedRoute>} />
            <Route path="/alterar-senha" element={
              <ProtectedRoute><ChangePassword /></ProtectedRoute>
            } />
            <Route path="/admin" element={
              <ProtectedRoute admin><Admin /></ProtectedRoute>
            } />
            <Route path="/cartao/ok" element={<ProtectedRoute><CardOk /></ProtectedRoute>} />
          </Routes>
          </ForcePasswordGate>
        </Layout>
      </BrowserRouter>
    </AuthProvider>
    </TenantProvider>
  );
}
