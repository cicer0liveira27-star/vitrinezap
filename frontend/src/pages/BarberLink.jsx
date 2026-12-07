import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, formatApiError } from "../lib/api";
import { MapPin, CalendarCheck, Users } from "lucide-react";

const iniciais = (n) => (n || "").split(" ").filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase();

// Link de agendamento do barbeiro: <nome>.<domínio> cai aqui (/b/<nome>) e leva direto para a agenda dele
export default function BarberLink() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [b, setB] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api.get(`/public/barbeiro/${encodeURIComponent(slug)}`).then(r => setB(r.data))
      .catch(e => setErr(formatApiError(e.response?.data?.detail) || "Barbeiro não encontrado"));
  }, [slug]);

  const primeiro = (b?.name || "").split(" ")[0];
  const agendar = () => navigate(`/agendar?unit=${encodeURIComponent(b.unit_id || "")}&barbeiro=${encodeURIComponent(b.id)}`);

  return (
    <div className="min-h-[80vh] flex items-start justify-center px-5 py-12">
      <div data-testid="barber-link-page" className="w-full max-w-md border border-white/5 bg-[#1D1F23] p-7 sm:p-9 text-center">
        {err && !b && (
          <>
            <div className="text-red-300">{err}</div>
            <Link to="/agendar" className="inline-block mt-6 text-sm underline text-neutral-300">Ver todos os barbeiros</Link>
          </>
        )}
        {b && (
          <>
            <div className="label-eyebrow mb-5">Agenda do barbeiro</div>
            <div className="mx-auto w-28 h-28 rounded-full overflow-hidden border-2 border-brand/50 bg-black/40 flex items-center justify-center">
              {b.photo ? <img src={b.photo} alt={b.name} className="w-full h-full object-cover" />
                : <span className="font-display text-4xl text-brand">{iniciais(b.name)}</span>}
            </div>
            <h1 className="font-display text-3xl mt-5">{b.name}</h1>
            {b.specialty && <div className="text-xs text-brand mt-2">{b.specialty}</div>}
            {b.bio && <p className="text-sm text-neutral-400 mt-4 leading-relaxed">{b.bio}</p>}
            {b.unit_name && (
              <div className="mt-5 inline-flex items-start gap-2 text-sm text-neutral-300 text-left">
                <MapPin size={15} className="text-brand mt-0.5 shrink-0" />
                <span>Unidade {b.unit_name}{b.unit_address ? <span className="block text-xs text-neutral-500">{b.unit_address}</span> : null}</span>
              </div>
            )}
            <div className="mt-8">
              {b.tem_horario === false ? (
                <div className="text-sm text-neutral-400" data-testid="barber-link-sem-horario">
                  {primeiro} está sem horários de atendimento no momento.
                  <Link to="/agendar" className="block mt-4 underline text-neutral-300">Ver outros barbeiros</Link>
                </div>
              ) : b.agendamento !== false ? (
                <button onClick={agendar} data-testid="barber-link-agendar"
                  className="btn-gold w-full py-4 rounded-full text-sm inline-flex items-center justify-center gap-2">
                  <CalendarCheck size={16} /> Agendar com {primeiro}
                </button>
              ) : (
                <>
                  <div className="text-sm text-amber-300 mb-3">Esta unidade está atendendo só por fila no momento.</div>
                  <Link to="/fila" className="btn-gold w-full py-4 rounded-full text-sm inline-flex items-center justify-center gap-2">
                    <Users size={16} /> Entrar na fila
                  </Link>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
