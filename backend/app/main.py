from fastapi import FastAPI

from app.lib.storage import StorageError
from app.lifespan import lifespan
from app.routes import api_router, root_router
from app.routes.dependencies import storage_failed

app = FastAPI(title="localhost0808 api", lifespan=lifespan)

app.add_exception_handler(StorageError, storage_failed)

app.include_router(api_router, prefix="/api")
app.include_router(root_router)
