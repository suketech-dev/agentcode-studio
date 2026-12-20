from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app


def test_project_search_finds_text_and_blocks_secrets(tmp_path: Path):
    proj_dir = tmp_path / "sample_proj"
    (proj_dir / "src").mkdir(parents=True)
    (proj_dir / "node_modules" / "pkg").mkdir(parents=True)
    (proj_dir / "src" / "app.ts").write_text(
        "export const helloWorld = 'Agentcode Studio';\nconst count = 42;\n",
        encoding="utf-8",
    )
    (proj_dir / ".env").write_text("SECRET_TOKEN=Agentcode Studio\n", encoding="utf-8")
    (proj_dir / "node_modules" / "pkg" / "index.js").write_text(
        "const x = 'Agentcode Studio';\n",
        encoding="utf-8",
    )
    (proj_dir / "bin.dat").write_bytes(b"Agentcode Studio\x00\x01\x02")

    outside = tmp_path / "outside.txt"
    outside.write_text("Agentcode Studio outside\n", encoding="utf-8")
    (proj_dir / "evil_link.txt").symlink_to(outside)

    client = TestClient(app)
    created = client.post(
        "/api/projects",
        json={"name": "search-test", "root_path": str(proj_dir)},
    )
    assert created.status_code == 201
    project_id = created.json()["id"]

    try:
        res = client.get(f"/api/projects/{project_id}/search", params={"q": "agentcode studio"})
        assert res.status_code == 200
        body = res.json()
        assert body["total"] == 1
        assert body["matches"][0]["path"] == "src/app.ts"
        assert body["matches"][0]["line"] == 1
        assert "helloWorld" in body["matches"][0]["snippet"]

        cs_miss = client.get(
            f"/api/projects/{project_id}/search",
            params={"q": "agentcode studio", "case_sensitive": True},
        )
        assert cs_miss.status_code == 200
        assert cs_miss.json()["total"] == 0

        cs_hit = client.get(
            f"/api/projects/{project_id}/search",
            params={"q": "Agentcode Studio", "case_sensitive": True},
        )
        assert cs_hit.status_code == 200
        assert cs_hit.json()["total"] == 1
    finally:
        client.delete(f"/api/projects/{project_id}")
