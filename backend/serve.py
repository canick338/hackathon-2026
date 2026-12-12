import os
import sys
from pathlib import Path

for path in reversed(os.getenv("FORUM_PACKAGE_PATH", "").split(os.pathsep)):
    if path:
        sys.path.insert(0, path)
sys.path.insert(0, str(Path(__file__).resolve().parent))

from uvicorn.main import main

if __name__ == "__main__":
    main()
