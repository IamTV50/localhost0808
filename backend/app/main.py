from fastapi import FastAPI

from app.routes import api_router

app = FastAPI(title="localhost0808 api")

app.include_router(api_router, prefix="/api")
