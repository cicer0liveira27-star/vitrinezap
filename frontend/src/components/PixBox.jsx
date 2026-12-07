export const BRL = (v) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// O QR Code / "copia e cola" do PIX foi retirado de todas as telas a pedido da barbearia.
// Presencial: maquininha ou dinheiro. Online: página segura da InfinitePay.
export default function PixBox() {
  return null;
}
