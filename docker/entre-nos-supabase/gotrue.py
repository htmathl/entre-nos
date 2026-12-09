"""
gotrue.py — entre-nós
Script interativo para cadastrar usuários no GoTrue local, gerar o SQL de
nucleo.pessoa e redefinir senha no banco quando necessário.

Uso:
    python gotrue.py
"""

import getpass
import json
import subprocess
import urllib.error
import urllib.request

GOTRUE_URL = "http://localhost:54321"
DB_CONTAINER = "entre-nos-db-1"


def criar_usuario(email: str, senha: str) -> str:
    data = json.dumps({"email": email, "password": senha}).encode("utf-8")
    req = urllib.request.Request(
        f"{GOTRUE_URL}/signup",
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req) as r:
            resp = json.loads(r.read())
        return resp["user"]["id"]
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Erro {e.code} retornado pelo GoTrue: {err_body}")


def cadastrar_fluxo():
    while True:
        email = input("\nE-mail: ").strip()
        if not email:
            print("❌ E-mail não pode ser vazio.")
            continue

        senha = getpass.getpass("Senha (mínimo 6 caracteres): ")
        if len(senha) < 6:
            print("❌ Senha deve ter pelo menos 6 caracteres.")
            continue

        nome = input("Nome completo: ").strip()
        apelido = input("Apelido (ex: voce, namorado): ").strip()

        try:
            uid = criar_usuario(email, senha)
            print("\n✅ Usuário cadastrado com sucesso no GoTrue!")
            print(f"   UUID: {uid}")
            print("\n📋 Comando SQL para registrar na tabela nucleo.pessoa:")
            print("-" * 55)
            print(
                f"INSERT INTO nucleo.pessoa (id, nome_pessoa, apelido)\n"
                f"VALUES ('{uid}', '{nome}', '{apelido}');"
            )
            print("-" * 55)
        except Exception as e:
            print(f"\n❌ Falha no cadastro: {e}")

        outro = input("\nDeseja cadastrar outro usuário? (s/N): ").strip().lower()
        if outro != "s":
            print("\nFinalizado.\n")
            break


def redefinir_senha_fluxo():
    email = input("\nE-mail da conta: ").strip()
    if not email:
        print("❌ E-mail não pode ser vazio.")
        return

    senha = getpass.getpass("Nova senha (mínimo 6 caracteres): ")
    if len(senha) < 6:
        print("❌ Senha deve ter pelo menos 6 caracteres.")
        return

    sql = (
        "UPDATE auth.users "
        "SET encrypted_password = extensions.crypt(:'pass', extensions.gen_salt('bf', 10)), "
        "updated_at = now() "
        "WHERE email = :'email';\n"
    )
    try:
        res = subprocess.run(
            [
                "docker",
                "exec",
                "-i",
                DB_CONTAINER,
                "psql",
                "-U",
                "postgres",
                "-v",
                f"email={email}",
                "-v",
                f"pass={senha}",
            ],
            input=sql,
            text=True,
            capture_output=True,
            check=True,
        )
        if "UPDATE 1" in res.stdout:
            print(f"\n✅ Senha de {email} atualizada com sucesso!\n")
        else:
            print(f"\n⚠️ Nenhuma conta encontrada com o e-mail {email}.\n")
    except subprocess.CalledProcessError as e:
        print(f"\n❌ Erro ao atualizar senha no banco: {e.stderr or e}\n")


def main():
    print("\n" + "=" * 55)
    print("  entre-nós — Usuários (GoTrue / Postgres)")
    print("=" * 55)
    print("  1) Cadastrar novo usuário")
    print("  2) Redefinir senha de usuário existente")

    escolha = input("\nEscolha uma opção [1]: ").strip() or "1"
    if escolha == "1":
        cadastrar_fluxo()
    elif escolha == "2":
        redefinir_senha_fluxo()
    else:
        print("❌ Opção inválida.\n")


if __name__ == "__main__":
    main()
