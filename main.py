from fastapi import FastAPI

app = FastAPI()


@app.get("/health")
async def getHealth() -> dict[str, str]:
    return {"status": "ok"}