import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app


def test_git_status_non_repo_and_repo(tmp_path: Path):
    client = TestClient(app)

    plain = tmp_path / "plain_dir"
    plain.mkdir()
    p1 = client.post("/api/projects", json={"name": "plain", "root_path": str(plain)})
    assert p1.status_code == 201
    p1_id = p1.json()["id"]

    repo = tmp_path / "git_repo"
    repo.mkdir()
    subprocess.run(["git", "init", "-b", "main"], cwd=str(repo), check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "test@example.com"], cwd=str(repo), check=True)
    subprocess.run(["git", "config", "user.name", "Test"], cwd=str(repo), check=True)
    (repo / "app.py").write_text("print('v1')\n", encoding="utf-8")
    subprocess.run(["git", "add", "app.py"], cwd=str(repo), check=True)
    subprocess.run(["git", "commit", "-m", "init"], cwd=str(repo), check=True, capture_output=True)

    (repo / "app.py").write_text("print('v2')\n", encoding="utf-8")
    (repo / "new.ts").write_text("export const x = 1;\n", encoding="utf-8")
    (repo / ".env").write_text("SECRET=123\n", encoding="utf-8")

    p2 = client.post("/api/projects", json={"name": "repo", "root_path": str(repo)})
    assert p2.status_code == 201
    p2_id = p2.json()["id"]

    try:
        r1 = client.get(f"/api/projects/{p1_id}/git-status")
        assert r1.status_code == 200
        assert r1.json() == {"is_git_repo": False, "files": {}}

        r2 = client.get(f"/api/projects/{p2_id}/git-status")
        assert r2.status_code == 200
        data = r2.json()
        assert data["is_git_repo"] is True
        assert data["files"]["app.py"] == "M"
        assert data["files"]["new.ts"] == "U"
        assert ".env" not in data["files"]
    finally:
        client.delete(f"/api/projects/{p1_id}")
        client.delete(f"/api/projects/{p2_id}")
