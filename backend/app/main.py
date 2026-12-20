from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.chat import router as chat_router
from app.api.commands import router as commands_router
from app.api.projects import router as projects_router
from app.api.proposals import router as proposals_router
from app.db.database import init_db


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="Gemini Agent Workspace API", version="0.4.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(projects_router)
app.include_router(chat_router)
app.include_router(proposals_router)
app.include_router(commands_router)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}
