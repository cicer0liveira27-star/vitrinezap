"""Testes de isolamento do multi-barbearia (rodam no GitHub com um MongoDB de verdade).

Cenário: dois donos fazem o teste grátis na plataforma, cada um ganha a barbearia própria
(alfa.gestorbarber.app.br e beta.gestorbarber.app.br) e nada de uma aparece na outra.
"""
import asyncio
import os
import uuid

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", f"gb_demo_ci_{uuid.uuid4().hex[:6]}")
os.environ.setdefault("JWT_SECRET", "segredo-de-teste-" + uuid.uuid4().hex)
os.environ.setdefault("ADMIN_EMAIL", "master@gestorbarber-ci.com.br")
os.environ.setdefault("ADMIN_PASSWORD", "SenhaMaster123")
os.environ.setdefault("SITE_URL", "https://sistema.gestorbarber.app.br")
os.environ.pop("MP_ACCESS_TOKEN", None)

import httpx  # noqa: E402
import pytest  # noqa: E402

import server  # noqa: E402

PLAT = "https://sistema.gestorbarber.app.br"
ADMIN = "https://admin.gestorbarber.app.br"
A = "https://alfa.gestorbarber.app.br"
B = "https://beta.gestorbarber.app.br"
SENHA = "SenhaDono123"
CPFS = ["52998224725", "11144477735"]


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


@pytest.fixture(scope="module")
def mundo():
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    for dbn in run(server.client.list_database_names()):
        if dbn.startswith(("gbs_alfa", "gbs_beta", "gbt_")): run(server.client.drop_database(dbn))
    run(server.load_tenant()); run(server.load_smtp()); run(server.seed()); run(server.seed_plans())
    # o master da plataforma começa com troca de senha obrigatória: tira para o teste
    run(server.platform_db.users.update_one({"email": os.environ["ADMIN_EMAIL"]}, {"$set": {"must_change_password": False}}))
    transport = httpx.ASGITransport(app=server.app)
    c = httpx.AsyncClient(transport=transport, base_url=PLAT)

    async def criar(nome, loja, email, cpf, fone):
        r = await c.post(f"{PLAT}/api/gb/trial", json={"name": nome, "shop_name": loja, "email": email, "cpf": cpf,
                                                        "phone": fone, "password": SENHA, "plan": "professional", "city": "Recife"},
                         headers={"x-forwarded-for": f"10.0.0.{len(email)}"})
        assert r.status_code == 200, r.text
        return r.json()["id"]

    ua = run(criar("Ana Alfa", "Alfa", "ana@alfa-ci.com.br", CPFS[0], "81999990001"))
    ub = run(criar("Bruno Beta", "Beta", "bruno@beta-ci.com.br", CPFS[1], "81999990002"))
    c.cookies.clear()
    r = run(c.post(f"{ADMIN}/api/auth/login", json={"email": os.environ["ADMIN_EMAIL"], "password": os.environ["ADMIN_PASSWORD"]}))
    assert r.status_code == 200 and "token" in r.json(), (r.status_code, r.text)
    mt = r.json()["token"]
    H = {"Authorization": f"Bearer {mt}"}
    for uid, slug in ((ua, "alfa"), (ub, "beta")):
        r = run(c.post(f"{ADMIN}/api/gb/master/trials/{uid}/shop", json={"slug": slug}, headers=H))
        assert r.status_code == 200, r.text
    c.cookies.clear()

    def login(base, email):
        r = run(c.post(f"{base}/api/auth/login", json={"email": email, "password": SENHA}))
        c.cookies.clear()
        return r

    ra, rb = login(A, "ana@alfa-ci.com.br"), login(B, "bruno@beta-ci.com.br")
    assert ra.status_code == 200 and "token" in ra.json(), (ra.status_code, ra.text)
    assert rb.status_code == 200 and "token" in rb.json(), (rb.status_code, rb.text)
    ta, tb = ra.json()["token"], rb.json()["token"]
    yield {"c": c, "ua": ua, "ub": ub, "master": mt, "ta": ta, "tb": tb, "login": login}
    c.cookies.clear()


def get(m, url, tok=None):
    m["c"].cookies.clear()
    return run(m["c"].get(url, headers={"Authorization": f"Bearer {tok}"} if tok else {}))


def post(m, url, body, tok=None):
    m["c"].cookies.clear()
    return run(m["c"].post(url, json=body, headers={"Authorization": f"Bearer {tok}"} if tok else {}))


def put(m, url, body, tok=None):
    m["c"].cookies.clear()
    return run(m["c"].put(url, json=body, headers={"Authorization": f"Bearer {tok}"} if tok else {}))


def test_cada_endereco_mostra_a_sua_barbearia(mundo):
    assert get(mundo, f"{A}/api/tenant").json()["name"] == "Alfa"
    assert get(mundo, f"{B}/api/tenant").json()["name"] == "Beta"
    assert get(mundo, f"{PLAT}/api/tenant").json()["name"] not in ("Alfa", "Beta")
    assert get(mundo, f"{A}/api/tenant").json()["plan_tier"] == "professional"


def test_endereco_desconhecido_da_404(mundo):
    r = get(mundo, "https://naoexiste.gestorbarber.app.br/api/tenant")
    assert r.status_code == 404
    r = get(mundo, "https://naoexiste.gestorbarber.app.br/")
    assert r.status_code == 404 and "não encontrada" in r.text.lower()


def test_dono_entra_com_a_mesma_senha_e_e_master(mundo):
    me = get(mundo, f"{A}/api/auth/me", mundo["ta"]).json()
    assert me["email"] == "ana@alfa-ci.com.br" and me["role"] == "master"
    assert me.get("super") is False


def test_login_de_uma_nao_vale_na_outra(mundo):
    assert get(mundo, f"{B}/api/auth/me", mundo["ta"]).status_code == 401
    assert get(mundo, f"{A}/api/auth/me", mundo["tb"]).status_code == 401
    assert get(mundo, f"{A}/api/auth/me", mundo["master"]).status_code == 401
    assert get(mundo, f"{PLAT}/api/auth/me", mundo["ta"]).status_code == 401
    # e-mail do dono A não existe na B
    assert mundo["login"](B, "ana@alfa-ci.com.br").status_code == 401


def test_dados_nao_vazam(mundo):
    r = post(mundo, f"{A}/api/services", {"name": "Corte Exclusivo Alfa", "description": "só na alfa", "duration_min": 30, "price": 77}, mundo["ta"])
    assert r.status_code in (200, 201), r.text
    nomes_b = [s["name"] for s in get(mundo, f"{B}/api/services").json()]
    nomes_p = [s["name"] for s in get(mundo, f"{PLAT}/api/services").json()]
    nomes_a = [s["name"] for s in get(mundo, f"{A}/api/services").json()]
    assert "Corte Exclusivo Alfa" in nomes_a
    assert "Corte Exclusivo Alfa" not in nomes_b and "Corte Exclusivo Alfa" not in nomes_p
    ub = get(mundo, f"{B}/api/users", mundo["tb"])
    assert ub.status_code == 200, ub.text
    assert all(u["email"] != "ana@alfa-ci.com.br" for u in ub.json())


def test_barbeiro_e_fila_separados(mundo):
    r = post(mundo, f"{A}/api/barbers", {"name": "Barbeiro Alfa", "unit_id": "principal"}, mundo["ta"])
    assert r.status_code in (200, 201), r.text
    assert any(b["name"] == "Barbeiro Alfa" for b in get(mundo, f"{A}/api/barbers").json())
    assert not any(b["name"] == "Barbeiro Alfa" for b in get(mundo, f"{B}/api/barbers").json())
    assert get(mundo, f"{B}/api/queue").json() == []


def test_marca_de_uma_nao_muda_a_outra(mundo):
    r = put(mundo, f"{A}/api/tenant", {"name": "Alfa Barber Club", "accent": "#AA3344"}, mundo["ta"])
    assert r.status_code == 200, r.text
    assert get(mundo, f"{A}/api/tenant").json()["name"] == "Alfa Barber Club"
    assert get(mundo, f"{B}/api/tenant").json()["name"] == "Beta"
    assert get(mundo, f"{PLAT}/api/tenant").json()["name"] != "Alfa Barber Club"


def test_dono_nao_ve_o_master_gestorbarber(mundo):
    assert get(mundo, f"{A}/api/gb/master/shops", mundo["ta"]).status_code == 403
    assert get(mundo, f"{A}/api/gb/master/trials", mundo["ta"]).status_code == 403
    assert get(mundo, f"{ADMIN}/api/gb/master/shops", mundo["master"]).status_code == 200


def test_tv_de_uma_nao_abre_na_outra(mundo):
    tok = server.jwt.encode({"tv": True, "unit_id": "principal", "ver": 0, "type": "tv"}, f"{os.environ['JWT_SECRET']}::alfa", algorithm="HS256")
    r = get(mundo, f"{B}/api/tv/fila?token={tok}")
    assert r.status_code in (401, 403, 422), r.text


def test_pagamento_com_chave_da_plataforma_fechado(mundo):
    r = post(mundo, f"{A}/api/payments/checkout", {"lookup_key": "x"}, mundo["ta"])
    assert r.status_code == 403


def test_barbearia_bloqueada_e_reativada(mundo):
    r = put(mundo, f"{ADMIN}/api/gb/master/shops/beta", {"status": "bloqueado"}, mundo["master"])
    assert r.status_code == 200, r.text
    r = get(mundo, f"{B}/api/services")
    assert r.status_code == 402 and r.json()["barbearia_suspensa"]["motivo"] == "bloqueado"
    assert get(mundo, f"{B}/api/tenant").json()["barbearia_suspensa"]["motivo"] == "bloqueado"
    assert get(mundo, f"{A}/api/services").status_code == 200
    put(mundo, f"{ADMIN}/api/gb/master/shops/beta", {"status": "ativo"}, mundo["master"])
    assert get(mundo, f"{B}/api/services").status_code == 200


def test_mensalidade_vencida_suspende(mundo):
    run(server.platform_db.gb_shops.update_one({"slug": "beta"}, {"$set": {"paid_until": "2020-01-01T00:00:00+00:00"}}))
    run(server._shop_state("beta", fresh=True))
    assert get(mundo, f"{B}/api/services").status_code == 402
    put(mundo, f"{ADMIN}/api/gb/master/shops/beta", {"extend_days": 30}, mundo["master"])
    assert get(mundo, f"{B}/api/services").status_code == 200


def test_rotinas_rodam_em_cada_banco(mundo):
    vistos = []

    async def rotina():
        vistos.append((server._cur().SLUG, server._cur().DB_NAME))
        await server.db.settings.find_one({"id": "tenant"})
    run(server._for_each_shop(rotina, "teste"))
    slugs = [s for s, _ in vistos]
    assert "" in slugs and "alfa" in slugs and "beta" in slugs
    assert len({d for _, d in vistos}) == len(vistos)


def test_endereco_reservado_nao_vira_barbearia(mundo):
    assert server._host_slug("sistema.gestorbarber.app.br") is None
    assert server._host_slug("dev.gestorbarber.app.br") is None
    assert server._host_slug("gestorbarber.onrender.com") is None
    assert server._host_slug("a.b.gestorbarber.app.br") is None
    assert server._host_slug("alfa.gestorbarber.app.br:443") == "alfa"


def test_plataforma_continua_igual(mundo):
    r = get(mundo, f"{PLAT}/api/gb/plans")
    assert r.status_code == 200 and r.json()["demo"] is True
    assert get(mundo, f"{A}/api/gb/plans").json()["demo"] is False
    r = post(mundo, f"{A}/api/gb/trial", {"name": "X Y", "shop_name": "Z", "email": "x@y-ci.com.br", "cpf": "39053344705",
                                         "phone": "81999990003", "password": SENHA, "plan": "essential"})
    assert r.status_code == 404


def test_pagamento_cria_a_barbearia_sozinho(mundo):
    """Simula o Mercado Pago aprovando: a 1ª mensalidade cria a barbearia com endereço pelo nome."""
    r = post(mundo, f"{PLAT}/api/gb/trial", {"name": "Caio Gama", "shop_name": "Gama Barber Shop", "email": "caio@gama-ci.com.br",
                                            "cpf": "16899535009", "phone": "81999990004", "password": SENHA, "plan": "premium"})
    assert r.status_code == 200, r.text
    uid = r.json()["id"]
    from datetime import datetime, timedelta, timezone
    ate = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
    run(server.platform_db.users.update_one({"id": uid}, {"$set": {"trial.paid_until": ate, "trial.paid_plan": "premium"}}))
    run(server._gb_shop_after_payment(uid))
    reg = run(server.platform_db.gb_shops.find_one({"owner_user_id": uid}, {"_id": 0}))
    assert reg and reg["slug"] == "gama-barber-shop" and reg["plan"] == "premium"
    G = "https://gama-barber-shop.gestorbarber.app.br"
    assert get(mundo, f"{G}/api/tenant").json()["name"] == "Gama Barber Shop"
    rl = mundo["login"](G, "caio@gama-ci.com.br")
    assert rl.status_code == 200, rl.text
    # 2º pagamento só renova: não cria outra
    ate2 = (datetime.now(timezone.utc) + timedelta(days=60)).isoformat()
    run(server.platform_db.users.update_one({"id": uid}, {"$set": {"trial.paid_until": ate2}}))
    run(server._gb_shop_after_payment(uid))
    assert run(server.platform_db.gb_shops.count_documents({"owner_user_id": uid})) == 1
    assert run(server.platform_db.gb_shops.find_one({"owner_user_id": uid}))["paid_until"] == ate2
    # o dono vê o link da barbearia dele na demonstração
    rp = mundo["login"](PLAT, "caio@gama-ci.com.br")
    assert rp.status_code == 200 and rp.json()["trial"]["shop_url"] == G


def test_unidades_separadas(mundo):
    ua = get(mundo, f"{A}/api/tenant").json()["units"]
    r = put(mundo, f"{A}/api/tenant", {"units": [{"id": ua[0]["id"], "name": "Unidade Alfa Centro", "address": "Rua A, 1"}]}, mundo["ta"])
    assert r.status_code == 200, r.text
    assert get(mundo, f"{A}/api/tenant").json()["units"][0]["name"] == "Unidade Alfa Centro"
    assert get(mundo, f"{B}/api/tenant").json()["units"][0]["name"] != "Unidade Alfa Centro"
    assert all(u["name"] != "Unidade Alfa Centro" for u in get(mundo, f"{PLAT}/api/tenant").json()["units"])


def test_teste_gratis_na_plataforma_continua(mundo):
    r = mundo["login"](PLAT, "ana@alfa-ci.com.br")
    assert r.status_code == 200 and r.json().get("trial"), r.text
    tr = get(mundo, f"{ADMIN}/api/gb/master/trials", mundo["master"])
    assert tr.status_code == 200 and len(tr.json()["trials"]) >= 3
    shops = get(mundo, f"{ADMIN}/api/gb/master/shops", mundo["master"]).json()
    assert {"alfa", "beta"} <= {s["slug"] for s in shops}


def test_dois_avisos_juntos_criam_uma_barbearia_so(mundo):
    r = post(mundo, f"{PLAT}/api/gb/trial", {"name": "Davi Delta", "shop_name": "Delta", "email": "davi@delta-ci.com.br",
                                            "cpf": "71428793860", "phone": "81999990005", "password": SENHA, "plan": "essential"})
    assert r.status_code == 200, r.text
    uid = r.json()["id"]
    from datetime import datetime, timedelta, timezone
    run(server.platform_db.users.update_one({"id": uid}, {"$set": {"trial.paid_until": (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()}}))

    async def juntos():
        await asyncio.gather(server._gb_shop_after_payment(uid), server._gb_shop_after_payment(uid))
    run(juntos())
    assert run(server.platform_db.gb_shops.count_documents({"owner_user_id": uid})) == 1


def test_foto_da_barbearia_editavel_e_separada(mundo):
    png = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")
    r = put(mundo, f"{A}/api/tenant", {"about_image": png}, mundo["ta"])
    assert r.status_code == 200, r.text
    assert get(mundo, f"{A}/api/tenant").json()["about_image"] == png
    assert not get(mundo, f"{B}/api/tenant").json().get("about_image")


DEMO = "https://demo.gestorbarber.app.br"


def test_area_de_teste_separada_mas_no_mesmo_banco(mundo):
    """demo.gestorbarber.app.br: endereço próprio (sessão separada no navegador), mesmo banco do Master."""
    assert get(mundo, f"{DEMO}/api/gb/plans").json()["demo"] is True
    r = post(mundo, f"{DEMO}/api/gb/trial", {"name": "Dani Demo", "shop_name": "Barbearia Demo", "email": "dani@demo-ci.com.br",
                                            "cpf": "39053344705", "phone": "81999990009", "password": SENHA, "plan": "essential"})
    assert r.status_code == 200, r.text
    lista = get(mundo, f"{ADMIN}/api/gb/master/trials", mundo["master"]).json()
    itens = lista if isinstance(lista, list) else (lista.get("items") or lista.get("trials") or [])
    assert any(x.get("email") == "dani@demo-ci.com.br" for x in itens)   # o Master vê quem testa pela demo


def test_adiantamentos_com_motivo_hora_e_separados(mundo):
    r = post(mundo, f"{A}/api/barbers", {"name": "Barbeiro Vale", "unit_id": "principal"}, mundo["ta"])
    assert r.status_code in (200, 201), r.text
    bid = r.json()["id"]
    vale = {"kind": "expense", "category": "Vale / Adiantamento", "amount": 50, "barber_id": bid}
    assert post(mundo, f"{A}/api/finance", {**vale, "description": ""}, mundo["ta"]).status_code == 400   # motivo obrigatório
    r = post(mundo, f"{A}/api/finance", {**vale, "description": "Conta de luz", "time": "14:30", "date": "2026-11-10"}, mundo["ta"])
    assert r.status_code == 200, r.text
    d = get(mundo, f"{A}/api/adiantamentos", mundo["ta"]).json()
    it = next(i for i in d["itens"] if i["barber_id"] == bid)
    assert (it["valor"], it["data"], it["hora"], it["motivo"]) == (50, "2026-11-10", "14:30", "Conta de luz")
    assert any(p["barber_id"] == bid and p["total"] == 50 for p in d["por_barbeiro"])
    assert get(mundo, f"{B}/api/adiantamentos", mundo["tb"]).json()["itens"] == []   # outra barbearia não vê



def _entrar_pelo_link(mundo, go_to):
    """Segue o link de entrada automática e devolve o token do login na barbearia."""
    c = mundo["c"]
    r = run(c.get(go_to))
    c.cookies.clear()
    assert r.status_code == 302, r.text
    tok = r.cookies.get("access_token")
    assert tok, r.headers
    return tok


def _novo_teste(mundo, nome, loja, email, cpf, fone, plano="professional"):
    mundo["c"].cookies.clear()
    r = run(mundo["c"].post(f"{DEMO}/api/gb/trial", json={"name": nome, "shop_name": loja, "email": email, "cpf": cpf,
                                                          "phone": fone, "password": SENHA, "plan": plano},
                            headers={"x-forwarded-for": f"10.9.{len(email)}.{fone[-2:]}"}))
    assert r.status_code == 200, r.text
    d = r.json()
    assert d.get("go_to") and "-teste.gestorbarber.app.br/api/auth/handoff" in d["go_to"], d
    return d


def test_cada_teste_tem_a_propria_barbearia(mundo):
    e = _novo_teste(mundo, "Eva Epsilon", "Epsilon", "eva@eps-ci.com.br", "86288366757", "81999990011")
    f = _novo_teste(mundo, "Fabio Fi", "Fi Barber", "fabio@fi-ci.com.br", "45317828791", "81999990012")
    E, F = "https://epsilon-teste.gestorbarber.app.br", "https://fi-barber-teste.gestorbarber.app.br"
    te, tf = _entrar_pelo_link(mundo, e["go_to"]), _entrar_pelo_link(mundo, f["go_to"])
    me = get(mundo, f"{E}/api/auth/me", te).json()
    assert me["role"] == "master" and me["trial"]["status"] == "ativo" and me["trial"]["teste_url"] == E
    # o dono cadastra a equipe; o outro teste não vê nada
    assert post(mundo, f"{E}/api/barbers", {"name": "Barbeiro do Epsilon", "unit_id": "principal"}, te).status_code in (200, 201)
    assert any(b["name"] == "Barbeiro do Epsilon" for b in get(mundo, f"{E}/api/barbers").json())
    assert not any(b["name"] == "Barbeiro do Epsilon" for b in get(mundo, f"{F}/api/barbers").json())
    assert not any(b["name"] == "Barbeiro do Epsilon" for b in get(mundo, f"{DEMO}/api/barbers").json())
    # plano e pagamento do teste funcionam de dentro da barbearia (ponte com a plataforma), só para o dono
    g = get(mundo, f"{E}/api/gb/me", te)
    assert g.status_code == 200 and g.json()["trial"]["shop_name"] == "Epsilon", g.text
    assert get(mundo, f"{E}/api/gb/me", tf).status_code in (401, 403)
    # link de entrada só vale uma vez
    r = run(mundo["c"].get(e["go_to"])); mundo["c"].cookies.clear()
    assert r.status_code == 302 and not r.cookies.get("access_token")
    # entrar pelo site principal leva para a barbearia de teste
    r = mundo["login"](PLAT, "eva@eps-ci.com.br")
    assert r.status_code == 200 and "epsilon-teste" in (r.json().get("go_to") or ""), r.text
    # o Master vê o endereço do teste
    tr = get(mundo, f"{ADMIN}/api/gb/master/trials", mundo["master"]).json()["trials"]
    assert any(t.get("teste_url") == E for t in tr)


def test_assinou_muda_para_o_endereco_definitivo_com_os_dados(mundo):
    d = _novo_teste(mundo, "Gil Gama", "Zeta Cortes", "gil@zeta-ci.com.br", "53127674090", "81999990013")
    Z, ZT = "https://zeta-cortes.gestorbarber.app.br", "https://zeta-cortes-teste.gestorbarber.app.br"
    tk = _entrar_pelo_link(mundo, d["go_to"])
    assert post(mundo, f"{ZT}/api/barbers", {"name": "Barbeiro Zeta", "unit_id": "principal"}, tk).status_code in (200, 201)
    from datetime import datetime, timedelta, timezone
    run(server.platform_db.users.update_one({"id": d["id"]}, {"$set": {"trial.paid_until": (datetime.now(timezone.utc) + timedelta(days=30)).isoformat(),
                                                                      "trial.paid_plan": "professional"}}))
    run(server._gb_shop_after_payment(d["id"]))
    reg = run(server.platform_db.gb_shops.find_one({"owner_user_id": d["id"]}, {"_id": 0}))
    assert reg["slug"] == "zeta-cortes" and reg["status"] == "ativo"
    assert any(b["name"] == "Barbeiro Zeta" for b in get(mundo, f"{Z}/api/barbers").json())   # os dados vieram junto
    nomes = run(server.client.list_database_names())
    assert "gbs_zeta_cortes" in nomes and "gbt_zeta_cortes_teste" not in nomes   # produção criada, teste apagado
    assert reg["db_name"] == "gbs_zeta_cortes"
    assert mundo["login"](Z, "gil@zeta-ci.com.br").status_code == 200
    assert get(mundo, f"{ZT}/api/tenant").status_code == 410   # o endereço do teste aponta para o novo
    r = run(mundo["c"].get(f"{ZT}/admin")); mundo["c"].cookies.clear()
    assert r.status_code == 302 and r.headers["location"].startswith(Z)
    assert get(mundo, f"{Z}/api/auth/me", tk).status_code == 401   # login do teste não vale no novo endereço


def test_teste_encerrado_trava_e_depois_e_apagado(mundo):
    d = _novo_teste(mundo, "Hugo Eta", "Eta Barbearia", "hugo@eta-ci.com.br", "28625587887", "81999990014")
    H = "https://eta-barbearia-teste.gestorbarber.app.br"
    tk = _entrar_pelo_link(mundo, d["go_to"])
    from datetime import datetime, timedelta, timezone
    velho = (datetime.now(timezone.utc) - timedelta(days=60)).isoformat()
    run(server.platform_db.users.update_one({"id": d["id"]}, {"$set": {"trial.expires_at": velho}}))
    run(server._shop_state("eta-barbearia-teste", fresh=True))
    r = get(mundo, f"{H}/api/barbers", tk)
    assert r.status_code == 403 and r.json().get("trial_status") == "encerrado", r.text
    assert get(mundo, f"{H}/api/tenant").status_code == 200          # site abre
    assert get(mundo, f"{H}/api/gb/me", tk).json()["trial"]["status"] == "encerrado"   # e dá para contratar
    assert run(server._gb_trial_purge()) >= 1
    assert "gbt_eta_barbearia_teste" not in run(server.client.list_database_names())
    assert get(mundo, f"{H}/api/tenant").status_code == 404


def test_painel_master_so_no_endereco_admin(mundo):
    r = run(mundo["c"].post(f"{PLAT}/api/auth/login", json={"email": os.environ["ADMIN_EMAIL"], "password": os.environ["ADMIN_PASSWORD"]}))
    mundo["c"].cookies.clear()
    assert r.status_code == 200 and (r.json().get("go_to") or "").startswith(ADMIN), r.text
    assert get(mundo, f"{PLAT}/api/gb/master/trials", mundo["master"]).status_code == 403
    assert get(mundo, f"{ADMIN}/api/auth/me", mundo["master"]).json()["super"] is True


def test_master_exclui_cliente_de_teste_de_vez(mundo):
    d = _novo_teste(mundo, "Igor Iota", "Iota Barber", "igor@iota-ci.com.br", "61239845006", "81999990015")
    I = "https://iota-barber-teste.gestorbarber.app.br"
    assert get(mundo, f"{I}/api/tenant").status_code == 200
    c = mundo["c"]; H = {"Authorization": f"Bearer {mundo['master']}"}
    r = run(c.delete(f"{ADMIN}/api/gb/master/trials/{d['id']}", params={"confirmar": "errado@x.com"}, headers=H))
    assert r.status_code == 400
    r = run(c.delete(f"{ADMIN}/api/gb/master/trials/{d['id']}", params={"confirmar": "igor@iota-ci.com.br"}, headers=H))
    assert r.status_code == 200 and r.json()["bancos_apagados"] == ["gbt_iota_barber_teste"], r.text
    assert run(server.platform_db.users.find_one({"id": d["id"]})) is None
    assert "gbt_iota_barber_teste" not in run(server.client.list_database_names())
    assert get(mundo, f"{I}/api/tenant").status_code == 404
    # quem já assinou não é excluído por aqui
    r = run(c.delete(f"{ADMIN}/api/gb/master/trials/{mundo['ua']}", params={"confirmar": "ana@alfa-ci.com.br"}, headers=H))
    assert r.status_code == 400


def test_whatsapp_automatico_por_barbearia(mundo, monkeypatch):
    from datetime import datetime, timedelta, timezone
    # sem credenciais no servidor: mostra "não configurado" e nada sai
    d = get(mundo, f"{A}/api/admin/whatsapp", mundo["ta"]).json()
    assert d["configurado"] is False and d["config"]["confirmacao"] is False
    assert put(mundo, f"{A}/api/admin/whatsapp", {"lembrete_horas": 99}, mundo["ta"]).status_code == 400
    r = put(mundo, f"{A}/api/admin/whatsapp", {"confirmacao": True, "lembrete": True, "lembrete_horas": 3, "fila": True}, mundo["ta"])
    assert r.status_code == 200 and r.json()["config"]["lembrete"] is True
    assert get(mundo, f"{B}/api/admin/whatsapp", mundo["tb"]).json()["config"]["lembrete"] is False   # cada uma liga o seu

    enviados = []

    class Resp:
        status_code = 200
        text = ""
        def json(self): return {"messages": [{"id": f"wamid.{len(enviados)}"}]}

    class Cli:
        def __init__(self, *a, **k): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False
        async def post(self, url, headers=None, json=None):
            enviados.append((url, json)); return Resp()

    monkeypatch.setenv("WA_TOKEN", "token-de-teste"); monkeypatch.setenv("WA_PHONE_ID", "123456")
    monkeypatch.setattr(server.httpx, "AsyncClient", Cli)

    agora = datetime.now(server._TZ)
    ini = agora + timedelta(hours=2)
    if ini.date() != agora.date() and ini.date() != (agora + timedelta(hours=3)).date():
        ini = agora + timedelta(minutes=90)
    aid = str(uuid.uuid4())
    out = {}

    async def na_alfa():
        if server._cur().SLUG != "alfa": return
        await server.db.appointments.insert_one({
            "id": aid, "user_id": "x", "user_name": "Carlos Cliente", "user_email": "c@c.com", "user_phone": "(81) 98888-7777",
            "service_name": "Corte", "barber_name": "Zé", "unit_id": "principal", "unit_name": "Unidade principal",
            "status": "confirmed", "date": ini.date().isoformat(), "time": ini.strftime("%H:%M"),
            "created_at": (datetime.now(timezone.utc) - timedelta(hours=5)).isoformat()})
        out["lembretes"] = await server._wa_lembretes()
        out["de_novo"] = await server._wa_lembretes()   # nunca repete
        # fila: chamou o 1º, o 3º da fila (2 na frente) e o 2º (1 na frente) recebem o aviso
        base = {"unit_id": "principal", "unit_name": "Unidade principal", "service_id": "s", "service_name": "Corte",
                "service_duration": 30, "status": "waiting"}
        fila = []
        for i, nome in enumerate(["Primeiro", "Segundo", "Terceiro", "Quarto"]):
            e = {**base, "id": str(uuid.uuid4()), "user_id": f"u{i}", "user_name": nome, "user_phone": f"8199999000{i}",
                 "joined_at": (datetime.now(timezone.utc) - timedelta(minutes=40 - i)).isoformat()}
            fila.append(e)
        await server.db.queue.insert_many([dict(x) for x in fila])
        await server.db.queue.update_one({"id": fila[0]["id"]}, {"$set": {"status": "in_service"}})
        await server._wa_fila_chamou(fila[0], {"barber_name": "Zé"})
        out["log"] = await server.db.wa_log.find({}, {"_id": 0}).to_list(50)
    run(server._for_each_shop(na_alfa, "teste wa"))

    assert out["lembretes"] == 1 and out["de_novo"] == 0
    nomes = [j["template"]["name"] for _, j in enviados]
    assert nomes.count("gb_lembrete_horario") == 1
    lemb = next(j for _, j in enviados if j["template"]["name"] == "gb_lembrete_horario")
    assert lemb["to"] == "5581988887777" and lemb["template"]["language"]["code"] == "pt_BR"
    params = [p["text"] for p in lemb["template"]["components"][0]["parameters"]]
    assert params[0] == "Carlos" and params[1].startswith("Alfa") and "/presenca/" in params[5]
    assert nomes.count("gb_fila_sua_vez") == 1 and nomes.count("gb_fila_quase") == 2   # 2º e 3º; o 4º ainda não
    quase = sorted([p["template"]["components"][0]["parameters"][2]["text"] for _, p in enviados if p["template"]["name"] == "gb_fila_quase"])
    assert quase == ["1 pessoa", "2 pessoas"]
    assert all(x["status"] == "enviado" for x in out["log"])
    assert all("/123456/messages" in u for u, _ in enviados)
    # na outra barbearia (desligado) nada sai
    antes = len(enviados)

    async def na_beta():
        if server._cur().SLUG != "beta": return
        await server._wa_fila_chamou({"id": "q1", "unit_id": "principal", "user_name": "X", "user_phone": "81999990009"}, {})
    run(server._for_each_shop(na_beta, "teste wa beta"))
    assert len(enviados) == antes
