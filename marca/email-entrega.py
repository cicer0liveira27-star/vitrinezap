"""Gera o topo do e-mail de entrega: site e bio do cliente em dois celulares.

    python3 marca/email-entrega.py <apelido> <link do site> [link da bio]     -> site/assets/email/clientes/<apelido>.png

Quem não tem imagem própria usa o desenho geral (entrega.png, do email-arte.py). Depois, inclua o apelido em COM_ARTE (site/api/_lib.js). Precisa de playwright e pillow.
"""
import io, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
from playwright.sync_api import sync_playwright

SAIDA = Path(__file__).resolve().parent.parent / "site/assets/email/clientes"
K = 3; W, H = 350 * K, 250 * K


def telas(links):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        for u in links:
            g = b.new_page(viewport={"width": 390, "height": 700}, device_scale_factor=2)
            g.goto(u); g.wait_for_timeout(5000)
            yield Image.open(io.BytesIO(g.screenshot())).convert("RGB")
        b.close()


def celular(fundo, im, larg, x, y):
    borda, raio = 5 * K, 24 * K
    dentro = larg - 2 * borda
    im = im.resize((dentro, round(im.height * dentro / im.width)), Image.LANCZOS)
    h = im.height + 2 * borda
    corpo = Image.new("RGBA", (larg * 2, h * 2))
    ImageDraw.Draw(corpo).rounded_rectangle((0, 0, larg * 2 - 1, h * 2 - 1), raio * 2, fill="#0A0F0E")
    corpo = corpo.resize((larg, h), Image.LANCZOS)
    m = Image.new("L", (dentro * 2, im.height * 2))
    ImageDraw.Draw(m).rounded_rectangle((0, 0, dentro * 2 - 1, im.height * 2 - 1), (raio - borda) * 2, fill=255)
    corpo.paste(im, (borda, borda), m.resize(im.size, Image.LANCZOS))
    sombra = Image.new("RGBA", (W, H)); sombra.paste((0, 0, 0, 110), (x, y + 8 * K), corpo.getchannel("A"))
    fundo.alpha_composite(sombra.filter(ImageFilter.GaussianBlur(10 * K)))
    t = Image.new("RGBA", (W, H)); t.paste(corpo, (x, y), corpo); fundo.alpha_composite(t)


if len(sys.argv) < 3:
    sys.exit(__doc__)
ims = list(telas(sys.argv[2:4]))
c = Image.new("RGBA", (W, H))
if len(ims) == 2:
    celular(c, ims[0], 150 * K, 20 * K, 42 * K); celular(c, ims[1], 160 * K, 168 * K, 10 * K)
else:
    celular(c, ims[0], 176 * K, 87 * K, 12 * K)
SAIDA.mkdir(parents=True, exist_ok=True)
arq = SAIDA / f"{sys.argv[1]}.png"
c.resize((700, 500), Image.LANCZOS).save(arq, optimize=True)
print(arq, arq.stat().st_size)
