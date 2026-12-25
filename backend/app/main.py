from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.auth.limiter import limiter
from app.config import PROJECT_ROOT, settings
from app.database.connection import Base, SessionLocal, engine
from app.ml.predictor import predictor
from app.routes import admin, alerts, analytics, auth, transactions
from app.services.core import seed_initial_data


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Ensure database schema exists
    Base.metadata.create_all(bind=engine)
    # Load ML model & seed initial demo data safely
    db = SessionLocal()
    try:
        predictor.ensure_loaded()
        seed_initial_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        "AI-Powered Fraud Detection & Transaction Monitoring REST API. "
        "Note: Uses synthetic labeled transaction data for educational/demo purposes."
    ),
    lifespan=lifespan,
)

# Rate limiting
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


# Security response headers
@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


# Global unhandled error safety (avoid leaking stack traces in responses)
@app.exception_handler(Exception)
async def global_exception_handler(_request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={
            "detail": (
                str(exc)
                if settings.DEBUG
                else "An internal server error occurred. Please try again later."
            )
        },
    )


# Mount routers
app.include_router(auth.router)
app.include_router(transactions.router)
app.include_router(alerts.router)
app.include_router(analytics.router)
app.include_router(admin.router)


@app.get("/api", tags=["Health"])
def api_info():
    return {
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "status": "online",
        "active_model": predictor.version,
        "docs": "/docs",
    }


@app.get("/api/health", tags=["Health"])
def health_check():
    return {
        "status": "healthy",
        "model_loaded": predictor.rf_model is not None and predictor.iso_model is not None,
        "active_model_version": predictor.version,
        "environment": settings.ENVIRONMENT,
    }


# Serve built React frontend directly from FastAPI (single-server mode)
FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"
FRONTEND_ASSETS = FRONTEND_DIST / "assets"

if FRONTEND_ASSETS.exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_ASSETS)), name="assets")


@app.get("/{full_path:path}", include_in_schema=False)
def serve_spa(full_path: str):
    if full_path.startswith("api/") or full_path == "api":
        raise HTTPException(status_code=404, detail="API endpoint not found.")

    if FRONTEND_DIST.exists():
        # Prevent path traversal when checking static files in dist/
        if full_path:
            candidate = (FRONTEND_DIST / full_path).resolve()
            dist_root = FRONTEND_DIST.resolve()
            if (
                dist_root in candidate.parents
                and candidate.is_file()
            ):
                return FileResponse(str(candidate))
        index_file = FRONTEND_DIST / "index.html"
        if index_file.exists():
            return FileResponse(str(index_file))

    return JSONResponse(
        content={
            "service": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "status": "online",
            "active_model": predictor.version,
            "docs": "/docs",
            "note": "Frontend build not found. Run 'npm run build' in frontend/ to serve the UI here.",
        }
    )
