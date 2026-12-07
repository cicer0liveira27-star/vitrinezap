import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import WhatsAppFloat from "../components/WhatsAppFloat";
import { MapPin, Phone, Clock, Instagram } from "lucide-react";
import { useTenant, waLink } from "../contexts/TenantContext";
import TrialLink from "../components/TrialLink";

const HERO_IMG = "https://images.unsplash.com/photo-1621645582931-d1d3e6564943?crop=entropy&cs=srgb&fm=jpg&w=1800&q=85";
const INTERIOR_IMG = "https://images.unsplash.com/photo-1585747860715-2ba37e788b70?crop=entropy&cs=srgb&fm=jpg&w=1200&q=85";
const HORARIO_PADRAO = "Segunda a sábado, das 8h às 20h";

const brl = (v) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Uma linha da tabela de preços, como a placa na parede da barbearia: nome, pontilhado e preço.
function LinhaPreco({ s, destaque }) {
  return (
    <li data-testid={`service-card-${s.id}`} className="py-5 border-b border-white/10 flex gap-4">
      {s.image && <img src={s.image} alt="" className="w-14 h-14 rounded-md object-cover shrink-0 mt-1" />}
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-3">
          <h3 className={`font-display ${destaque ? "text-2xl" : "text-lg"} leading-tight`}>{s.name}</h3>
          <span aria-hidden="true" className="flex-1 border-b border-dotted border-white/20 translate-y-[-5px] min-w-[1.5rem]" />
          <span className={`font-display tabular-nums text-brand whitespace-nowrap ${destaque ? "text-2xl" : "text-lg"}`}>{brl(s.price)}</span>
        </div>
        {(s.description || s.duration_min) && (
          <p className="mt-1.5 text-sm text-neutral-400 leading-relaxed max-w-[60ch]">
            {s.description}
            {s.description && s.duration_min ? <span className="text-neutral-600">{" "}—{" "}</span> : null}
            {s.duration_min ? <span className="text-neutral-500 whitespace-nowrap">{s.duration_min} min</span> : null}
          </p>
        )}
      </div>
    </li>
  );
}

export default function Landing() {
  const [services, setServices] = useState([]);
  const [barbers, setBarbers] = useState([]);
  const [units, setUnits] = useState([]);
  const { tenant } = useTenant();
  const nU = units.length || (tenant.units || []).length;
  const insta = (tenant.instagram || "").replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, "");

  useEffect(() => {
    (async () => {
      try {
        const [s, b, u] = await Promise.all([api.get("/services"), api.get("/barbers"), api.get("/units")]);
        setServices(s.data);
        setBarbers((b.data || []).filter(x => x.tem_horario !== false));
        setUnits(u.data);
      } catch (e) { /* ignore */ }
    })();
  }, []);

  const principais = services.filter(s => (s.category || "principal") === "principal");
  const extras = services.filter(s => s.category === "extra");
  const endereco = units[0]?.address;
  const onde = nU > 1
    ? `${nU} unidades${tenant.city ? ` em ${tenant.city}` : ""}`
    : tenant.city ? `Barbearia em ${tenant.city}` : null;

  return (
    <div data-testid="landing-page" className="relative">
      {/* Abertura: o nome da casa como o letreiro da fachada */}
      <section className="relative min-h-[88vh] flex overflow-hidden">
        <img src={tenant.hero_image || HERO_IMG} alt="" className="absolute inset-0 w-full h-full object-cover opacity-45" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#141518]/70 via-[#141518]/30 to-[#141518]" />
        <div className="relative z-10 w-full max-w-7xl mx-auto px-6 lg:px-10 pt-32 pb-12 flex flex-col justify-end">
          {onde && <p className="text-sm text-neutral-300 mb-5">{onde}</p>}
          <h1 className="font-display text-[clamp(3rem,11vw,8.5rem)] leading-[0.95] tracking-tight max-w-5xl break-words [text-wrap:balance]">
            {tenant.name}
          </h1>
          <p className="mt-7 text-neutral-300 text-lg max-w-[46ch] leading-relaxed">
            {tenant.slogan || "Corte, barba e acabamento com hora marcada."}
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link to="/agendar" data-testid="hero-cta-schedule" className="btn-gold px-7 py-3.5 rounded-full text-sm">
              Agendar horário
            </Link>
            {tenant.demo_signup && (
              <TrialLink data-testid="hero-cta-trial" className="btn-ghost-gold px-7 py-3.5 rounded-full text-sm">
                Testar grátis na minha barbearia
              </TrialLink>
            )}
            <a href="#servicos" data-testid="hero-cta-services" className="btn-ghost-gold px-7 py-3.5 rounded-full text-sm">
              Ver preços
            </a>
          </div>

          {/* Informação prática logo na abertura: quando abre e onde fica */}
          <div className="mt-14 pt-6 border-t border-white/10 flex flex-col sm:flex-row gap-x-10 gap-y-3 text-sm text-neutral-300">
            <span className="flex items-center gap-2.5"><Clock size={16} className="text-brand shrink-0" />{tenant.hours || HORARIO_PADRAO}</span>
            {nU <= 1 && endereco && <span className="flex items-center gap-2.5"><MapPin size={16} className="text-brand shrink-0" />{endereco}</span>}
          </div>
        </div>
      </section>

      {/* Tabela de preços */}
      <section id="servicos" className="bg-[#17191C] py-24 border-y border-white/5">
        <div className="max-w-7xl mx-auto px-6 lg:px-10">
          <div className="flex items-end justify-between mb-10 flex-wrap gap-6">
            <div>
              <h2 className="font-display text-4xl sm:text-5xl leading-tight">Tabela de preços</h2>
              <p className="mt-3 text-neutral-400">Escolha o serviço e marque o horário com o barbeiro que preferir.</p>
            </div>
            <Link to="/agendar" data-testid="services-cta" className="btn-gold px-6 py-3 rounded-full text-sm">
              Agendar horário
            </Link>
          </div>
          <ul data-testid="services-grid" className="grid md:grid-cols-2 gap-x-16 border-t border-white/10">
            {principais.map(s => <LinhaPreco key={s.id} s={s} destaque />)}
          </ul>
          {extras.length > 0 && (
            <div className="mt-16" data-testid="extras-list">
              <h3 className="font-display text-2xl mb-2">Extras</h3>
              <p className="text-sm text-neutral-400 mb-6">Para somar ao corte ou à barba no mesmo atendimento.</p>
              <ul className="grid md:grid-cols-2 gap-x-16 border-t border-white/10">
                {extras.map(s => <LinhaPreco key={s.id} s={s} />)}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* A casa */}
      <section className="max-w-7xl mx-auto px-6 lg:px-10 py-24 grid lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-5">
          <h2 className="font-display text-4xl sm:text-5xl leading-tight">Sobre a casa</h2>
          <p className="mt-6 text-neutral-300 text-lg leading-relaxed max-w-[52ch]">
            {tenant.about || "Técnica clássica, bons produtos e um ambiente para você desacelerar enquanto cuida do visual."}
          </p>
        </div>
        <div className="lg:col-span-7">
          <img src={tenant.about_image || INTERIOR_IMG} alt={`Interior da ${tenant.name || "barbearia"}`} className="w-full h-[420px] lg:h-[520px] object-cover rounded-md" />
        </div>
      </section>

      {/* Equipe */}
      {barbers.length > 0 && (
        <section id="barbeiros" className="max-w-7xl mx-auto px-6 lg:px-10 pb-24">
          <h2 className="font-display text-4xl sm:text-5xl leading-tight mb-12">Equipe</h2>
          <div data-testid="barbers-grid" className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
            {barbers.map((b) => (
              <div key={b.id} data-testid={`barber-card-${b.id}`} className="group">
                <div className="overflow-hidden aspect-[4/5] mb-5 rounded-md bg-[#1D1F23]">
                  <img
                    src={b.photo || "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=600&q=80"}
                    alt={b.name}
                    className="w-full h-full object-cover grayscale group-hover:grayscale-0 transition-[filter] duration-500"
                  />
                </div>
                <h3 className="font-display text-2xl">{b.name}</h3>
                {b.specialty && <p className="text-sm text-brand mt-1">{b.specialty}</p>}
                {b.bio && <p className="text-sm text-neutral-400 mt-2 leading-relaxed max-w-[48ch]">{b.bio}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Unidades: só aparece quando há mais de uma; com uma, o endereço já está na abertura e no rodapé */}
      {nU > 1 && (
        <section id="unidades" className="bg-[#17191C] py-24 border-y border-white/5">
          <div className="max-w-7xl mx-auto px-6 lg:px-10">
            <h2 className="font-display text-4xl sm:text-5xl leading-tight mb-12">Unidades</h2>
            <div data-testid="units-grid" className="grid md:grid-cols-3 gap-6">
              {units.map((u) => (
                <Link key={u.id} to={u.agendamento === false ? "/fila" : `/agendar?unit=${u.id}`} data-testid={`unit-card-${u.id}`}
                  className="group border border-white/10 bg-[#1D1F23] rounded-md p-7 hover-lift block">
                  <h3 className="font-display text-2xl">{u.name}</h3>
                  <p className="text-sm text-neutral-400 mt-3 leading-relaxed flex gap-2"><MapPin size={16} className="text-brand shrink-0 mt-0.5" />{u.address}</p>
                  {u.phone && <p className="text-sm text-neutral-500 mt-1 pl-6">{u.phone}</p>}
                  <div className="mt-6 text-sm text-brand font-medium group-hover:underline underline-offset-4">
                    {u.agendamento === false ? "Esta unidade atende por fila: entrar na fila" : "Agendar nesta unidade"}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Contato */}
      <section id="contato" className="bg-[#1D1F23] border-t border-white/5">
        <div className="max-w-7xl mx-auto px-6 lg:px-10 py-16 grid sm:grid-cols-2 md:grid-cols-4 gap-10">
          <div>
            <h3 className="label-eyebrow mb-4">Endereço</h3>
            <ul className="space-y-3 text-sm text-neutral-300">
              {units.map(u => (
                <li key={u.id} className="flex items-start gap-3">
                  <MapPin size={16} className="text-brand mt-0.5 shrink-0"/>
                  <span>{nU > 1 && <><strong className="text-neutral-100 font-medium">{u.name}</strong><br/></>}
                    <span className="text-neutral-400">{u.address}</span></span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="label-eyebrow mb-4">Horário</h3>
            <div className="flex items-start gap-3 text-neutral-300">
              <Clock size={16} className="text-brand mt-0.5 shrink-0"/>
              <div className="text-sm leading-relaxed">{tenant.hours || HORARIO_PADRAO}</div>
            </div>
          </div>
          <div>
            <h3 className="label-eyebrow mb-4">Contato</h3>
            {tenant.whatsapp ? (
              <a href={waLink(tenant.whatsapp)} target="_blank" rel="noopener noreferrer"
                data-testid="contact-whatsapp"
                className="inline-flex items-center gap-2 text-neutral-200 hover:text-brand transition-colors text-sm">
                <Phone size={16} className="text-brand"/> WhatsApp {tenant.whatsapp}
              </a>
            ) : <Link to="/agendar" className="inline-flex items-center gap-2 btn-gold px-5 py-3 rounded-full text-sm">Agendar online</Link>}
          </div>
          <div>
            <h3 className="label-eyebrow mb-4">Instagram</h3>
            {insta ? (
              <a href={`https://instagram.com/${insta}`} target="_blank" rel="noopener noreferrer"
                data-testid="contact-instagram"
                className="inline-flex items-center gap-2 text-neutral-300 hover:text-brand transition-colors text-sm">
                <Instagram size={16} className="text-brand"/>@{insta}
              </a>
            ) : <span className="text-sm text-neutral-500">Em breve</span>}
          </div>
        </div>
      </section>
      <WhatsAppFloat options={(() => {
        const dig = (v) => String(v || "").replace(/\D/g, "");
        const out = [], vistos = new Set();
        if (dig(tenant.whatsapp).length >= 10) { out.push({ label: tenant.name || "Atendimento", sub: `Dúvidas e informações · ${tenant.whatsapp}`, href: waLink(tenant.whatsapp), principal: true }); vistos.add(dig(tenant.whatsapp)); }
        (tenant.units || []).forEach(u => {
          const d = dig(u.phone);
          if (d.length >= 10 && !vistos.has(d)) { vistos.add(d); out.push({ label: u.name, sub: `${u.address ? u.address + " · " : ""}${u.phone}`, href: waLink(u.phone) }); }
        });
        return out;
      })()} />
    </div>
  );
}
