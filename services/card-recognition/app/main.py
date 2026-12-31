from fastapi import FastAPI

app = FastAPI(
    title="MTG Card Recognition",
    version="0.1.0",
    description="Independent service for detecting and identifying Magic: The Gathering cards.",
)


@app.get("/health", tags=["health"])
async def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "card-recognition"}
