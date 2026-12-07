// Pesquisa sem acento e sem diferenciar maiúsculas: "pomada" acha "Pomada Modeladora"
export const normBusca = (t) => (t || "").toString().normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const combina = (texto, busca) => !(busca || "").trim() || normBusca(texto).includes(normBusca(busca.trim()));
