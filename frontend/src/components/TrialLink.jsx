import React from "react";
import { Link } from "react-router-dom";
import { trialHref } from "../lib/gbHost";

// Link do "Teste grátis": abre a área de teste (endereço separado quando está no sistema principal)
export default function TrialLink({ to = "/teste-gratis", children, ...rest }) {
  const href = trialHref(to);
  return href.startsWith("http") ? <a href={href} {...rest}>{children}</a> : <Link to={href} {...rest}>{children}</Link>;
}
