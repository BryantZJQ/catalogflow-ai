import argparse
import os
import threading
import webbrowser

import uvicorn


def main():
    parser = argparse.ArgumentParser(description="CatalogFlow")
    parser.add_argument("--port", type=int, default=8796)
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--open", action="store_true")
    parser.add_argument(
        "--container", action="store_true", help="Docker only. Bind published port to loopback."
    )
    args = parser.parse_args()
    if args.offline:
        os.environ["CATALOGFLOW_OFFLINE"] = "1"
    if args.open:
        threading.Timer(1.8, webbrowser.open, args=(f"http://127.0.0.1:{args.port}",)).start()
    uvicorn.run(
        "catalogflow.api:app",
        host="0.0.0.0" if args.container else "127.0.0.1",
        port=args.port,
        access_log=False,
    )


if __name__ == "__main__":
    main()
